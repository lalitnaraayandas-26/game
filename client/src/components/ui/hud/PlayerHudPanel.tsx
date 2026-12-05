import React from 'react';
import type { PlayerTelemetry } from '../../../state/gameStore';
import { useSettingsStore } from '../../../state/settingsStore';
import { HeadlightIcon } from '../brand/BrandAssets';
import { formatCountdownSec, formatRaceTime } from '../common/UiPrimitives';

export interface PlayerHudPanelProps {
  slot: 0 | 1;
  label: string;
  telemetry: PlayerTelemetry;
  accentColor: string;
  compact?: boolean;
  lapText?: string;
  checkpointText?: string;
  positionText?: string;
  timerText?: string;
  isDriftMode?: boolean;
  driftBankedOverride?: number;
}

function formatGear(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

export const PlayerHudPanel: React.FC<PlayerHudPanelProps> = ({
  slot,
  label,
  telemetry,
  accentColor,
  compact = false,
  lapText,
  checkpointText,
  positionText,
  timerText,
  isDriftMode = false,
  driftBankedOverride,
}) => {
  const transmissionMode = useSettingsStore((s) => s.transmissionMode);
  const rpmPct = Math.min(100, Math.max(0, telemetry.rpmNormalized * 100));
  const nitroPct = Math.min(100, Math.max(0, telemetry.nitroNormalized * 100));
  const totalDrift = driftBankedOverride ?? telemetry.totalDriftScore;

  return (
    <div
      data-testid={`hud-p${slot + 1}`}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: compact ? 12 : 20,
      }}
    >
      {/* Top Row: Race Info + Player Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div
          className="apex-panel"
          style={{
            padding: compact ? '7px 12px' : '10px 16px',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            gap: compact ? 10 : 16,
            borderColor: `${accentColor}44`,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 900,
              color: accentColor,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
            }}
          >
            {label}
          </span>

          {positionText && (
            <div style={{ fontSize: compact ? 15 : 18, fontWeight: 900, color: '#f8fafc' }}>
              {positionText}
            </div>
          )}

          {lapText && (
            <div style={{ fontSize: compact ? 12 : 13, color: '#cbd5e1', fontWeight: 700 }}>
              LAP <span className="tabular-nums" style={{ color: '#f8fafc' }}>{lapText}</span>
            </div>
          )}

          {checkpointText && (
            <div style={{ fontSize: compact ? 11 : 12, color: '#94a3b8', fontWeight: 600 }}>
              CP <span className="tabular-nums">{checkpointText}</span>
            </div>
          )}

          {timerText && (
            <div
              className="tabular-nums"
              style={{
                fontSize: compact ? 13 : 15,
                fontWeight: 800,
                color: '#eab308',
              }}
            >
              {timerText}
            </div>
          )}
        </div>

        {/* Drift Score / Active Combo Popup */}
        {(isDriftMode || telemetry.isDrifting || telemetry.pendingDriftScore > 0) && (
          <div
            className="apex-panel"
            style={{
              padding: compact ? '7px 12px' : '10px 16px',
              borderRadius: 12,
              textAlign: 'right',
              borderColor: telemetry.isDrifting ? '#a855f7' : 'rgba(148,163,184,0.2)',
            }}
          >
            {isDriftMode && (
              <div style={{ fontSize: 11, color: '#cbd5e1', fontWeight: 700 }}>
                SCORE:{' '}
                <span className="tabular-nums" style={{ color: '#38bdf8', fontWeight: 900, fontSize: 14 }}>
                  {totalDrift.toLocaleString()}
                </span>
              </div>
            )}
            {(telemetry.isDrifting || telemetry.pendingDriftScore > 0) && (
              <div style={{ fontSize: compact ? 13 : 16, fontWeight: 900, color: '#e879f9' }}>
                +{telemetry.pendingDriftScore.toLocaleString()} × {telemetry.driftMultiplier.toFixed(1)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Row: Speedometer, Tachometer, Gear, Nitro & Indicators */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end' }}>
        <div
          className="apex-panel"
          style={{
            padding: compact ? '10px 14px' : '14px 18px',
            borderRadius: 14,
            minWidth: compact ? 215 : 265,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            borderColor: `${accentColor}44`,
          }}
        >
          {/* Speed + Gear */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span
                data-testid={`hud-speed-p${slot + 1}`}
                className="tabular-nums"
                style={{
                  fontSize: compact ? 32 : 42,
                  fontWeight: 900,
                  lineHeight: 1,
                  color: '#f8fafc',
                }}
              >
                {telemetry.speedKmh}
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8' }}>KM/H</span>
            </div>

            <div
              style={{
                width: compact ? 32 : 38,
                height: compact ? 32 : 38,
                borderRadius: 9,
                background: 'rgba(15, 23, 42, 0.9)',
                border: `1px solid ${telemetry.gear < 0 ? '#f43f5e' : accentColor}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: compact ? 16 : 19,
                fontWeight: 900,
                color: telemetry.gear < 0 ? '#f43f5e' : accentColor,
              }}
            >
              {formatGear(telemetry.gear)}
            </div>
          </div>

          {/* RPM Bar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ height: 6, borderRadius: 999, background: 'rgba(30,41,59,0.9)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${rpmPct}%`,
                  height: '100%',
                  background:
                    rpmPct > 84
                      ? '#f43f5e'
                      : rpmPct > 65
                        ? '#fb923c'
                        : accentColor,
                  transition: 'width 0.06s linear',
                }}
              />
            </div>

            {/* Nitro Bar */}
            <div style={{ height: 5, borderRadius: 999, background: 'rgba(30,41,59,0.9)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${nitroPct}%`,
                  height: '100%',
                  background: telemetry.nitroActive
                    ? 'linear-gradient(90deg, #38bdf8, #e0f2fe)'
                    : '#0284c7',
                  transition: 'width 0.08s linear',
                }}
              />
            </div>
          </div>

          {/* Status Icons Row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 10.5,
              color: '#94a3b8',
              fontWeight: 700,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: telemetry.indicator === -1 ? '#f59e0b' : '#475569' }}>◀</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  color: telemetry.headlightsOn ? '#38bdf8' : '#475569',
                }}
              >
                <HeadlightIcon size={13} />
              </span>
              <span style={{ color: telemetry.indicator === 1 ? '#f59e0b' : '#475569' }}>▶</span>
              {telemetry.braking && <span style={{ color: '#ef4444' }}>BRK</span>}
              {telemetry.nitroActive && <span style={{ color: '#38bdf8' }}>NOS</span>}
              <span
                style={{
                  color:
                    telemetry.surfaceType === 'wet'
                      ? '#38bdf8'
                      : telemetry.surfaceType === 'gravel' || telemetry.surfaceType === 'dirt'
                        ? '#f59e0b'
                        : '#94a3b8',
                  textTransform: 'uppercase',
                }}
              >
                {telemetry.surfaceType}
              </span>
              {telemetry.gamepadConnected && <span style={{ color: '#10b981' }}>PAD</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: transmissionMode === 'manual' ? '#f59e0b' : '#64748b' }}>
                {transmissionMode === 'manual' ? 'MT' : 'AT'}
              </span>
              <span style={{ textTransform: 'uppercase' }}>{telemetry.cameraMode.replace('_', ' ')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export { formatCountdownSec, formatRaceTime };
