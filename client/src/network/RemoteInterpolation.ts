export interface RemoteVehicleSnapshot {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  steerAngle: number;
  wheelSpin: number;
  speedKmh: number;
  rpmNormalized: number;
  braking: boolean;
  reversing: boolean;
  headlights: boolean;
  nitroActive: boolean;
  indicator: -1 | 0 | 1;
}

export interface InterpolatedVehiclePose extends RemoteVehicleSnapshot {
  extrapolatedMs: number;
}

interface BufferedSnapshot {
  tMs: number;
  data: RemoteVehicleSnapshot;
}

export interface RemoteInterpolationOptions {
  interpolationDelayMs?: number;
  maxExtrapolationMs?: number;
  maxBufferSize?: number;
  teleportResetDistanceM?: number;
}

export const DEFAULT_INTERPOLATION_DELAY_MS = 100;
export const DEFAULT_MAX_EXTRAPOLATION_MS = 200;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function normalizeQuat(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): [number, number, number, number] {
  const len = Math.hypot(qx, qy, qz, qw);
  if (len < 1e-6) return [0, 0, 0, 1];
  const inv = 1 / len;
  return [qx * inv, qy * inv, qz * inv, qw * inv];
}

export function slerpQuat(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
  t: number,
): [number, number, number, number] {
  const [x1, y1, z1, w1] = normalizeQuat(ax, ay, az, aw);
  let [x2, y2, z2, w2] = normalizeQuat(bx, by, bz, bw);

  let dot = x1 * x2 + y1 * y2 + z1 * z2 + w1 * w2;
  if (dot < 0) {
    dot = -dot;
    x2 = -x2;
    y2 = -y2;
    z2 = -z2;
    w2 = -w2;
  }

  if (dot > 0.9995) {
    return normalizeQuat(
      lerp(x1, x2, t),
      lerp(y1, y2, t),
      lerp(z1, z2, t),
      lerp(w1, w2, t),
    );
  }

  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinTheta0 = Math.sin(theta0);
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);

  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;

  return normalizeQuat(
    s0 * x1 + s1 * x2,
    s0 * y1 + s1 * y2,
    s0 * z1 + s1 * z2,
    s0 * w1 + s1 * w2,
  );
}

export class RemoteInterpolation {
  readonly interpolationDelayMs: number;
  readonly maxExtrapolationMs: number;
  private readonly maxBufferSize: number;
  private readonly teleportResetDistanceSq: number;
  private buffer: BufferedSnapshot[] = [];

  constructor(options: RemoteInterpolationOptions = {}) {
    this.interpolationDelayMs =
      options.interpolationDelayMs ?? DEFAULT_INTERPOLATION_DELAY_MS;
    this.maxExtrapolationMs = Math.min(
      DEFAULT_MAX_EXTRAPOLATION_MS,
      Math.max(0, options.maxExtrapolationMs ?? DEFAULT_MAX_EXTRAPOLATION_MS),
    );
    this.maxBufferSize = Math.max(4, options.maxBufferSize ?? 32);
    const teleportDist = options.teleportResetDistanceM ?? 45;
    this.teleportResetDistanceSq = teleportDist * teleportDist;
  }

  pushSnapshot(tMs: number, snapshot: RemoteVehicleSnapshot): void {
    if (!Number.isFinite(tMs)) return;

    const latest = this.buffer[this.buffer.length - 1];
    if (latest) {
      // Ignore stale out-of-order packets older than or equal to latest
      if (tMs <= latest.tMs) {
        return;
      }

      // Reset buffer on teleport / rematch spawn jump so car never interpolates across the whole map
      const dx = snapshot.x - latest.data.x;
      const dy = snapshot.y - latest.data.y;
      const dz = snapshot.z - latest.data.z;
      if (dx * dx + dy * dy + dz * dz > this.teleportResetDistanceSq) {
        this.buffer = [];
      }
    }

    const [qx, qy, qz, qw] = normalizeQuat(
      snapshot.qx,
      snapshot.qy,
      snapshot.qz,
      snapshot.qw,
    );

    this.buffer.push({
      tMs,
      data: {
        ...snapshot,
        qx,
        qy,
        qz,
        qw,
      },
    });

    if (this.buffer.length > this.maxBufferSize) {
      this.buffer.splice(0, this.buffer.length - this.maxBufferSize);
    }
  }

  sampleDelayed(nowMs: number): InterpolatedVehiclePose | null {
    return this.samplePose(nowMs - this.interpolationDelayMs);
  }

  samplePose(renderTimeMs: number): InterpolatedVehiclePose | null {
    if (this.buffer.length === 0) return null;

    const first = this.buffer[0];
    if (this.buffer.length === 1 || renderTimeMs <= first.tMs) {
      return { ...first.data, extrapolatedMs: 0 };
    }

    const last = this.buffer[this.buffer.length - 1];
    if (renderTimeMs >= last.tMs) {
      const rawExtrapMs = renderTimeMs - last.tMs;
      const clampedExtrapMs = Math.min(rawExtrapMs, this.maxExtrapolationMs);
      const dtSec = clampedExtrapMs / 1000;

      // Also advance wheel spin gently during bounded extrapolation
      const speedMs = Math.hypot(last.data.vx, last.data.vz);
      const deltaWheelSpin = speedMs * dtSec / 0.35;

      return {
        ...last.data,
        x: last.data.x + last.data.vx * dtSec,
        y: last.data.y + last.data.vy * dtSec,
        z: last.data.z + last.data.vz * dtSec,
        wheelSpin: last.data.wheelSpin + deltaWheelSpin,
        extrapolatedMs: clampedExtrapMs,
      };
    }

    // Find bracketing snapshots [a, b] with a.tMs <= renderTimeMs <= b.tMs
    let idx = 0;
    while (idx < this.buffer.length - 2 && this.buffer[idx + 1].tMs < renderTimeMs) {
      idx++;
    }

    const a = this.buffer[idx];
    const b = this.buffer[idx + 1];
    const span = b.tMs - a.tMs;
    const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (renderTimeMs - a.tMs) / span)) : 1;

    const [qx, qy, qz, qw] = slerpQuat(
      a.data.qx,
      a.data.qy,
      a.data.qz,
      a.data.qw,
      b.data.qx,
      b.data.qy,
      b.data.qz,
      b.data.qw,
      alpha,
    );

    const discreteSource = alpha >= 0.5 ? b.data : a.data;

    // Trim consumed snapshots older than the bracket start
    if (idx > 1) {
      this.buffer.splice(0, idx - 1);
    }

    return {
      x: lerp(a.data.x, b.data.x, alpha),
      y: lerp(a.data.y, b.data.y, alpha),
      z: lerp(a.data.z, b.data.z, alpha),
      qx,
      qy,
      qz,
      qw,
      vx: lerp(a.data.vx, b.data.vx, alpha),
      vy: lerp(a.data.vy, b.data.vy, alpha),
      vz: lerp(a.data.vz, b.data.vz, alpha),
      steerAngle: lerp(a.data.steerAngle, b.data.steerAngle, alpha),
      wheelSpin: lerp(a.data.wheelSpin, b.data.wheelSpin, alpha),
      speedKmh: lerp(a.data.speedKmh, b.data.speedKmh, alpha),
      rpmNormalized: lerp(a.data.rpmNormalized, b.data.rpmNormalized, alpha),
      braking: discreteSource.braking,
      reversing: discreteSource.reversing,
      headlights: discreteSource.headlights,
      nitroActive: discreteSource.nitroActive,
      indicator: discreteSource.indicator,
      extrapolatedMs: 0,
    };
  }

  clear(): void {
    this.buffer = [];
  }

  getBufferLength(): number {
    return this.buffer.length;
  }
}
