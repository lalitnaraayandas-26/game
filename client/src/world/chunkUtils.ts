import {
  CHUNK_MAX,
  CHUNK_MIN,
  CHUNK_SIZE,
  RACE_TRACKS,
  ROAD_NETWORK,
  chunkKey,
  getChunkCoords,
  type BiomeBounds,
  type RoadBounds,
  type RoadSegment,
  type TrackId,
  projectPointOntoRoadXZ,
} from '@apex-horizon/shared';

export interface ChunkCoord {
  cx: number;
  cz: number;
  key: string;
}

export type FocusPosition =
  | readonly [number, number, number]
  | { x: number; y?: number; z: number };

export function clampChunkIndex(c: number): number {
  if (c < CHUNK_MIN) return CHUNK_MIN;
  if (c > CHUNK_MAX) return CHUNK_MAX;
  return c;
}

export function extractXZ(pos: FocusPosition): { x: number; z: number } | null {
  if (Array.isArray(pos)) {
    const x = Number(pos[0]);
    const z = Number(pos[2]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    return { x, z };
  }
  const obj = pos as { x: number; z: number };
  if (!obj || !Number.isFinite(obj.x) || !Number.isFinite(obj.z)) {
    return null;
  }
  return { x: obj.x, z: obj.z };
}

export function parseChunkKey(key: string): ChunkCoord | null {
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const cx = Number(parts[0]);
  const cz = Number(parts[1]);
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return null;
  const clampedX = clampChunkIndex(cx);
  const clampedZ = clampChunkIndex(cz);
  return {
    cx: clampedX,
    cz: clampedZ,
    key: chunkKey(clampedX, clampedZ),
  };
}

/**
 * Computes the deduplicated, deterministically sorted union of chunks within
 * Chebyshev radius `radiusChunks` around all active focus positions, clamped to
 * world chunk bounds `[CHUNK_MIN, CHUNK_MAX]` (`[-6, 5]`), plus optional
 * `pinnedChunks` (e.g. active race track corridor chunks).
 */
export function computeActiveChunkSet(
  focusPositions: readonly FocusPosition[],
  radiusChunks: number,
  pinnedChunks: ReadonlyArray<{ cx: number; cz: number } | string> = [],
): ChunkCoord[] {
  const radius = Math.max(0, Math.floor(Number.isFinite(radiusChunks) ? radiusChunks : 1));
  const map = new Map<string, ChunkCoord>();

  const addChunk = (cx: number, cz: number) => {
    const clampedX = clampChunkIndex(cx);
    const clampedZ = clampChunkIndex(cz);
    const key = chunkKey(clampedX, clampedZ);
    if (!map.has(key)) {
      map.set(key, { cx: clampedX, cz: clampedZ, key });
    }
  };

  for (const focus of focusPositions) {
    const xz = extractXZ(focus);
    if (!xz) continue;
    const center = getChunkCoords(xz.x, xz.z);
    const baseCx = clampChunkIndex(center.cx);
    const baseCz = clampChunkIndex(center.cz);

    const minX = clampChunkIndex(baseCx - radius);
    const maxX = clampChunkIndex(baseCx + radius);
    const minZ = clampChunkIndex(baseCz - radius);
    const maxZ = clampChunkIndex(baseCz + radius);

    for (let cz = minZ; cz <= maxZ; cz++) {
      for (let cx = minX; cx <= maxX; cx++) {
        addChunk(cx, cz);
      }
    }
  }

  for (const pinned of pinnedChunks) {
    if (typeof pinned === 'string') {
      const parsed = parseChunkKey(pinned);
      if (parsed) addChunk(parsed.cx, parsed.cz);
    } else if (
      pinned &&
      Number.isInteger(pinned.cx) &&
      Number.isInteger(pinned.cz)
    ) {
      addChunk(pinned.cx, pinned.cz);
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.cz !== b.cz ? a.cz - b.cz : a.cx - b.cx,
  );
}

const TRACK_ROAD_IDS: Record<TrackId, string[]> = {
  apex_circuit: ['apex_circuit_loop'],
  apex_time_trial: ['apex_circuit_loop'],
  kurogane_sprint: [
    'city_ave_center_ns',
    'city_mountain_tunnel',
    'city_tunnel_north_link',
    'mountain_kurogane_pass',
  ],
  coastal_sprint: ['coastal_corniche'],
  dockside_drift: ['drift_skidpad', 'drift_hairpins'],
};

/**
 * Returns all chunks touched by a track's checkpoints, spawn slots, and road corridor
 * so AI rivals and distant race routes never drive onto unloaded chunks.
 */
export function getTrackPinnedChunks(trackId: string): ChunkCoord[] {
  const track = RACE_TRACKS[trackId as TrackId];
  if (!track) return [];

  const map = new Map<string, ChunkCoord>();
  const addWorldPoint = (x: number, z: number, pad = 24) => {
    const minC = getChunkCoords(x - pad, z - pad);
    const maxC = getChunkCoords(x + pad, z + pad);
    for (let cz = clampChunkIndex(minC.cz); cz <= clampChunkIndex(maxC.cz); cz++) {
      for (let cx = clampChunkIndex(minC.cx); cx <= clampChunkIndex(maxC.cx); cx++) {
        const key = chunkKey(cx, cz);
        if (!map.has(key)) {
          map.set(key, { cx, cz, key });
        }
      }
    }
  };

  for (const cp of track.checkpoints) {
    addWorldPoint(cp.x, cp.z, cp.radius + 16);
  }
  for (const sp of track.spawnSlots) {
    addWorldPoint(sp.x, sp.z, 24);
  }

  const roadIds = TRACK_ROAD_IDS[track.id] ?? [];
  for (const road of ROAD_NETWORK) {
    if (!roadIds.includes(road.id)) continue;
    for (const pt of road.points) {
      addWorldPoint(pt.x, pt.z, road.width * 0.5 + 16);
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.cz !== b.cz ? a.cz - b.cz : a.cx - b.cx,
  );
}

export function getChunkBounds(cx: number, cz: number): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
} {
  const minX = cx * CHUNK_SIZE;
  const maxX = minX + CHUNK_SIZE;
  const minZ = cz * CHUNK_SIZE;
  const maxZ = minZ + CHUNK_SIZE;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: minX + CHUNK_SIZE * 0.5,
    centerZ: minZ + CHUNK_SIZE * 0.5,
  };
}

export function boundsOverlapChunk(
  bounds: BiomeBounds | RoadBounds,
  cx: number,
  cz: number,
  pad = 0,
): boolean {
  const cb = getChunkBounds(cx, cz);
  return (
    bounds.maxX >= cb.minX - pad &&
    bounds.minX <= cb.maxX + pad &&
    bounds.maxZ >= cb.minZ - pad &&
    bounds.minZ <= cb.maxZ + pad
  );
}

/**
 * Returns road segments whose AABB overlaps chunk (cx, cz).
 */
export function getRoadSegmentsInChunk(cx: number, cz: number): RoadSegment[] {
  const cb = getChunkBounds(cx, cz);
  return ROAD_NETWORK.filter((road) => {
    if (!boundsOverlapChunk(road.bounds, cx, cz, 8)) return false;
    const pts = road.points;
    const n = pts.length;
    const segCount = road.closed ? n : n - 1;
    const pad = road.width * 0.5 + 8;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const minX = Math.min(a.x, b.x) - pad;
      const maxX = Math.max(a.x, b.x) + pad;
      const minZ = Math.min(a.z, b.z) - pad;
      const maxZ = Math.max(a.z, b.z) + pad;
      if (
        maxX >= cb.minX &&
        minX <= cb.maxX &&
        maxZ >= cb.minZ &&
        minZ <= cb.maxZ
      ) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Deterministic hash in [0, 1) for procedural prop placement.
 */
export function hash2DUnit(x: number, z: number, salt = 0): number {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Signed clearance (meters) outside the nearest road edge.
 * Positive => outside all road surfaces; <= 0 => on a road surface.
 */
export function getRoadClearanceAt(x: number, z: number): number {
  let minClearance = Infinity;
  for (const road of ROAD_NETWORK) {
    if (
      x < road.bounds.minX ||
      x > road.bounds.maxX ||
      z < road.bounds.minZ ||
      z > road.bounds.maxZ
    ) {
      continue;
    }
    const proj = projectPointOntoRoadXZ(x, z, road);
    const clearance = Math.sqrt(proj.distanceSq) - road.width * 0.5;
    if (clearance < minClearance) {
      minClearance = clearance;
    }
  }
  return minClearance;
}
