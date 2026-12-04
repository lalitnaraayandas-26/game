import React from 'react';
import {
  getTrackById,
  getVehicleSpec,
  type RaceResultEntry,
} from '@apex-horizon/shared';
import { colyseusClient } from '../../../network/ColyseusClient';
import { useGameStore } from '../../../state/gameStore';
import { useRaceStore } from '../../../state/raceStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';
import { ManufacturerBadge } from '../brand/BrandAssets';
import { formatRaceTime, playClick } from '../common/UiPrimitives';
import { launchOfflineSession } from '../common/sessionActions';

function getMedal(
  trackId: string,
  finishTimeMs: number,
  driftScore: number,
): { label: string; color: string } | null {
  const tr = getTrackById(trackId);
  if (tr.mode === 'drift') {
    if (tr.goldDriftScore && driftScore >= tr.goldDriftScore) return { label: 'GOLD', color: '#eab308' };
    if (tr.silverDriftScore && driftScore >= tr.silverDriftScore) return { label: 'SILVER', color: '#cbd5e1' };
    if (tr.bronzeDriftScore && driftScore >= tr.bronzeDriftScore) return { label: 'BRONZE', color: '#d97706' };
    return null;
  }
  if (tr.mode === 'time_trial' && finishTimeMs > 0) {
    if (tr.goldTimeMs && finishTimeMs <= tr.goldTimeMs) return { label: 'GOLD', color: '#eab308' };
    if (tr.silverTimeMs && finishTimeMs <= tr.silverTimeMs) return { label: 'SILVER', color: '#cbd5e1' };
    if (tr.bronzeTimeMs && finishTimeMs <= tr.bronzeTimeMs) return { label: 'BRONZE', color: '#d97706' };
    return { label: 'FINISHED', color: '#38bdf8' };
  }
  return null;
}

export const ResultsScreen: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const setScreen = useGameStore((s) => s.setScreen);

  const getStandings = useRaceStore((s) => s.getStandings);
  const resetRace = useRaceStore((s) => s.resetRace);

  const mpPlayers = useMultiplayerStore((s) => s.players);
  const mpTrackId = useMultiplayerStore((s) => s.trackId);
  const mpWinnerId = useMultiplayerStore((s) => s.winnerSessionId);
  const mpLocalId = useMultiplayerStore((s) => s.localSessionId);

  const isOnline = mode === 'online_multiplayer';
  const track = getTrackById(isOnline ? mpTrackId : selectedTrackId);

  let standings: RaceResultEntry[] = [];
  if (isOnline) {
    const sorted = Object.values(mpPlayers).sort((a, b) => {
      if (a.sessionId === mpWinnerId) return -1;
      if (b.sessionId === mpWinnerId) return 1;
      if (track.mode === 'drift') return b.driftScore - a.driftScore;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      return b.lap - a.lap;
    });
    standings = sorted.map((p, idx) => ({
      slot: p.slotIndex,
      id: p.sessionId,
      name: p.sessionId === mpLocalId ? `${p.playerName} (You)` : p.playerName,
      vehicleClass: p.vehicleClass,
      position: idx + 1,
      finished: p.finished,
      finishTimeMs: p.finishTimeMs,
      bestLapMs: p.bestLapMs,
      driftScore: Math.round(p.driftScore),
      lapsCompleted: p.lap,
    }));
  } else {
    standings = getStandings();
  }

  const winner = standings[0];
  const medal =
    winner && (track.mode === 'time_trial' || track.mode === 'drift')
      ? getMedal(track.id, winner.finishTimeMs, winner.driftScore)
      : null;

  const handleRaceAgain = () => {
    playClick();
    if (isOnline) {
      colyseusClient.sendRematch();
      return;
    }
    launchOfflineSession();
  };

  const handleChangeCar = () => {
    playClick();
    resetRace();
    setScreen('car_select');
  };

  const handleMainMenu = async () => {
    playClick();
    if (isOnline) {
      await colyseusClient.leaveRoom();
    }
    resetRace();
    setScreen('main_menu');
  };

  return (
    <div
      data-testid="results-screen"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 26,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(6, 9, 17, 0.88)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <div
        className="apex-panel"
        style={{
          width: '100%',
          maxWidth: 780,
          borderRadius: 18,
          padding: 30,
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.16em', textTransform: 'uppercase' }}>
            {track.name} · Official Classification
          </div>
          <h1
            data-testid="results-winner"
            style={{
              margin: '6px 0 4px',
              fontSize: 32,
              fontWeight: 900,
              letterSpacing: '0.04em',
            }}
          >
            {winner ? `${winner.name} Wins!` : 'Session Complete'}
          </h1>
          {medal && (
            <span
              style={{
                display: 'inline-block',
                marginTop: 6,
                padding: '4px 14px',
                borderRadius: 999,
                background: `${medal.color}22`,
                border: `1px solid ${medal.color}`,
                color: medal.color,
                fontSize: 12,
                fontWeight: 900,
                letterSpacing: '0.14em',
              }}
            >
              {medal.label} MEDAL
            </span>
          )}
        </div>

        {/* Standings Table */}
        <div data-testid="results-standings" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {standings.map((entry) => {
            const spec = getVehicleSpec(entry.vehicleClass);
            const isTop = entry.position === 1;
            return (
              <div
                key={entry.id}
                className={isTop ? 'apex-card-selected' : 'apex-card'}
                style={{
                  padding: '14px 18px',
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    className="tabular-nums"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: isTop ? '#eab30822' : 'rgba(30,41,59,0.8)',
                      border: `1px solid ${isTop ? '#eab308' : 'rgba(148,163,184,0.25)'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      color: isTop ? '#eab308' : '#cbd5e1',
                    }}
                  >
                    {entry.position}
                  </div>
                  <ManufacturerBadge badgeId={spec.badgeId} size={32} />
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800 }}>{entry.name}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      {spec.manufacturer} {spec.displayName}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  {track.mode === 'drift' ? (
                    <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, color: '#e879f9' }}>
                      {entry.driftScore.toLocaleString()} PTS
                    </div>
                  ) : (
                    <>
                      <div className="tabular-nums" style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
                        {entry.finished ? formatRaceTime(entry.finishTimeMs) : 'DNF'}
                      </div>
                      {entry.bestLapMs > 0 && (
                        <div className="tabular-nums" style={{ fontSize: 11.5, color: '#94a3b8' }}>
                          Best Lap: {formatRaceTime(entry.bestLapMs)}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="btn-results-menu"
            className="apex-btn apex-btn-ghost"
            style={{ padding: '12px 20px', fontSize: 14 }}
            onClick={handleMainMenu}
          >
            Main Menu
          </button>

          <div style={{ display: 'flex', gap: 12 }}>
            {!isOnline && (
              <button
                type="button"
                data-testid="btn-change-car"
                className="apex-btn apex-btn-secondary"
                style={{ padding: '12px 20px', fontSize: 14 }}
                onClick={handleChangeCar}
              >
                Change Car
              </button>
            )}
            <button
              type="button"
              data-testid="btn-race-again"
              className="apex-btn apex-btn-primary"
              style={{ padding: '12px 26px', fontSize: 14 }}
              onClick={handleRaceAgain}
            >
              {isOnline ? 'Rematch (Return to Lobby)' : 'Race Again'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
