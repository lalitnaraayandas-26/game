import { describe, expect, it } from 'vitest';
import {
  BRIDGE_BOUNDS,
  MAP_SPAWN_POINTS,
  RACE_TRACKS,
  ROAD_NETWORK,
  TUNNEL_BOUNDS,
  createInitialDriftState,
  createInitialRaceProgress,
  evaluateCheckpointCrossing,
  finalizeDriftScore,
  getBiomeAt,
  getRoadDeckHeight,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainRenderHeight,
  isInsideTunnelBore,
  stepDriftScoring,
} from '../src/index.js';

describe('World, Terrain, Road & Race Boundary Regressions', () => {
  it('keeps terrain height smooth across the Kurogane Mountain south boundary without vertical cliffs', () => {
    // Sampling across z in [-550, -500] at x = -500 (off-road mountain skirt)
    // Expect no sudden multi-meter drop over a 5m step.
    for (let z = -550; z <= -505; z += 5) {
      const h1 = getTerrainHeight(-500, z);
      const h2 = getTerrainHeight(-500, z + 5);
      const stepSlope = Math.abs(h2 - h1) / 5;
      expect(stepSlope).toBeLessThan(1.0);
    }
  });

  it('guards getTerrainHeight, getTerrainNormal, and stepDriftScoring against NaN/Infinity inputs', () => {
    expect(Number.isFinite(getTerrainHeight(NaN, 0))).toBe(true);
    expect(Number.isFinite(getTerrainHeight(0, Infinity))).toBe(true);
    const [nx, ny, nz] = getTerrainNormal(NaN, 0);
    expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);

    const ds = stepDriftScoring(createInitialDriftState(), {
      dt: NaN,
      speedKmh: 80,
      slipAngleDeg: 30,
      groundedWheels: 4,
    });
    expect(Number.isFinite(ds.pendingScore)).toBe(true);
    expect(Number.isFinite(ds.totalScore)).toBe(true);
  });

  it('maintains coastal beach -> waterline -> ocean floor monotonicity for z > 975', () => {
    const roadH = getTerrainHeight(0, 975);
    const beachH = getTerrainHeight(0, 1020);
    const waterLineH = getTerrainHeight(0, 1030);
    const deepOceanH = getTerrainHeight(0, 1200);

    expect(getBiomeAt(0, 1025)).toBe('coastal');
    expect(roadH).toBeCloseTo(2.2, 1);
    expect(beachH).toBeGreaterThan(0);
    expect(beachH).toBeLessThan(1.0);
    expect(waterLineH).toBeCloseTo(0.0, 2);
    expect(deepOceanH).toBeLessThan(-5.0);
  });

  it('carves tunnel bore and keeps mountain road grade <= 8.5% up to ~142m summit', () => {
    expect(isInsideTunnelBore(TUNNEL_BOUNDS.minX, TUNNEL_BOUNDS.minZ)).toBe(true);
    expect(isInsideTunnelBore(TUNNEL_BOUNDS.maxX, TUNNEL_BOUNDS.maxZ)).toBe(true);
    expect(isInsideTunnelBore(TUNNEL_BOUNDS.maxX + 0.1, -400)).toBe(false);

    // Bridge deck vs underpass avenue separation
    const bridge = getRoadDeckHeight(0, BRIDGE_BOUNDS.deckY, BRIDGE_BOUNDS.z);
    const underpass = getRoadDeckHeight(0, 2.0, BRIDGE_BOUNDS.z);
    expect(bridge.isBridge).toBe(true);
    expect(bridge.surfaceY).toBeCloseTo(9.5, 1);
    expect(underpass.isBridge).toBe(false);
    expect(underpass.surfaceY).toBeCloseTo(2.0, 1);

    // Mountain road grade & terrain alignment
    const mtnRoad = ROAD_NETWORK.find((r) => r.id === 'mountain_kurogane_pass')!;
    let maxY = 0;
    for (let i = 0; i < mtnRoad.points.length; i++) {
      const p = mtnRoad.points[i];
      maxY = Math.max(maxY, p.y);
      expect(getTerrainHeight(p.x, p.z)).toBeCloseTo(p.y, 1);
      expect(getTerrainRenderHeight(p.x, p.z)).toBeLessThan(getTerrainHeight(p.x, p.z));
      if (i > 0) {
        const prev = mtnRoad.points[i - 1];
        const horiz = Math.hypot(p.x - prev.x, p.z - prev.z);
        if (horiz > 0.5) {
          expect(Math.abs(p.y - prev.y) / horiz).toBeLessThanOrEqual(0.085);
        }
      }
    }
    expect(maxY).toBeCloseTo(142.0, 0);

    // All 8 biome spawn points lie on valid roads
    for (const sp of Object.values(MAP_SPAWN_POINTS)) {
      const deck = getRoadDeckHeight(sp.x, sp.y, sp.z);
      expect(deck.onRoad).toBe(true);
    }
  });

  it('rejects vertical deck mismatch on checkpoints and supports negative slip drift + impulse boundary', () => {
    const track = RACE_TRACKS.apex_circuit;
    const state = createInitialRaceProgress(track, 0);
    const cp0 = track.checkpoints[0];

    // Passing 16m above checkpoint (e.g. wrong elevation) must NOT count
    const tooHigh = evaluateCheckpointCrossing(state, track, { x: cp0.x, y: cp0.y + 16, z: cp0.z }, 1000, 0);
    expect(tooHigh.passedCheckpoint).toBe(false);

    // Negative slip angle (left-hand drift) scores identically to positive slip
    let dState = createInitialDriftState();
    dState = stepDriftScoring(dState, {
      dt: 1.5,
      speedKmh: 85,
      slipAngleDeg: -30,
      groundedWheels: 4,
      impactImpulse: 1800, // exact threshold (not > 1800) does not cancel
    });
    expect(dState.isDrifting).toBe(true);
    expect(dState.multiplier).toBe(1.5);
    expect(dState.pendingScore).toBeGreaterThan(0);

    // Slip angle > 80 deg stops active drifting without cancelling pending combo
    dState = stepDriftScoring(dState, {
      dt: 0.2,
      speedKmh: 85,
      slipAngleDeg: 85,
      groundedWheels: 4,
    });
    expect(dState.isDrifting).toBe(false);
    expect(dState.pendingScore).toBeGreaterThan(0);

    // Impact > 1800 cancels pending combo
    dState = stepDriftScoring(dState, {
      dt: 0.016,
      speedKmh: 50,
      slipAngleDeg: 30,
      groundedWheels: 4,
      impactImpulse: 1801,
    });
    expect(dState.pendingScore).toBe(0);
    expect(dState.lastEvent).toBe('cancelled');
    expect(finalizeDriftScore(dState).totalScore).toBe(0);
  });
});
