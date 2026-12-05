import { Client, Room, getStateCallbacks } from '@colyseus/sdk';
import {
  CLIENT_MESSAGES,
  ROOM_CODE_LENGTH,
  ROOM_NAME,
  SERVER_MESSAGES,
  normalizeRoomCode,
  type ClientPosePayload,
  type PlayerNetState,
  type PlayerStatusMessage,
  type RaceState,
  type RoomLookupError,
  type RoomLookupSuccess,
  type SelectLoadoutMessage,
  type SelectTrackMessage,
  type TrackModeId,
  type VehicleClassId,
  type VehicleCustomization,
} from '@apex-horizon/shared';
import {
  toPlayerView,
  useMultiplayerStore,
} from '../state/multiplayerStore';
import { RemoteInterpolation } from './RemoteInterpolation';

const RECONNECT_STORAGE_KEY = 'apex_horizon_mp_session';

export interface SavedReconnectSession {
  reconnectionToken: string;
  roomId: string;
  roomCode: string;
  savedAtMs: number;
}

export interface RoomConnectionOptions {
  playerName?: string;
  vehicleClass?: VehicleClassId;
  customization?: VehicleCustomization;
  trackId?: string;
  mode?: TrackModeId;
}

export interface ServerEndpoints {
  wsUrl: string;
  httpUrl: string;
}

export function resolveServerEndpoints(): ServerEndpoints {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const envWs = env.VITE_COLYSEUS_WS_URL?.trim();
  const envHttp = env.VITE_SERVER_HTTP_URL?.trim();

  if (typeof window !== 'undefined' && window.location) {
    const isSecure = window.location.protocol === 'https:';
    const host = window.location.hostname || 'localhost';
    const defaultWs = `${isSecure ? 'wss' : 'ws'}://${host}:2567`;
    const defaultHttp = `${isSecure ? 'https' : 'http'}://${host}:2567`;
    return {
      wsUrl: envWs && envWs.length > 0 ? envWs : defaultWs,
      httpUrl: envHttp && envHttp.length > 0 ? envHttp : defaultHttp,
    };
  }

  return {
    wsUrl: envWs && envWs.length > 0 ? envWs : 'ws://localhost:2567',
    httpUrl: envHttp && envHttp.length > 0 ? envHttp : 'http://localhost:2567',
  };
}

function saveReconnectSession(session: SavedReconnectSession): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(RECONNECT_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function getSavedReconnectSession(): SavedReconnectSession | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(RECONNECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedReconnectSession>;
    if (!parsed.reconnectionToken || !parsed.roomId) return null;
    return {
      reconnectionToken: parsed.reconnectionToken,
      roomId: parsed.roomId,
      roomCode: parsed.roomCode ?? '',
      savedAtMs: parsed.savedAtMs ?? Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearSavedReconnectSession(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(RECONNECT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

function formatLookupError(code: RoomLookupError['error'] | string): string {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return 'Room not found. Check the 6-character code and try again.';
    case 'ROOM_FULL':
      return 'That room already has 2 drivers.';
    case 'RACE_IN_PROGRESS':
      return 'That room has already started its race.';
    default:
      return `Unable to join room (${code}).`;
  }
}

function snapshotFromPlayer(player: PlayerNetState) {
  return {
    x: player.x,
    y: player.y,
    z: player.z,
    qx: player.qx,
    qy: player.qy,
    qz: player.qz,
    qw: player.qw,
    vx: player.vx,
    vy: player.vy,
    vz: player.vz,
    steerAngle: player.steerAngle,
    wheelSpin: player.wheelSpin,
    speedKmh: player.speedKmh,
    rpmNormalized: player.rpmNormalized,
    braking: player.braking,
    reversing: player.reversing,
    headlights: player.headlights,
    nitroActive: player.nitroActive,
    indicator: player.indicator,
  };
}

class ColyseusClientManager {
  private sdkClient: Client | null = null;
  private activeRoom: Room<RaceState> | null = null;
  private customEndpoints: ServerEndpoints | null = null;
  private interpolators = new Map<string, RemoteInterpolation>();
  private unbindCallbacks: Array<() => void> = [];
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private poseSeq = 0;
  private intentionalLeave = false;

  configureEndpoints(endpoints: Partial<ServerEndpoints>): void {
    const resolved = resolveServerEndpoints();
    this.customEndpoints = {
      wsUrl: endpoints.wsUrl ?? resolved.wsUrl,
      httpUrl: endpoints.httpUrl ?? resolved.httpUrl,
    };
    this.sdkClient = null;
  }

  getEndpoints(): ServerEndpoints {
    return this.customEndpoints ?? resolveServerEndpoints();
  }

  private getSdkClient(): Client {
    if (!this.sdkClient) {
      const { wsUrl } = this.getEndpoints();
      this.sdkClient = new Client(wsUrl);
    }
    return this.sdkClient;
  }

  getActiveRoom(): Room<RaceState> | null {
    return this.activeRoom;
  }

  getRemoteInterpolator(sessionId: string): RemoteInterpolation | undefined {
    return this.interpolators.get(sessionId);
  }

  async createPrivateRoom(options: RoomConnectionOptions = {}): Promise<Room<RaceState>> {
    const store = useMultiplayerStore.getState();
    store.setErrorMessage('');
    store.setStatusMessage('Creating private room...');
    store.setConnectionStatus('connecting');

    try {
      await this.cleanupCurrentRoom(true);
      const client = this.getSdkClient();
      const room = await client.create<RaceState>(ROOM_NAME, options);
      this.bindRoom(room);
      return room;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create room.';
      store.setConnectionStatus('disconnected');
      store.setErrorMessage(message);
      store.setStatusMessage('');
      throw err;
    }
  }

  async joinRoomByCode(
    rawCode: string,
    options: RoomConnectionOptions = {},
  ): Promise<Room<RaceState>> {
    const store = useMultiplayerStore.getState();
    const code = normalizeRoomCode(rawCode);
    if (code.length !== ROOM_CODE_LENGTH) {
      const msg = `Enter a valid ${ROOM_CODE_LENGTH}-character room code.`;
      store.setErrorMessage(msg);
      throw new Error(msg);
    }

    store.setErrorMessage('');
    store.setStatusMessage(`Looking up room ${code}...`);
    store.setConnectionStatus('connecting');

    try {
      const { httpUrl } = this.getEndpoints();
      const response = await fetch(`${httpUrl}/api/rooms/lookup/${encodeURIComponent(code)}`);
      if (!response.ok) {
        let errorCode = `HTTP_${response.status}`;
        try {
          const payload = (await response.json()) as Partial<RoomLookupError>;
          if (payload.error) {
            errorCode = payload.error;
          }
        } catch {
          // Ignore invalid JSON body
        }
        throw new Error(formatLookupError(errorCode));
      }

      const lookup = (await response.json()) as RoomLookupSuccess;
      await this.cleanupCurrentRoom(true);

      const client = this.getSdkClient();
      const room = await client.joinById<RaceState>(lookup.roomId, options);
      this.bindRoom(room);
      return room;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to join room.';
      store.setConnectionStatus('disconnected');
      store.setErrorMessage(message);
      store.setStatusMessage('');
      throw err;
    }
  }

  async reconnectWithToken(token?: string): Promise<Room<RaceState>> {
    const store = useMultiplayerStore.getState();
    const targetToken =
      token ?? store.reconnectionToken ?? getSavedReconnectSession()?.reconnectionToken ?? '';
    if (!targetToken) {
      const msg = 'No saved reconnection token is available.';
      store.setErrorMessage(msg);
      throw new Error(msg);
    }

    store.setErrorMessage('');
    store.setStatusMessage('Reconnecting to race session...');
    store.setConnectionStatus('reconnecting');

    try {
      await this.cleanupCurrentRoom(false);
      const client = this.getSdkClient();
      const room = await client.reconnect<RaceState>(targetToken);
      this.bindRoom(room);
      store.setStatusMessage('Reconnected to race room.');
      return room;
    } catch (err) {
      clearSavedReconnectSession();
      const message =
        err instanceof Error ? err.message : 'Reconnection window expired.';
      store.setConnectionStatus('disconnected');
      store.setErrorMessage(message);
      store.setStatusMessage('');
      throw err;
    }
  }

  async leaveRoom(): Promise<void> {
    this.intentionalLeave = true;
    clearSavedReconnectSession();
    await this.cleanupCurrentRoom(true);
    useMultiplayerStore.getState().resetSession(false);
  }

  sendLoadout(payload: SelectLoadoutMessage): void {
    this.activeRoom?.send(CLIENT_MESSAGES.SELECT_LOADOUT, payload);
  }

  sendReady(ready: boolean): void {
    this.activeRoom?.send(CLIENT_MESSAGES.READY, { ready });
  }

  sendSelectTrack(trackId: string, mode: TrackModeId): void {
    const payload: SelectTrackMessage = { trackId, mode };
    this.activeRoom?.send(CLIENT_MESSAGES.SELECT_TRACK, payload);
  }

  sendStartRace(): void {
    this.activeRoom?.send(CLIENT_MESSAGES.START_RACE, {});
  }

  sendPose(pose: Omit<ClientPosePayload, 'seq'>): void {
    if (!this.activeRoom) return;
    this.poseSeq += 1;
    const payload: ClientPosePayload = {
      ...pose,
      seq: this.poseSeq,
    };
    this.activeRoom.send(CLIENT_MESSAGES.POSE, payload);
  }

  sendRematch(): void {
    this.activeRoom?.send(CLIENT_MESSAGES.REMATCH, {});
  }

  private async cleanupCurrentRoom(consented: boolean): Promise<void> {
    this.stopPingLoop();
    this.clearStateBindings();

    const prev = this.activeRoom;
    this.activeRoom = null;
    if (prev) {
      try {
        prev.removeAllListeners();
        await prev.leave(consented);
      } catch {
        // Ignore already-closed socket errors
      }
    }
    this.interpolators.clear();
    this.poseSeq = 0;
  }

  private bindRoom(room: Room<RaceState>): void {
    this.intentionalLeave = false;
    this.activeRoom = room;
    this.poseSeq = room.state?.players?.get(room.sessionId)?.lastSeq ?? 0;

    const store = useMultiplayerStore.getState();
    store.setConnectionStatus('connected');
    store.setErrorMessage('');
    store.setRoomSession({
      roomId: room.roomId,
      roomCode: room.state?.roomCode ?? '',
      reconnectionToken: room.reconnectionToken,
      localSessionId: room.sessionId,
    });

    saveReconnectSession({
      reconnectionToken: room.reconnectionToken,
      roomId: room.roomId,
      roomCode: room.state?.roomCode ?? '',
      savedAtMs: Date.now(),
    });

    const syncTopLevelState = () => {
      const s = room.state;
      if (!s) return;
      useMultiplayerStore.getState().patchRoomState({
        roomCode: s.roomCode,
        hostSessionId: s.hostSessionId,
        phase: s.phase,
        trackId: s.trackId,
        mode: s.mode,
        countdownSec: s.countdownSec,
        timeLimitSec: s.timeLimitSec,
        remainingTimeSec: s.remainingTimeSec,
        raceStartTimeMs: s.raceStartTimeMs,
        winnerSessionId: s.winnerSessionId,
      });

      if (s.roomCode) {
        saveReconnectSession({
          reconnectionToken: room.reconnectionToken,
          roomId: room.roomId,
          roomCode: s.roomCode,
          savedAtMs: Date.now(),
        });
      }
    };

    const $ = getStateCallbacks(room);
    const unbindStateChange = $(room.state).onChange(() => {
      syncTopLevelState();
    });
    this.unbindCallbacks.push(unbindStateChange);

    const unbindOnAdd = $(room.state).players.onAdd((player, sessionId) => {
      const view = toPlayerView(player);
      useMultiplayerStore.getState().upsertPlayer(view);

      if (sessionId !== room.sessionId) {
        let interp = this.interpolators.get(sessionId);
        if (!interp) {
          interp = new RemoteInterpolation();
          this.interpolators.set(sessionId, interp);
        }
        interp.pushSnapshot(performance.now(), snapshotFromPlayer(player));
      }

      const unbindPlayer = $(player).onChange(() => {
        useMultiplayerStore.getState().upsertPlayer(toPlayerView(player));
        if (sessionId !== room.sessionId) {
          let interp = this.interpolators.get(sessionId);
          if (!interp) {
            interp = new RemoteInterpolation();
            this.interpolators.set(sessionId, interp);
          }
          interp.pushSnapshot(performance.now(), snapshotFromPlayer(player));
        }
      });
      this.unbindCallbacks.push(unbindPlayer);
    }, true);
    this.unbindCallbacks.push(unbindOnAdd);

    const unbindOnRemove = $(room.state).players.onRemove((_player, sessionId) => {
      this.interpolators.delete(sessionId);
      useMultiplayerStore.getState().removePlayer(sessionId);
    });
    this.unbindCallbacks.push(unbindOnRemove);

    room.onStateChange(() => {
      syncTopLevelState();
    });

    const unbindStatus = room.onMessage<PlayerStatusMessage>(
      SERVER_MESSAGES.PLAYER_STATUS,
      (payload) => {
        if (payload?.message) {
          useMultiplayerStore.getState().setStatusMessage(payload.message);
        }
      },
    );
    this.unbindCallbacks.push(unbindStatus);

    const unbindError = room.onMessage<{ message: string }>(
      SERVER_MESSAGES.ERROR,
      (payload) => {
        if (payload?.message) {
          useMultiplayerStore.getState().setErrorMessage(payload.message);
        }
      },
    );
    this.unbindCallbacks.push(unbindError);

    room.onDrop(() => {
      useMultiplayerStore.getState().setConnectionStatus('reconnecting');
      useMultiplayerStore
        .getState()
        .setStatusMessage('Connection lost. Attempting automatic reconnect...');
    });

    room.onReconnect(() => {
      const s = useMultiplayerStore.getState();
      s.setConnectionStatus('connected');
      s.setRoomSession({
        roomId: room.roomId,
        roomCode: room.state?.roomCode ?? s.roomCode,
        reconnectionToken: room.reconnectionToken,
        localSessionId: room.sessionId,
      });
      saveReconnectSession({
        reconnectionToken: room.reconnectionToken,
        roomId: room.roomId,
        roomCode: room.state?.roomCode ?? s.roomCode,
        savedAtMs: Date.now(),
      });
      s.setStatusMessage('Reconnected to race room.');
    });

    room.onError((code, message) => {
      useMultiplayerStore
        .getState()
        .setErrorMessage(message ? `${message} (${code})` : `Network error (${code})`);
    });

    room.onLeave(() => {
      this.stopPingLoop();
      this.clearStateBindings();
      if (this.activeRoom === room) {
        this.activeRoom = null;
      }
      this.interpolators.clear();
      const s = useMultiplayerStore.getState();
      s.setConnectionStatus('disconnected');
      if (!this.intentionalLeave) {
        s.setStatusMessage('Disconnected from room.');
      }
    });

    syncTopLevelState();
    this.startPingLoop(room);
  }

  private startPingLoop(room: Room<RaceState>): void {
    this.stopPingLoop();
    const measure = () => {
      if (this.activeRoom !== room) return;
      room.ping((ms) => {
        useMultiplayerStore.getState().setLatencyMs(Math.max(0, Math.round(ms)));
      });
    };
    measure();
    this.pingInterval = setInterval(measure, 2500);
  }

  private stopPingLoop(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private clearStateBindings(): void {
    for (const unbind of this.unbindCallbacks) {
      try {
        unbind();
      } catch {
        // Ignore teardown errors
      }
    }
    this.unbindCallbacks = [];
  }
}

export const colyseusClient = new ColyseusClientManager();
export { ColyseusClientManager };
