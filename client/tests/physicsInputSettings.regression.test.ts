import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHUNK_MAX,
  CHUNK_MIN,
  VEHICLE_CATALOG,
  VEHICLE_IDS,
} from '@apex-horizon/shared';
import {
  createInitialVehicleState,
  stepVehiclePhysics,
  type WheelRaySample,
} from '../src/physics/vehiclePhysics';
import { solveWheelTireForces } from '../src/physics/tireSolver';
import { InputManager } from '../src/input/InputManager';
import { computeActiveChunkSet } from '../src/world/chunkUtils';
import { useGameStore } from '../src/state/gameStore';
import { useSettingsStore } from '../src/state/settingsStore';

function makeGroundedSamples(cfg: (typeof VEHICLE_CATALOG)['sports']['physics']): [
  WheelRaySample,
  WheelRaySample,
  WheelRaySample,
  WheelRaySample,
] {
  const sag = (cfg.massKg * 9.81) / (4 * cfg.suspensionStiffness);
  const hitDist = cfg.suspensionRestLength + cfg.wheelRadius - sag;
  return [
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
    { hit: true, hitDistance: hitDist, surfaceFriction: 1.0 },
  ];
}

describe('Physics, Chunk Streaming, Input & Settings Regressions', () => {
  beforeEach(() => {
    useSettingsStore.getState().resetBindings();
    useSettingsStore.getState().applyPreset('high');
    useGameStore.getState().setMode('free_roam');
    useGameStore.getState().setScreen('hud');
    useGameStore.getState().setPaused(false);
  });

  it('guards stepVehiclePhysics and solveWheelTireForces against NaN/Infinity and zero/negative dt', () => {
    const cfg = VEHICLE_CATALOG.sports.physics;
    const state = createInitialVehicleState(cfg);
    const samples = makeGroundedSamples(cfg);

    // Zero & negative dt must remain finite
    for (const dt of [0, -0.5, 10]) {
      const res = stepVehiclePhysics(
        cfg,
        state,
        { throttle: 1, brake: 0, steer: 0.5, handbrake: false, nitro: true },
        samples,
        [0, 0, -20],
        [0, 0, 0],
        dt,
      );
      expect(Number.isFinite(res.nextState.speedKmh)).toBe(true);
      expect(Number.isFinite(res.nextState.rpm)).toBe(true);
      expect(Number.isFinite(res.nextState.steerAngle)).toBe(true);
    }

    // NaN dt & Infinity velocity must not poison outputs
    const nanDtRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      samples,
      [0, 0, -15],
      [0, 0, 0],
      NaN,
    );
    expect(Number.isFinite(nanDtRes.nextState.rpm)).toBe(true);
    expect(Number.isFinite(nanDtRes.wheelForces[0].forceLocal[2])).toBe(true);

    const infVelRes = stepVehiclePhysics(
      cfg,
      state,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      samples,
      [0, 0, -Infinity],
      [0, 0, 0],
      1 / 60,
    );
    expect(Number.isFinite(infVelRes.chassisDragForceLocal[2])).toBe(true);

    const nanTire = solveWheelTireForces({
      normalLoadN: NaN,
      localForwardVel: 10,
      localRightVel: 2,
      driveForceN: 1000,
      brakeForceN: 0,
      handbrake: false,
      isRear: true,
      lateralGripMu: 1.2,
      driftGripMultiplier: 0.6,
      surfaceFriction: 1.0,
      isRaining: false,
      wheelMassShareKg: 350,
      dt: 1 / 60,
    });
    expect(Number.isFinite(nanTire.longitudinalForceN)).toBe(true);
    expect(Number.isFinite(nanTire.lateralForceN)).toBe(true);
  });

  it('does not flicker nitroActive ON/OFF every few frames once nitro is depleted while button is held', () => {
    const cfg = VEHICLE_CATALOG.sports.physics;
    let state = createInitialVehicleState(cfg);
    state.nitroRemainingSec = 0.04; // ~2.4 frames left at 60fps
    const samples = makeGroundedSamples(cfg);

    let transitionsAfterDepletion = 0;
    let sawDepleted = false;
    let prevActive = true;

    for (let i = 0; i < 30; i++) {
      const res = stepVehiclePhysics(
        cfg,
        state,
        { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true },
        samples,
        [0, 0, -30],
        [0, 0, 0],
        1 / 60,
      );
      state = res.nextState;
      if (!state.nitroActive) {
        sawDepleted = true;
      } else if (sawDepleted && !prevActive) {
        transitionsAfterDepletion++;
      }
      prevActive = state.nitroActive;
    }

    expect(sawDepleted).toBe(true);
    expect(transitionsAfterDepletion).toBe(0);
  });

  it('produces drift-capable slip angles under handbrake+steer across all 6 vehicle classes', () => {
    const dt = 1 / 60;
    for (const id of VEHICLE_IDS) {
      const cfg = VEHICLE_CATALOG[id].physics;
      let st = createInitialVehicleState(cfg);
      const samples = makeGroundedSamples(cfg);
      let vx = 0;
      let vz = -25;
      let wy = 0;
      let maxSlip = 0;

      for (let i = 0; i < 30; i++) {
        const res = stepVehiclePhysics(
          cfg,
          st,
          { throttle: 0.4, brake: 0, steer: 1, handbrake: true, nitro: false },
          samples,
          [vx, 0, vz],
          [0, wy, 0],
          dt,
        );
        st = res.nextState;
        maxSlip = Math.max(maxSlip, st.slipAngleDeg);
        let fx = res.chassisDragForceLocal[0];
        let fz = res.chassisDragForceLocal[2];
        let ty = res.stabilizingTorqueLocal[1];
        for (const wf of res.wheelForces) {
          fx += wf.forceLocal[0];
          fz += wf.forceLocal[2];
          ty += wf.mountLocal[2] * wf.forceLocal[0] - wf.mountLocal[0] * wf.forceLocal[2];
        }
        vx += (fx / cfg.massKg + wy * vz) * dt;
        vz += (fz / cfg.massKg - wy * vx) * dt;
        wy += (ty / (cfg.massKg * 2.2)) * dt;
      }

      expect(maxSlip).toBeGreaterThanOrEqual(12);
    }
  });

  it('isolates all 11 P1/P2 bindings in local_multiplayer and preserves settings without silent downgrade', () => {
    const manager = new InputManager();
    useGameStore.getState().setMode('local_multiplayer');

    // P2-only edge keys must not trigger P1 actions in local_multiplayer
    for (const p2Code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Period', 'Semicolon', 'Backspace', 'BracketLeft', 'BracketRight', 'Numpad0', 'NumpadEnter']) {
      manager.handleKeyDown({ code: p2Code });
    }
    expect(manager.getPlayerControls(0, 'local_multiplayer')).toEqual({
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: false,
      nitro: false,
    });
    expect(manager.consumeActionJustPressed(0, 'camera', 'local_multiplayer')).toBe(false);
    expect(manager.consumeActionJustPressed(0, 'headlights', 'local_multiplayer')).toBe(false);
    expect(manager.consumeActionJustPressed(0, 'reset', 'local_multiplayer')).toBe(false);
    expect(manager.consumeActionJustPressed(0, 'indicatorLeft', 'local_multiplayer')).toBe(false);
    expect(manager.consumeActionJustPressed(0, 'indicatorRight', 'local_multiplayer')).toBe(false);

    // Online multiplayer allows arrow alias for single local driver (slot 0)
    expect(manager.getPlayerControls(0, 'online_multiplayer').throttle).toBe(1);

    // Settings clamp resolutionScale, wrap timeOfDay, and never silently lower preset
    const s = useSettingsStore.getState();
    s.applyPreset('ultra');
    s.setWeather('rain');
    s.setTimeOfDay(-3);
    expect(useSettingsStore.getState().preset).toBe('ultra');
    expect(useSettingsStore.getState().timeOfDay).toBe(21);
    s.setSetting('resolutionScale', 0.1);
    expect(useSettingsStore.getState().resolutionScale).toBe(0.5);
    expect(useSettingsStore.getState().preset).toBe('custom');
  });

  it('handles NaN, out-of-world focus points, and zero radius safely in computeActiveChunkSet', () => {
    const nanIgnored = computeActiveChunkSet([[NaN, 0, NaN], [0, 0, 0]], 0);
    expect(nanIgnored.map((c) => c.key)).toEqual(['0,0']);

    const clamped = computeActiveChunkSet([[-9999, 0, 9999]], 1);
    expect(clamped.every((c) => c.cx >= CHUNK_MIN && c.cx <= CHUNK_MAX && c.cz >= CHUNK_MIN && c.cz <= CHUNK_MAX)).toBe(true);
    expect(clamped.some((c) => c.key === `${CHUNK_MIN},${CHUNK_MAX}`)).toBe(true);
  });
});
