import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INTERPOLATION_DELAY_MS,
  DEFAULT_MAX_EXTRAPOLATION_MS,
  RemoteInterpolation,
  type RemoteVehicleSnapshot,
} from '../src/network/RemoteInterpolation';

function makeSnapshot(
  overrides: Partial<RemoteVehicleSnapshot> = {},
): RemoteVehicleSnapshot {
  return {
    x: 0,
    y: 2.6,
    z: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    steerAngle: 0,
    wheelSpin: 0,
    speedKmh: 0,
    rpmNormalized: 0.2,
    braking: false,
    reversing: false,
    headlights: false,
    nitroActive: false,
    indicator: 0,
    ...overrides,
  };
}

describe('RemoteInterpolation', () => {
  it('returns null when buffer is empty and clamps single snapshot', () => {
    const interp = new RemoteInterpolation();
    expect(interp.samplePose(1000)).toBeNull();

    interp.pushSnapshot(1000, makeSnapshot({ x: 10, z: 20, speedKmh: 85 }));
    const early = interp.samplePose(900);
    expect(early).not.toBeNull();
    expect(early!.x).toBe(10);
    expect(early!.z).toBe(20);
    expect(early!.speedKmh).toBe(85);
    expect(early!.extrapolatedMs).toBe(0);
  });

  it('interpolates position, telemetry, and shortest-path slerp quaternion smoothly', () => {
    const interp = new RemoteInterpolation();
    // 0 deg yaw -> 90 deg yaw around Y axis
    const halfPi = Math.PI / 2;
    const targetQy = Math.sin(halfPi / 2);
    const targetQw = Math.cos(halfPi / 2);

    interp.pushSnapshot(
      100,
      makeSnapshot({
        x: 0,
        z: 0,
        qy: 0,
        qw: 1,
        steerAngle: 0,
        wheelSpin: 0,
        speedKmh: 60,
        braking: false,
      }),
    );

    // Negate target quaternion to verify shortest-path slerp handles antipodal signs
    interp.pushSnapshot(
      200,
      makeSnapshot({
        x: 20,
        z: -40,
        qy: -targetQy,
        qw: -targetQw,
        steerAngle: 0.4,
        wheelSpin: 10,
        speedKmh: 100,
        braking: true,
      }),
    );

    const mid = interp.samplePose(150)!;
    expect(mid.x).toBeCloseTo(10, 5);
    expect(mid.z).toBeCloseTo(-20, 5);
    expect(mid.steerAngle).toBeCloseTo(0.2, 5);
    expect(mid.wheelSpin).toBeCloseTo(5, 5);
    expect(mid.speedKmh).toBeCloseTo(80, 5);
    expect(mid.extrapolatedMs).toBe(0);

    // At alpha = 0.5, yaw should be 45 deg (Math.PI / 4)
    const expectedQy = Math.sin(Math.PI / 8);
    const expectedQw = Math.cos(Math.PI / 8);
    expect(Math.abs(mid.qy)).toBeCloseTo(expectedQy, 4);
    expect(Math.abs(mid.qw)).toBeCloseTo(expectedQw, 4);
    expect(mid.qx).toBeCloseTo(0, 5);
    expect(mid.qz).toBeCloseTo(0, 5);
  });

  it('bounds velocity extrapolation to <= 200ms', () => {
    expect(DEFAULT_INTERPOLATION_DELAY_MS).toBe(100);
    expect(DEFAULT_MAX_EXTRAPOLATION_MS).toBe(200);

    const interp = new RemoteInterpolation();
    interp.pushSnapshot(1000, makeSnapshot({ x: 0, z: 0, vx: 10, vz: -20 }));
    interp.pushSnapshot(1100, makeSnapshot({ x: 1, z: -2, vx: 10, vz: -20 }));

    // Within 200ms cap (+100ms past last snapshot)
    const ext100 = interp.samplePose(1200)!;
    expect(ext100.extrapolatedMs).toBe(100);
    expect(ext100.x).toBeCloseTo(2, 5);
    expect(ext100.z).toBeCloseTo(-4, 5);

    // Beyond 200ms cap (+600ms past last snapshot -> clamped to 200ms)
    const ext600 = interp.samplePose(1700)!;
    expect(ext600.extrapolatedMs).toBe(200);
    expect(ext600.x).toBeCloseTo(3, 5);
    expect(ext600.z).toBeCloseTo(-6, 5);
  });

  it('samples with 100ms interpolation delay via sampleDelayed', () => {
    const interp = new RemoteInterpolation();
    interp.pushSnapshot(1000, makeSnapshot({ x: 0 }));
    interp.pushSnapshot(1100, makeSnapshot({ x: 10 }));

    // nowMs = 1150 -> renderTimeMs = 1050 -> halfway between 1000 and 1100
    const pose = interp.sampleDelayed(1150)!;
    expect(pose.x).toBeCloseTo(5, 5);
    expect(pose.extrapolatedMs).toBe(0);
  });

  it('ignores stale out-of-order snapshots and resets buffer on large teleports', () => {
    const interp = new RemoteInterpolation({ teleportResetDistanceM: 40 });
    interp.pushSnapshot(100, makeSnapshot({ x: 0 }));
    interp.pushSnapshot(200, makeSnapshot({ x: 10 }));
    // Stale packet ignored
    interp.pushSnapshot(150, makeSnapshot({ x: 999 }));
    expect(interp.samplePose(200)!.x).toBeCloseTo(10, 5);

    // Large teleport (>40m, e.g. rematch reset to spawn) clears prior history
    interp.pushSnapshot(300, makeSnapshot({ x: 560, z: 215 }));
    expect(interp.getBufferLength()).toBe(1);
    expect(interp.samplePose(250)!.x).toBeCloseTo(560, 5);
  });
});
