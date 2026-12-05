import { create } from 'zustand';
import type {
  GameModeId,
  MapRegionId,
  ScreenId,
  SurfaceType,
  TrackId,
} from '@apex-horizon/shared';
import { MAP_SPAWN_POINTS } from '@apex-horizon/shared';

export type CameraMode =
  | 'chase_near'
  | 'chase_far'
  | 'hood'
  | 'bumper'
  | 'cockpit'
  | 'cinematic';

export interface PlayerTelemetry {
  speedKmh: number;
  rpm: number;
  rpmNormalized: number;
  gear: number; // -1 = R, 0 = N, 1..6 = forward gears
  nitroNormalized: number;
  nitroActive: boolean;
  slipAngleDeg: number;
  isDrifting: boolean;
  pendingDriftScore: number;
  driftMultiplier: number;
  totalDriftScore: number;
  headlightsOn: boolean;
  braking: boolean;
  reversing: boolean;
  indicator: -1 | 0 | 1;
  cameraMode: CameraMode;
  surfaceType: SurfaceType;
  gamepadConnected: boolean;
  position: [number, number, number];
  yaw: number;
  groundedWheels: number;
}

export interface TeleportRequest {
  seq: number;
  slot: 0 | 1;
  position: [number, number, number];
  yaw: number;
}

export interface FocusPositions {
  p1: [number, number, number];
  p2: [number, number, number] | null;
}

export function createDefaultTelemetry(
  position: [number, number, number] = [0, 2.6, 140],
): PlayerTelemetry {
  return {
    speedKmh: 0,
    rpm: 900,
    rpmNormalized: 0.1,
    gear: 1,
    nitroNormalized: 1,
    nitroActive: false,
    slipAngleDeg: 0,
    isDrifting: false,
    pendingDriftScore: 0,
    driftMultiplier: 1,
    totalDriftScore: 0,
    headlightsOn: false,
    braking: false,
    reversing: false,
    indicator: 0,
    cameraMode: 'chase_near',
    surfaceType: 'asphalt',
    gamepadConnected: false,
    position,
    yaw: 0,
    groundedWheels: 4,
  };
}

const DEFAULT_SPAWN = MAP_SPAWN_POINTS.city;

export const focusPositionsRef: FocusPositions = {
  p1: [DEFAULT_SPAWN.x, DEFAULT_SPAWN.y, DEFAULT_SPAWN.z],
  p2: null,
};

let teleportSeqCounter = 1;

export interface GameState {
  screen: ScreenId;
  mode: GameModeId;
  selectedTrackId: TrackId;
  selectedSpawnId: MapRegionId;
  isPaused: boolean;
  countdownValue: number;
  headlightsOn: boolean;
  webGPUActive: boolean;
  p1Telemetry: PlayerTelemetry;
  p2Telemetry: PlayerTelemetry;
  teleportRequest: TeleportRequest | null;
  /** Non-reactive mutable focus positions read by ChunkManager inside useFrame. */
  focusPositions: FocusPositions;

  setScreen: (screen: ScreenId) => void;
  setMode: (mode: GameModeId) => void;
  setSelectedTrackId: (trackId: TrackId) => void;
  setSelectedSpawnId: (spawnId: MapRegionId) => void;
  setPaused: (paused: boolean) => void;
  setCountdownValue: (value: number) => void;
  toggleHeadlights: () => void;
  setHeadlightsOn: (on: boolean) => void;
  setWebGPUActive: (active: boolean) => void;
  requestTeleport: (
    slot: 0 | 1,
    position: [number, number, number],
    yaw?: number,
  ) => void;
  clearTeleportRequest: (seq: number) => void;
  setPlayerTelemetry: (slot: 0 | 1, telemetry: Partial<PlayerTelemetry>) => void;
  setFocusPosition: (slot: 0 | 1, position: [number, number, number] | null) => void;
  resetSessionState: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  screen: 'main_menu',
  mode: 'free_roam',
  selectedTrackId: 'apex_circuit',
  selectedSpawnId: 'city',
  isPaused: false,
  countdownValue: 3,
  headlightsOn: false,
  webGPUActive: false,
  p1Telemetry: createDefaultTelemetry(),
  p2Telemetry: createDefaultTelemetry([4, 2.6, 144]),
  teleportRequest: null,
  focusPositions: focusPositionsRef,

  setScreen: (screen) => set({ screen }),
  setMode: (mode) =>
    set((state) => {
      if (mode !== 'local_multiplayer') {
        focusPositionsRef.p2 = null;
      } else if (!focusPositionsRef.p2) {
        focusPositionsRef.p2 = [...focusPositionsRef.p1];
      }
      return { mode, isPaused: false, p2Telemetry: state.p2Telemetry };
    }),
  setSelectedTrackId: (selectedTrackId) => set({ selectedTrackId }),
  setSelectedSpawnId: (selectedSpawnId) => set({ selectedSpawnId }),
  setPaused: (isPaused) => set({ isPaused }),
  setCountdownValue: (countdownValue) => set({ countdownValue }),
  toggleHeadlights: () => set((state) => ({ headlightsOn: !state.headlightsOn })),
  setHeadlightsOn: (headlightsOn) => set({ headlightsOn }),
  setWebGPUActive: (webGPUActive) => set({ webGPUActive }),

  requestTeleport: (slot, position, yaw = 0) => {
    const seq = teleportSeqCounter++;
    if (slot === 0) {
      focusPositionsRef.p1 = [...position];
    } else {
      focusPositionsRef.p2 = [...position];
    }
    set({
      teleportRequest: {
        seq,
        slot,
        position: [...position],
        yaw,
      },
    });
  },

  clearTeleportRequest: (seq) =>
    set((state) =>
      state.teleportRequest && state.teleportRequest.seq === seq
        ? { teleportRequest: null }
        : state,
    ),

  setPlayerTelemetry: (slot, partial) =>
    set((state) =>
      slot === 0
        ? { p1Telemetry: { ...state.p1Telemetry, ...partial } }
        : { p2Telemetry: { ...state.p2Telemetry, ...partial } },
    ),

  setFocusPosition: (slot, position) => {
    if (slot === 0) {
      if (position) {
        focusPositionsRef.p1[0] = position[0];
        focusPositionsRef.p1[1] = position[1];
        focusPositionsRef.p1[2] = position[2];
      }
    } else {
      if (position === null) {
        focusPositionsRef.p2 = null;
      } else if (focusPositionsRef.p2) {
        focusPositionsRef.p2[0] = position[0];
        focusPositionsRef.p2[1] = position[1];
        focusPositionsRef.p2[2] = position[2];
      } else {
        focusPositionsRef.p2 = [position[0], position[1], position[2]];
      }
    }
  },

  resetSessionState: () =>
    set({
      isPaused: false,
      countdownValue: 3,
      p1Telemetry: createDefaultTelemetry(),
      p2Telemetry: createDefaultTelemetry([4, 2.6, 144]),
      teleportRequest: null,
    }),
}));
