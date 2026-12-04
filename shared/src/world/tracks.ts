import type {
  Checkpoint,
  MapRegionId,
  SpawnPoint,
  TrackDefinition,
  TrackId,
} from '../race/types.js';
import { getTerrainHeight } from './terrain.js';

function yawBetween(x1: number, z1: number, x2: number, z2: number): number {
  return Math.atan2(-(x2 - x1), -(z2 - z1));
}

function buildCheckpoints(
  coords: Array<{ x: number; z: number; y?: number; radius?: number }>,
  closed: boolean,
): Checkpoint[] {
  return coords.map((pt, index) => {
    const nextIdx = closed
      ? (index + 1) % coords.length
      : Math.min(index + 1, coords.length - 1);
    const prevIdx = closed
      ? (index - 1 + coords.length) % coords.length
      : Math.max(index - 1, 0);
    const target = nextIdx !== index ? coords[nextIdx] : coords[index];
    const origin = nextIdx !== index ? pt : coords[prevIdx];
    const yaw = yawBetween(origin.x, origin.z, target.x, target.z);
    const y = pt.y ?? getTerrainHeight(pt.x, pt.z);
    return {
      index,
      x: pt.x,
      y,
      z: pt.z,
      radius: pt.radius ?? 16,
      yaw,
    };
  });
}

const APEX_CIRCUIT_CHECKPOINTS = buildCheckpoints(
  [
    { x: 560, y: 2.0, z: 120, radius: 18 },
    { x: 560, y: 2.0, z: -180, radius: 18 },
    { x: 690, y: 2.0, z: -350, radius: 18 },
    { x: 1050, y: 2.0, z: -345, radius: 18 },
    { x: 1150, y: 2.0, z: -160, radius: 18 },
    { x: 1020, y: 2.0, z: 0, radius: 18 },
    { x: 1155, y: 2.0, z: 220, radius: 18 },
    { x: 920, y: 2.0, z: 345, radius: 18 },
    { x: 660, y: 2.0, z: 345, radius: 18 },
  ],
  true,
);

const KUROGANE_SPRINT_CHECKPOINTS = buildCheckpoints(
  [
    { x: 0, y: 2.0, z: -340, radius: 18 },
    { x: 0, y: 2.3, z: -500, radius: 18 },
    { x: 140, y: 12.0, z: -605, radius: 18 },
    { x: 280, y: 26.0, z: -790, radius: 20 },
    { x: -120, y: 53.0, z: -855, radius: 18 },
    { x: -520, y: 79.0, z: -865, radius: 18 },
    { x: -765, y: 97.0, z: -990, radius: 20 },
    { x: -520, y: 113.0, z: -1095, radius: 18 },
    { x: -205, y: 134.0, z: -1195, radius: 20 },
    { x: -420, y: 142.0, z: -1300, radius: 22 },
  ],
  false,
);

const COASTAL_SPRINT_CHECKPOINTS = buildCheckpoints(
  [
    { x: -1120, y: 2.2, z: 975, radius: 18 },
    { x: -680, y: 2.2, z: 975, radius: 18 },
    { x: -240, y: 2.2, z: 975, radius: 18 },
    { x: 200, y: 2.2, z: 975, radius: 18 },
    { x: 640, y: 2.2, z: 975, radius: 18 },
    { x: 1120, y: 2.2, z: 975, radius: 20 },
  ],
  false,
);

const DOCKSIDE_DRIFT_CHECKPOINTS = buildCheckpoints(
  [
    { x: -680, y: 2.0, z: 602, radius: 22 },
    { x: -738, y: 2.0, z: 660, radius: 22 },
    { x: -820, y: 2.0, z: 565, radius: 20 },
    { x: -1020, y: 2.0, z: 640, radius: 20 },
    { x: -850, y: 2.0, z: 730, radius: 20 },
    { x: -1020, y: 2.0, z: 860, radius: 20 },
    { x: -740, y: 2.0, z: 845, radius: 20 },
    { x: -622, y: 2.0, z: 660, radius: 22 },
  ],
  true,
);

export const RACE_TRACKS: Record<TrackId, TrackDefinition> = {
  apex_circuit: {
    id: 'apex_circuit',
    name: 'Apex International Circuit',
    description: '3-lap championship duel across fast sweepers, technical esses, and heavy braking hairpins.',
    mode: 'circuit',
    biome: 'circuit',
    totalLaps: 3,
    checkpoints: APEX_CIRCUIT_CHECKPOINTS,
    spawnSlots: [
      { id: 'slot_1', label: 'Pole Slot 1', biome: 'circuit', x: 556.5, y: 2.6, z: 215, yaw: 0 },
      { id: 'slot_2', label: 'Grid Slot 2', biome: 'circuit', x: 563.5, y: 2.6, z: 223, yaw: 0 },
    ],
    goldTimeMs: 125_000,
    silverTimeMs: 148_000,
    bronzeTimeMs: 175_000,
  },
  kurogane_sprint: {
    id: 'kurogane_sprint',
    name: 'Kurogane Pass Hillclimb',
    description: 'Point-to-point mountain sprint from the North Tunnel exit up to the 142m alpine summit.',
    mode: 'sprint',
    biome: 'mountain',
    totalLaps: 1,
    checkpoints: KUROGANE_SPRINT_CHECKPOINTS,
    spawnSlots: [
      { id: 'slot_1', label: 'Tunnel Launch 1', biome: 'city', x: -3.2, y: 2.6, z: -275, yaw: 0 },
      { id: 'slot_2', label: 'Tunnel Launch 2', biome: 'city', x: 3.2, y: 2.6, z: -282, yaw: 0 },
    ],
    goldTimeMs: 78_000,
    silverTimeMs: 95_000,
    bronzeTimeMs: 118_000,
  },
  coastal_sprint: {
    id: 'coastal_sprint',
    name: 'Azure Coastline Sprint',
    description: 'Full-throttle 2.2 km oceanfront drag & high-speed run along the Azure Coast Corniche.',
    mode: 'sprint',
    biome: 'coastal',
    totalLaps: 1,
    checkpoints: COASTAL_SPRINT_CHECKPOINTS,
    spawnSlots: [
      {
        id: 'slot_1',
        label: 'West Coast 1',
        biome: 'coastal',
        x: -1200,
        y: 2.8,
        z: 972,
        yaw: -Math.PI / 2,
      },
      {
        id: 'slot_2',
        label: 'West Coast 2',
        biome: 'coastal',
        x: -1208,
        y: 2.8,
        z: 978,
        yaw: -Math.PI / 2,
      },
    ],
    goldTimeMs: 42_000,
    silverTimeMs: 52_000,
    bronzeTimeMs: 65_000,
  },
  dockside_drift: {
    id: 'dockside_drift',
    name: 'Dockside Drift Park',
    description: '120-second tandem drift showdown across the 140m skidpad and linked hairpin clipping zones.',
    mode: 'drift',
    biome: 'drift_zone',
    totalLaps: 0,
    timeLimitSec: 120,
    checkpoints: DOCKSIDE_DRIFT_CHECKPOINTS,
    spawnSlots: [
      {
        id: 'slot_1',
        label: 'Skidpad Entry 1',
        biome: 'drift_zone',
        x: -630,
        y: 2.6,
        z: 615,
        yaw: Math.PI / 4,
      },
      {
        id: 'slot_2',
        label: 'Skidpad Entry 2',
        biome: 'drift_zone',
        x: -622,
        y: 2.6,
        z: 625,
        yaw: Math.PI / 4,
      },
    ],
    goldDriftScore: 28_000,
    silverDriftScore: 16_000,
    bronzeDriftScore: 8_000,
  },
  apex_time_trial: {
    id: 'apex_time_trial',
    name: 'Apex Circuit Time Attack',
    description: 'Solo 3-lap hotlap challenge chasing gold sector times on clean asphalt.',
    mode: 'time_trial',
    biome: 'circuit',
    totalLaps: 3,
    checkpoints: APEX_CIRCUIT_CHECKPOINTS,
    spawnSlots: [
      { id: 'slot_1', label: 'Flying Start', biome: 'circuit', x: 560, y: 2.6, z: 215, yaw: 0 },
      { id: 'slot_2', label: 'Alt Slot', biome: 'circuit', x: 560, y: 2.6, z: 225, yaw: 0 },
    ],
    goldTimeMs: 120_000,
    silverTimeMs: 142_000,
    bronzeTimeMs: 168_000,
  },
};

export const TRACK_LIST: TrackDefinition[] = Object.values(RACE_TRACKS);

export const MULTIPLAYER_TRACK_IDS: TrackId[] = [
  'apex_circuit',
  'kurogane_sprint',
  'coastal_sprint',
  'dockside_drift',
];

export const MAP_SPAWN_POINTS: Record<MapRegionId, SpawnPoint> = {
  city: {
    id: 'city',
    label: 'Metro Core Avenue',
    biome: 'city',
    x: 0,
    y: 2.6,
    z: 140,
    yaw: 0,
  },
  showroom: {
    id: 'showroom',
    label: 'Apex Showroom Plaza',
    biome: 'showroom',
    x: 300,
    y: 2.6,
    z: 300,
    yaw: Math.PI / 4,
  },
  highway: {
    id: 'highway',
    label: 'Horizon Perimeter Expressway',
    biome: 'highway',
    x: 0,
    y: 2.6,
    z: 740,
    yaw: -Math.PI / 2,
  },
  circuit: {
    id: 'circuit',
    label: 'Apex International Circuit',
    biome: 'circuit',
    x: 560,
    y: 2.6,
    z: 215,
    yaw: 0,
  },
  drift_zone: {
    id: 'drift_zone',
    label: 'Dockside Drift Park',
    biome: 'drift_zone',
    x: -630,
    y: 2.6,
    z: 615,
    yaw: Math.PI / 4,
  },
  coastal: {
    id: 'coastal',
    label: 'Azure Coastline Corniche',
    biome: 'coastal',
    x: 0,
    y: 2.8,
    z: 975,
    yaw: -Math.PI / 2,
  },
  mountain: {
    id: 'mountain',
    label: 'Kurogane Mountain Pass',
    biome: 'mountain',
    x: 0,
    y: 3.1,
    z: -515,
    yaw: -0.7,
  },
  countryside: {
    id: 'countryside',
    label: 'Solis Valley Rural Road',
    biome: 'countryside',
    x: -920,
    y: 6.6,
    z: 0,
    yaw: 0.6,
  },
};

export function getTrackById(id: string): TrackDefinition {
  return RACE_TRACKS[id as TrackId] ?? RACE_TRACKS.apex_circuit;
}
