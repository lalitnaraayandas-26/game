import { CloseCode, Room, ServerError, type Client } from '@colyseus/core';
import {
  AERO_KIT_STYLE_OPTIONS,
  CLIENT_MESSAGES,
  FINISH_GRACE_SEC,
  MAX_ROOM_PLAYERS,
  MULTIPLAYER_TRACK_IDS,
  PAINT_FINISH_OPTIONS,
  PlayerNetState,
  RECONNECT_GRACE_SEC,
  RIM_STYLE_OPTIONS,
  RaceState,
  SERVER_MESSAGES,
  SPOILER_STYLE_OPTIONS,
  createInitialRaceProgress,
  evaluateCheckpointCrossing,
  getTrackById,
  getVehicleSpec,
  type AeroKitStyle,
  type ClientPosePayload,
  type PaintFinish,
  type PlayerStatusMessage,
  type Point3D,
  type RaceProgressState,
  type ReadyMessage,
  type RimStyle,
  type SelectLoadoutMessage,
  type SelectTrackMessage,
  type SpoilerStyle,
  type TrackModeId,
  type VehicleClassId,
  type VehicleCustomization,
} from '@apex-horizon/shared';
import { roomCodeRegistry } from './roomCodeRegistry.js';

export interface RaceRoomCreateOptions {
  trackId?: string;
  mode?: TrackModeId;
  hostName?: string;
  reconnectGraceSec?: number;
  finishGraceSec?: number;
  countdownStepMs?: number;
  driftDurationSec?: number;
}

export interface RaceRoomJoinOptions {
  playerName?: string;
  vehicleClass?: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
}

const MAX_WORLD_EXTENT = 1600;
const MIN_WORLD_Y = -50;
const MAX_WORLD_Y = 500;
const MAX_SPEED_KMH = 450;
const MAX_VEL_MS = 150;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizePlayerName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : fallback;
}

const VALID_PAINT_FINISHES = new Set<PaintFinish>(PAINT_FINISH_OPTIONS.map((o) => o.id));
const VALID_RIM_STYLES = new Set<RimStyle>(RIM_STYLE_OPTIONS.map((o) => o.id));
const VALID_SPOILER_STYLES = new Set<SpoilerStyle>(SPOILER_STYLE_OPTIONS.map((o) => o.id));
const VALID_AERO_KIT_STYLES = new Set<AeroKitStyle>(AERO_KIT_STYLE_OPTIONS.map((o) => o.id));

function pickEnum<T extends string>(raw: unknown, allowed: Set<T>, fallback: T): T {
  return typeof raw === 'string' && allowed.has(raw as T) ? (raw as T) : fallback;
}

function applyCustomization(
  player: PlayerNetState,
  vehicleClass: VehicleClassId,
  customization?: Partial<VehicleCustomization>,
): void {
  const spec = getVehicleSpec(vehicleClass);
  player.vehicleClass = spec.id;
  const raw = customization && typeof customization === 'object' ? customization : {};
  const defaults = spec.defaultCustomization;

  player.bodyColor =
    typeof raw.bodyColor === 'string' && raw.bodyColor.trim().length > 0
      ? raw.bodyColor.trim().slice(0, 32)
      : defaults.bodyColor;
  player.paintFinish = pickEnum(raw.paintFinish, VALID_PAINT_FINISHES, defaults.paintFinish);
  player.wheelColor =
    typeof raw.wheelColor === 'string' && raw.wheelColor.trim().length > 0
      ? raw.wheelColor.trim().slice(0, 32)
      : defaults.wheelColor;
  player.rimStyle = pickEnum(raw.rimStyle, VALID_RIM_STYLES, defaults.rimStyle);
  player.spoilerStyle = pickEnum(raw.spoilerStyle, VALID_SPOILER_STYLES, defaults.spoilerStyle);
  player.aeroKitStyle = pickEnum(raw.aeroKitStyle, VALID_AERO_KIT_STYLES, defaults.aeroKitStyle);
}

function yawToQuat(yaw: number): { qx: number; qy: number; qz: number; qw: number } {
  const half = yaw * 0.5;
  return {
    qx: 0,
    qy: Math.sin(half),
    qz: 0,
    qw: Math.cos(half),
  };
}

export class RaceRoom extends Room<{ state: RaceState }> {
  maxClients = MAX_ROOM_PLAYERS;
  patchRate = 50; // 20 Hz

  private progressBySession = new Map<string, RaceProgressState>();
  private lastPosBySession = new Map<string, Point3D>();
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private raceTimer: ReturnType<typeof setInterval> | null = null;
  private finishGraceStarted = false;

  private reconnectGraceSec = RECONNECT_GRACE_SEC;
  private finishGraceSec = FINISH_GRACE_SEC;
  private countdownStepMs = 1000;
  private driftDurationOverrideSec: number | null = null;

  async onCreate(options: RaceRoomCreateOptions = {}): Promise<void> {
    this.reconnectGraceSec =
      isFiniteNumber(options.reconnectGraceSec) && options.reconnectGraceSec > 0
        ? options.reconnectGraceSec
        : RECONNECT_GRACE_SEC;
    this.finishGraceSec =
      isFiniteNumber(options.finishGraceSec) && options.finishGraceSec > 0
        ? options.finishGraceSec
        : FINISH_GRACE_SEC;
    this.countdownStepMs =
      isFiniteNumber(options.countdownStepMs) && options.countdownStepMs >= 20
        ? options.countdownStepMs
        : 1000;
    this.driftDurationOverrideSec =
      isFiniteNumber(options.driftDurationSec) && options.driftDurationSec > 0
        ? options.driftDurationSec
        : null;

    const requestedTrackId =
      typeof options.trackId === 'string' &&
      MULTIPLAYER_TRACK_IDS.includes(options.trackId as typeof MULTIPLAYER_TRACK_IDS[number])
        ? options.trackId
        : 'apex_circuit';
    const initialTrack = getTrackById(requestedTrackId);
    const roomCode = roomCodeRegistry.generateUniqueCode();

    const state = new RaceState();
    state.roomCode = roomCode;
    state.hostSessionId = '';
    state.trackId = initialTrack.id;
    state.mode = initialTrack.mode;
    state.phase = 'lobby';
    state.countdownSec = 3;
    state.timeLimitSec = 0;
    state.remainingTimeSec = 0;
    state.raceStartTimeMs = 0;
    state.winnerSessionId = '';

    this.state = state;

    await this.setPrivate(true);
    await this.setMetadata({
      roomCode,
      hostName: sanitizePlayerName(options.hostName, 'Host'),
      status: 'lobby',
    });

    roomCodeRegistry.register({
      roomId: this.roomId,
      roomCode,
      phase: 'lobby',
      playerCount: 0,
      maxPlayers: this.maxClients,
      hostName: sanitizePlayerName(options.hostName, 'Host'),
    });

    this.registerMessageHandlers();
  }

  onJoin(client: Client, options: RaceRoomJoinOptions = {}): void {
    if (this.state.phase !== 'lobby') {
      throw new ServerError(409, 'RACE_IN_PROGRESS');
    }

    const usedSlots = new Set<number>();
    this.state.players.forEach((p) => {
      usedSlots.add(p.slotIndex);
    });
    const slotIndex = usedSlots.has(0) ? 1 : 0;
    if (usedSlots.has(slotIndex)) {
      throw new ServerError(409, 'ROOM_FULL');
    }

    const player = new PlayerNetState();
    player.sessionId = client.sessionId;
    player.slotIndex = slotIndex;
    player.playerName = sanitizePlayerName(options.playerName, `Driver ${slotIndex + 1}`);
    player.connected = true;
    player.ready = false;

    const vehicleClass: VehicleClassId = options.vehicleClass ?? (slotIndex === 0 ? 'sports' : 'supercar');
    applyCustomization(player, vehicleClass, options.customization);

    this.placePlayerAtSpawn(player, slotIndex);

    this.state.players.set(client.sessionId, player);
    const track = getTrackById(this.state.trackId);
    this.progressBySession.set(client.sessionId, createInitialRaceProgress(track, 0));
    this.lastPosBySession.set(client.sessionId, { x: player.x, y: player.y, z: player.z });

    if (!this.state.hostSessionId || !this.state.players.has(this.state.hostSessionId)) {
      this.state.hostSessionId = client.sessionId;
    }

    this.syncRegistry();
    this.broadcastStatus({
      sessionId: client.sessionId,
      playerName: player.playerName,
      status: 'joined',
      message: `${player.playerName} joined the lobby.`,
    });
  }

  onDrop(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = false;
    this.broadcastStatus({
      sessionId: client.sessionId,
      playerName: player.playerName,
      status: 'disconnected',
      message: `${player.playerName} disconnected. Waiting ${Math.round(this.reconnectGraceSec)}s for reconnect...`,
    });

    if (this.state.phase === 'lobby' && this.state.hostSessionId === client.sessionId) {
      this.migrateHostToConnected();
    }

    this.allowReconnection(client, this.reconnectGraceSec).catch(() => {});
  }

  onReconnect(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = true;
    player.lastSeq = 0;
    this.lastPosBySession.set(client.sessionId, { x: player.x, y: player.y, z: player.z });
    this.broadcastStatus({
      sessionId: client.sessionId,
      playerName: player.playerName,
      status: 'reconnected',
      message: `${player.playerName} reconnected!`,
    });
  }

  onLeave(client: Client, code?: number): void {
    const player = this.state.players.get(client.sessionId);
    const playerName = player?.playerName ?? 'Driver';

    if (player) {
      this.state.players.delete(client.sessionId);
    }
    this.progressBySession.delete(client.sessionId);
    this.lastPosBySession.delete(client.sessionId);

    this.broadcastStatus({
      sessionId: client.sessionId,
      playerName,
      status: 'left',
      message:
        code === CloseCode.CONSENTED
          ? `${playerName} left the room.`
          : `${playerName} timed out and left the room.`,
    });

    if (this.state.phase === 'countdown' || this.state.phase === 'racing') {
      const remaining = this.getConnectedPlayers();
      if (remaining.length === 1) {
        this.state.winnerSessionId = remaining[0].sessionId;
        this.finishRace();
      } else if (remaining.length === 0) {
        this.finishRace();
      }
    } else if (this.state.phase === 'lobby') {
      if (this.state.hostSessionId === client.sessionId) {
        this.migrateHostToConnected();
      }
      if (this.state.players.size < this.maxClients && this.locked) {
        void this.unlock();
      }
    }

    this.syncRegistry();
  }

  onDispose(): void {
    this.clearTimers();
    roomCodeRegistry.unregisterByRoomId(this.roomId);
  }

  private registerMessageHandlers(): void {
    this.onMessage<ReadyMessage>(CLIENT_MESSAGES.READY, (client, payload) => {
      if (this.state.phase !== 'lobby') return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      player.ready = Boolean(payload?.ready);
    });

    this.onMessage<SelectLoadoutMessage>(CLIENT_MESSAGES.SELECT_LOADOUT, (client, payload) => {
      if (this.state.phase !== 'lobby') return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !payload) return;

      if (payload.playerName) {
        player.playerName = sanitizePlayerName(payload.playerName, player.playerName);
      }
      const nextClass: VehicleClassId = payload.vehicleClass ?? player.vehicleClass;
      applyCustomization(player, nextClass, payload.customization);
      this.syncRegistry();
    });

    this.onMessage<SelectTrackMessage>(CLIENT_MESSAGES.SELECT_TRACK, (client, payload) => {
      if (this.state.phase !== 'lobby') return;
      if (client.sessionId !== this.state.hostSessionId) {
        this.sendError(client, 'Only the host can change the track.');
        return;
      }
      if (!payload || typeof payload.trackId !== 'string') return;
      if (!MULTIPLAYER_TRACK_IDS.includes(payload.trackId as typeof MULTIPLAYER_TRACK_IDS[number])) {
        this.sendError(client, 'Selected track is not available in online multiplayer.');
        return;
      }

      const track = getTrackById(payload.trackId);
      this.state.trackId = track.id;
      this.state.mode = track.mode;

      this.state.players.forEach((player) => {
        this.placePlayerAtSpawn(player, player.slotIndex);
        this.progressBySession.set(player.sessionId, createInitialRaceProgress(track, 0));
        this.lastPosBySession.set(player.sessionId, { x: player.x, y: player.y, z: player.z });
      });
    });

    this.onMessage(CLIENT_MESSAGES.START_RACE, (client) => {
      if (this.state.phase !== 'lobby') return;
      if (client.sessionId !== this.state.hostSessionId) {
        this.sendError(client, 'Only the host can start the race.');
        return;
      }

      const connectedPlayers = this.getConnectedPlayers();
      if (connectedPlayers.length < 2) {
        this.sendError(client, 'Two connected players are required to start an online race.');
        return;
      }
      if (!connectedPlayers.every((p) => p.ready)) {
        this.sendError(client, 'All players must be ready before starting.');
        return;
      }

      void this.beginCountdown();
    });

    this.onMessage<ClientPosePayload>(CLIENT_MESSAGES.POSE, (client, payload) => {
      this.handlePoseMessage(client, payload);
    });

    this.onMessage(CLIENT_MESSAGES.REMATCH, (client) => {
      if (this.state.phase !== 'finished') return;
      if (!this.state.players.has(client.sessionId)) return;
      void this.resetToLobby();
    });
  }

  private async beginCountdown(): Promise<void> {
    this.clearTimers();
    this.finishGraceStarted = false;

    await this.lock();
    const track = getTrackById(this.state.trackId);

    this.state.phase = 'countdown';
    this.state.countdownSec = 3;
    this.state.winnerSessionId = '';
    this.state.raceStartTimeMs = 0;
    this.state.timeLimitSec =
      track.mode === 'drift'
        ? (this.driftDurationOverrideSec ?? track.timeLimitSec ?? 120)
        : 0;
    this.state.remainingTimeSec = this.state.timeLimitSec;

    this.state.players.forEach((player) => {
      this.resetPlayerRaceFields(player);
      this.placePlayerAtSpawn(player, player.slotIndex);
      this.progressBySession.set(player.sessionId, createInitialRaceProgress(track, 0));
      this.lastPosBySession.set(player.sessionId, { x: player.x, y: player.y, z: player.z });
    });

    this.syncRegistry();

    this.countdownTimer = setInterval(() => {
      if (this.state.phase !== 'countdown') {
        this.clearCountdownTimer();
        return;
      }
      if (this.state.countdownSec > 1) {
        this.state.countdownSec -= 1;
      } else {
        this.state.countdownSec = 0;
        this.clearCountdownTimer();
        this.beginRacing();
      }
    }, this.countdownStepMs);
  }

  private beginRacing(): void {
    const track = getTrackById(this.state.trackId);
    const startTimeMs = Date.now();

    this.state.phase = 'racing';
    this.state.raceStartTimeMs = startTimeMs;
    this.finishGraceStarted = false;

    this.state.players.forEach((player) => {
      this.progressBySession.set(player.sessionId, createInitialRaceProgress(track, startTimeMs));
      this.lastPosBySession.set(player.sessionId, { x: player.x, y: player.y, z: player.z });
    });

    if (track.mode === 'drift') {
      const limit = this.driftDurationOverrideSec ?? track.timeLimitSec ?? 120;
      this.state.timeLimitSec = limit;
      this.state.remainingTimeSec = limit;
      this.startRaceInterval();
    } else {
      this.state.timeLimitSec = 0;
      this.state.remainingTimeSec = 0;
    }

    this.syncRegistry();
  }

  private startRaceInterval(): void {
    this.clearRaceTimer();
    this.raceTimer = setInterval(() => {
      if (this.state.phase !== 'racing') {
        this.clearRaceTimer();
        return;
      }

      if (this.state.remainingTimeSec > 0) {
        this.state.remainingTimeSec = Math.max(0, this.state.remainingTimeSec - 1);
      }

      if (this.state.remainingTimeSec <= 0) {
        if (this.state.mode === 'drift') {
          this.resolveDriftWinner();
        }
        this.finishRace();
      }
    }, 1000);
  }

  private resolveDriftWinner(): void {
    const players = Array.from(this.state.players.values());
    if (players.length === 0) return;

    const sorted = [...players].sort((a, b) => {
      if (b.driftScore !== a.driftScore) {
        return b.driftScore - a.driftScore;
      }
      if (a.connected !== b.connected) {
        return a.connected ? -1 : 1;
      }
      return a.slotIndex - b.slotIndex;
    });

    this.state.winnerSessionId = sorted[0].sessionId;
    const nowElapsed =
      this.state.raceStartTimeMs > 0 ? Math.max(1, Date.now() - this.state.raceStartTimeMs) : 0;
    players.forEach((p) => {
      p.finished = true;
      if (p.finishTimeMs === 0) {
        p.finishTimeMs = nowElapsed;
      }
    });
  }

  private finishRace(): void {
    this.clearTimers();
    if (this.state.phase === 'finished') return;

    if (!this.state.winnerSessionId) {
      const connected = this.getConnectedPlayers();
      if (connected.length > 0) {
        const sorted = [...connected].sort((a, b) => {
          if (a.finished !== b.finished) return a.finished ? -1 : 1;
          if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
          if (b.lap !== a.lap) return b.lap - a.lap;
          return a.slotIndex - b.slotIndex;
        });
        this.state.winnerSessionId = sorted[0].sessionId;
      }
    }

    this.state.phase = 'finished';
    this.state.remainingTimeSec = 0;
    this.syncRegistry();
  }

  private async resetToLobby(): Promise<void> {
    this.clearTimers();
    this.finishGraceStarted = false;

    const track = getTrackById(this.state.trackId);
    this.state.phase = 'lobby';
    this.state.winnerSessionId = '';
    this.state.countdownSec = 3;
    this.state.timeLimitSec = 0;
    this.state.remainingTimeSec = 0;
    this.state.raceStartTimeMs = 0;

    this.state.players.forEach((player) => {
      this.resetPlayerRaceFields(player);
      player.ready = false;
      player.lastSeq = 0;
      this.placePlayerAtSpawn(player, player.slotIndex);
      this.progressBySession.set(player.sessionId, createInitialRaceProgress(track, 0));
      this.lastPosBySession.set(player.sessionId, { x: player.x, y: player.y, z: player.z });
    });

    if (this.state.players.size < this.maxClients && this.locked) {
      await this.unlock();
    } else if (!this.state.players.has(this.state.hostSessionId)) {
      this.migrateHostToConnected();
    }

    this.syncRegistry();
  }

  private handlePoseMessage(client: Client, payload: ClientPosePayload): void {
    if (this.state.phase !== 'racing') return;
    if (!payload || typeof payload !== 'object') return;
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    if (
      !isFiniteNumber(payload.seq) ||
      !isFiniteNumber(payload.x) ||
      !isFiniteNumber(payload.y) ||
      !isFiniteNumber(payload.z) ||
      !isFiniteNumber(payload.qx) ||
      !isFiniteNumber(payload.qy) ||
      !isFiniteNumber(payload.qz) ||
      !isFiniteNumber(payload.qw) ||
      !isFiniteNumber(payload.vx) ||
      !isFiniteNumber(payload.vy) ||
      !isFiniteNumber(payload.vz) ||
      !isFiniteNumber(payload.steerAngle) ||
      !isFiniteNumber(payload.wheelSpin) ||
      !isFiniteNumber(payload.speedKmh) ||
      !isFiniteNumber(payload.rpmNormalized) ||
      !isFiniteNumber(payload.driftScore)
    ) {
      return;
    }

    if (payload.seq <= player.lastSeq) {
      return;
    }

    if (
      Math.abs(payload.x) > MAX_WORLD_EXTENT ||
      Math.abs(payload.z) > MAX_WORLD_EXTENT ||
      payload.y < MIN_WORLD_Y ||
      payload.y > MAX_WORLD_Y ||
      payload.speedKmh < 0 ||
      payload.speedKmh > MAX_SPEED_KMH
    ) {
      return;
    }

    // Normalize quaternion safely
    const qLen = Math.hypot(payload.qx, payload.qy, payload.qz, payload.qw);
    const invQ = qLen > 1e-5 ? 1 / qLen : 1;

    player.lastSeq = payload.seq;
    player.x = payload.x;
    player.y = payload.y;
    player.z = payload.z;
    player.qx = qLen > 1e-5 ? payload.qx * invQ : 0;
    player.qy = qLen > 1e-5 ? payload.qy * invQ : 0;
    player.qz = qLen > 1e-5 ? payload.qz * invQ : 0;
    player.qw = qLen > 1e-5 ? payload.qw * invQ : 1;
    player.vx = clamp(payload.vx, -MAX_VEL_MS, MAX_VEL_MS);
    player.vy = clamp(payload.vy, -MAX_VEL_MS, MAX_VEL_MS);
    player.vz = clamp(payload.vz, -MAX_VEL_MS, MAX_VEL_MS);
    player.steerAngle = clamp(payload.steerAngle, -1.0, 1.0);
    player.wheelSpin = payload.wheelSpin;
    player.speedKmh = clamp(payload.speedKmh, 0, MAX_SPEED_KMH);
    player.rpmNormalized = clamp(payload.rpmNormalized, 0, 1.2);
    player.braking = Boolean(payload.braking);
    player.reversing = Boolean(payload.reversing);
    player.headlights = Boolean(payload.headlights);
    player.nitroActive = Boolean(payload.nitroActive);
    player.indicator =
      payload.indicator === -1 || payload.indicator === 1 ? payload.indicator : 0;

    if (this.state.mode === 'drift') {
      player.driftScore = Math.max(0, payload.driftScore);
    }

    const track = getTrackById(this.state.trackId);
    const prevProgress =
      this.progressBySession.get(client.sessionId) ??
      createInitialRaceProgress(track, this.state.raceStartTimeMs);
    const prevPos = this.lastPosBySession.get(client.sessionId);
    const currPos: Point3D = { x: player.x, y: player.y, z: player.z };
    this.lastPosBySession.set(client.sessionId, currPos);

    if (player.finished) {
      return;
    }

    const evalRes = evaluateCheckpointCrossing(
      prevProgress,
      track,
      currPos,
      Date.now(),
      this.state.raceStartTimeMs,
      prevPos,
    );

    if (evalRes.passedCheckpoint) {
      this.progressBySession.set(client.sessionId, evalRes.state);
      player.lap = evalRes.state.lap;
      player.nextCheckpoint = evalRes.state.nextCheckpoint;
      player.bestLapMs = evalRes.state.bestLapMs;

      if (evalRes.justFinished) {
        player.finished = true;
        player.finishTimeMs = evalRes.state.finishTimeMs;

        if (!this.state.winnerSessionId) {
          this.state.winnerSessionId = client.sessionId;
        }

        const connected = this.getConnectedPlayers();
        if (connected.length > 0 && connected.every((p) => p.finished)) {
          this.finishRace();
        } else if (!this.finishGraceStarted) {
          this.finishGraceStarted = true;
          this.state.remainingTimeSec = this.finishGraceSec;
          this.startRaceInterval();
        }
      }
    }
  }

  private placePlayerAtSpawn(player: PlayerNetState, slotIndex: number): void {
    const track = getTrackById(this.state.trackId);
    const spawn = track.spawnSlots[slotIndex === 1 ? 1 : 0];
    const quat = yawToQuat(spawn.yaw);

    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.qx = quat.qx;
    player.qy = quat.qy;
    player.qz = quat.qz;
    player.qw = quat.qw;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.steerAngle = 0;
    player.wheelSpin = 0;
    player.speedKmh = 0;
    player.rpmNormalized = 0.12;
    player.braking = false;
    player.reversing = false;
    player.nitroActive = false;
    player.indicator = 0;
  }

  private resetPlayerRaceFields(player: PlayerNetState): void {
    player.lap = 0;
    player.nextCheckpoint = 0;
    player.finished = false;
    player.finishTimeMs = 0;
    player.bestLapMs = 0;
    player.driftScore = 0;
  }

  private getConnectedPlayers(): PlayerNetState[] {
    const list: PlayerNetState[] = [];
    this.state.players.forEach((player) => {
      if (player.connected) {
        list.push(player);
      }
    });
    return list;
  }

  private migrateHostToConnected(): void {
    const connected = this.getConnectedPlayers();
    if (connected.length > 0) {
      this.state.hostSessionId = connected[0].sessionId;
      this.syncRegistry();
      return;
    }
    const anyPlayer = Array.from(this.state.players.values())[0];
    this.state.hostSessionId = anyPlayer ? anyPlayer.sessionId : '';
    this.syncRegistry();
  }

  private syncRegistry(): void {
    const hostPlayer = this.state.players.get(this.state.hostSessionId);
    const hostName = hostPlayer?.playerName ?? 'Host';
    roomCodeRegistry.update(this.roomId, {
      phase: this.state.phase,
      playerCount: this.state.players.size,
      maxPlayers: this.maxClients,
      hostName,
    });
    void this.setMetadata({
      roomCode: this.state.roomCode,
      hostName,
      status: this.state.phase,
    });
  }

  private broadcastStatus(payload: PlayerStatusMessage): void {
    this.broadcast(SERVER_MESSAGES.PLAYER_STATUS, payload);
  }

  private sendError(client: Client, message: string): void {
    client.send(SERVER_MESSAGES.ERROR, { message });
  }

  private clearCountdownTimer(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private clearRaceTimer(): void {
    if (this.raceTimer) {
      clearInterval(this.raceTimer);
      this.raceTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearCountdownTimer();
    this.clearRaceTimer();
  }
}
