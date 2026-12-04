import { create } from 'zustand';
import type {
  AeroKitStyle,
  PaintFinish,
  RacePhase,
  RimStyle,
  SpoilerStyle,
  TrackModeId,
  VehicleClassId,
  VehicleCustomization,
} from '@apex-horizon/shared';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export interface MultiplayerPlayerView {
  sessionId: string;
  playerName: string;
  slotIndex: number;
  connected: boolean;
  ready: boolean;
  vehicleClass: VehicleClassId;
  customization: VehicleCustomization;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  steerAngle: number;
  wheelSpin: number;
  speedKmh: number;
  rpmNormalized: number;
  braking: boolean;
  reversing: boolean;
  headlights: boolean;
  nitroActive: boolean;
  indicator: -1 | 0 | 1;
  lap: number;
  nextCheckpoint: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  driftScore: number;
  lastSeq: number;
}

export interface MultiplayerStoreState {
  connectionStatus: ConnectionStatus;
  roomCode: string;
  roomId: string;
  reconnectionToken: string;
  localSessionId: string;
  hostSessionId: string;
  phase: RacePhase;
  trackId: string;
  mode: TrackModeId;
  countdownSec: number;
  timeLimitSec: number;
  remainingTimeSec: number;
  raceStartTimeMs: number;
  winnerSessionId: string;
  players: Record<string, MultiplayerPlayerView>;
  statusMessage: string;
  errorMessage: string;
  latencyMs: number;

  setConnectionStatus: (status: ConnectionStatus) => void;
  setRoomSession: (info: {
    roomId: string;
    roomCode: string;
    reconnectionToken: string;
    localSessionId: string;
  }) => void;
  patchRoomState: (
    patch: Partial<
      Pick<
        MultiplayerStoreState,
        | 'roomCode'
        | 'hostSessionId'
        | 'phase'
        | 'trackId'
        | 'mode'
        | 'countdownSec'
        | 'timeLimitSec'
        | 'remainingTimeSec'
        | 'raceStartTimeMs'
        | 'winnerSessionId'
      >
    >,
  ) => void;
  upsertPlayer: (player: MultiplayerPlayerView) => void;
  removePlayer: (sessionId: string) => void;
  setStatusMessage: (message: string) => void;
  setErrorMessage: (message: string) => void;
  setLatencyMs: (latencyMs: number) => void;
  resetSession: (keepStatusOrError?: boolean) => void;
}

const INITIAL_STATE = {
  connectionStatus: 'disconnected' as ConnectionStatus,
  roomCode: '',
  roomId: '',
  reconnectionToken: '',
  localSessionId: '',
  hostSessionId: '',
  phase: 'lobby' as RacePhase,
  trackId: 'apex_circuit',
  mode: 'circuit' as TrackModeId,
  countdownSec: 3,
  timeLimitSec: 0,
  remainingTimeSec: 0,
  raceStartTimeMs: 0,
  winnerSessionId: '',
  players: {} as Record<string, MultiplayerPlayerView>,
  statusMessage: '',
  errorMessage: '',
  latencyMs: 0,
};

export function toPlayerView(raw: {
  sessionId: string;
  playerName: string;
  slotIndex: number;
  connected: boolean;
  ready: boolean;
  vehicleClass: VehicleClassId;
  bodyColor: string;
  paintFinish: PaintFinish;
  wheelColor: string;
  rimStyle: RimStyle;
  spoilerStyle: SpoilerStyle;
  aeroKitStyle: AeroKitStyle;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  steerAngle: number;
  wheelSpin: number;
  speedKmh: number;
  rpmNormalized: number;
  braking: boolean;
  reversing: boolean;
  headlights: boolean;
  nitroActive: boolean;
  indicator: -1 | 0 | 1;
  lap: number;
  nextCheckpoint: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  driftScore: number;
  lastSeq: number;
}): MultiplayerPlayerView {
  return {
    sessionId: raw.sessionId,
    playerName: raw.playerName,
    slotIndex: raw.slotIndex,
    connected: raw.connected,
    ready: raw.ready,
    vehicleClass: raw.vehicleClass,
    customization: {
      bodyColor: raw.bodyColor,
      paintFinish: raw.paintFinish,
      wheelColor: raw.wheelColor,
      rimStyle: raw.rimStyle,
      spoilerStyle: raw.spoilerStyle,
      aeroKitStyle: raw.aeroKitStyle,
    },
    x: raw.x,
    y: raw.y,
    z: raw.z,
    qx: raw.qx,
    qy: raw.qy,
    qz: raw.qz,
    qw: raw.qw,
    vx: raw.vx,
    vy: raw.vy,
    vz: raw.vz,
    steerAngle: raw.steerAngle,
    wheelSpin: raw.wheelSpin,
    speedKmh: raw.speedKmh,
    rpmNormalized: raw.rpmNormalized,
    braking: raw.braking,
    reversing: raw.reversing,
    headlights: raw.headlights,
    nitroActive: raw.nitroActive,
    indicator: raw.indicator,
    lap: raw.lap,
    nextCheckpoint: raw.nextCheckpoint,
    finished: raw.finished,
    finishTimeMs: raw.finishTimeMs,
    bestLapMs: raw.bestLapMs,
    driftScore: raw.driftScore,
    lastSeq: raw.lastSeq,
  };
}

export const useMultiplayerStore = create<MultiplayerStoreState>((set) => ({
  ...INITIAL_STATE,

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setRoomSession: (info) =>
    set({
      roomId: info.roomId,
      roomCode: info.roomCode,
      reconnectionToken: info.reconnectionToken,
      localSessionId: info.localSessionId,
    }),

  patchRoomState: (patch) => set((state) => ({ ...state, ...patch })),

  upsertPlayer: (player) =>
    set((state) => ({
      players: {
        ...state.players,
        [player.sessionId]: player,
      },
    })),

  removePlayer: (sessionId) =>
    set((state) => {
      if (!(sessionId in state.players)) return state;
      const next = { ...state.players };
      delete next[sessionId];
      return { players: next };
    }),

  setStatusMessage: (statusMessage) => set({ statusMessage }),

  setErrorMessage: (errorMessage) => set({ errorMessage }),

  setLatencyMs: (latencyMs) => set({ latencyMs }),

  resetSession: (keepStatusOrError = false) =>
    set((state) => ({
      ...INITIAL_STATE,
      statusMessage: keepStatusOrError ? state.statusMessage : '',
      errorMessage: keepStatusOrError ? state.errorMessage : '',
    })),
}));
