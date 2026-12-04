import type { BiomeId } from '../world/biomes.js';
import type { VehicleClassId } from '../vehicles/catalog.js';

export type GameModeId =
  | 'free_roam'
  | 'circuit'
  | 'sprint'
  | 'drift'
  | 'time_trial'
  | 'local_multiplayer'
  | 'online_multiplayer';

export type TrackModeId = 'circuit' | 'sprint' | 'drift' | 'time_trial';

export type ScreenId =
  | 'main_menu'
  | 'play_mode'
  | 'multiplayer_lobby'
  | 'garage'
  | 'car_select'
  | 'map_select'
  | 'settings'
  | 'loading'
  | 'pause'
  | 'countdown'
  | 'hud'
  | 'results';

export type MapRegionId = BiomeId;

export type TrackId =
  | 'apex_circuit'
  | 'kurogane_sprint'
  | 'coastal_sprint'
  | 'dockside_drift'
  | 'apex_time_trial';

export interface SpawnPoint {
  id?: string;
  label?: string;
  biome?: BiomeId;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Checkpoint {
  index: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  yaw: number;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  description: string;
  mode: TrackModeId;
  biome: BiomeId;
  totalLaps: number; // 3 for circuit/time_trial, 1 for sprint, 0 (timed 120s) for drift
  timeLimitSec?: number; // 120 for drift mode
  checkpoints: Checkpoint[];
  spawnSlots: [SpawnPoint, SpawnPoint];
  goldTimeMs?: number;
  silverTimeMs?: number;
  bronzeTimeMs?: number;
  goldDriftScore?: number;
  silverDriftScore?: number;
  bronzeDriftScore?: number;
}

export interface RaceResultEntry {
  slot: number;
  id: string;
  name: string;
  isAI?: boolean;
  vehicleClass: VehicleClassId;
  position: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  driftScore: number;
  lapsCompleted: number;
}
