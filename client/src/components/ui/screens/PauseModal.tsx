import React from 'react';
import { BIOME_DEFINITIONS, BIOME_IDS, MAP_SPAWN_POINTS } from '@apex-horizon/shared';
import { colyseusClient } from '../../../network/ColyseusClient';
import { useGameStore } from '../../../state/gameStore';
import { useRaceStore } from '../../../state/raceStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';
import { playClick } from '../common/UiPrimitives';
import { launchOfflineSession } from '../common/sessionActions';

export const PauseModal: React.FC<{
  onOpenSettings: () => void;
}> = ({ onOpenSettings }) => {
  const mode = useGameStore((s) => s.mode);
  const setPaused = useGameStore((s) => s.setPaused);
  const setScreen = useGameStore((s) => s.setScreen);
  const requestTeleport = useGameStore((s) => s.requestTeleport);

  const isOnline = mode === 'online_multiplayer';
  const isFreeRoam =
    mode === 'free_roam' ||
    (mode === 'local_multiplayer' && Object.keys(useRaceStore.getState().participants).length === 0);

  const handleResume = () => {
    playClick();
    setPaused(false);
    const racePhase = useRaceStore.getState().phase;
    const mpPhase = useMultiplayerStore.getState().phase;
    const isCountdown = isOnline ? mpPhase === 'countdown' : racePhase === 'countdown';
    setScreen(isCountdown ? 'countdown' : 'hud');
  };

  const handleRestart = () => {
    if (isOnline) return;
    playClick();
    setPaused(false);
    launchOfflineSession();
  };

  const handleWarp = (biomeId: (typeof BIOME_IDS)[number]) => {
    playClick();
    const sp = MAP_SPAWN_POINTS[biomeId];
    requestTeleport(0, [sp.x, sp.y, sp.z], sp.yaw);
    if (mode === 'local_multiplayer') {
      requestTeleport(1, [sp.x + 4.5, sp.y, sp.z + 3.5], sp.yaw);
    }
    setPaused(false);
    setScreen('hud');
  };

  const handleExit = async () => {
    playClick();
    setPaused(false);
    if (isOnline) {
      await colyseusClient.leaveRoom();
    }
    useRaceStore.getState().resetRace();
    setScreen('main_menu');
  };

  return (
    <div
      data-testid="pause-modal"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 24,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(6, 9, 17, 0.72)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        className="apex-panel apex-scroll"
        style={{
          width: '100%',
          maxWidth: isFreeRoam ? 640 : 420,
          maxHeight: '90vh',
          borderRadius: 18,
          padding: 26,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
            {isOnline ? 'Online Session Active (Live Sync)' : 'Session Paused'}
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 900, letterSpacing: '0.06em' }}>
            PAUSED
          </h2>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            data-testid="btn-resume"
            className="apex-btn apex-btn-primary"
            style={{ padding: '12px 18px', fontSize: 14 }}
            onClick={handleResume}
          >
            Resume Driving
          </button>

          <button
            type="button"
            data-testid="btn-restart"
            disabled={isOnline}
            className="apex-btn apex-btn-secondary"
            style={{ padding: '11px 18px', fontSize: 14 }}
            onClick={handleRestart}
          >
            {isOnline ? 'Restart Disabled in Online Race' : 'Restart Event'}
          </button>

          <button
            type="button"
            data-testid="btn-pause-settings"
            className="apex-btn apex-btn-secondary"
            style={{ padding: '11px 18px', fontSize: 14 }}
            onClick={() => {
              playClick();
              onOpenSettings();
            }}
          >
            Settings
          </button>

          <button
            type="button"
            data-testid="btn-exit-menu"
            className="apex-btn apex-btn-ghost"
            style={{ padding: '11px 18px', fontSize: 14 }}
            onClick={handleExit}
          >
            Exit to Main Menu
          </button>
        </div>

        {/* Quick Warp Biome Jump in Free Roam */}
        {isFreeRoam && (
          <div
            style={{
              borderTop: '1px solid rgba(148,163,184,0.16)',
              paddingTop: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Quick Warp — Jump to Any Biome
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {BIOME_IDS.map((bId) => {
                const b = BIOME_DEFINITIONS[bId];
                return (
                  <button
                    key={bId}
                    type="button"
                    data-testid={`btn-quick-warp-${bId}`}
                    className="apex-card"
                    style={{
                      padding: '9px 12px',
                      borderRadius: 10,
                      textAlign: 'left',
                      color: '#f8fafc',
                      fontSize: 12,
                    }}
                    onClick={() => handleWarp(bId)}
                  >
                    <div style={{ fontWeight: 800, color: b.accentColor }}>{b.name}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>{b.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
