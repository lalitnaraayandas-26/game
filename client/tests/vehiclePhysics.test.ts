import { describe, expect, it } from 'vitest';
import { VEHICLE_CATALOG, VEHICLE_IDS } from '@apex-horizon/shared';
import {
  evaluatePacejkaLateralMu,
  solveWheelTireForces,
} from '../src/physics/tireSolver';
import {
  createInitialVehicleState,
  stepVehiclePhysics,
  type WheelRaySample,
} from '../src/physics/vehiclePhysics';
import { useSettingsStore } from '../src/state/settingsStore';
import { useRaceStore } from '../src/state/raceStore';

function simulateStraightDrive(
  vehicleId: (typeof VEHICLE_IDS)[number],
  seconds: number,
  nitro = false,
) {
  const cfg = VEHICLE_CATALOG[vehicleId].physics;
  let state = createInitialVehicleState(cfg);
  let forwardSpeedMs = 0;
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  const sag = (cfg.massKg * 9.81) / (4 * cfg.suspensionStiffness);
  const hitDist = cfg.suspensionRestLength + cfg.wheelRadius - sag;
  const samples: [
    WheelRaySample,
    WheelRaySample,
    WheelRaySample,
    WheelRaySample,
  ] = [
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
  ];

  for (let i = 0; i < steps; i++) {
    const res = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro },
      samples,
      [0, 0, -forwardSpeedMs],
      [0, 0, 0],
      dt,
      false,
    );
    state = res.nextState;
    const totalFz =
      res.wheelForces.reduce((acc, w) => acc + w.forceLocal[2], 0) +
      res.chassisDragForceLocal[2];
    // Forward is -Z
    const accelForward = -totalFz / cfg.massKg;
    forwardSpeedMs = Math.max(0, forwardSpeedMs + accelForward * dt);
  }
  return { state, speedKmh: forwardSpeedMs * 3.6 };
}

describe('Vehicle Physics & Tire Solver', () => {
  it('accelerates all 6 vehicle classes cleanly and respects top-speed hierarchy', () => {
    const results = Object.fromEntries(
      VEHICLE_IDS.map((id) => [id, simulateStraightDrive(id, 8.0)]),
    );

    for (const id of VEHICLE_IDS) {
      expect(results[id].speedKmh).toBeGreaterThan(100);
      expect(results[id].state.rpm).toBeGreaterThanOrEqual(
        VEHICLE_CATALOG[id].physics.idleRpm,
      );
      expect(results[id].state.gear).toBeGreaterThanOrEqual(1);
    }

    // Supercar & racing reach higher speeds than SUV after sustained acceleration
    const supercarLong = simulateStraightDrive('supercar', 18.0);
    const suvLong = simulateStraightDrive('suv', 18.0);
    expect(supercarLong.speedKmh).toBeGreaterThan(suvLong.speedKmh);
    expect(suvLong.speedKmh).toBeLessThanOrEqual(
      VEHICLE_CATALOG.suv.physics.topSpeedKmh + 5,
    );
  });

  it('brakes to a stop and engages reverse gear when holding brake at low speed', () => {
    const cfg = VEHICLE_CATALOG.sports.physics;
    let state = createInitialVehicleState(cfg);
    const hitDist = cfg.suspensionRestLength + cfg.wheelRadius - 0.08;
    const samples: [
      WheelRaySample,
      WheelRaySample,
      WheelRaySample,
      WheelRaySample,
    ] = [
      { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
      { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
      { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
      { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    ];

    // Braking from 30 m/s (108 km/h) produces positive +Z deceleration force and braking flag
    const brakeRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false },
      samples,
      [0, 0, -30],
      [0, 0, 0],
      1 / 60,
    );
    const netZ = brakeRes.wheelForces.reduce((s, w) => s + w.forceLocal[2], 0);
    expect(netZ).toBeGreaterThan(2000);
    expect(brakeRes.nextState.braking).toBe(true);
    expect(brakeRes.nextState.reversing).toBe(false);

    // Holding brake near standstill engages reverse gear (-1) and produces +Z backward drive force
    const revRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false },
      samples,
      [0, 0, -0.2],
      [0, 0, 0],
      1 / 60,
    );
    const revZ = revRes.wheelForces.reduce((s, w) => s + w.forceLocal[2], 0);
    expect(revRes.nextState.gear).toBe(-1);
    expect(revRes.nextState.reversing).toBe(true);
    expect(revZ).toBeGreaterThan(500);
  });

  it('computes suspension spring-damper forces when grounded and droops when airborne', () => {
    const cfg = VEHICLE_CATALOG.suv.physics;
    const state = createInitialVehicleState(cfg);
    const maxRay = cfg.suspensionRestLength + cfg.wheelRadius;

    const groundedRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false },
      [
        { hit: true, hitDistance: maxRay - 0.14, surfaceFriction: 1.0 },
        { hit: true, hitDistance: maxRay - 0.14, surfaceFriction: 1.0 },
        { hit: true, hitDistance: maxRay - 0.14, surfaceFriction: 1.0 },
        { hit: true, hitDistance: maxRay - 0.14, surfaceFriction: 1.0 },
      ],
      [0, 0, -10],
      [0, 0, 0],
      1 / 60,
    );
    expect(groundedRes.groundedCount).toBe(4);
    const totalLift = groundedRes.wheelForces.reduce(
      (sum, w) => sum + w.forceLocal[1],
      0,
    );
    expect(totalLift).toBeGreaterThan(cfg.massKg * 9.0);

    const airRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false },
      [
        { hit: false, hitDistance: maxRay, surfaceFriction: 1.0 },
        { hit: false, hitDistance: maxRay, surfaceFriction: 1.0 },
        { hit: false, hitDistance: maxRay, surfaceFriction: 1.0 },
        { hit: false, hitDistance: maxRay, surfaceFriction: 1.0 },
      ],
      [0, 0, -10],
      [0, 0, 0],
      1 / 60,
    );
    expect(airRes.groundedCount).toBe(0);
    for (const wf of airRes.wheelForces) {
      expect(wf.forceLocal).toEqual([0, 0, 0]);
      expect(wf.visualOffsetY).toBeLessThan(0);
    }
  });

  it('reduces rear lateral grip under handbrake and wet rain conditions', () => {
    const normalRearMu = evaluatePacejkaLateralMu(0.25, 1.2, true, false, 0.62);
    const handbrakeRearMu = evaluatePacejkaLateralMu(0.25, 1.2, true, true, 0.62);
    expect(handbrakeRearMu).toBeLessThan(normalRearMu * 0.5);

    const dryTire = solveWheelTireForces({
      normalLoadN: 3500,
      localForwardVel: 20,
      localRightVel: 6,
      driveForceN: 0,
      brakeForceN: 0,
      handbrake: false,
      isRear: true,
      lateralGripMu: 1.2,
      driftGripMultiplier: 0.62,
      surfaceFriction: 1.0,
      isRaining: false,
      wheelMassShareKg: 350,
      dt: 1 / 60,
    });
    const wetTire = solveWheelTireForces({
      normalLoadN: 3500,
      localForwardVel: 20,
      localRightVel: 6,
      driveForceN: 0,
      brakeForceN: 0,
      handbrake: false,
      isRear: true,
      lateralGripMu: 1.2,
      driftGripMultiplier: 0.62,
      surfaceFriction: 1.0,
      isRaining: true,
      wheelMassShareKg: 350,
      dt: 1 / 60,
    });

    expect(Math.abs(wetTire.lateralForceN)).toBeLessThan(
      Math.abs(dryTire.lateralForceN),
    );
    expect(dryTire.slipAngleDeg).toBeGreaterThan(12);
    expect(dryTire.slipRatio).toBeGreaterThan(0.25);
  });

  it('increases speed with nitro boost and consumes nitro capacity', () => {
    const withoutNitro = simulateStraightDrive('muscle', 4.0, false);
    const withNitro = simulateStraightDrive('muscle', 4.0, true);
    expect(withNitro.speedKmh).toBeGreaterThan(withoutNitro.speedKmh + 8);
    expect(withNitro.state.nitroRemainingSec).toBeLessThan(
      VEHICLE_CATALOG.muscle.physics.nitroCapacitySec,
    );
  });

  it('preserves user graphics presets without silent downgrade and drives raceStore standings', () => {
    const settings = useSettingsStore.getState();
    settings.applyPreset('ultra');
    expect(useSettingsStore.getState().preset).toBe('ultra');
    expect(useSettingsStore.getState().getDrawRadiusChunks()).toBe(4);
    expect(useSettingsStore.getState().shadowQuality).toBe('high');

    settings.setSetting('shadowQuality', 'low');
    expect(useSettingsStore.getState().preset).toBe('custom');
    expect(useSettingsStore.getState().drawDistance).toBe('ultra');

    const race = useRaceStore.getState();
    race.initRace({
      mode: 'sprint',
      trackId: 'coastal_sprint',
      participants: [
        { id: 'p1', slot: 0, name: 'Player 1', vehicleClass: 'sports' },
        { id: 'ai', slot: 1, name: 'Rival', isAI: true, vehicleClass: 'supercar' },
      ],
    });
    race.beginRacing(1000);
    race.tickRace(1.0);
    expect(useRaceStore.getState().phase).toBe('racing');
    expect(useRaceStore.getState().elapsedMs).toBeCloseTo(1000, 1);
  });
});
