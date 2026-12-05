export interface TireWheelInput {
  normalLoadN: number;
  localForwardVel: number; // m/s along wheel forward (-Z rotated by steer)
  localRightVel: number; // m/s along wheel right (+X rotated by steer)
  driveForceN: number;
  brakeForceN: number;
  handbrake: boolean;
  isRear: boolean;
  lateralGripMu: number;
  driftGripMultiplier: number;
  surfaceFriction: number;
  isRaining: boolean;
  wheelMassShareKg: number;
  dt: number;
}

export interface TireWheelOutput {
  longitudinalForceN: number;
  lateralForceN: number;
  slipAngleRad: number;
  slipAngleDeg: number;
  slipRatio: number;
}

/**
 * Computes signed lateral slip angle (rad) with low-speed regularization
 * so stationary or slow vehicles do not produce spurious 90° slip spikes.
 */
export function computeLateralSlipAngleRad(
  forwardSpeed: number,
  lateralSpeed: number,
): number {
  const safeFwd = Number.isFinite(forwardSpeed) ? forwardSpeed : 0;
  const safeLat = Number.isFinite(lateralSpeed) ? lateralSpeed : 0;
  const denom = Math.max(Math.abs(safeFwd), 1.5);
  return Math.atan2(safeLat, denom);
}

/**
 * Pacejka-inspired lateral friction curve with controllable drift plateau
 * and handbrake rear slip modulation.
 */
export function evaluatePacejkaLateralMu(
  slipAngleRad: number,
  peakMu: number,
  isRear: boolean,
  handbrake: boolean,
  driftGripMultiplier: number,
): number {
  const safeSlip = Number.isFinite(slipAngleRad) ? slipAngleRad : 0;
  const safePeakMu = Number.isFinite(peakMu) ? Math.max(0, peakMu) : 0;
  const safeDriftMult = Number.isFinite(driftGripMultiplier)
    ? driftGripMultiplier
    : 0.6;
  const absAlpha = Math.abs(safeSlip);
  // Magic formula parameters: peak around ~11 deg (0.19 rad)
  const B = 9.5;
  const C = 1.45;
  const normalized = Math.sin(C * Math.atan(B * absAlpha));

  // Taper slightly past peak into a controllable drift plateau instead of dropping abruptly
  const peakAlpha = 0.21;
  let plateauFactor = 1.0;
  if (absAlpha > peakAlpha) {
    const excess = Math.min(1, (absAlpha - peakAlpha) / 0.65);
    const minPlateau = Math.max(0.55, safeDriftMult);
    plateauFactor = 1.0 - excess * (1.0 - minPlateau);
  }

  let effectivePeak = safePeakMu * plateauFactor;
  if (handbrake && isRear) {
    effectivePeak *= 0.38 * Math.max(0.5, safeDriftMult);
  }

  return effectivePeak * normalized;
}

export function solveWheelTireForces(input: TireWheelInput): TireWheelOutput {
  if (
    !Number.isFinite(input.normalLoadN) ||
    input.normalLoadN <= 0 ||
    !Number.isFinite(input.dt) ||
    input.dt <= 0 ||
    !Number.isFinite(input.localForwardVel) ||
    !Number.isFinite(input.localRightVel)
  ) {
    return {
      longitudinalForceN: 0,
      lateralForceN: 0,
      slipAngleRad: 0,
      slipAngleDeg: 0,
      slipRatio: 0,
    };
  }

  const safeSurfaceFriction = Number.isFinite(input.surfaceFriction)
    ? input.surfaceFriction
    : 1.0;
  const safeLateralGripMu = Number.isFinite(input.lateralGripMu)
    ? Math.max(0, input.lateralGripMu)
    : 1.0;
  const safeDriftGripMult = Number.isFinite(input.driftGripMultiplier)
    ? input.driftGripMultiplier
    : 0.6;
  const safeWheelMassShareKg =
    Number.isFinite(input.wheelMassShareKg) && input.wheelMassShareKg > 0
      ? input.wheelMassShareKg
      : 300;
  const safeDriveForceN = Number.isFinite(input.driveForceN)
    ? input.driveForceN
    : 0;
  const safeBrakeForceN = Number.isFinite(input.brakeForceN)
    ? Math.max(0, input.brakeForceN)
    : 0;

  const rainFactor = input.isRaining ? 0.88 : 1.0;
  const surfaceMu = Math.max(0.35, safeSurfaceFriction) * rainFactor;
  const peakMu = safeLateralGripMu * surfaceMu;

  const slipAngleRad = computeLateralSlipAngleRad(
    input.localForwardVel,
    input.localRightVel,
  );
  const slipAngleDeg = (slipAngleRad * 180) / Math.PI;

  const lateralMu = evaluatePacejkaLateralMu(
    slipAngleRad,
    peakMu,
    input.isRear,
    input.handbrake,
    safeDriftGripMult,
  );

  // Desired lateral force opposes localRightVel, capped by velocity-reversal damping limit
  const maxTireLateralForce = input.normalLoadN * lateralMu;
  const stopLateralForce =
    (Math.abs(input.localRightVel) * safeWheelMassShareKg) / input.dt;
  const lateralMag = Math.min(maxTireLateralForce, stopLateralForce);
  const lateralForceN =
    Math.abs(input.localRightVel) > 1e-4
      ? -Math.sign(input.localRightVel) * lateralMag
      : 0;

  // Longitudinal traction circle limit (accounts for dynamic weight transfer under acceleration/braking)
  const maxLongitudinalGrip = input.normalLoadN * peakMu * 1.65;
  let rawLongForce = safeDriveForceN;

  // Apply braking opposing current forward motion (or holding at zero)
  if (safeBrakeForceN > 0) {
    if (Math.abs(input.localForwardVel) > 0.25) {
      rawLongForce += -Math.sign(input.localForwardVel) * safeBrakeForceN;
    } else if (Math.abs(safeDriveForceN) < 10) {
      // Static brake hold
      rawLongForce =
        (-input.localForwardVel * safeWheelMassShareKg) /
        Math.max(input.dt, 0.016);
    }
  }

  // Rolling resistance
  rawLongForce += -input.localForwardVel * 14.0;

  // Handbrake locks rear wheels
  if (input.handbrake && input.isRear && Math.abs(input.localForwardVel) > 0.2) {
    rawLongForce -= Math.sign(input.localForwardVel) * input.normalLoadN * 0.75;
  }

  const longitudinalForceN = Math.max(
    -maxLongitudinalGrip,
    Math.min(maxLongitudinalGrip, rawLongForce),
  );

  const speed = Math.hypot(input.localForwardVel, input.localRightVel);
  const slipRatio =
    speed > 2.0 ? Math.min(1.5, Math.abs(slipAngleRad) / 0.45) : 0;

  return {
    longitudinalForceN: Number.isFinite(longitudinalForceN)
      ? longitudinalForceN
      : 0,
    lateralForceN: Number.isFinite(lateralForceN) ? lateralForceN : 0,
    slipAngleRad: Number.isFinite(slipAngleRad) ? slipAngleRad : 0,
    slipAngleDeg: Number.isFinite(slipAngleDeg) ? slipAngleDeg : 0,
    slipRatio: Number.isFinite(slipRatio) ? slipRatio : 0,
  };
}
