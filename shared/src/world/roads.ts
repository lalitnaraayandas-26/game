import {
  BIOME_DEFINITIONS,
  BiomeId,
  getBiomeAt,
  getRingExpresswayRadius,
} from './biomes.js';

export type RoadKind =
  | 'avenue'
  | 'street'
  | 'bridge'
  | 'tunnel'
  | 'highway'
  | 'circuit'
  | 'drift'
  | 'coastal'
  | 'mountain'
  | 'rural'
  | 'plaza';

export interface RoadPoint {
  x: number;
  y: number;
  z: number;
}

export interface RoadBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoadSegment {
  id: string;
  biome: BiomeId;
  kind: RoadKind;
  width: number;
  closed: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  frictionMultiplier: number;
  points: RoadPoint[];
  bounds: RoadBounds;
}

export type SurfaceType = 'asphalt' | 'wet' | 'gravel' | 'dirt';

export interface RoadDeckSample {
  onRoad: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  surfaceY: number;
  roadWidth: number;
  frictionMultiplier: number;
  roadId: string;
  roadKind: RoadKind | null;
  surfaceType: SurfaceType;
  distanceToCenter: number;
}

export interface SurfaceProperties {
  surfaceType: SurfaceType;
  frictionMultiplier: number;
  rollingResistanceN: number;
}

export const TUNNEL_BOUNDS = {
  minX: -12,
  maxX: 12,
  minZ: -480,
  maxZ: -320,
  floorY: 2.0,
  ceilingY: 8.5,
} as const;

export const BRIDGE_BOUNDS = {
  minX: -220,
  maxX: 220,
  z: 0,
  halfWidth: 8,
  deckY: 9.5,
} as const;

function computeBounds(points: RoadPoint[], pad: number): RoadBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
  };
}

function makeRoad(
  id: string,
  biome: BiomeId,
  kind: RoadKind,
  width: number,
  points: RoadPoint[],
  options: { closed?: boolean; isBridge?: boolean; isTunnel?: boolean; frictionMultiplier?: number } = {},
): RoadSegment {
  return {
    id,
    biome,
    kind,
    width,
    closed: options.closed ?? false,
    isBridge: options.isBridge ?? false,
    isTunnel: options.isTunnel ?? false,
    frictionMultiplier: options.frictionMultiplier ?? 1.0,
    points,
    bounds: computeBounds(points, width * 0.5 + 24),
  };
}

/**
 * Generates smooth Chaikin corner-rounded polyline points while preserving exact endpoints for open roads.
 */
function smoothPolyline(points: RoadPoint[], iterations: number, closed: boolean): RoadPoint[] {
  let current = points;
  for (let iter = 0; iter < iterations; iter++) {
    const next: RoadPoint[] = [];
    const n = current.length;
    if (n < 3) break;
    if (!closed) {
      next.push(current[0]);
    }
    const limit = closed ? n : n - 1;
    for (let i = 0; i < limit; i++) {
      const a = current[i];
      const b = current[(i + 1) % n];
      if (!closed && i === 0) {
        next.push({
          x: a.x * 0.25 + b.x * 0.75,
          y: a.y * 0.25 + b.y * 0.75,
          z: a.z * 0.25 + b.z * 0.75,
        });
      } else if (!closed && i === n - 2) {
        next.push({
          x: a.x * 0.75 + b.x * 0.25,
          y: a.y * 0.75 + b.y * 0.25,
          z: a.z * 0.75 + b.z * 0.25,
        });
      } else {
        next.push({
          x: a.x * 0.75 + b.x * 0.25,
          y: a.y * 0.75 + b.y * 0.25,
          z: a.z * 0.75 + b.z * 0.25,
        });
        next.push({
          x: a.x * 0.25 + b.x * 0.75,
          y: a.y * 0.25 + b.y * 0.75,
          z: a.z * 0.25 + b.z * 0.75,
        });
      }
    }
    if (!closed) {
      next.push(current[n - 1]);
    }
    current = next;
  }
  return current;
}

function buildRingHighwayPoints(): RoadPoint[] {
  const count = 64;
  const pts: RoadPoint[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const r = getRingExpresswayRadius(angle);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    // Slight rise to 2.5m near North mountain interchange (x=0, z=-515)
    const northFactor = Math.exp(-Math.pow(x / 180, 2)) * (z < -400 ? 1 : 0);
    const y = 2.0 + northFactor * 0.5;
    pts.push({ x, y, z });
  }
  return pts;
}

function buildSkidpadPoints(): RoadPoint[] {
  const cx = -680;
  const cz = 660;
  const radius = 58;
  const count = 32;
  const pts: RoadPoint[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(a) * radius,
      y: 2.0,
      z: cz + Math.sin(a) * radius,
    });
  }
  return pts;
}

const CIRCUIT_CONTROL_POINTS: RoadPoint[] = [
  { x: 560, y: 2.0, z: 220 },
  { x: 560, y: 2.0, z: 0 },
  { x: 560, y: 2.0, z: -230 },
  { x: 590, y: 2.0, z: -325 },
  { x: 690, y: 2.0, z: -350 },
  { x: 920, y: 2.0, z: -350 },
  { x: 1110, y: 2.0, z: -340 },
  { x: 1170, y: 2.0, z: -250 },
  { x: 1140, y: 2.0, z: -135 },
  { x: 1020, y: 2.0, z: -55 },
  { x: 1020, y: 2.0, z: 55 },
  { x: 1150, y: 2.0, z: 145 },
  { x: 1165, y: 2.0, z: 270 },
  { x: 1075, y: 2.0, z: 345 },
  { x: 860, y: 2.0, z: 345 },
  { x: 650, y: 2.0, z: 345 },
  { x: 575, y: 2.0, z: 300 },
];

const MOUNTAIN_CONTROL_POINTS: RoadPoint[] = [
  { x: 0, y: 2.5, z: -515 },
  { x: 140, y: 12.0, z: -605 },
  { x: 260, y: 21.0, z: -695 },
  { x: 300, y: 26.0, z: -790 },
  { x: 210, y: 31.0, z: -850 },
  { x: -120, y: 53.0, z: -855 },
  { x: -520, y: 79.0, z: -865 },
  { x: -740, y: 91.0, z: -915 },
  { x: -780, y: 97.0, z: -1010 },
  { x: -620, y: 107.0, z: -1085 },
  { x: -260, y: 129.0, z: -1115 },
  { x: -180, y: 136.0, z: -1220 },
  { x: -420, y: 142.0, z: -1300 },
];

const DRIFT_HAIRPINS_POINTS: RoadPoint[] = [
  { x: -680, y: 2.0, z: 660 },
  { x: -810, y: 2.0, z: 560 },
  { x: -960, y: 2.0, z: 560 },
  { x: -1035, y: 2.0, z: 640 },
  { x: -950, y: 2.0, z: 710 },
  { x: -835, y: 2.0, z: 730 },
  { x: -955, y: 2.0, z: 810 },
  { x: -1035, y: 2.0, z: 865 },
  { x: -880, y: 2.0, z: 895 },
  { x: -735, y: 2.0, z: 845 },
  { x: -680, y: 2.0, z: 720 },
];

const COUNTRYSIDE_WEST_POINTS: RoadPoint[] = [
  { x: -740, y: 2.0, z: 0 },
  { x: -920, y: 6.0, z: 0 },
  { x: -1140, y: 12.0, z: -160 },
  { x: -1180, y: 16.0, z: -340 },
  { x: -920, y: 14.0, z: -380 },
  { x: -670, y: 7.0, z: -320 },
  { x: -690, y: 3.0, z: 0 },
  { x: -720, y: 7.0, z: 260 },
  { x: -1020, y: 14.0, z: 340 },
  { x: -1200, y: 16.0, z: 180 },
  { x: -1060, y: 10.0, z: 20 },
  { x: -920, y: 6.0, z: 0 },
];

const COUNTRYSIDE_NE_POINTS: RoadPoint[] = [
  { x: 880, y: 2.0, z: -350 },
  { x: 880, y: 7.0, z: -560 },
  { x: 1120, y: 15.0, z: -760 },
  { x: 1140, y: 18.0, z: -1060 },
  { x: 820, y: 14.0, z: -1120 },
  { x: 620, y: 8.0, z: -860 },
  { x: 640, y: 4.0, z: -560 },
  { x: 880, y: 2.0, z: -350 },
];

export const ROAD_NETWORK: RoadSegment[] = [
  // 1. City Grid Avenues & Cross Streets
  makeRoad('city_ave_center_ns', 'city', 'avenue', 24, [
    { x: 0, y: 2.0, z: -320 },
    { x: 0, y: 2.0, z: 240 },
  ]),
  makeRoad('city_ave_west_ns', 'city', 'street', 14, [
    { x: -140, y: 2.0, z: -320 },
    { x: -140, y: 2.0, z: 240 },
  ]),
  makeRoad('city_ave_east_ns', 'city', 'street', 14, [
    { x: 140, y: 2.0, z: -320 },
    { x: 140, y: 2.0, z: 240 },
  ]),
  makeRoad('city_st_north_ew', 'city', 'street', 14, [
    { x: -320, y: 2.0, z: -260 },
    { x: 240, y: 2.0, z: -260 },
  ]),
  makeRoad('city_st_mid_n_ew', 'city', 'street', 14, [
    { x: -320, y: 2.0, z: -140 },
    { x: 240, y: 2.0, z: -140 },
  ]),
  makeRoad('city_st_mid_s_ew', 'city', 'street', 14, [
    { x: -320, y: 2.0, z: 140 },
    { x: 240, y: 2.0, z: 140 },
  ]),
  makeRoad('city_st_south_ew', 'city', 'street', 14, [
    { x: -320, y: 2.0, z: 220 },
    { x: 240, y: 2.0, z: 220 },
  ]),

  // 2. City Overpass Bridge (X in [-220, +220] at Z = 0, rising cleanly to y = 9.5m)
  makeRoad(
    'city_overpass_bridge',
    'city',
    'bridge',
    16,
    [
      { x: -220, y: 2.0, z: 0 },
      { x: -155, y: 9.5, z: 0 },
      { x: -80, y: 9.5, z: 0 },
      { x: 0, y: 9.5, z: 0 },
      { x: 80, y: 9.5, z: 0 },
      { x: 155, y: 9.5, z: 0 },
      { x: 220, y: 2.0, z: 0 },
    ],
    { isBridge: true },
  ),
  makeRoad('city_overpass_approach_w', 'city', 'avenue', 18, [
    { x: -320, y: 2.0, z: 0 },
    { x: -220, y: 2.0, z: 0 },
  ]),
  makeRoad('city_overpass_approach_e', 'city', 'avenue', 18, [
    { x: 220, y: 2.0, z: 0 },
    { x: 445, y: 2.0, z: 0 },
  ]),

  // 3. Mountain Access Concrete Tunnel (X = 0, Z in [-480, -320])
  makeRoad(
    'city_mountain_tunnel',
    'city',
    'tunnel',
    16,
    [
      { x: 0, y: 2.0, z: -320 },
      { x: 0, y: 2.0, z: -480 },
    ],
    { isTunnel: true },
  ),
  makeRoad('city_tunnel_north_link', 'highway', 'highway', 16, [
    { x: 0, y: 2.0, z: -480 },
    { x: 0, y: 2.5, z: -515 },
  ]),

  // 4. Showroom Plaza Connectors
  makeRoad('showroom_plaza_main', 'showroom', 'plaza', 20, [
    { x: 140, y: 2.0, z: 220 },
    { x: 240, y: 2.0, z: 240 },
    { x: 300, y: 2.0, z: 300 },
    { x: 380, y: 2.0, z: 300 },
    { x: 425, y: 2.0, z: 200 },
    { x: 445, y: 2.0, z: 120 },
  ]),
  makeRoad('showroom_plaza_cross', 'showroom', 'plaza', 16, [
    { x: 240, y: 2.0, z: 220 },
    { x: 300, y: 2.0, z: 220 },
    { x: 300, y: 2.0, z: 390 },
  ]),

  // 5. Perimeter Ring Expressway & Radial Connectors
  makeRoad('highway_ring', 'highway', 'highway', 18, buildRingHighwayPoints(), { closed: true }),
  makeRoad('highway_radial_south', 'highway', 'highway', 18, [
    { x: 0, y: 2.0, z: 240 },
    { x: 0, y: 2.0, z: 740 },
    { x: 0, y: 2.2, z: 975 },
  ]),
  makeRoad('highway_radial_east_circuit', 'highway', 'highway', 18, [
    { x: 445, y: 2.0, z: 0 },
    { x: 560, y: 2.0, z: 0 },
  ]),
  makeRoad('highway_radial_west', 'highway', 'highway', 16, [
    { x: -320, y: 2.0, z: 0 },
    { x: -740, y: 2.0, z: 0 },
  ]),
  makeRoad('highway_drift_connector', 'drift_zone', 'drift', 16, [
    { x: -523, y: 2.0, z: 523 },
    { x: -610, y: 2.0, z: 600 },
    { x: -680, y: 2.0, z: 660 },
  ]),

  // 6. Apex International Circuit (closed loop ~2.3 km)
  makeRoad(
    'apex_circuit_loop',
    'circuit',
    'circuit',
    16,
    smoothPolyline(CIRCUIT_CONTROL_POINTS, 2, true),
    { closed: true, frictionMultiplier: 1.06 },
  ),

  // 7. Dockside Drift Park (140m outer skidpad + 4 hairpins)
  makeRoad('drift_skidpad', 'drift_zone', 'drift', 24, buildSkidpadPoints(), {
    closed: true,
    frictionMultiplier: 0.94,
  }),
  makeRoad(
    'drift_hairpins',
    'drift_zone',
    'drift',
    16,
    smoothPolyline(DRIFT_HAIRPINS_POINTS, 2, false),
    { frictionMultiplier: 0.95 },
  ),
  makeRoad('drift_coastal_link', 'drift_zone', 'drift', 14, [
    { x: -680, y: 2.0, z: 720 },
    { x: -680, y: 2.2, z: 975 },
  ]),

  // 8. Coastal Corniche & Circuit-Coast Link
  makeRoad('coastal_corniche', 'coastal', 'coastal', 14, [
    { x: -1250, y: 2.2, z: 975 },
    { x: -680, y: 2.2, z: 975 },
    { x: 0, y: 2.2, z: 975 },
    { x: 840, y: 2.2, z: 975 },
    { x: 1250, y: 2.2, z: 975 },
  ]),
  makeRoad('coastal_circuit_link', 'countryside', 'rural', 14, [
    { x: 840, y: 2.0, z: 345 },
    { x: 840, y: 2.0, z: 680 },
    { x: 840, y: 2.2, z: 975 },
  ]),

  // 9. Kurogane Pass Mountain Switchbacks (up to 142m, grade <= 8.5%)
  makeRoad(
    'mountain_kurogane_pass',
    'mountain',
    'mountain',
    12,
    smoothPolyline(MOUNTAIN_CONTROL_POINTS, 2, false),
    { frictionMultiplier: 0.96 },
  ),

  // 10. Countryside Rural Loops (gravel backroads)
  makeRoad(
    'countryside_west_loop',
    'countryside',
    'rural',
    11,
    smoothPolyline(COUNTRYSIDE_WEST_POINTS, 2, false),
    { frictionMultiplier: 0.78 },
  ),
  makeRoad(
    'countryside_ne_loop',
    'countryside',
    'rural',
    11,
    smoothPolyline(COUNTRYSIDE_NE_POINTS, 2, false),
    { frictionMultiplier: 0.78 },
  ),
];

export interface SegmentProjection {
  distanceSq: number;
  y: number;
}

export function projectPointOntoRoadXZ(
  x: number,
  z: number,
  road: RoadSegment,
): SegmentProjection {
  const pts = road.points;
  const n = pts.length;
  const segCount = road.closed ? n : n - 1;
  let bestDistSq = Infinity;
  let bestY = pts[0]?.y ?? 2.0;

  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq > 1e-6) {
      t = ((x - a.x) * abx + (z - a.z) * abz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestY = a.y + (b.y - a.y) * t;
    }
  }

  return { distanceSq: bestDistSq, y: bestY };
}

/**
 * Queries the road network at (x, y, z).
 * Accepts current `y` so overlapping decks (such as the City Overpass Bridge at y = 9.5m
 * above the X = 0 avenue at y = 2.0m) resolve to the surface closest to the vehicle.
 */
export function getRoadDeckHeight(
  x: number,
  y: number,
  z: number,
): RoadDeckSample {
  const biomeId = getBiomeAt(x, z);
  const defaultSurface: SurfaceType =
    biomeId === 'mountain' || biomeId === 'countryside' ? 'gravel' : 'dirt';
  let matched = false;
  let bestScore = Infinity;
  let bestSample: RoadDeckSample = {
    onRoad: false,
    isBridge: false,
    isTunnel: false,
    surfaceY: 2.0,
    roadWidth: 0,
    frictionMultiplier: BIOME_DEFINITIONS[biomeId].offroadFriction,
    roadId: '',
    roadKind: null,
    surfaceType: defaultSurface,
    distanceToCenter: Infinity,
  };

  for (const road of ROAD_NETWORK) {
    if (
      x < road.bounds.minX ||
      x > road.bounds.maxX ||
      z < road.bounds.minZ ||
      z > road.bounds.maxZ
    ) {
      continue;
    }

    const halfWidth = road.width * 0.5;
    const proj = projectPointOntoRoadXZ(x, z, road);
    if (proj.distanceSq <= halfWidth * halfWidth) {
      const dist = Math.sqrt(proj.distanceSq);
      const yDelta = Math.abs(proj.y - y);
      // Prefer the deck whose elevation is closest to queried `y`, breaking ties by centerline proximity
      const score = yDelta * 10 + dist * 0.1;
      if (!matched || score < bestScore) {
        matched = true;
        bestScore = score;
        const onShoulderGravel =
          (road.kind === 'rural' && road.id !== 'coastal_circuit_link') ||
          (road.kind === 'mountain' && dist > halfWidth * 0.85);
        bestSample = {
          onRoad: true,
          isBridge: road.isBridge,
          isTunnel: road.isTunnel,
          surfaceY: proj.y,
          roadWidth: road.width,
          frictionMultiplier: onShoulderGravel
            ? Math.min(road.frictionMultiplier, 0.78)
            : road.frictionMultiplier,
          roadId: road.id,
          roadKind: road.kind,
          surfaceType: onShoulderGravel ? 'gravel' : 'asphalt',
          distanceToCenter: dist,
        };
      }
    }
  }

  return bestSample;
}

/**
 * Resolves effective surface classification, tire friction multiplier, and rolling drag
 * accounting for road surface (asphalt/gravel/dirt) and rain weather (wet roads outside tunnels).
 */
export function getSurfaceProperties(
  deck: RoadDeckSample,
  isRaining: boolean,
): SurfaceProperties {
  if (!deck.onRoad) {
    const type: SurfaceType = deck.surfaceType === 'gravel' ? 'gravel' : 'dirt';
    const rainPenalty = isRaining ? 0.88 : 1.0;
    return {
      surfaceType: type,
      frictionMultiplier: Math.max(0.42, deck.frictionMultiplier * rainPenalty),
      rollingResistanceN: type === 'gravel' ? 420 : 620,
    };
  }

  if (deck.surfaceType === 'gravel') {
    const rainPenalty = isRaining ? 0.9 : 1.0;
    return {
      surfaceType: 'gravel',
      frictionMultiplier: Math.max(0.55, deck.frictionMultiplier * rainPenalty),
      rollingResistanceN: 340,
    };
  }

  if (isRaining && !deck.isTunnel) {
    return {
      surfaceType: 'wet',
      frictionMultiplier: Math.max(0.65, deck.frictionMultiplier * 0.8),
      rollingResistanceN: 165,
    };
  }

  return {
    surfaceType: 'asphalt',
    frictionMultiplier: deck.frictionMultiplier,
    rollingResistanceN: 95,
  };
}

export function isInsideTunnelBore(x: number, z: number): boolean {
  return (
    x >= TUNNEL_BOUNDS.minX &&
    x <= TUNNEL_BOUNDS.maxX &&
    z >= TUNNEL_BOUNDS.minZ &&
    z <= TUNNEL_BOUNDS.maxZ
  );
}
