import type { SurfaceType, VehiclePhysicsConfig } from '@apex-horizon/shared';
import { solveWheelTireForces } from './tireSolver';

export interface VehicleControlsInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  nitro: boolean;
  transmissionMode?: 'auto' | 'manual';
  manualShiftDelta?: -1 | 0 | 1;
}

export interface WheelRaySample {
  hit: boolean;
  /** Distance from suspension mount origin down to ground hit point. */
  hitDistance: number;
  surfaceFriction: number;
  surfaceType?: SurfaceType;
  rollingResistanceN?: number;
}

export interface WheelForceResult {
  mountLocal: [number, number, number];
  /** Force vector in chassis-local coordinates (Newtons). */
  forceLocal: [number, number, number];
  grounded: boolean;
  compression: number;
  visualOffsetY: number;
  slipAngleDeg: number;
  slipRatio: number;
}

export interface VehicleDynamicState {
  rpm: number;
  rpmNormalized: number;
  gear: number; // -1 = R, 0 = N, 1..6 = forward
  nitroRemainingSec: number;
  nitroActive: boolean;
  nitroDepletedLock?: boolean;
  steerAngle: number;
  wheelSpin: number;
  suspensionCompressions: [number, number, number, number];
  wheelGrounded: [boolean, boolean, boolean, boolean];
  slipAngleDeg: number;
  lateralSlipIntensity: number;
  speedKmh: number;
  braking: boolean;
  reversing: boolean;
  surfaceType: SurfaceType;
  prevForwardVelMs?: number;
  prevLateralVelMs?: number;
  longitudinalG?: number;
  lateralG?: number;
}

export interface VehiclePhysicsStepResult {
  nextState: VehicleDynamicState;
  wheelForces: [
    WheelForceResult,
    WheelForceResult,
    WheelForceResult,
    WheelForceResult,
  ];
  chassisDragForceLocal: [number, number, number];
  chassisDownforceLocal: number;
  stabilizingTorqueLocal: [number, number, number];
  groundedCount: number;
}

export function getVisualCenterY(config: VehiclePhysicsConfig): number {
  return config.chassisDimensions[1] * 0.5 + 0.14;
}

export function getWheelMountsLocal(
  config: VehiclePhysicsConfig,
): [
  [number, number, number],
  [number, number, number],
  [number, number, number],
  [number, number, number],
] {
  const halfTrack = config.trackWidth * 0.5;
  const halfBase = config.wheelbase * 0.5;
  const visualCenterY = getVisualCenterY(config);
  const rayOriginY =
    -visualCenterY + config.wheelRadius + config.suspensionRestLength;

  return [
    [-halfTrack, rayOriginY, -halfBase], // FL
    [halfTrack, rayOriginY, -halfBase], // FR
    [-halfTrack, rayOriginY, halfBase], // RL
    [halfTrack, rayOriginY, halfBase], // RR
  ];
}

export function createInitialVehicleState(
  config: VehiclePhysicsConfig,
): VehicleDynamicState {
  return {
    rpm: config.idleRpm,
    rpmNormalized: 0.12,
    gear: 1,
    nitroRemainingSec: config.nitroCapacitySec,
    nitroActive: false,
    nitroDepletedLock: false,
    steerAngle: 0,
    wheelSpin: 0,
    suspensionCompressions: [0, 0, 0, 0],
    wheelGrounded: [false, false, false, false],
    slipAngleDeg: 0,
    lateralSlipIntensity: 0,
    speedKmh: 0,
    braking: false,
    reversing: false,
    surfaceType: 'asphalt',
    prevForwardVelMs: 0,
    prevLateralVelMs: 0,
    longitudinalG: 0,
    lateralG: 0,
  };
}

/**
 * Computes engine torque multiplier as a smooth function of normalized RPM [0..1].
 */
function evaluateTorqueCurve(rpmNorm: number): number {
  // Generous launch torque (0.72 at idle) peaking at 1.0 around 0.65, tapering gently to 0.84 at redline
  if (rpmNorm < 0.65) {
    return 0.72 + (rpmNorm / 0.65) * 0.28;
  }
  return 1.0 - ((rpmNorm - 0.65) / 0.35) * 0.16;
}

export function computeTransmissionAndEngine(
  config: VehiclePhysicsConfig,
  forwardSpeedMs: number,
  currentGear: number,
  currentRpm: number,
  throttle: number,
  brake: number,
  nitroActive: boolean,
  dt: number,
  transmissionMode: 'auto' | 'manual' = 'auto',
  manualShiftDelta: -1 | 0 | 1 = 0,
): {
  gear: number;
  rpm: number;
  rpmNormalized: number;
  totalDriveForceN: number;
  reversing: boolean;
  braking: boolean;
} {
  const safeFwd = Number.isFinite(forwardSpeedMs) ? forwardSpeedMs : 0;
  const safeCurrentRpm = Number.isFinite(currentRpm)
    ? currentRpm
    : config.idleRpm;
  const safeThrottle = Number.isFinite(throttle)
    ? Math.min(1, Math.max(0, throttle))
    : 0;
  const safeBrake = Number.isFinite(brake)
    ? Math.min(1, Math.max(0, brake))
    : 0;
  const safeDt = Number.isFinite(dt) ? Math.max(0.001, dt) : 1 / 60;

  const wheelCirc = Math.max(0.5, 2 * Math.PI * config.wheelRadius);
  const wheelRpmFromSpeed = (Math.abs(safeFwd) / wheelCirc) * 60;
  const topSpeedMs =
    (config.topSpeedKmh / 3.6) * (nitroActive ? 1.12 : 1.0);

  let gear = Number.isFinite(currentGear) ? currentGear : 1;
  let reversing = false;
  let braking = false;

  if (transmissionMode === 'manual') {
    if (manualShiftDelta !== 0) {
      gear = Math.max(-1, Math.min(config.gearRatios.length, gear + manualShiftDelta));
    }
    if (gear === -1) {
      reversing = safeBrake > 0.1 || safeFwd < -0.5;
      if (safeBrake > 0.1 && safeFwd > 1.2) {
        braking = true;
      }
    } else if (safeBrake > 0.1) {
      braking = true;
    }
  } else {
    // Automatic reverse vs forward driving intent
    if (safeBrake > 0.1 && safeFwd < 1.2) {
      gear = -1;
      reversing = true;
    } else if (safeBrake > 0.1 && safeFwd >= 1.2) {
      braking = true;
      if (gear < 1) gear = 1;
    } else if (safeThrottle > 0.05 && gear < 1) {
      gear = 1;
    } else if (gear === 0) {
      gear = 1;
    }
  }

  let targetRpm = config.idleRpm;
  let totalDriveForceN = 0;

  if (gear === -1) {
    // Reverse gear
    const revRatio = config.gearRatios[0] * 0.9;
    const revInput = transmissionMode === 'manual' ? Math.max(safeThrottle, safeBrake) : safeBrake;
    targetRpm = Math.max(
      config.idleRpm + revInput * 1800,
      wheelRpmFromSpeed * revRatio * config.finalDrive,
    );
    targetRpm = Math.min(config.redlineRpm * 0.85, targetRpm);
    const reverseLimitMs = 18; // ~65 km/h max reverse
    if (revInput > 0.05 && Math.abs(safeFwd) < reverseLimitMs && !(transmissionMode === 'manual' && safeBrake > 0.1 && safeFwd > 1.2)) {
      const wheelTorque =
        config.maxEngineTorqueNm *
        0.72 *
        revRatio *
        config.finalDrive *
        revInput;
      totalDriveForceN = -(wheelTorque / config.wheelRadius) * 0.32;
    }
  } else if (gear === 0) {
    // Neutral gear (manual): free-revving without drive force
    targetRpm =
      config.idleRpm +
      safeThrottle * (config.redlineRpm - config.idleRpm) * 0.88;
    totalDriveForceN = 0;
  } else {
    // Forward gears 1..N
    const ratioIdx = Math.min(
      config.gearRatios.length - 1,
      Math.max(0, gear - 1),
    );
    const ratio = config.gearRatios[ratioIdx];
    const speedRpm = wheelRpmFromSpeed * ratio * config.finalDrive;

    // Automatic shifting (disabled in manual mode)
    if (transmissionMode === 'auto') {
      if (
        speedRpm > config.redlineRpm * 0.9 &&
        gear < config.gearRatios.length &&
        safeThrottle > 0.1
      ) {
        gear += 1;
      } else if (speedRpm < config.redlineRpm * 0.36 && gear > 1) {
        gear -= 1;
      }
    }

    const activeRatio =
      config.gearRatios[
        Math.min(config.gearRatios.length - 1, Math.max(0, gear - 1))
      ];
    const gearWheelRpm = wheelRpmFromSpeed * activeRatio * config.finalDrive;
    const throttleRev =
      safeThrottle * (config.redlineRpm - config.idleRpm) * 0.28 +
      (nitroActive ? 650 : 0);
    targetRpm = Math.min(
      config.redlineRpm,
      Math.max(config.idleRpm + throttleRev, gearWheelRpm),
    );

    const manualRevLimited =
      transmissionMode === 'manual' && gearWheelRpm > config.redlineRpm * 1.02;

    if (safeThrottle > 0.02 && safeFwd < topSpeedMs && !manualRevLimited) {
      const rpmNorm =
        (targetRpm - config.idleRpm) /
        Math.max(1, config.redlineRpm - config.idleRpm);
      const torqueCurve = evaluateTorqueCurve(Math.min(1, Math.max(0, rpmNorm)));
      const nitroMult = nitroActive ? config.nitroTorqueBoost : 1.0;

      // Soft top-speed taper in top 8% of speed range
      let speedLimiter = 1.0;
      if (safeFwd > topSpeedMs * 0.92) {
        speedLimiter = Math.max(
          0,
          1 - (safeFwd - topSpeedMs * 0.92) / (topSpeedMs * 0.08),
        );
      }

      // Scale effective gearing force for responsive arcade-sim acceleration across all 6 classes
      const engineTorque =
        config.maxEngineTorqueNm *
        torqueCurve *
        nitroMult *
        safeThrottle *
        speedLimiter;
      const wheelTorque = engineTorque * activeRatio * config.finalDrive * 0.62;
      totalDriveForceN = wheelTorque / Math.max(0.2, config.wheelRadius);
    } else if (safeThrottle <= 0.02 && safeFwd > 3) {
      // Engine braking drag proportional to RPM and gear ratio
      const rpmFrac = Math.min(
        1,
        Math.max(0, (targetRpm - config.idleRpm) / Math.max(1, config.redlineRpm - config.idleRpm)),
      );
      totalDriveForceN = -rpmFrac * activeRatio * 145;
    }
  }

  const rpmBlend = 1 - Math.exp(-12 * safeDt);
  const rpm = safeCurrentRpm + (targetRpm - safeCurrentRpm) * rpmBlend;
  const rpmNormalized = Math.min(
    1,
    Math.max(
      0,
      (rpm - config.idleRpm) / Math.max(1, config.redlineRpm - config.idleRpm),
    ),
  );

  return {
    gear,
    rpm: Number.isFinite(rpm) ? rpm : config.idleRpm,
    rpmNormalized: Number.isFinite(rpmNormalized) ? rpmNormalized : 0,
    totalDriveForceN: Number.isFinite(totalDriveForceN) ? totalDriveForceN : 0,
    reversing,
    braking,
  };
}

export function stepVehiclePhysics(
  config: VehiclePhysicsConfig,
  prevState: VehicleDynamicState,
  controls: VehicleControlsInput,
  wheelSamples: [WheelRaySample, WheelRaySample, WheelRaySample, WheelRaySample],
  linearVelLocal: [number, number, number],
  angularVelLocal: [number, number, number],
  dt: number,
  isRaining = false,
): VehiclePhysicsStepResult {
  const safeDt = Number.isFinite(dt)
    ? Math.min(0.05, Math.max(0.001, dt))
    : 1 / 60;

  const safeThrottle = Number.isFinite(controls.throttle)
    ? Math.min(1, Math.max(0, controls.throttle))
    : 0;
  const safeBrake = Number.isFinite(controls.brake)
    ? Math.min(1, Math.max(0, controls.brake))
    : 0;
  const safeSteer = Number.isFinite(controls.steer)
    ? Math.min(1, Math.max(-1, controls.steer))
    : 0;

  // Local chassis velocity: forward is -Z, right is +X, up is +Y
  const vx = Number.isFinite(linearVelLocal[0]) ? linearVelLocal[0] : 0;
  const vz = Number.isFinite(linearVelLocal[2]) ? linearVelLocal[2] : 0;
  const wy = Number.isFinite(angularVelLocal[1]) ? angularVelLocal[1] : 0;
  const forwardSpeedMs = -vz;
  const lateralSpeedMs = vx;
  const speedMs = Math.hypot(vx, vz);
  const speedKmh = speedMs * 3.6;

  // Nitro management with depletion hysteresis (no recharge while held, no ON/OFF flicker)
  let nitroRemainingSec = Number.isFinite(prevState.nitroRemainingSec)
    ? Math.max(0, Math.min(config.nitroCapacitySec, prevState.nitroRemainingSec))
    : config.nitroCapacitySec;
  let nitroDepletedLock = Boolean(prevState.nitroDepletedLock);
  const nitroRearmSec = Math.min(0.35, config.nitroCapacitySec * 0.5);

  if (nitroRemainingSec <= 0.02) {
    nitroDepletedLock = true;
  }
  if (!controls.nitro) {
    nitroRemainingSec = Math.min(
      config.nitroCapacitySec,
      nitroRemainingSec + safeDt * 0.28,
    );
    if (nitroDepletedLock && nitroRemainingSec >= nitroRearmSec) {
      nitroDepletedLock = false;
    }
  }

  const wantsNitro =
    !nitroDepletedLock &&
    controls.nitro &&
    safeThrottle > 0.1 &&
    nitroRemainingSec > 0.02;
  const nitroActive = wantsNitro;
  if (nitroActive) {
    nitroRemainingSec = Math.max(0, nitroRemainingSec - safeDt);
    if (nitroRemainingSec <= 0.02) {
      nitroDepletedLock = true;
    }
  }

  // Speed-sensitive steering with smooth interpolation
  const prevSteerAngle = Number.isFinite(prevState.steerAngle)
    ? prevState.steerAngle
    : 0;
  const speedFactor = Math.min(1, speedKmh / Math.max(60, config.topSpeedKmh));
  const steerLimit =
    config.maxSteerRad *
    (1 - speedFactor * (1 - config.highSpeedSteerFactor));
  const targetSteerAngle = safeSteer * steerLimit;
  const steerResponse = safeSteer !== 0 ? 9.5 : 12.5;
  const steerAlpha = 1 - Math.exp(-steerResponse * safeDt);
  const steerAngle =
    prevSteerAngle + (targetSteerAngle - prevSteerAngle) * steerAlpha;

  // Transmission & engine force
  const engine = computeTransmissionAndEngine(
    config,
    forwardSpeedMs,
    prevState.gear,
    prevState.rpm,
    safeThrottle,
    safeBrake,
    nitroActive,
    safeDt,
    controls.transmissionMode ?? 'auto',
    controls.manualShiftDelta ?? 0,
  );

  // Longitudinal & lateral chassis acceleration for dynamic weight transfer
  const prevFwd = Number.isFinite(prevState.prevForwardVelMs)
    ? prevState.prevForwardVelMs!
    : forwardSpeedMs;
  const prevLat = Number.isFinite(prevState.prevLateralVelMs)
    ? prevState.prevLateralVelMs!
    : lateralSpeedMs;
  const rawLongAccel = Math.max(-18, Math.min(18, (forwardSpeedMs - prevFwd) / safeDt));
  const rawLatAccel = Math.max(-18, Math.min(18, (lateralSpeedMs - prevLat) / safeDt));
  const cgHeight = Math.max(0.32, config.chassisDimensions[1] * 0.36);
  // Positive longAccel transfers load to rear wheels; positive latAccel (rightward) transfers load to left wheels
  const weightTransferLong =
    (config.massKg * rawLongAccel * cgHeight) / Math.max(1.5, config.wheelbase);
  const weightTransferLat =
    (config.massKg * rawLatAccel * cgHeight) / Math.max(1.0, config.trackWidth);
  const perWheelLongShift = weightTransferLong * 0.25;
  const perWheelLatShift = weightTransferLat * 0.25;

  // Per-wheel drive distribution
  let frontDriveRatio = 0;
  let rearDriveRatio = 1;
  if (config.driveType === 'AWD') {
    frontDriveRatio = 0.42;
    rearDriveRatio = 0.58;
  } else if (config.driveType === 'FWD') {
    frontDriveRatio = 1;
    rearDriveRatio = 0;
  }
  const perFrontDriveN = (engine.totalDriveForceN * frontDriveRatio) * 0.5;
  const perRearDriveN = (engine.totalDriveForceN * rearDriveRatio) * 0.5;
  const perWheelBrakeN = engine.braking
    ? config.brakeForceN * safeBrake * 0.25
    : 0;

  // Compute suspension compressions first so we can apply anti-roll forces
  const mounts = getWheelMountsLocal(config);
  const maxRayHit = config.suspensionRestLength + config.wheelRadius;

  const rawCompressions: [number, number, number, number] = [0, 0, 0, 0];
  const groundedArr: [boolean, boolean, boolean, boolean] = [
    false,
    false,
    false,
    false,
  ];
  const safeFrictions: [number, number, number, number] = [1, 1, 1, 1];
  let groundedCount = 0;
  let dominantSurface: SurfaceType = isRaining ? 'wet' : 'asphalt';
  let avgRollingResistanceN = 95;
  let rollingSum = 0;

  for (let i = 0; i < 4; i++) {
    const sample = wheelSamples[i];
    safeFrictions[i] =
      sample && Number.isFinite(sample.surfaceFriction)
        ? sample.surfaceFriction
        : 1.0;
    if (sample?.surfaceType && i === 2) {
      dominantSurface = sample.surfaceType;
    }
    if (
      sample &&
      sample.hit &&
      Number.isFinite(sample.hitDistance) &&
      sample.hitDistance <= maxRayHit + 0.02
    ) {
      groundedArr[i] = true;
      groundedCount++;
      rollingSum +=
        sample.rollingResistanceN && Number.isFinite(sample.rollingResistanceN)
          ? sample.rollingResistanceN
          : 95;
      const comp = Math.max(
        0,
        Math.min(config.suspensionTravel, maxRayHit - sample.hitDistance),
      );
      rawCompressions[i] = comp;
    } else {
      rawCompressions[i] = 0;
    }
  }
  if (groundedCount > 0) {
    avgRollingResistanceN = rollingSum / groundedCount;
  }

  // Anti-roll bar across front [0,1] and rear [2,3] axles
  const antiRollStiffness = config.suspensionStiffness * 0.32;
  const frontRollDiff = rawCompressions[0] - rawCompressions[1];
  const rearRollDiff = rawCompressions[2] - rawCompressions[3];
  const antiRollOffsets = [
    frontRollDiff * antiRollStiffness,
    -frontRollDiff * antiRollStiffness,
    rearRollDiff * antiRollStiffness,
    -rearRollDiff * antiRollStiffness,
  ];

  const cosS = Math.cos(steerAngle);
  const sinS = Math.sin(steerAngle);
  const wheelMassShareKg = config.massKg * 0.25;

  const wheelForces: WheelForceResult[] = [];
  let slipSumDeg = 0;
  let maxSlipRatio = 0;

  for (let i = 0; i < 4; i++) {
    const isFront = i < 2;
    const isRear = !isFront;
    const mount = mounts[i];
    const grounded = groundedArr[i];
    const comp = rawCompressions[i];
    const rawPrevComp = prevState.suspensionCompressions[i];
    const prevComp = Number.isFinite(rawPrevComp) ? rawPrevComp : 0;

    // Visual wheel travel relative to rest axle height (comp >= 0 lifts wheel up from unloaded rest so tire bottom sits flush at groundY)
    const visualOffsetY = grounded
      ? Math.max(0, Math.min(config.suspensionTravel * 0.95, comp))
      : -Math.min(0.1, config.suspensionTravel * 0.45);

    if (!grounded) {
      wheelForces.push({
        mountLocal: mount,
        forceLocal: [0, 0, 0],
        grounded: false,
        compression: 0,
        visualOffsetY,
        slipAngleDeg: 0,
        slipRatio: 0,
      });
      continue;
    }

    const compVel = (comp - prevComp) / safeDt;
    let springForceY =
      config.suspensionStiffness * comp +
      config.suspensionDamping * compVel +
      antiRollOffsets[i];
    springForceY = Number.isFinite(springForceY)
      ? Math.max(0, Math.min(config.massKg * 28, springForceY))
      : 0;

    // Wheel contact point velocity in local chassis space: v_point = v_cm + omega x r
    const rx = mount[0];
    const rz = mount[2];
    // (0, wy, 0) x (rx, 0, rz) = (wy * rz, 0, -wy * rx)
    const pointVx = vx + wy * rz;
    const pointVz = vz - wy * rx;

    // Project onto wheel forward & right axes
    const wheelCos = isFront ? cosS : 1;
    const wheelSin = isFront ? sinS : 0;
    // wheelForward = (-wheelSin, 0, -wheelCos), wheelRight = (wheelCos, 0, -wheelSin)
    const wForwardVel = pointVx * -wheelSin + pointVz * -wheelCos;
    const wRightVel = pointVx * wheelCos + pointVz * -wheelSin;

    const isLeft = i === 0 || i === 2;
    const wheelLongDelta = isFront ? -perWheelLongShift : perWheelLongShift;
    const wheelLatDelta = isLeft ? perWheelLatShift : -perWheelLatShift;
    const tireNormalLoadN = Math.max(
      0,
      Math.min(config.massKg * 30, springForceY + wheelLongDelta + wheelLatDelta),
    );

    const tireOut = solveWheelTireForces({
      normalLoadN: tireNormalLoadN,
      localForwardVel: wForwardVel,
      localRightVel: wRightVel,
      driveForceN: isFront ? perFrontDriveN : perRearDriveN,
      brakeForceN: perWheelBrakeN,
      handbrake: controls.handbrake,
      isRear,
      lateralGripMu: config.lateralGripMu,
      driftGripMultiplier: config.driftGripMultiplier,
      surfaceFriction: safeFrictions[i],
      isRaining,
      wheelMassShareKg,
      dt: safeDt,
    });

    // Convert wheel-frame forces back to chassis-local X/Z
    const fxLocal =
      tireOut.longitudinalForceN * -wheelSin + tireOut.lateralForceN * wheelCos;
    const fzLocal =
      tireOut.longitudinalForceN * -wheelCos + tireOut.lateralForceN * -wheelSin;

    slipSumDeg += Math.abs(tireOut.slipAngleDeg);
    if (tireOut.slipRatio > maxSlipRatio) {
      maxSlipRatio = tireOut.slipRatio;
    }

    wheelForces.push({
      mountLocal: mount,
      forceLocal: [
        Number.isFinite(fxLocal) ? fxLocal : 0,
        springForceY,
        Number.isFinite(fzLocal) ? fzLocal : 0,
      ],
      grounded: true,
      compression: comp,
      visualOffsetY,
      slipAngleDeg: tireOut.slipAngleDeg,
      slipRatio: tireOut.slipRatio,
    });
  }

  // Chassis-level slip angle for drift scoring
  const chassisSlipDeg =
    speedKmh >= 8
      ? (Math.atan2(lateralSpeedMs, Math.max(Math.abs(forwardSpeedMs), 1.5)) *
          180) /
        Math.PI
      : 0;

  // Aerodynamic drag, surface rolling resistance, and downforce
  const dragMag =
    0.5 * 1.225 * config.aeroDragCoeff * 2.2 * speedMs * speedMs +
    (groundedCount > 0 && speedMs > 0.5 ? avgRollingResistanceN : 0);
  const chassisDragForceLocal: [number, number, number] =
    speedMs > 0.2
      ? [(-vx / speedMs) * dragMag, 0, (-vz / speedMs) * dragMag]
      : [0, 0, 0];
  const chassisDownforceLocal =
    -0.5 *
    1.225 *
    config.downforceCoeff *
    2.4 *
    forwardSpeedMs *
    Math.abs(forwardSpeedMs);

  // Subtle yaw damping so drifting settles cleanly when countersteering
  const yawDampTorque = -wy * config.massKg * 0.42;
  const stabilizingTorqueLocal: [number, number, number] = [0, yawDampTorque, 0];

  const prevWheelSpin = Number.isFinite(prevState.wheelSpin)
    ? prevState.wheelSpin
    : 0;
  const wheelSpinDelta =
    (forwardSpeedMs / Math.max(0.2, config.wheelRadius)) * safeDt;

  return {
    nextState: {
      rpm: engine.rpm,
      rpmNormalized: engine.rpmNormalized,
      gear: engine.gear,
      nitroRemainingSec,
      nitroActive,
      nitroDepletedLock,
      steerAngle,
      wheelSpin: prevWheelSpin + wheelSpinDelta,
      suspensionCompressions: rawCompressions,
      wheelGrounded: groundedArr,
      slipAngleDeg: Math.abs(chassisSlipDeg),
      lateralSlipIntensity:
        groundedCount > 0
          ? Math.max(maxSlipRatio, slipSumDeg / groundedCount / 30)
          : 0,
      speedKmh,
      braking: engine.braking,
      reversing: engine.reversing,
      surfaceType: dominantSurface,
      prevForwardVelMs: forwardSpeedMs,
      prevLateralVelMs: lateralSpeedMs,
      longitudinalG: rawLongAccel / 9.81,
      lateralG: rawLatAccel / 9.81,
    },
    wheelForces: wheelForces as [
      WheelForceResult,
      WheelForceResult,
      WheelForceResult,
      WheelForceResult,
    ],
    chassisDragForceLocal,
    chassisDownforceLocal,
    stabilizingTorqueLocal,
    groundedCount,
  };
}
