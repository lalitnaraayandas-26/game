import React from 'react';
import { getVehicleSpec } from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { useAuthStore } from '../../../state/authStore';
import {
  ApexHorizonLogo,
  CarIcon,
  GarageIcon,
  GlobeIcon,
  ManufacturerBadge,
  PlayIcon,
  SettingsIcon,
} from '../brand/BrandAssets';
import { playClick } from '../common/UiPrimitives';

export const MainMenu: React.FC<{
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onOpenLeaderboards: () => void;
}> = ({ onOpenSettings, onOpenProfile, onOpenLeaderboards }) => {
  const setScreen = useGameStore((s) => s.setScreen);
  const setMode = useGameStore((s) => s.setMode);
  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const user = useAuthStore((s) => s.user);
  const credits = useAuthStore((s) => (s.profile ? s.profile.credits : s.guestCredits));
  const spec = getVehicleSpec(p1Vehicle);

  return (
    <div
      data-testid="screen-main-menu"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '32px 44px',
        background:
          'linear-gradient(90deg, rgba(6,9,17,0.92) 0%, rgba(6,9,17,0.58) 46%, rgba(6,9,17,0.18) 100%)',
        pointerEvents: 'none',
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'auto',
        }}
      >
        <ApexHorizonLogo size="lg" showTagline />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            data-testid="btn-profile"
            className="apex-panel"
            style={{
              padding: '10px 16px',
              borderRadius: 12,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              cursor: 'pointer',
              color: '#f8fafc',
              border: '1px solid rgba(56,189,248,0.3)',
            }}
            onClick={() => {
              playClick();
              onOpenProfile();
            }}
          >
            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.08em' }}>
              {user ? user.username : 'GUEST PILOT'}
            </span>
            <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 800, color: '#eab308' }}>
              {credits.toLocaleString()} CR
            </span>
          </button>

          <div
            className="apex-panel"
            style={{
              padding: '10px 16px',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <ManufacturerBadge badgeId={spec.badgeId} size={34} />
            <div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Active Machine
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                {spec.manufacturer} — {spec.displayName}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Left Navigation Stack */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          maxWidth: 370,
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          data-testid="btn-play"
          className="apex-btn apex-btn-primary"
          style={{
            padding: '16px 24px',
            fontSize: 17,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            setScreen('play_mode');
          }}
        >
          <PlayIcon size={20} />
          <span>PLAY — SELECT MODE</span>
        </button>

        <button
          type="button"
          data-testid="btn-multiplayer"
          className="apex-btn apex-btn-cyan"
          style={{
            padding: '14px 22px',
            fontSize: 15,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            setMode('online_multiplayer');
            setScreen('multiplayer_lobby');
          }}
        >
          <GlobeIcon size={19} />
          <span>ONLINE MULTIPLAYER</span>
        </button>

        <button
          type="button"
          data-testid="btn-garage"
          className="apex-btn apex-btn-secondary"
          style={{
            padding: '13px 22px',
            fontSize: 15,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            setScreen('garage');
          }}
        >
          <GarageIcon size={19} />
          <span>CUSTOMIZATION GARAGE</span>
        </button>

        <button
          type="button"
          data-testid="btn-car-select"
          className="apex-btn apex-btn-secondary"
          style={{
            padding: '13px 22px',
            fontSize: 15,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            setScreen('car_select');
          }}
        >
          <CarIcon size={19} />
          <span>VEHICLE SHOWROOM (6 CLASSES)</span>
        </button>

        <button
          type="button"
          data-testid="btn-leaderboards"
          className="apex-btn apex-btn-secondary"
          style={{
            padding: '13px 22px',
            fontSize: 15,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            onOpenLeaderboards();
          }}
        >
          <GlobeIcon size={19} />
          <span>GLOBAL LEADERBOARDS</span>
        </button>

        <button
          type="button"
          data-testid="btn-settings"
          className="apex-btn apex-btn-ghost"
          style={{
            padding: '12px 22px',
            fontSize: 14,
            justifyContent: 'flex-start',
            borderRadius: 12,
          }}
          onClick={() => {
            playClick();
            onOpenSettings();
          }}
        >
          <SettingsIcon size={18} />
          <span>GRAPHICS, AUDIO & CONTROLS</span>
        </button>
      </div>

      {/* Footer Info */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 12,
          color: '#94a3b8',
        }}
      >
        <span>8 Connected Biomes · Local 2P Split-Screen · Colyseus Online 1v1</span>
        <span>P1: WASD + Space + L-Shift · P2: Arrows + Num0 + NumEnter</span>
      </div>
    </div>
  );
};
