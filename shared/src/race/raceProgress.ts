import type { Checkpoint, TrackDefinition } from './types.js';

export interface RaceProgressState {
  lap: number;
  lapsCompleted: number;
  nextCheckpoint: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  lapStartTimeMs: number;
  lapTimesMs: number[];
  totalCheckpointsPassed: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface CheckpointEvalResult {
  state: RaceProgressState;
  passedCheckpoint: boolean;
  completedLap: boolean;
  justFinished: boolean;
}

export function createInitialRaceProgress(
  track: TrackDefinition,
  raceStartTimeMs = 0,
): RaceProgressState {
  const isSprint = track.mode === 'sprint';
  return {
    lap: isSprint ? 1 : 0,
    lapsCompleted: 0,
    nextCheckpoint: 0,
    finished: false,
    finishTimeMs: 0,
    bestLapMs: 0,
    lapStartTimeMs: raceStartTimeMs,
    lapTimesMs: [],
    totalCheckpointsPassed: 0,
  };
}

function distanceToCheckpointSq(
  pos: Point3D,
  cp: Checkpoint,
  prevPos?: Point3D,
): number {
  const dy = Math.abs(pos.y - cp.y);
  // Allow generous vertical tolerance for ramps/jumps while preventing crossing bridges at wrong deck
  if (dy > 14 && (!prevPos || Math.abs(prevPos.y - cp.y) > 14)) {
    return Infinity;
  }

  if (!prevPos) {
    const dx = pos.x - cp.x;
    const dz = pos.z - cp.z;
    return dx * dx + dz * dz;
  }

  const abx = pos.x - prevPos.x;
  const abz = pos.z - prevPos.z;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((cp.x - prevPos.x) * abx + (cp.z - prevPos.z) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = prevPos.x + abx * t;
  const cz = prevPos.z + abz * t;
  const dx = cx - cp.x;
  const dz = cz - cp.z;
  return dx * dx + dz * dz;
}

/**
 * Pure sequential checkpoint & lap evaluator.
 * Enforces strict sequential checkpoint progression (`(current + 1) % checkpoints.length`)
 * so cutting across the track cannot skip checkpoints or laps.
 */
export function evaluateCheckpointCrossing(
  prev: RaceProgressState,
  track: TrackDefinition,
  pos: Point3D,
  nowMs: number,
  raceStartTimeMs: number,
  prevPos?: Point3D,
): CheckpointEvalResult {
  if (prev.finished || track.checkpoints.length === 0) {
    return {
      state: prev,
      passedCheckpoint: false,
      completedLap: false,
      justFinished: false,
    };
  }

  const cpCount = track.checkpoints.length;
  const cpIndex = prev.nextCheckpoint % cpCount;
  const target = track.checkpoints[cpIndex];
  const distSq = distanceToCheckpointSq(pos, target, prevPos);

  if (distSq > target.radius * target.radius) {
    return {
      state: prev,
      passedCheckpoint: false,
      completedLap: false,
      justFinished: false,
    };
  }

  const totalCheckpointsPassed = prev.totalCheckpointsPassed + 1;

  // Drift mode: infinite sequential loop around drift checkpoints
  if (track.mode === 'drift') {
    const nextCheckpoint = (cpIndex + 1) % cpCount;
    return {
      state: {
        ...prev,
        nextCheckpoint,
        totalCheckpointsPassed,
      },
      passedCheckpoint: true,
      completedLap: false,
      justFinished: false,
    };
  }

  // Open point-to-point Sprint mode (finishes on final checkpoint)
  if (track.mode === 'sprint') {
    const isFinal = cpIndex === cpCount - 1;
    if (isFinal) {
      const elapsed = Math.max(1, nowMs - raceStartTimeMs);
      return {
        state: {
          ...prev,
          lapsCompleted: 1,
          nextCheckpoint: cpIndex,
          finished: true,
          finishTimeMs: elapsed,
          bestLapMs: elapsed,
          lapTimesMs: [elapsed],
          totalCheckpointsPassed,
        },
        passedCheckpoint: true,
        completedLap: true,
        justFinished: true,
      };
    }

    return {
      state: {
        ...prev,
        nextCheckpoint: cpIndex + 1,
        totalCheckpointsPassed,
      },
      passedCheckpoint: true,
      completedLap: false,
      justFinished: false,
    };
  }

  // Closed Circuit / Time Trial mode
  if (cpIndex === 0) {
    // First crossing of start/finish line initiates Lap 1
    if (prev.lap === 0) {
      return {
        state: {
          ...prev,
          lap: 1,
          nextCheckpoint: 1 % cpCount,
          lapStartTimeMs: raceStartTimeMs,
          totalCheckpointsPassed,
        },
        passedCheckpoint: true,
        completedLap: false,
        justFinished: false,
      };
    }

    // Returning to checkpoint 0 after completing all checkpoints 1..N-1 completes a lap
    const lapTime = Math.max(1, nowMs - prev.lapStartTimeMs);
    const lapsCompleted = prev.lapsCompleted + 1;
    const bestLapMs =
      prev.bestLapMs === 0 ? lapTime : Math.min(prev.bestLapMs, lapTime);
    const lapTimesMs = [...prev.lapTimesMs, lapTime];

    if (lapsCompleted >= track.totalLaps) {
      const finishTimeMs = Math.max(1, nowMs - raceStartTimeMs);
      return {
        state: {
          ...prev,
          lap: lapsCompleted,
          lapsCompleted,
          nextCheckpoint: 0,
          finished: true,
          finishTimeMs,
          bestLapMs,
          lapTimesMs,
          totalCheckpointsPassed,
        },
        passedCheckpoint: true,
        completedLap: true,
        justFinished: true,
      };
    }

    return {
      state: {
        ...prev,
        lap: lapsCompleted + 1,
        lapsCompleted,
        nextCheckpoint: 1 % cpCount,
        bestLapMs,
        lapStartTimeMs: nowMs,
        lapTimesMs,
        totalCheckpointsPassed,
      },
      passedCheckpoint: true,
      completedLap: true,
      justFinished: false,
    };
  }

  // Intermediate checkpoint on circuit/time_trial
  return {
    state: {
      ...prev,
      nextCheckpoint: (cpIndex + 1) % cpCount,
      totalCheckpointsPassed,
    },
    passedCheckpoint: true,
    completedLap: false,
    justFinished: false,
  };
}

export interface StandingCandidate {
  id: string;
  finished: boolean;
  finishTimeMs: number;
  lapsCompleted: number;
  totalCheckpointsPassed: number;
  distanceToNextCheckpointSq?: number;
  driftScore?: number;
}

/**
 * Sorts participants into race standings (1st, 2nd, ...).
 */
export function sortRaceStandings<T extends StandingCandidate>(
  participants: T[],
  mode: TrackDefinition['mode'],
): T[] {
  return [...participants].sort((a, b) => {
    if (mode === 'drift') {
      return (b.driftScore ?? 0) - (a.driftScore ?? 0);
    }

    if (a.finished && b.finished) {
      return a.finishTimeMs - b.finishTimeMs;
    }
    if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    if (a.lapsCompleted !== b.lapsCompleted) {
      return b.lapsCompleted - a.lapsCompleted;
    }
    if (a.totalCheckpointsPassed !== b.totalCheckpointsPassed) {
      return b.totalCheckpointsPassed - a.totalCheckpointsPassed;
    }
    return (
      (a.distanceToNextCheckpointSq ?? Infinity) -
      (b.distanceToNextCheckpointSq ?? Infinity)
    );
  });
}
