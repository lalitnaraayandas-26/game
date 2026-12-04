import { create } from 'zustand';
import {
  createInitialRaceProgress,
  evaluateCheckpointCrossing,
  getTrackById,
  sortRaceStandings,
  type CheckpointEvalResult,
  type GameModeId,
  type Point3D,
  type RaceProgressState,
  type RaceResultEntry,
  type TrackId,
  type VehicleClassId,
} from '@apex-horizon/shared';

export type LocalRacePhase = 'idle' | 'countdown' | 'racing' | 'finished';

export interface RaceParticipantState {
  id: string;
  slot: number;
  name: string;
  isAI: boolean;
  vehicleClass: VehicleClassId;
  progress: RaceProgressState;
  driftScore: number;
  position: number;
  lastPos?: Point3D;
  distanceToNextCheckpointSq: number;
}

export interface InitRaceParticipantInput {
  id: string;
  slot: number;
  name: string;
  isAI?: boolean;
  vehicleClass: VehicleClassId;
}

export interface InitRaceOptions {
  mode: GameModeId;
  trackId: TrackId;
  participants: InitRaceParticipantInput[];
}

export interface RaceStateStore {
  phase: LocalRacePhase;
  mode: GameModeId;
  trackId: TrackId;
  elapsedMs: number;
  timeRemainingMs: number;
  raceStartTimeMs: number;
  finishGraceActive: boolean;
  participants: Record<string, RaceParticipantState>;
  winnerId: string | null;
  winnerLabel: string | null;

  initRace: (options: InitRaceOptions) => void;
  startCountdown: () => void;
  beginRacing: (nowMs?: number) => void;
  recordCheckpoint: (
    participantId: string,
    pos: Point3D,
    nowMs?: number,
  ) => CheckpointEvalResult | null;
  updateDriftScore: (participantId: string, driftScore: number) => void;
  finishParticipant: (participantId: string, finishTimeMs?: number) => void;
  tickRace: (dtSec: number, nowMs?: number) => void;
  getStandings: () => RaceResultEntry[];
  resetRace: () => void;
}

function recomputePositions(
  participants: Record<string, RaceParticipantState>,
  trackId: TrackId,
): Record<string, RaceParticipantState> {
  const track = getTrackById(trackId);
  const list = Object.values(participants);
  if (list.length === 0) return participants;

  const sorted = sortRaceStandings(
    list.map((p) => ({
      id: p.id,
      finished: p.progress.finished,
      finishTimeMs: p.progress.finishTimeMs,
      lapsCompleted: p.progress.lapsCompleted,
      totalCheckpointsPassed: p.progress.totalCheckpointsPassed,
      distanceToNextCheckpointSq: p.distanceToNextCheckpointSq,
      driftScore: p.driftScore,
    })),
    track.mode,
  );

  const next: Record<string, RaceParticipantState> = { ...participants };
  sorted.forEach((entry, index) => {
    const existing = next[entry.id];
    if (existing) {
      next[entry.id] = {
        ...existing,
        position: index + 1,
      };
    }
  });
  return next;
}

function distSqToNextCp(pos: Point3D, trackId: TrackId, cpIndex: number): number {
  const track = getTrackById(trackId);
  const cp = track.checkpoints[cpIndex];
  if (!cp) return 0;
  const dx = pos.x - cp.x;
  const dz = pos.z - cp.z;
  return dx * dx + dz * dz;
}

export const useRaceStore = create<RaceStateStore>((set, get) => ({
  phase: 'idle',
  mode: 'free_roam',
  trackId: 'apex_circuit',
  elapsedMs: 0,
  timeRemainingMs: 0,
  raceStartTimeMs: 0,
  finishGraceActive: false,
  participants: {},
  winnerId: null,
  winnerLabel: null,

  initRace: ({ mode, trackId, participants }) => {
    const track = getTrackById(trackId);
    const map: Record<string, RaceParticipantState> = {};
    participants.forEach((p, idx) => {
      map[p.id] = {
        id: p.id,
        slot: p.slot,
        name: p.name,
        isAI: Boolean(p.isAI),
        vehicleClass: p.vehicleClass,
        progress: createInitialRaceProgress(track, 0),
        driftScore: 0,
        position: idx + 1,
        distanceToNextCheckpointSq: 0,
      };
    });

    const isDriftTimed = track.mode === 'drift' || mode === 'drift';
    set({
      phase: mode === 'free_roam' ? 'racing' : 'idle',
      mode,
      trackId,
      elapsedMs: 0,
      timeRemainingMs: isDriftTimed ? (track.timeLimitSec ?? 120) * 1000 : 0,
      raceStartTimeMs: 0,
      finishGraceActive: false,
      participants: map,
      winnerId: null,
      winnerLabel: null,
    });
  },

  startCountdown: () => {
    set({
      phase: 'countdown',
      elapsedMs: 0,
      finishGraceActive: false,
      winnerId: null,
      winnerLabel: null,
    });
  },

  beginRacing: (nowMs) => {
    const startMs = nowMs ?? 0;
    const state = get();
    const track = getTrackById(state.trackId);
    const updated: Record<string, RaceParticipantState> = {};
    for (const [id, p] of Object.entries(state.participants)) {
      updated[id] = {
        ...p,
        progress: createInitialRaceProgress(track, startMs),
      };
    }
    const isDriftTimed = track.mode === 'drift' || state.mode === 'drift';
    set({
      phase: 'racing',
      raceStartTimeMs: startMs,
      elapsedMs: 0,
      timeRemainingMs: isDriftTimed ? (track.timeLimitSec ?? 120) * 1000 : 0,
      finishGraceActive: false,
      participants: updated,
    });
  },

  recordCheckpoint: (participantId, pos, nowMs) => {
    const state = get();
    if (state.phase !== 'racing') return null;
    const participant = state.participants[participantId];
    if (!participant) return null;

    const track = getTrackById(state.trackId);
    const simNow = nowMs ?? state.raceStartTimeMs + state.elapsedMs;
    const evalResult = evaluateCheckpointCrossing(
      participant.progress,
      track,
      pos,
      simNow,
      state.raceStartTimeMs,
      participant.lastPos,
    );

    const nextCpDistSq = distSqToNextCp(
      pos,
      state.trackId,
      evalResult.state.nextCheckpoint,
    );

    const updatedParticipant: RaceParticipantState = {
      ...participant,
      progress: evalResult.state,
      lastPos: { x: pos.x, y: pos.y, z: pos.z },
      distanceToNextCheckpointSq: nextCpDistSq,
    };

    const nextMap = recomputePositions(
      {
        ...state.participants,
        [participantId]: updatedParticipant,
      },
      state.trackId,
    );

    let winnerId = state.winnerId;
    let winnerLabel = state.winnerLabel;
    let nextPhase: LocalRacePhase = state.phase;
    let finishGraceActive = state.finishGraceActive;
    let timeRemainingMs = state.timeRemainingMs;

    if (evalResult.justFinished) {
      if (!winnerId) {
        winnerId = updatedParticipant.id;
        winnerLabel = updatedParticipant.name;
      }

      const allParticipants = Object.values(nextMap);
      const allHumansFinished = allParticipants
        .filter((p) => !p.isAI)
        .every((p) => p.progress.finished);
      const allFinished = allParticipants.every((p) => p.progress.finished);

      if (allFinished || (state.mode !== 'local_multiplayer' && allHumansFinished)) {
        nextPhase = 'finished';
      } else if (state.mode === 'local_multiplayer' && !finishGraceActive) {
        finishGraceActive = true;
        timeRemainingMs = 15_000;
      }
    }

    set({
      participants: nextMap,
      winnerId,
      winnerLabel,
      phase: nextPhase,
      finishGraceActive,
      timeRemainingMs,
    });

    return evalResult;
  },

  updateDriftScore: (participantId, driftScore) => {
    const state = get();
    const participant = state.participants[participantId];
    if (!participant) return;

    const updated = recomputePositions(
      {
        ...state.participants,
        [participantId]: {
          ...participant,
          driftScore,
        },
      },
      state.trackId,
    );
    set({ participants: updated });
  },

  finishParticipant: (participantId, finishTimeMs) => {
    const state = get();
    const participant = state.participants[participantId];
    if (!participant || participant.progress.finished) return;

    const elapsed = finishTimeMs ?? Math.max(1, state.elapsedMs);
    const updatedMap = recomputePositions(
      {
        ...state.participants,
        [participantId]: {
          ...participant,
          progress: {
            ...participant.progress,
            finished: true,
            finishTimeMs: elapsed,
            bestLapMs:
              participant.progress.bestLapMs > 0
                ? participant.progress.bestLapMs
                : elapsed,
          },
        },
      },
      state.trackId,
    );

    const allParticipants = Object.values(updatedMap);
    const allFinished = allParticipants.every((p) => p.progress.finished);
    const winnerId = state.winnerId ?? participant.id;
    const winnerLabel = state.winnerLabel ?? participant.name;

    set({
      participants: updatedMap,
      winnerId,
      winnerLabel,
      phase: allFinished ? 'finished' : state.phase,
    });
  },

  tickRace: (dtSec) => {
    const state = get();
    if (state.phase !== 'racing') return;

    const dtMs = Math.max(0, dtSec) * 1000;
    const elapsedMs = state.elapsedMs + dtMs;
    const track = getTrackById(state.trackId);
    const isDriftTimed = track.mode === 'drift' || state.mode === 'drift';

    if (isDriftTimed) {
      const nextRemaining = Math.max(0, state.timeRemainingMs - dtMs);
      if (nextRemaining <= 0) {
        const sorted = sortRaceStandings(
          Object.values(state.participants).map((p) => ({
            id: p.id,
            finished: true,
            finishTimeMs: elapsedMs,
            lapsCompleted: p.progress.lapsCompleted,
            totalCheckpointsPassed: p.progress.totalCheckpointsPassed,
            driftScore: p.driftScore,
          })),
          'drift',
        );
        const top = sorted[0];
        const nextMap: Record<string, RaceParticipantState> = {};
        sorted.forEach((s, index) => {
          const existing = state.participants[s.id];
          if (existing) {
            nextMap[s.id] = {
              ...existing,
              position: index + 1,
              progress: {
                ...existing.progress,
                finished: true,
                finishTimeMs: elapsedMs,
              },
            };
          }
        });
        set({
          elapsedMs,
          timeRemainingMs: 0,
          phase: 'finished',
          participants: nextMap,
          winnerId: top?.id ?? null,
          winnerLabel: top ? state.participants[top.id]?.name ?? null : null,
        });
        return;
      }

      set({
        elapsedMs,
        timeRemainingMs: nextRemaining,
      });
      return;
    }

    if (state.finishGraceActive) {
      const nextRemaining = Math.max(0, state.timeRemainingMs - dtMs);
      if (nextRemaining <= 0) {
        set({
          elapsedMs,
          timeRemainingMs: 0,
          phase: 'finished',
        });
        return;
      }
      set({
        elapsedMs,
        timeRemainingMs: nextRemaining,
      });
      return;
    }

    set({ elapsedMs });
  },

  getStandings: () => {
    const state = get();
    const track = getTrackById(state.trackId);
    const sorted = sortRaceStandings(
      Object.values(state.participants).map((p) => ({
        id: p.id,
        finished: p.progress.finished,
        finishTimeMs: p.progress.finishTimeMs,
        lapsCompleted: p.progress.lapsCompleted,
        totalCheckpointsPassed: p.progress.totalCheckpointsPassed,
        distanceToNextCheckpointSq: p.distanceToNextCheckpointSq,
        driftScore: p.driftScore,
      })),
      track.mode,
    );

    return sorted.map((entry, idx) => {
      const p = state.participants[entry.id];
      return {
        slot: p.slot,
        id: p.id,
        name: p.name,
        isAI: p.isAI,
        vehicleClass: p.vehicleClass,
        position: idx + 1,
        finished: p.progress.finished,
        finishTimeMs: p.progress.finishTimeMs,
        bestLapMs: p.progress.bestLapMs,
        driftScore: Math.round(p.driftScore),
        lapsCompleted: p.progress.lapsCompleted,
      };
    });
  },

  resetRace: () => {
    set({
      phase: 'idle',
      elapsedMs: 0,
      timeRemainingMs: 0,
      raceStartTimeMs: 0,
      finishGraceActive: false,
      participants: {},
      winnerId: null,
      winnerLabel: null,
    });
  },
}));
