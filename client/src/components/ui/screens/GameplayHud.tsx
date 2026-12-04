import React from 'react';
import { getTrackById } from '@apex-horizon/shared';
import { colyseusClient } from '../../../network/ColyseusClient';
import { useGameStore } from '../../../state/gameStore';
import { useRaceStore } from '../../../state/raceStore';
import { useSettingsStore } from '../../../state/settingsStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';
import { Minimap } from '../hud/Minimap';
import {
  PlayerHudPanel,
  formatCountdownSec,
  formatRaceTime,
} from '../hud/PlayerHudPanel';
import { playClick } from '../common/UiPrimitives';

function ordinal(pos: number): string {
  if (pos === 1) return '1ST';
  if (pos === 2) return '2ND';
  if (pos === 3) return '3RD';
  return `${pos}TH`;
}

export const GameplayHud: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const p1Telemetry = useGameStore((s) => s.p1Telemetry);
  const p2Telemetry = useGameStore((s) => s.p2Telemetry);
  const setPaused = useGameStore((s) => s.setPaused);
  const setScreen = useGameStore((s) => s.setScreen);

  const splitOrientation = useSettingsStore((s) => s.splitOrientation);

  const racePhase = useRaceStore((s) => s.phase);
  const elapsedMs = useRaceStore((s) => s.elapsedMs);
  const timeRemainingMs = useRaceStore((s) => s.timeRemainingMs);
  const participants = useRaceStore((s) => s.participants);

  const mpConnection = useMultiplayerStore((s) => s.connectionStatus);
  const mpRoomCode = useMultiplayerStore((s) => s.roomCode);
  const mpLatency = useMultiplayerStore((s) => s.latencyMs);
  const mpTrackId = useMultiplayerStore((s) => s.trackId);
  const mpPlayers = useMultiplayerStore((s) => s.players);
  const mpLocalId = useMultiplayerStore((s) => s.localSessionId);
  const mpRemainingTimeSec = useMultiplayerStore((s) => s.remainingTimeSec);
  const mpRaceStartMs = useMultiplayerStore((s) => s.raceStartTimeMs);
  const mpStatusMsg = useMultiplayerStore((s) => s.statusMessage);

  const isLocal2P = mode === 'local_multiplayer';
  const isOnline = mode === 'online_multiplayer';
  const track = getTrackById(isOnline ? mpTrackId : selectedTrackId);
  const cpTotal = track.checkpoints.length;

  const isTrackRace =
    mode === 'circuit' ||
    mode === 'sprint' ||
    mode === 'drift' ||
    mode === 'time_trial' ||
    isOnline ||
    (isLocal2P && racePhase !== 'idle' && Object.keys(participants).length > 0);

  // Build P1 / P2 race labels
  let p1LapText: string | undefined;
  let p1CpText: string | undefined;
  let p1PosText: string | undefined;
  let p1TimerText: string | undefined;
  let p1DriftOverride: number | undefined;

  let p2LapText: string | undefined;
  let p2CpText: string | undefined;
  let p2PosText: string | undefined;

  if (isOnline) {
    const list = Object.values(mpPlayers).sort((a, b) => {
      if (track.mode === 'drift') return b.driftScore - a.driftScore;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (b.lap !== a.lap) return b.lap - a.lap;
      return b.nextCheckpoint - a.nextCheckpoint;
    });
    const localP = mpPlayers[mpLocalId];
    const rank = list.findIndex((p) => p.sessionId === mpLocalId) + 1;
    p1PosText = rank > 0 ? ordinal(rank) : undefined;
    if (track.totalLaps > 0) {
      p1LapText = `${Math.max(1, localP?.lap ?? 1)}/${track.totalLaps}`;
    }
    p1CpText = `${(localP?.nextCheckpoint ?? 0) + 1}/${cpTotal}`;
    p1TimerText =
      track.mode === 'drift'
        ? formatCountdownSec(mpRemainingTimeSec)
        : mpRaceStartMs > 0
          ? formatRaceTime(Math.max(0, Date.now() - mpRaceStartMs))
          : '00:00.00';
    p1DriftOverride = localP?.driftScore;
  } else if (isTrackRace) {
    const p1 = participants.p1;
    const p2 = participants.p2;
    if (p1) {
      if (track.totalLaps > 0) {
        p1LapText = `${Math.max(1, p1.progress.lap)}/${track.totalLaps}`;
      }
      p1CpText = `${p1.progress.nextCheckpoint + 1}/${cpTotal}`;
      if (Object.keys(participants).length > 1) {
        p1PosText = ordinal(p1.position);
      }
    }
    if (p2) {
      if (track.totalLaps > 0) {
        p2LapText = `${Math.max(1, p2.progress.lap)}/${track.totalLaps}`;
      }
      p2CpText = `${p2.progress.nextCheckpoint + 1}/${cpTotal}`;
      p2PosText = ordinal(p2.position);
    }
    p1TimerText =
      track.mode === 'drift'
        ? formatCountdownSec(timeRemainingMs / 1000)
        : formatRaceTime(elapsedMs);
  }

  const remoteDisconnected =
    isOnline && Object.values(mpPlayers).some((p) => p.sessionId !== mpLocalId && !p.connected);

  return (
    <div
      data-testid="gameplay-hud"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 12,
        pointerEvents: 'none',
      }}
    >
      {/* Split-Screen Dual Independent HUDs vs Single-Player HUD */}
      {isLocal2P ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            gridTemplateColumns: splitOrientation === 'vertical' ? '1fr 1fr' : '1fr',
            gridTemplateRows: splitOrientation === 'horizontal' ? '1fr 1fr' : '1fr',
          }}
        >
          <PlayerHudPanel
            slot={0}
            label="PLAYER 1"
            telemetry={p1Telemetry}
            accentColor="#38bdf8"
            compact
            lapText={p1LapText}
            checkpointText={p1CpText}
            positionText={p1PosText}
            timerText={p1TimerText}
            isDriftMode={track.mode === 'drift' && isTrackRace}
          />
          <PlayerHudPanel
            slot={1}
            label="PLAYER 2"
            telemetry={p2Telemetry}
            accentColor="#f43f5e"
            compact
            lapText={p2LapText}
            checkpointText={p2CpText}
            positionText={p2PosText}
            timerText={p1TimerText}
            isDriftMode={track.mode === 'drift' && isTrackRace}
          />
        </div>
      ) : (
        <PlayerHudPanel
          slot={0}
          label={mode === 'free_roam' ? 'FREE ROAM' : 'PLAYER 1'}
          telemetry={p1Telemetry}
          accentColor="#38bdf8"
          lapText={p1LapText}
          checkpointText={p1CpText}
          positionText={p1PosText}
          timerText={p1TimerText}
          isDriftMode={mode === 'drift' || (isOnline && track.mode === 'drift')}
          driftBankedOverride={p1DriftOverride}
        />
      )}

      {/* Shared Minimap (Bottom Left in 1P, Bottom Center in 2P) */}
      <div
        style={{
          position: 'absolute',
          bottom: isLocal2P ? 14 : 20,
          left: isLocal2P ? '50%' : 20,
          transform: isLocal2P ? 'translateX(-50%)' : 'none',
          pointerEvents: 'none',
        }}
      >
        <Minimap compact={isLocal2P} />
      </div>

      {/* Top Center Online Pill & Pause Trigger */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          pointerEvents: 'auto',
        }}
      >
        {isOnline && (
          <div
            data-testid="online-status-pill"
            className="apex-panel"
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: mpConnection === 'connected' ? '#10b981' : '#f59e0b',
              }}
            />
            <span data-testid="online-room-code">ROOM {mpRoomCode}</span>
            {mpLatency > 0 && <span className="tabular-nums" style={{ color: '#94a3b8' }}>{mpLatency}ms</span>}
          </div>
        )}

        <button
          type="button"
          data-testid="btn-hud-pause"
          className="apex-btn apex-btn-secondary"
          style={{ padding: '6px 12px', fontSize: 12, borderRadius: 999 }}
          onClick={() => {
            playClick();
            setPaused(true);
            setScreen('pause');
          }}
        >
          Pause (Esc)
        </button>
      </div>

      {/* Online Reconnect / Opponent Disconnect Banner */}
      {isOnline && (mpConnection !== 'connected' || remoteDisconnected) && (
        <div
          data-testid="reconnect-banner"
          className="apex-panel"
          style={{
            position: 'absolute',
            top: 62,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 18px',
            borderRadius: 12,
            borderColor: 'rgba(245, 158, 11, 0.65)',
            background: 'rgba(120, 53, 15, 0.85)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            pointerEvents: 'auto',
            fontSize: 13,
          }}
        >
          <span>
            {mpConnection !== 'connected'
              ? mpStatusMsg || 'Connection interrupted — attempting reconnect...'
              : 'Opponent disconnected — waiting up to 30s for reconnect...'}
          </span>
          {mpConnection === 'disconnected' && (
            <button
              type="button"
              className="apex-btn apex-btn-cyan"
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => {
                playClick();
                void colyseusClient.reconnectWithToken();
              }}
            >
              Reconnect
            </button>
          )}
        </div>
      )}
    </div>
  );
};
