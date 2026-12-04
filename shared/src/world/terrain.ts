import {
  BIOME_DEFINITIONS,
  WORLD_MAX,
  WORLD_MIN,
} from './biomes.js';
import {
  ROAD_NETWORK,
  projectPointOntoRoadXZ,
} from './roads.js';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * noise2D(x * frequency, z * frequency);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / norm;
}

/**
 * Computes smooth mask [0..1] being 1 inside a box and tapering smoothly to 0 outside `margin`.
 */
function boxMask(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  margin: number,
): number {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  const dist = Math.hypot(dx, dz);
  return 1 - smoothstep(0, margin, dist);
}

/**
 * Natural terrain height (before surface road corridor grading).
 */
export function getNaturalTerrainHeight(x: number, z: number): number {
  // Base rolling countryside hills (4m..34m)
  const hillNoise = fbm2D((x + 3000) * 0.0022, (z + 3000) * 0.0022, 4);
  const detailNoise = fbm2D((x - 1200) * 0.0085, (z + 900) * 0.0085, 3);
  let height = 4.0 + hillNoise * 26.0 + detailNoise * 4.5;

  // Flat urban/track plateaus at y = 2.0m
  const cityMask = boxMask(x, z, -340, 260, -325, 260, 75);
  const showroomMask = boxMask(x, z, 175, 435, 175, 435, 65);
  const circuitMask = boxMask(x, z, 465, 1235, -430, 430, 85);
  const driftMask = boxMask(x, z, -1135, -455, 455, 955, 70);

  const flatMask = Math.max(cityMask, showroomMask, circuitMask, driftMask);
  height = lerp(height, 2.0, flatMask);

  // Mountain tunnel hill ridge over X in [-110, +110], Z in [-480, -320]
  const tunnelRidgeX = 1 - smoothstep(18, 120, Math.abs(x));
  const tunnelRidgeZ =
    smoothstep(-322, -365, z) * (1 - smoothstep(-435, -482, z));
  const tunnelRidgeMask = tunnelRidgeX * tunnelRidgeZ;
  height = Math.max(height, 2.0 + tunnelRidgeMask * 22.0);

  // Kurogane Pass Mountain Massif (North-West / North-Center, Z < -520, X in [-1250, +420])
  const mtnWestFade = smoothstep(-1320, -1020, x);
  const mtnEastFade = 1 - smoothstep(220, 480, x);
  const mtnSouthFade = 1 - smoothstep(-1480, -520, z); // 0 at z >= -520, rises going north
  const mtnNorthProgress = smoothstep(-515, -1320, z);
  const mtnMask = mtnWestFade * mtnEastFade * mtnNorthProgress;
  if (mtnMask > 0.001) {
    const summitBell = Math.exp(
      -(Math.pow((x + 420) / 520, 2) + Math.pow((z + 1260) / 480, 2)),
    );
    const ridgeNoise = fbm2D((x + 500) * 0.0035, (z - 400) * 0.0035, 4);
    const mtnTarget =
      2.5 +
      mtnNorthProgress * 124.0 +
      summitBell * 24.0 +
      (ridgeNoise - 0.35) * 28.0 * mtnSouthFade;
    height = lerp(height, Math.max(2.5, mtnTarget), mtnWestFade * mtnEastFade);
  }

  // Coastal slope & ocean floor (Z >= 900)
  if (z > 890) {
    const coastStart = smoothstep(890, 955, z);
    // Coastal road plateau around z=955..995 at y=2.2m -> sandy beach y=0.35m at z=1020 -> ocean floor -6.0m at z=1175
    let coastalY = 2.2;
    if (z > 988 && z <= 1030) {
      coastalY = lerp(2.2, 0.0, smoothstep(988, 1030, z));
    } else if (z > 1030) {
      coastalY = lerp(0.0, -6.0, smoothstep(1030, 1175, z));
      coastalY += (detailNoise - 0.5) * 0.6;
    }
    height = lerp(height, coastalY, coastStart);
  }

  return height;
}

/**
 * Deterministic terrain height at (x, z) including smooth road-corridor grading so
 * all surface roads sit cleanly flush with the terrain.
 */
export function getTerrainHeight(x: number, z: number): number {
  const clampedX = clamp(x, WORLD_MIN, WORLD_MAX);
  const clampedZ = clamp(z, WORLD_MIN, WORLD_MAX);

  let y = getNaturalTerrainHeight(clampedX, clampedZ);
  let strongestWeight = 0;
  let targetRoadY = y;

  for (const road of ROAD_NETWORK) {
    if (road.isBridge || road.isTunnel) continue;
    if (
      clampedX < road.bounds.minX ||
      clampedX > road.bounds.maxX ||
      clampedZ < road.bounds.minZ ||
      clampedZ > road.bounds.maxZ
    ) {
      continue;
    }

    const proj = projectPointOntoRoadXZ(clampedX, clampedZ, road);
    const halfW = road.width * 0.5;
    const shoulder = halfW + 2.5;
    const blendOuter = halfW + 16.0;
    const dist = Math.sqrt(proj.distanceSq);
    if (dist < blendOuter) {
      const w = 1 - smoothstep(shoulder, blendOuter, dist);
      if (w > strongestWeight) {
        strongestWeight = w;
        targetRoadY = proj.y;
      }
    }
  }

  if (strongestWeight > 0) {
    y = lerp(y, targetRoadY, strongestWeight);
  }

  return y;
}

/**
 * Slightly recesses terrain mesh vertices directly underneath surface roads (-0.08m)
 * so road ribbons never Z-fight with terrain triangles.
 */
export function getTerrainRenderHeight(x: number, z: number): number {
  const baseY = getTerrainHeight(x, z);
  let recessWeight = 0;

  for (const road of ROAD_NETWORK) {
    if (road.isBridge || road.isTunnel) continue;
    if (
      x < road.bounds.minX ||
      x > road.bounds.maxX ||
      z < road.bounds.minZ ||
      z > road.bounds.maxZ
    ) {
      continue;
    }
    const proj = projectPointOntoRoadXZ(x, z, road);
    const halfW = road.width * 0.5;
    const dist = Math.sqrt(proj.distanceSq);
    if (dist < halfW + 1.0) {
      const w = 1 - smoothstep(halfW - 0.5, halfW + 1.0, dist);
      if (w > recessWeight) recessWeight = w;
    }
  }

  return baseY - 0.08 * recessWeight;
}

/**
 * Analytical surface normal for placement/orientation helpers.
 */
export function getTerrainNormal(
  x: number,
  z: number,
  eps = 0.75,
): [number, number, number] {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export { BIOME_DEFINITIONS };
