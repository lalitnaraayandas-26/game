import { describe, expect, it } from 'vitest';
import {
  DRIFT_MAX_MULTIPLIER,
  createInitialDriftState,
  finalizeDriftScore,
  stepDriftScoring,
} from '../src/index.js';

describe('Drift Scoring Rules', () => {
  it('stays inactive below speed/angle/grounded thresholds', () => {
    let state = createInitialDriftState();
    state = stepDriftScoring(state, {
      dt: 0.5,
      speedKmh: 20,
      slipAngleDeg: 25,
      groundedWheels: 4,
    });
    expect(state.isDrifting).toBe(false);
    expect(state.pendingScore).toBe(0);

    state = stepDriftScoring(state, {
      dt: 0.5,
      speedKmh: 80,
      slipAngleDeg: 6,
      groundedWheels: 4,
    });
    expect(state.isDrifting).toBe(false);
    expect(state.pendingScore).toBe(0);

    state = stepDriftScoring(state, {
      dt: 0.5,
      speedKmh: 80,
      slipAngleDeg: 28,
      groundedWheels: 1,
    });
    expect(state.isDrifting).toBe(false);
    expect(state.pendingScore).toBe(0);
  });

  it('ramps multiplier up to 5.0x and banks score after 1.0s clean exit', () => {
    let state = createInitialDriftState();

    // Sustain a 13-second drift in 0.5s increments
    for (let i = 0; i < 26; i++) {
      state = stepDriftScoring(state, {
        dt: 0.5,
        speedKmh: 90,
        slipAngleDeg: 32,
        groundedWheels: 4,
        clippingZoneBonus: 1.5,
      });
    }

    expect(state.isDrifting).toBe(true);
    expect(state.multiplier).toBe(DRIFT_MAX_MULTIPLIER);
    expect(state.pendingScore).toBeGreaterThan(0);
    const expectedBank = Math.round(state.pendingScore * state.multiplier);

    // Straighten for 0.6s (still within 1.0s exit window)
    state = stepDriftScoring(state, {
      dt: 0.6,
      speedKmh: 90,
      slipAngleDeg: 2,
      groundedWheels: 4,
    });
    expect(state.totalScore).toBe(0);
    expect(state.pendingScore).toBeGreaterThan(0);

    // Complete 1.0s clean exit
    state = stepDriftScoring(state, {
      dt: 0.5,
      speedKmh: 90,
      slipAngleDeg: 1,
      groundedWheels: 4,
    });
    expect(state.pendingScore).toBe(0);
    expect(state.multiplier).toBe(1.0);
    expect(state.totalScore).toBe(expectedBank);
    expect(state.lastEvent).toBe('banked');
  });

  it('cancels unbanked combo on heavy wall impact without erasing banked total', () => {
    let state = createInitialDriftState();

    // Build and bank first drift
    for (let i = 0; i < 4; i++) {
      state = stepDriftScoring(state, { dt: 0.5, speedKmh: 75, slipAngleDeg: 28, groundedWheels: 4 });
    }
    state = stepDriftScoring(state, { dt: 1.1, speedKmh: 75, slipAngleDeg: 2, groundedWheels: 4 });
    const bankedFirst = state.totalScore;
    expect(bankedFirst).toBeGreaterThan(0);

    // Start second drift
    for (let i = 0; i < 4; i++) {
      state = stepDriftScoring(state, { dt: 0.5, speedKmh: 85, slipAngleDeg: 35, groundedWheels: 4 });
    }
    expect(state.pendingScore).toBeGreaterThan(0);

    // Heavy collision > 1800 cancels unbanked points
    state = stepDriftScoring(state, {
      dt: 0.016,
      speedKmh: 40,
      slipAngleDeg: 30,
      groundedWheels: 4,
      impactImpulse: 2200,
    });
    expect(state.pendingScore).toBe(0);
    expect(state.multiplier).toBe(1.0);
    expect(state.lastEvent).toBe('cancelled');
    expect(state.totalScore).toBe(bankedFirst);
  });

  it('finalizes remaining clean combo at end of Drift Mode timer', () => {
    let state = createInitialDriftState();
    state = stepDriftScoring(state, {
      dt: 2.0,
      speedKmh: 80,
      slipAngleDeg: 28,
      groundedWheels: 4,
    });
    const expected = Math.round(state.pendingScore * state.multiplier);
    const finalized = finalizeDriftScore(state);
    expect(finalized.pendingScore).toBe(0);
    expect(finalized.totalScore).toBe(expected);
  });
});
