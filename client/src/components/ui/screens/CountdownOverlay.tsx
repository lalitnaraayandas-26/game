import React from 'react';
import { getTrackById } from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';

export const CountdownOverlay: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const countdownValue = useGameStore((s) => s.countdownValue);
  const mpTrackId = useMultiplayerStore((s) => s.trackId);

  const track = getTrackById(mode === 'online_multiplayer' ? mpTrackId : selectedTrackId);
  const label = countdownValue <= 0 ? 'GO!' : String(countdownValue);
  const color =
    countdownValue <= 0
      ? '#10b981'
      : countdownValue === 1
        ? '#f43f5e'
        : countdownValue === 2
          ? '#fb923c'
          : '#38bdf8';

  return (
    <div
      data-testid="countdown-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 18,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        background: 'radial-gradient(circle, rgba(6,9,17,0.18) 0%, rgba(6,9,17,0.45) 100%)',
      }}
    >
      <div
        className="apex-panel"
        style={{
          padding: '8px 20px',
          borderRadius: 999,
          fontSize: 13,
          fontWeight: 800,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: '#cbd5e1',
          marginBottom: 14,
        }}
      >
        {track.name} · Hold Throttle & Prepare
      </div>

      <div
        key={label}
        data-testid="countdown-text"
        className="animate-countdown-pop"
        style={{
          fontSize: 112,
          fontWeight: 900,
          lineHeight: 1,
          color,
          textShadow: `0 0 42px ${color}88, 0 8px 24px rgba(0,0,0,0.65)`,
          letterSpacing: '0.06em',
        }}
      >
        {label}
      </div>
    </div>
  );
};
