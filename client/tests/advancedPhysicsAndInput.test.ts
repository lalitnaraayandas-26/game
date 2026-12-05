import { describe, expect, it } from 'vitest';
import {
  applyVehicleUpgrades,
  getRoadDeckHeight,
  getSurfaceProperties,
  getVehicleSpec,
} from '@apex-horizon/shared';
import {
  computeTransmissionAndEngine,
  createInitialVehicleState,
  stepVehiclePhysics,
  type WheelRaySample,
} from '../src/physics/vehiclePhysics';
import { InputManager } from '../src/input/InputManager';

function makeFlatSamples(
  friction = 1.0,
  surfaceType: 'asphalt' | 'wet' | 'gravel' | 'dirt' = 'asphalt',
  rollingResistanceN = 95,
): [WheelRaySample, WheelRaySample, WheelRaySample, WheelRaySample] {
  const s: WheelRaySample = {
    hit: true,
    hitDistance: 0.45,
    surfaceFriction: friction,
    surfaceType,
    rollingResistanceN,
  };
  return [s, s, s, s];
}

describe('Manual Transmission, Weight Transfer, Upgrades & Surface Handling', () => {
  it('supports manual gear shifting up/down and enforces redline fuel cutoff', () => {
    const spec = getVehicleSpec('sports');
    // Shift up from gear 1 to gear 2 in manual mode
    const shiftedUp = computeTransmissionAndEngine(
      spec.physics,
      14,
      1,
      5000,
      1,
      0,
      false,
      1 / 60,
      'manual',
      1,
    );
    expect(shiftedUp.gear).toBe(2);

    // At very high speed in 1st gear (> redline), manual mode cuts drive force
    const overRev = computeTransmissionAndEngine(
      spec.physics,
      45, // ~162 km/h in 1st gear far exceeds redline
      1,
      spec.physics.redlineRpm,
      1,
      0,
      false,
      1 / 60,
      'manual',
      0,
    );
    expect(overRev.gear).toBe(1);
    expect(overRev.totalDriveForceN).toBe(0);

    // Shift down into neutral (0) produces zero drive force
    const neutral = computeTransmissionAndEngine(
      spec.physics,
      0,
      1,
      1000,
      1,
      0,
      false,
      1 / 60,
      'manual',
      -1,
    );
    expect(neutral.gear).toBe(0);
    expect(neutral.totalDriveForceN).toBe(0);
  });

  it('produces longitudinal weight transfer under hard braking/acceleration and lateral transfer under cornering', () => {
    const spec = getVehicleSpec('sports');
    const prev = {
      ...createInitialVehicleState(spec.physics),
      prevForwardVelMs: 30,
      prevLateralVelMs: 0,
    };
    const samples = makeFlatSamples();

    // Hard braking from 30 m/s to 18 m/s (-12 m/s delta) transfers load forward & yields negative longitudinalG
    const res = stepVehiclePhysics(
      spec.physics,
      prev,
      {
        throttle: 0,
        brake: 1,
        steer: 0.5,
        handbrake: false,
        nitro: false,
        transmissionMode: 'auto',
      },
      samples,
      [4, 0, -18],
      [0, 0.4, 0],
      0.1,
      false,
    );

    expect(res.nextState.longitudinalG).toBeLessThan(-1.0);
    expect(res.nextState.lateralG).toBeGreaterThan(1.0);
    expect(Number.isFinite(res.wheelForces[0].forceLocal[1])).toBe(true);
  });

  it('classifies asphalt, wet roads, countryside gravel, and off-road dirt with distinct friction', () => {
    const cityRoad = getRoadDeckHeight(0, 2.0, 140);
    expect(cityRoad.onRoad).toBe(true);
    const dryAsphalt = getSurfaceProperties(cityRoad, false);
    const wetAsphalt = getSurfaceProperties(cityRoad, true);
    expect(dryAsphalt.surfaceType).toBe('asphalt');
    expect(wetAsphalt.surfaceType).toBe('wet');
    expect(wetAsphalt.frictionMultiplier).toBeLessThan(dryAsphalt.frictionMultiplier);

    // Countryside rural road point (-920, 6.6, 0)
    const ruralDeck = getRoadDeckHeight(-920, 6.6, 0);
    const gravelSurf = getSurfaceProperties(ruralDeck, false);
    expect(['gravel', 'dirt']).toContain(gravelSurf.surfaceType);
    expect(gravelSurf.frictionMultiplier).toBeLessThan(dryAsphalt.frictionMultiplier);
    expect(gravelSurf.rollingResistanceN).toBeGreaterThan(dryAsphalt.rollingResistanceN);
  });

  it('scales vehicle physics deterministically with performance upgrades', () => {
    const base = getVehicleSpec('sports').physics;
    const upgraded = applyVehicleUpgrades(base, {
      engineLevel: 3,
      turboLevel: 2,
      tiresLevel: 3,
      brakesLevel: 2,
      suspensionLevel: 2,
    });
    expect(upgraded.maxEngineTorqueNm).toBeGreaterThan(base.maxEngineTorqueNm);
    expect(upgraded.topSpeedKmh).toBeGreaterThan(base.topSpeedKmh);
    expect(upgraded.lateralGripMu).toBeGreaterThan(base.lateralGripMu);
    expect(upgraded.brakeForceN).toBeGreaterThan(base.brakeForceN);
    expect(upgraded.suspensionStiffness).toBeGreaterThan(base.suspensionStiffness);
  });

  it('reads keyboard and gamepad controls safely in InputManager', () => {
    const im = new InputManager();
    im.handleKeyDown({ code: 'KeyW' });
    const controls = im.getPlayerControls(0, 'free_roam');
    const trans = im.getTransmissionInput(0, 'free_roam');
    expect(controls.throttle).toBe(1);
    expect(trans.transmissionMode).toBe('auto');
    expect(im.isGamepadConnected(0)).toBe(false);
    im.clear();
  });
});
