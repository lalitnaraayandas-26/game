import { describe, expect, it } from 'vitest';
import {
  RACE_TRACKS,
  createInitialRaceProgress,
  evaluateCheckpointCrossing,
  sortRaceStandings,
} from '../src/index.js';

describe('Race Progress & Sequential Checkpoint Validation', () => {
  it('enforces sequential checkpoints and prevents track cutting on 3-lap circuit', () => {
    const track = RACE_TRACKS.apex_circuit;
    let state = createInitialRaceProgress(track, 1000);
    expect(state.lap).toBe(0);
    expect(state.nextCheckpoint).toBe(0);

    // Attempting to hit checkpoint 2 before 0/1 must be rejected
    const skipAttempt = evaluateCheckpointCrossing(
      state,
      track,
      track.checkpoints[2],
      2000,
      1000,
    );
    expect(skipAttempt.passedCheckpoint).toBe(false);
    expect(skipAttempt.state.nextCheckpoint).toBe(0);

    // Cross start/finish (CP 0) to start Lap 1
    let res = evaluateCheckpointCrossing(
      state,
      track,
      track.checkpoints[0],
      1500,
      1000,
    );
    expect(res.passedCheckpoint).toBe(true);
    expect(res.completedLap).toBe(false);
    expect(res.state.lap).toBe(1);
    expect(res.state.nextCheckpoint).toBe(1);
    state = res.state;

    // Complete 3 full laps sequentially
    let clock = 2000;
    for (let lap = 1; lap <= 3; lap++) {
      for (let i = 1; i < track.checkpoints.length; i++) {
        clock += 2000;
        res = evaluateCheckpointCrossing(state, track, track.checkpoints[i], clock, 1000);
        expect(res.passedCheckpoint).toBe(true);
        state = res.state;
      }
      // Return to CP 0 to finish lap
      clock += 2500;
      res = evaluateCheckpointCrossing(state, track, track.checkpoints[0], clock, 1000);
      expect(res.passedCheckpoint).toBe(true);
      expect(res.completedLap).toBe(true);
      state = res.state;
      if (lap < 3) {
        expect(res.justFinished).toBe(false);
        expect(state.lapsCompleted).toBe(lap);
      } else {
        expect(res.justFinished).toBe(true);
        expect(state.finished).toBe(true);
        expect(state.lapsCompleted).toBe(3);
        expect(state.lapTimesMs).toHaveLength(3);
        expect(state.bestLapMs).toBeGreaterThan(0);
        expect(state.finishTimeMs).toBe(clock - 1000);
      }
    }
  });

  it('detects fast high-speed checkpoint crossing via prevPos -> currPos segment sweep', () => {
    const track = RACE_TRACKS.coastal_sprint;
    const state = createInitialRaceProgress(track, 0);
    const cp0 = track.checkpoints[0];
    const prevPos = { x: cp0.x - 45, y: cp0.y, z: cp0.z };
    const currPos = { x: cp0.x + 45, y: cp0.y, z: cp0.z };

    const res = evaluateCheckpointCrossing(state, track, currPos, 1000, 0, prevPos);
    expect(res.passedCheckpoint).toBe(true);
    expect(res.state.nextCheckpoint).toBe(1);
  });

  it('completes point-to-point Sprint on final checkpoint', () => {
    const track = RACE_TRACKS.coastal_sprint;
    let state = createInitialRaceProgress(track, 5000);
    expect(state.lap).toBe(1);

    let clock = 5000;
    for (let i = 0; i < track.checkpoints.length; i++) {
      clock += 3000;
      const res = evaluateCheckpointCrossing(
        state,
        track,
        track.checkpoints[i],
        clock,
        5000,
      );
      state = res.state;
      if (i < track.checkpoints.length - 1) {
        expect(res.justFinished).toBe(false);
      } else {
        expect(res.justFinished).toBe(true);
        expect(state.finished).toBe(true);
        expect(state.finishTimeMs).toBe(clock - 5000);
      }
    }
  });

  it('sorts standings accurately for circuit/sprint and drift modes', () => {
    const circuitOrder = sortRaceStandings(
      [
        { id: 'p2', finished: false, finishTimeMs: 0, lapsCompleted: 2, totalCheckpointsPassed: 20, distanceToNextCheckpointSq: 400 },
        { id: 'p1', finished: true, finishTimeMs: 92000, lapsCompleted: 3, totalCheckpointsPassed: 28, distanceToNextCheckpointSq: 0 },
        { id: 'p3', finished: true, finishTimeMs: 88000, lapsCompleted: 3, totalCheckpointsPassed: 28, distanceToNextCheckpointSq: 0 },
      ],
      'circuit',
    );
    expect(circuitOrder.map((p) => p.id)).toEqual(['p3', 'p1', 'p2']);

    const driftOrder = sortRaceStandings(
      [
        { id: 'a', finished: true, finishTimeMs: 120000, lapsCompleted: 0, totalCheckpointsPassed: 4, driftScore: 14500 },
        { id: 'b', finished: true, finishTimeMs: 120000, lapsCompleted: 0, totalCheckpointsPassed: 3, driftScore: 22800 },
      ],
      'drift',
    );
    expect(driftOrder.map((p) => p.id)).toEqual(['b', 'a']);
  });
});
