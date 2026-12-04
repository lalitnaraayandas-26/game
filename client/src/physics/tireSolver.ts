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
  const denom = Math.max(Math.abs(forwardSpeed), 1.5);
  return Math.atan2(lateralSpeed, denom);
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
  const absAlpha = Math.abs(slipAngleRad);
  // Magic formula parameters: peak around ~11 deg (0.19 rad)
  const B = 9.5;
  const C = 1.45;
  const normalized = Math.sin(C * Math.atan(B * absAlpha));

  // Taper slightly past peak into a controllable drift plateau instead of dropping abruptly
  const peakAlpha = 0.21;
  let plateauFactor = 1.0;
  if (absAlpha > peakAlpha) {
    const excess = Math.min(1, (absAlpha - peakAlpha) / 0.65);
    const minPlateau = Math.max(0.55, driftGripMultiplier);
    plateauFactor = 1.0 - excess * (1.0 - minPlateau);
  }

  let effectivePeak = peakMu * plateauFactor;
  if (handbrake && isRear) {
    effectivePeak *= 0.38 * Math.max(0.5, driftGripMultiplier);
  }

  return effectivePeak * normalized;
}

export function solveWheelTireForces(input: TireWheelInput): TireWheelOutput {
  if (input.normalLoadN <= 0 || input.dt <= 0) {
    return {
      longitudinalForceN: 0,
      lateralForceN: 0,
      slipAngleRad: 0,
      slipAngleDeg: 0,
      slipRatio: 0,
    };
  }

  const rainFactor = input.isRaining ? 0.88 : 1.0;
  const surfaceMu = Math.max(0.35, input.surfaceFriction) * rainFactor;
  const peakMu = input.lateralGripMu * surfaceMu;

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
    input.driftGripMultiplier,
  );

  // Desired lateral force opposes localRightVel, capped by velocity-reversal damping limit
  const maxTireLateralForce = input.normalLoadN * lateralMu;
  const stopLateralForce =
    (Math.abs(input.localRightVel) * input.wheelMassShareKg) / input.dt;
  const lateralMag = Math.min(maxTireLateralForce, stopLateralForce);
  const lateralForceN =
    Math.abs(input.localRightVel) > 1e-4
      ? -Math.sign(input.localRightVel) * lateralMag
      : 0;

  // Longitudinal traction circle limit (accounts for dynamic weight transfer under acceleration/braking)
  const maxLongitudinalGrip = input.normalLoadN * peakMu * 1.65;
  let rawLongForce = input.driveForceN;

  // Apply braking opposing current forward motion (or holding at zero)
  if (input.brakeForceN > 0) {
    if (Math.abs(input.localForwardVel) > 0.25) {
      rawLongForce += -Math.sign(input.localForwardVel) * input.brakeForceN;
    } else if (Math.abs(input.driveForceN) < 10) {
      // Static brake hold
      rawLongForce =
        (-input.localForwardVel * input.wheelMassShareKg) / Math.max(input.dt, 0.016);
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
    longitudinalForceN,
    lateralForceN,
    slipAngleRad,
    slipAngleDeg,
    slipRatio,
  };
}
