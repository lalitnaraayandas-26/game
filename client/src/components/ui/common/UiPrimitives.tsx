import React from 'react';
import { soundEngine } from '../../../audio/SoundEngine';

export function playClick(): void {
  soundEngine.unlock();
  soundEngine.playUiClick();
}

export function formatRaceTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00.00';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatCountdownSec(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`;
  if (code.startsWith('Arrow')) return `↑↓←→`.slice(
    code === 'ArrowUp' ? 0 : code === 'ArrowDown' ? 1 : code === 'ArrowLeft' ? 2 : 3,
    (code === 'ArrowUp' ? 0 : code === 'ArrowDown' ? 1 : code === 'ArrowLeft' ? 2 : 3) + 1,
  );
  if (code === 'ShiftLeft') return 'L-SHIFT';
  if (code === 'ShiftRight') return 'R-SHIFT';
  if (code === 'Space') return 'SPACE';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Semicolon') return ';';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'Backspace') return 'BKSP';
  return code;
}

export const StatBar: React.FC<{
  label: string;
  value: number;
  color?: string;
}> = ({ label, value, color = '#38bdf8' }) => {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 12,
          color: '#cbd5e1',
          fontWeight: 600,
        }}
      >
        <span>{label}</span>
        <span className="tabular-nums" style={{ color: '#f8fafc' }}>
          {clamped}
        </span>
      </div>
      <div
        style={{
          height: 6,
          borderRadius: 999,
          background: 'rgba(30, 41, 59, 0.9)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${clamped}%`,
            height: '100%',
            borderRadius: 999,
            background: color,
            transition: 'width 0.25s ease',
          }}
        />
      </div>
    </div>
  );
};

export const ScreenHeader: React.FC<{
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  rightSlot?: React.ReactNode;
}> = ({ title, subtitle, onBack, backLabel = 'Back', rightSlot }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      paddingBottom: 16,
      borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
      flexWrap: 'wrap',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      {onBack && (
        <button
          type="button"
          className="apex-btn apex-btn-secondary"
          style={{ padding: '9px 14px', fontSize: 13 }}
          onClick={() => {
            playClick();
            onBack();
          }}
        >
          ← {backLabel}
        </button>
      )}
      <div>
        <h1
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </h1>
        {subtitle && (
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {rightSlot && <div>{rightSlot}</div>}
  </div>
);
