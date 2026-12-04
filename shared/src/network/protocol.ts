import { schema, t, type SchemaType } from '@colyseus/schema';
import type {
  AeroKitStyle,
  PaintFinish,
  RimStyle,
  SpoilerStyle,
  VehicleClassId,
  VehicleCustomization,
} from '../vehicles/catalog.js';
import type { TrackModeId } from '../race/types.js';

export const ROOM_NAME = 'race';
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const MAX_ROOM_PLAYERS = 2;
export const FINISH_GRACE_SEC = 20;
export const RECONNECT_GRACE_SEC = 30;

export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export const PlayerNetState = schema(
  {
    sessionId: t.string().default(''),
    playerName: t.string().default('Driver'),
    slotIndex: t.uint8().default(0),
    connected: t.boolean().default(true),
    ready: t.boolean().default(false),

    vehicleClass: t.string<VehicleClassId>().default('sports'),
    bodyColor: t.string().default('#e11d48'),
    paintFinish: t.string<PaintFinish>().default('metallic'),
    wheelColor: t.string().default('#1f2937'),
    rimStyle: t.string<RimStyle>().default('sport5'),
    spoilerStyle: t.string<SpoilerStyle>().default('lip'),
    aeroKitStyle: t.string<AeroKitStyle>().default('street'),

    x: t.float32().default(0),
    y: t.float32().default(2.6),
    z: t.float32().default(0),
    qx: t.float32().default(0),
    qy: t.float32().default(0),
    qz: t.float32().default(0),
    qw: t.float32().default(1),
    vx: t.float32().default(0),
    vy: t.float32().default(0),
    vz: t.float32().default(0),

    steerAngle: t.float32().default(0),
    wheelSpin: t.float32().default(0),
    speedKmh: t.float32().default(0),
    rpmNormalized: t.float32().default(0.12),

    braking: t.boolean().default(false),
    reversing: t.boolean().default(false),
    headlights: t.boolean().default(false),
    nitroActive: t.boolean().default(false),
    indicator: t.int8<-1 | 0 | 1>().default(0),

    lap: t.uint16().default(0),
    nextCheckpoint: t.uint16().default(0),
    finished: t.boolean().default(false),
    finishTimeMs: t.float64().default(0),
    bestLapMs: t.float64().default(0),
    driftScore: t.float64().default(0),
    lastSeq: t.uint32().default(0),
  },
  'PlayerNetState',
);

export type PlayerNetState = SchemaType<typeof PlayerNetState>;

export const RaceState = schema(
  {
    roomCode: t.string().default(''),
    hostSessionId: t.string().default(''),
    mode: t.string<TrackModeId>().default('circuit'),
    phase: t.string<RacePhase>().default('lobby'),
    trackId: t.string().default('apex_circuit'),
    countdownSec: t.uint8().default(3),
    timeLimitSec: t.uint16().default(0),
    remainingTimeSec: t.float32().default(0),
    raceStartTimeMs: t.float64().default(0),
    winnerSessionId: t.string().default(''),
    players: t.map(PlayerNetState),
  },
  'RaceState',
);

export type RaceState = SchemaType<typeof RaceState>;

export interface ClientPosePayload {
  seq: number;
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
  driftScore: number;
}

export interface ReadyMessage {
  ready: boolean;
}

export interface SelectLoadoutMessage {
  vehicleClass: VehicleClassId;
  customization: VehicleCustomization;
  playerName?: string;
}

export interface SelectTrackMessage {
  trackId: string;
  mode: TrackModeId;
}

export interface PlayerStatusMessage {
  sessionId: string;
  playerName: string;
  status: 'joined' | 'disconnected' | 'reconnected' | 'left';
  message: string;
}

export const CLIENT_MESSAGES = {
  READY: 'ready',
  SELECT_LOADOUT: 'select_loadout',
  SELECT_TRACK: 'select_track',
  START_RACE: 'start_race',
  POSE: 'pose',
  REMATCH: 'rematch',
} as const;

export const SERVER_MESSAGES = {
  PLAYER_STATUS: 'player_status',
  ERROR: 'room_error',
} as const;

export interface RoomLookupSuccess {
  roomId: string;
  roomCode: string;
  phase: RacePhase;
  playerCount: number;
  maxPlayers: number;
}

export interface RoomLookupError {
  error: 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'RACE_IN_PROGRESS';
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRoomCode(existingCodes?: Set<string>): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[idx];
    }
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error('Failed to generate unique room code');
}
