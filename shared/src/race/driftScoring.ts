export interface DriftState {
  isDrifting: boolean;
  pendingScore: number;
  totalScore: number;
  multiplier: number;
  driftDurationSec: number;
  exitTimerSec: number;
  bestCombo: number;
  lastEvent: 'none' | 'banked' | 'cancelled';
  lastBankedAmount: number;
}

export interface DriftStepInput {
  dt: number;
  speedKmh: number;
  slipAngleDeg: number;
  groundedWheels: number;
  impactImpulse?: number;
  clippingZoneBonus?: number;
}

export const DRIFT_MIN_SPEED_KMH = 25;
export const DRIFT_MIN_SLIP_DEG = 12;
export const DRIFT_MAX_SLIP_DEG = 80;
export const DRIFT_MIN_WHEELS = 2;
export const DRIFT_MAX_MULTIPLIER = 5.0;
export const DRIFT_MULTIPLIER_STEP = 0.5;
export const DRIFT_MULTIPLIER_INTERVAL_SEC = 1.5;
export const DRIFT_CLEAN_EXIT_SEC = 1.0;
export const DRIFT_CANCEL_IMPULSE = 1800;

export function createInitialDriftState(): DriftState {
  return {
    isDrifting: false,
    pendingScore: 0,
    totalScore: 0,
    multiplier: 1.0,
    driftDurationSec: 0,
    exitTimerSec: 0,
    bestCombo: 0,
    lastEvent: 'none',
    lastBankedAmount: 0,
  };
}

export function stepDriftScoring(
  prev: DriftState,
  input: DriftStepInput,
): DriftState {
  const dt = Number.isFinite(input.dt) ? Math.max(0, input.dt) : 0;
  const speedKmh = Number.isFinite(input.speedKmh) ? input.speedKmh : 0;
  const slipAngleDeg = Number.isFinite(input.slipAngleDeg)
    ? input.slipAngleDeg
    : 0;
  const groundedWheels = Number.isFinite(input.groundedWheels)
    ? input.groundedWheels
    : 0;
  const impact =
    input.impactImpulse !== undefined && Number.isFinite(input.impactImpulse)
      ? input.impactImpulse
      : 0;
  const zoneBonus =
    input.clippingZoneBonus !== undefined &&
    Number.isFinite(input.clippingZoneBonus)
      ? input.clippingZoneBonus
      : 1.0;

  // Heavy wall collision cancels unbanked drift combo immediately
  if (impact > DRIFT_CANCEL_IMPULSE) {
    const hadPending = prev.pendingScore > 0;
    return {
      ...prev,
      isDrifting: false,
      pendingScore: 0,
      multiplier: 1.0,
      driftDurationSec: 0,
      exitTimerSec: 0,
      lastEvent: hadPending ? 'cancelled' : 'none',
      lastBankedAmount: 0,
    };
  }

  const absSlip = Math.abs(slipAngleDeg);
  const active =
    speedKmh >= DRIFT_MIN_SPEED_KMH &&
    absSlip >= DRIFT_MIN_SLIP_DEG &&
    absSlip <= DRIFT_MAX_SLIP_DEG &&
    groundedWheels >= DRIFT_MIN_WHEELS;

  if (active) {
    const nextDuration = prev.driftDurationSec + dt;
    const steps = Math.floor(nextDuration / DRIFT_MULTIPLIER_INTERVAL_SEC);
    const nextMultiplier = Math.min(
      DRIFT_MAX_MULTIPLIER,
      1.0 + steps * DRIFT_MULTIPLIER_STEP,
    );
    const pointsPerSec =
      (speedKmh * 0.8 + absSlip * 2.5) * Math.max(1.0, zoneBonus);
    const nextPending = prev.pendingScore + pointsPerSec * dt;

    return {
      ...prev,
      isDrifting: true,
      pendingScore: nextPending,
      multiplier: nextMultiplier,
      driftDurationSec: nextDuration,
      exitTimerSec: 0,
      lastEvent: 'none',
      lastBankedAmount: 0,
    };
  }

  // Not actively drifting: if there is a pending combo, count clean exit window
  if (prev.pendingScore > 0) {
    const nextExit = prev.exitTimerSec + dt;
    if (nextExit >= DRIFT_CLEAN_EXIT_SEC) {
      const banked = Math.round(prev.pendingScore * prev.multiplier);
      return {
        isDrifting: false,
        pendingScore: 0,
        totalScore: prev.totalScore + banked,
        multiplier: 1.0,
        driftDurationSec: 0,
        exitTimerSec: 0,
        bestCombo: Math.max(prev.bestCombo, banked),
        lastEvent: 'banked',
        lastBankedAmount: banked,
      };
    }

    return {
      ...prev,
      isDrifting: false,
      exitTimerSec: nextExit,
      lastEvent: 'none',
      lastBankedAmount: 0,
    };
  }

  return {
    ...prev,
    isDrifting: false,
    multiplier: 1.0,
    driftDurationSec: 0,
    exitTimerSec: 0,
    lastEvent: 'none',
    lastBankedAmount: 0,
  };
}

/**
 * Banks any remaining clean unbanked combo when a Drift Mode session ends.
 */
export function finalizeDriftScore(state: DriftState): DriftState {
  if (state.pendingScore <= 0) {
    return {
      ...state,
      isDrifting: false,
      multiplier: 1.0,
      driftDurationSec: 0,
      exitTimerSec: 0,
    };
  }
  const banked = Math.round(state.pendingScore * state.multiplier);
  return {
    isDrifting: false,
    pendingScore: 0,
    totalScore: state.totalScore + banked,
    multiplier: 1.0,
    driftDurationSec: 0,
    exitTimerSec: 0,
    bestCombo: Math.max(state.bestCombo, banked),
    lastEvent: 'banked',
    lastBankedAmount: banked,
  };
}
