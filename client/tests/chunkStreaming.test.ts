import { describe, expect, it } from 'vitest';
import { CHUNK_MAX, CHUNK_MIN, RACE_TRACKS, chunkKey } from '@apex-horizon/shared';
import {
  computeActiveChunkSet,
  getTrackPinnedChunks,
} from '../src/world/chunkUtils.js';

describe('Multi-Target Chunk Streaming (computeActiveChunkSet)', () => {
  it('computes 9, 25, 49, and 81 chunks for single-player radii 1, 2, 3, and 4 at world center', () => {
    const center: [number, number, number] = [10, 2, 10]; // chunk (0, 0)

    expect(computeActiveChunkSet([center], 1)).toHaveLength(9);
    expect(computeActiveChunkSet([center], 2)).toHaveLength(25);
    expect(computeActiveChunkSet([center], 3)).toHaveLength(49);
    expect(computeActiveChunkSet([center], 4)).toHaveLength(81);
  });

  it('clamps active chunks strictly to world chunk bounds [CHUNK_MIN, CHUNK_MAX] (-6..5)', () => {
    const nwCorner = computeActiveChunkSet([[-1490, 5, -1490]], 2);
    // Chunk (-6, -6) with radius 2 clamps to [-6..-4] x [-6..-4] => 3x3 = 9 chunks
    expect(nwCorner).toHaveLength(9);
    for (const c of nwCorner) {
      expect(c.cx).toBeGreaterThanOrEqual(CHUNK_MIN);
      expect(c.cx).toBeLessThanOrEqual(CHUNK_MAX);
      expect(c.cz).toBeGreaterThanOrEqual(CHUNK_MIN);
      expect(c.cz).toBeLessThanOrEqual(CHUNK_MAX);
    }

    const seCorner = computeActiveChunkSet([{ x: 1490, z: 1490 }], 2);
    // Chunk (5, 5) with radius 2 clamps to [3..5] x [3..5] => 9 chunks
    expect(seCorner).toHaveLength(9);
    expect(seCorner.some((c) => c.key === chunkKey(5, 5))).toBe(true);
    expect(seCorner.some((c) => c.key === chunkKey(6, 6))).toBe(false);
  });

  it('computes deduplicated union for two distant players in local split-screen', () => {
    const p1: [number, number, number] = [50, 2, 50]; // chunk (0, 0)
    const p2: [number, number, number] = [-1100, 2, 950]; // chunk (-5, 3)

    const distantUnion = computeActiveChunkSet([p1, p2], 1);
    expect(distantUnion).toHaveLength(18);
    expect(distantUnion.some((c) => c.key === '0,0')).toBe(true);
    expect(distantUnion.some((c) => c.key === '-5,3')).toBe(true);

    // Overlapping players share chunks without duplication
    const p2Close: [number, number, number] = [260, 2, 50]; // chunk (1, 0)
    const overlappingUnion = computeActiveChunkSet([p1, p2Close], 1);
    // x in [-1..2] (4), z in [-1..1] (3) => 12 unique chunks
    expect(overlappingUnion).toHaveLength(12);
    const keys = new Set(overlappingUnion.map((c) => c.key));
    expect(keys.size).toBe(overlappingUnion.length);
  });

  it('merges pinned race track chunks so AI rivals never drive onto unloaded chunks', () => {
    const pinned = getTrackPinnedChunks('kurogane_sprint');
    expect(pinned.length).toBeGreaterThan(4);

    // Every checkpoint of kurogane_sprint must lie inside one of the pinned chunks
    for (const cp of RACE_TRACKS.kurogane_sprint.checkpoints) {
      const cx = Math.floor(cp.x / 250);
      const cz = Math.floor(cp.z / 250);
      expect(pinned.some((c) => c.cx === cx && c.cz === cz)).toBe(true);
    }

    // Player starts at city tunnel launch (0, -275) -> chunk (0, -2) with low draw radius 1,
    // while mountain summit checkpoint is at (-420, -1300) -> chunk (-2, -6).
    const active = computeActiveChunkSet([[0, 2.6, -275]], 1, pinned);
    expect(active.some((c) => c.key === '-2,-6')).toBe(true);
    expect(active.some((c) => c.key === '0,-2')).toBe(true);

    // Deduplicated
    const uniqueKeys = new Set(active.map((c) => c.key));
    expect(uniqueKeys.size).toBe(active.length);
  });
});
