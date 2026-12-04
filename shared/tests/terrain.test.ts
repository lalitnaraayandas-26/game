import { describe, expect, it } from 'vitest';
import {
  BIOME_IDS,
  CHUNK_SIZE,
  MAP_SPAWN_POINTS,
  RACE_TRACKS,
  ROAD_NETWORK,
  WORLD_MAX,
  WORLD_MIN,
  getBiomeAt,
  getRoadDeckHeight,
  getTerrainHeight,
  getTerrainRenderHeight,
  isInsideTunnelBore,
} from '../src/index.js';

describe('World, Biomes, Terrain & Roads', () => {
  it('defines CHUNK_SIZE = 250 and covers all 8 biomes via getBiomeAt', () => {
    expect(CHUNK_SIZE).toBe(250);
    expect(WORLD_MIN).toBe(-1500);
    expect(WORLD_MAX).toBe(1500);

    expect(getBiomeAt(0, 100)).toBe('city');
    expect(getBiomeAt(300, 300)).toBe('showroom');
    expect(getBiomeAt(0, 740)).toBe('highway');
    expect(getBiomeAt(850, 0)).toBe('circuit');
    expect(getBiomeAt(-750, 700)).toBe('drift_zone');
    expect(getBiomeAt(0, 1050)).toBe('coastal');
    expect(getBiomeAt(-420, -1200)).toBe('mountain');
    expect(getBiomeAt(-950, -200)).toBe('countryside');
  });

  it('produces deterministic, finite heights across the full 3000m x 3000m world', () => {
    for (let x = WORLD_MIN; x <= WORLD_MAX; x += 250) {
      for (let z = WORLD_MIN; z <= WORLD_MAX; z += 250) {
        const h1 = getTerrainHeight(x, z);
        const h2 = getTerrainHeight(x, z);
        expect(Number.isFinite(h1)).toBe(true);
        expect(h1).toBe(h2);
        expect(h1).toBeGreaterThanOrEqual(-8);
        expect(h1).toBeLessThanOrEqual(170);
      }
    }
  });

  it('models coastal beach slope to ocean floor and mountain summit up to 142m', () => {
    expect(getTerrainHeight(0, 975)).toBeCloseTo(2.2, 1);
    expect(getTerrainHeight(0, 1030)).toBeLessThan(0.5);
    expect(getTerrainHeight(0, 1250)).toBeLessThan(-5.0);

    const summitH = getTerrainHeight(-420, -1300);
    expect(summitH).toBeCloseTo(142.0, 0);
  });

  it('keeps mountain switchback road grade <= 8.5%', () => {
    const mtnRoad = ROAD_NETWORK.find((r) => r.id === 'mountain_kurogane_pass');
    expect(mtnRoad).toBeDefined();
    const pts = mtnRoad!.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const horiz = Math.hypot(b.x - a.x, b.z - a.z);
      if (horiz > 1) {
        const grade = Math.abs(b.y - a.y) / horiz;
        expect(grade).toBeLessThanOrEqual(0.085);
      }
    }
  });

  it('resolves City Overpass Bridge vs underpass avenue cleanly by queried y', () => {
    const upper = getRoadDeckHeight(0, 9.2, 0);
    expect(upper.onRoad).toBe(true);
    expect(upper.isBridge).toBe(true);
    expect(upper.surfaceY).toBeCloseTo(9.5, 1);

    const lower = getRoadDeckHeight(0, 2.2, 0);
    expect(lower.onRoad).toBe(true);
    expect(lower.isBridge).toBe(false);
    expect(lower.surfaceY).toBeCloseTo(2.0, 1);
  });

  it('models the mountain concrete tunnel bore beneath the ridge', () => {
    const tunnelDeck = getRoadDeckHeight(0, 2.0, -400);
    expect(tunnelDeck.onRoad).toBe(true);
    expect(tunnelDeck.isTunnel).toBe(true);
    expect(tunnelDeck.surfaceY).toBeCloseTo(2.0, 1);
    expect(isInsideTunnelBore(0, -400)).toBe(true);
    expect(isInsideTunnelBore(50, -400)).toBe(false);
    // Ridge sits above the tunnel floor
    expect(getTerrainHeight(0, -400)).toBeGreaterThan(10);
  });

  it('recesses terrain render height slightly beneath surface roads to prevent Z-fighting', () => {
    const roadY = getTerrainHeight(0, 100);
    const renderY = getTerrainRenderHeight(0, 100);
    expect(renderY).toBeLessThan(roadY);
    expect(roadY - renderY).toBeCloseTo(0.08, 2);
  });

  it('defines spawn points for all 8 biomes and tracks for all playable race modes', () => {
    for (const biome of BIOME_IDS) {
      const sp = MAP_SPAWN_POINTS[biome];
      expect(sp).toBeDefined();
      expect(Number.isFinite(sp.x)).toBe(true);
      expect(Number.isFinite(sp.y)).toBe(true);
      expect(Number.isFinite(sp.z)).toBe(true);
    }

    expect(RACE_TRACKS.apex_circuit.mode).toBe('circuit');
    expect(RACE_TRACKS.apex_circuit.totalLaps).toBe(3);
    expect(RACE_TRACKS.kurogane_sprint.mode).toBe('sprint');
    expect(RACE_TRACKS.kurogane_sprint.totalLaps).toBe(1);
    expect(RACE_TRACKS.dockside_drift.mode).toBe('drift');
    expect(RACE_TRACKS.dockside_drift.timeLimitSec).toBe(120);
    expect(RACE_TRACKS.apex_time_trial.mode).toBe('time_trial');
  });
});
