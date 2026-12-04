export const WORLD_MIN = -1500;
export const WORLD_MAX = 1500;
export const WORLD_SIZE = WORLD_MAX - WORLD_MIN; // 3000m
export const CHUNK_SIZE = 250;
export const CHUNK_MIN = Math.floor(WORLD_MIN / CHUNK_SIZE); // -6
export const CHUNK_MAX = Math.floor((WORLD_MAX - 1) / CHUNK_SIZE); // 5

export type BiomeId =
  | 'city'
  | 'showroom'
  | 'highway'
  | 'circuit'
  | 'drift_zone'
  | 'coastal'
  | 'mountain'
  | 'countryside';

export interface BiomeBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  subtitle: string;
  description: string;
  bounds: BiomeBounds;
  center: [number, number];
  accentColor: string;
  offroadFriction: number;
}

export const BIOME_DEFINITIONS: Record<BiomeId, BiomeDefinition> = {
  city: {
    id: 'city',
    name: 'Metro Core',
    subtitle: 'Modern Downtown Grid',
    description: 'High-rise avenues, 4-way intersections, elevated overpass bridge, and north mountain tunnel.',
    bounds: { minX: -320, maxX: 240, minZ: -320, maxZ: 240 },
    center: [0, 0],
    accentColor: '#38bdf8',
    offroadFriction: 0.92,
  },
  showroom: {
    id: 'showroom',
    name: 'Apex Showroom Plaza',
    subtitle: 'Garage & Pavilion',
    description: 'Glass-roofed exhibition pavilion, illuminated car pads, parking stalls, and tuning bays.',
    bounds: { minX: 180, maxX: 420, minZ: 180, maxZ: 420 },
    center: [300, 300],
    accentColor: '#f43f5e',
    offroadFriction: 0.95,
  },
  highway: {
    id: 'highway',
    name: 'Horizon Expressway',
    subtitle: '4-Lane Divided Ring',
    description: 'High-speed divided perimeter ring expressway with Jersey barriers and radial interchanges.',
    bounds: { minX: -800, maxX: 800, minZ: -800, maxZ: 800 },
    center: [0, 740],
    accentColor: '#fb923c',
    offroadFriction: 0.85,
  },
  circuit: {
    id: 'circuit',
    name: 'Apex International Circuit',
    subtitle: '2.35 km FIA-Grade Track',
    description: 'Technical asphalt circuit with red/white apex curbs, pit lane, grandstands, and gantry.',
    bounds: { minX: 480, maxX: 1220, minZ: -420, maxZ: 420 },
    center: [850, 0],
    accentColor: '#ef4444',
    offroadFriction: 0.82,
  },
  drift_zone: {
    id: 'drift_zone',
    name: 'Dockside Drift Park',
    subtitle: 'Skidpad & Hairpins',
    description: '140m circular skidpad and 4 linked switchback hairpins with painted clipping zones.',
    bounds: { minX: -1120, maxX: -460, minZ: 460, maxZ: 950 },
    center: [-790, 700],
    accentColor: '#a855f7',
    offroadFriction: 0.88,
  },
  coastal: {
    id: 'coastal',
    name: 'Azure Coastline',
    subtitle: 'Beach & Ocean Corniche',
    description: 'Sun-washed sandy beaches, ocean water vista, beachfront pullouts, and palm-lined tarmac.',
    bounds: { minX: -1450, maxX: 1450, minZ: 950, maxZ: 1480 },
    center: [0, 980],
    accentColor: '#06b6d4',
    offroadFriction: 0.68,
  },
  mountain: {
    id: 'mountain',
    name: 'Kurogane Pass',
    subtitle: 'Alpine Switchbacks (142m)',
    description: 'Steep mountain climb rising to 142m through banked hairpins, rock cliffs, and guardrails.',
    bounds: { minX: -1200, maxX: 400, minZ: -1420, maxZ: -480 },
    center: [-300, -960],
    accentColor: '#f59e0b',
    offroadFriction: 0.74,
  },
  countryside: {
    id: 'countryside',
    name: 'Solis Valley',
    subtitle: 'Forests & Rural Hills',
    description: 'Rolling green hills, pine and oak woodlands, farm barns, and sweeping two-lane backroads.',
    bounds: { minX: -1350, maxX: -480, minZ: -450, maxZ: 450 },
    center: [-920, 0],
    accentColor: '#10b981',
    offroadFriction: 0.76,
  },
};

export const BIOME_IDS: BiomeId[] = [
  'city',
  'showroom',
  'highway',
  'circuit',
  'drift_zone',
  'coastal',
  'mountain',
  'countryside',
];

function inBounds(x: number, z: number, b: BiomeBounds): boolean {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/**
 * Smooth radius function for the Perimeter Ring Expressway (~740m on West/South,
 * tucked cleanly west of Apex Circuit on East at ~445m, and along Mountain base on North at ~515m).
 */
export function getRingExpresswayRadius(angle: number): number {
  const eastPull = Math.exp(-Math.pow(angle / 0.55, 2)) * 295;
  const northAngleDiff = Math.atan2(Math.sin(angle + Math.PI / 2), Math.cos(angle + Math.PI / 2));
  const northPull = Math.exp(-Math.pow(northAngleDiff / 0.65, 2)) * 225;
  return 740 - eastPull - northPull;
}

/**
 * Signed distance from the Perimeter Ring Expressway centerline.
 */
export function distanceToRingExpressway(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  const targetRadius = getRingExpresswayRadius(angle);
  const r = Math.hypot(x, z);
  return Math.abs(r - targetRadius);
}

/**
 * Deterministic biome lookup for any world coordinate (x, z) in [-1500, +1500]^2.
 */
export function getBiomeAt(x: number, z: number): BiomeId {
  // Coastal strip along the southern edge
  if (z >= 950) {
    return 'coastal';
  }

  // Showroom Plaza takes priority over overlapping corner of city
  if (inBounds(x, z, BIOME_DEFINITIONS.showroom.bounds)) {
    return 'showroom';
  }

  // City grid
  if (inBounds(x, z, BIOME_DEFINITIONS.city.bounds)) {
    return 'city';
  }

  // Apex International Circuit
  if (inBounds(x, z, BIOME_DEFINITIONS.circuit.bounds)) {
    return 'circuit';
  }

  // Dockside Drift Park
  if (inBounds(x, z, BIOME_DEFINITIONS.drift_zone.bounds)) {
    return 'drift_zone';
  }

  // Highway ring corridor (outside core zones)
  if (distanceToRingExpressway(x, z) <= 38) {
    return 'highway';
  }

  // Mountain region in the north-west / north-center
  if (inBounds(x, z, BIOME_DEFINITIONS.mountain.bounds)) {
    return 'mountain';
  }

  // Default surrounding countryside & forests
  return 'countryside';
}

export function getChunkCoords(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.floor(x / CHUNK_SIZE),
    cz: Math.floor(z / CHUNK_SIZE),
  };
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}
