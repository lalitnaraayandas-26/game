import {
  RACE_TRACKS,
  VEHICLE_CATALOG,
  type TrackDefinition,
  type TrackId,
  type VehicleClassId,
} from '@apex-horizon/shared';

export function computeTrackLengthMeters(track: TrackDefinition): number {
  const cps = track.checkpoints;
  if (cps.length < 2) return 500;
  let total = 0;
  const count = track.mode === 'circuit' || track.mode === 'time_trial' ? cps.length : cps.length - 1;
  for (let i = 0; i < count; i++) {
    const a = cps[i];
    const b = cps[(i + 1) % cps.length];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return Math.max(250, total);
}

export interface LapSubmissionInput {
  trackId: string;
  mode: string;
  vehicleClass: string;
  lapTimeMs: number;
  totalTimeMs: number;
  driftScore: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
}

export interface LapValidationResult {
  valid: boolean;
  reason?: string;
  minPlausibleLapMs?: number;
}

/**
 * Server-authoritative physical plausibility validator for submitted lap times and drift scores.
 * Rejects impossible times below theoretical top-speed + nitro + upgrade bounds.
 */
export function validateLeaderboardSubmission(
  input: LapSubmissionInput,
): LapValidationResult {
  const track = RACE_TRACKS[input.trackId as TrackId];
  if (!track) {
    return { valid: false, reason: 'UNKNOWN_TRACK' };
  }

  const vehicle = VEHICLE_CATALOG[input.vehicleClass as VehicleClassId];
  if (!vehicle) {
    return { valid: false, reason: 'UNKNOWN_VEHICLE_CLASS' };
  }

  if (
    !Number.isFinite(input.maxSpeedKmh) ||
    input.maxSpeedKmh < 0 ||
    !Number.isFinite(input.avgSpeedKmh) ||
    input.avgSpeedKmh < 0
  ) {
    return { valid: false, reason: 'INVALID_SPEED_TELEMETRY' };
  }

  // Max physical speed accounting for nitro + Stage-3 upgrades + downhill tailwind headroom (1.42x)
  const maxAllowedSpeedKmh = vehicle.physics.topSpeedKmh * 1.42;
  if (input.maxSpeedKmh > maxAllowedSpeedKmh) {
    return { valid: false, reason: 'SPEED_EXCEEDS_VEHICLE_ENVELOPE' };
  }

  if (track.mode === 'drift') {
    if (
      !Number.isFinite(input.driftScore) ||
      input.driftScore < 0 ||
      input.driftScore > 500_000
    ) {
      return { valid: false, reason: 'DRIFT_SCORE_OUT_OF_BOUNDS' };
    }
    return { valid: true };
  }

  if (
    !Number.isFinite(input.lapTimeMs) ||
    input.lapTimeMs <= 0 ||
    !Number.isFinite(input.totalTimeMs) ||
    input.totalTimeMs <= 0
  ) {
    return { valid: false, reason: 'INVALID_LAP_TIME' };
  }

  // Theoretical minimum lap time at continuous 1.32x top speed (covers nitro + Stage-3 upgrades)
  const maxPhysicalMs = (vehicle.physics.topSpeedKmh * 1.32) / 3.6;
  const trackLengthMeters = computeTrackLengthMeters(track);
  const lapDistanceMeters = Math.max(150, trackLengthMeters * 0.85);
  const minPlausibleLapMs = Math.round((lapDistanceMeters / maxPhysicalMs) * 1000);

  if (input.lapTimeMs < minPlausibleLapMs) {
    return {
      valid: false,
      reason: 'LAP_TIME_IMPLAUSIBLE',
      minPlausibleLapMs,
    };
  }

  if (input.totalTimeMs < input.lapTimeMs) {
    return { valid: false, reason: 'TOTAL_TIME_LESS_THAN_LAP_TIME' };
  }

  return { valid: true, minPlausibleLapMs };
}
