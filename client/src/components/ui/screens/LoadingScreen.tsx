import React, { useEffect, useState } from 'react';
import { getTrackById } from '@apex-horizon/shared';
import { preloadAllTextureSets } from '../../../world/TextureRegistry';
import { loadVehicleTemplate } from '../../../vehicles/VehicleModelLoader';
import { soundEngine } from '../../../audio/SoundEngine';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { useRaceStore } from '../../../state/raceStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';
import { ApexHorizonLogo } from '../brand/BrandAssets';

export const LoadingScreen: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const setScreen = useGameStore((s) => s.setScreen);

  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const p2Vehicle = useGarageStore((s) => s.p2Vehicle);

  const [progress, setProgress] = useState(10);
  const [statusLabel, setStatusLabel] = useState('Initializing physics & terrain chunks...');

  useEffect(() => {
    let cancelled = false;

    const runPreload = async () => {
      soundEngine.unlock();
      setProgress(25);
      setStatusLabel('Loading vehicle chassis & PBR materials...');

      const vehiclePromises: Promise<unknown>[] = [loadVehicleTemplate(p1Vehicle)];
      if (mode === 'local_multiplayer') {
        vehiclePromises.push(loadVehicleTemplate(p2Vehicle));
      } else if (mode === 'circuit' || mode === 'sprint') {
        vehiclePromises.push(loadVehicleTemplate('supercar'));
      }

      const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, 4500));
      await Promise.race([
        Promise.all([
          ...vehiclePromises,
          preloadAllTextureSets().catch(() => undefined),
        ]),
        timeoutPromise,
      ]);
      if (cancelled) return;

      setProgress(75);
      setStatusLabel('Streaming active biome geometry & colliders...');

      await new Promise((r) => setTimeout(r, 260));
      if (cancelled) return;

      setProgress(100);
      setStatusLabel('Ready on grid!');

      await new Promise((r) => setTimeout(r, 120));
      if (cancelled) return;

      const game = useGameStore.getState();
      const race = useRaceStore.getState();
      const mp = useMultiplayerStore.getState();

      if (game.mode === 'online_multiplayer') {
        setScreen(mp.phase === 'racing' ? 'hud' : 'countdown');
      } else if (
        game.mode === 'free_roam' ||
        (game.mode === 'local_multiplayer' && race.phase === 'idle')
      ) {
        setScreen('hud');
      } else {
        setScreen('countdown');
      }
    };

    void runPreload();
    return () => {
      cancelled = true;
    };
  }, [mode, p1Vehicle, p2Vehicle, setScreen]);

  const track = getTrackById(selectedTrackId);

  return (
    <div
      data-testid="screen-loading"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 30,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        background: 'radial-gradient(circle at 50% 35%, #111b33 0%, #060911 78%)',
      }}
    >
      <div
        className="apex-panel"
        style={{
          width: '100%',
          maxWidth: 560,
          borderRadius: 18,
          padding: 32,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <ApexHorizonLogo size="md" />
        <div>
          <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
            {mode.replace('_', ' ')}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>
            {mode === 'free_roam' ? 'Open World Horizon' : track.name}
          </div>
        </div>

        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              height: 10,
              borderRadius: 999,
              background: 'rgba(30, 41, 59, 0.9)',
              overflow: 'hidden',
              border: '1px solid rgba(148,163,184,0.2)',
            }}
          >
            <div
              data-testid="loading-progress-bar"
              style={{
                width: `${progress}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #f43f5e, #fb923c, #38bdf8)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94a3b8' }}>
            <span>{statusLabel}</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
        </div>

        <div
          style={{
            fontSize: 12,
            color: '#94a3b8',
            background: 'rgba(15, 23, 42, 0.65)',
            padding: '10px 14px',
            borderRadius: 10,
            width: '100%',
          }}
        >
          {mode === 'local_multiplayer'
            ? 'P1: WASD + Space (Handbrake) + L-Shift (Nitro) · P2: Arrows + Num0 + NumEnter'
            : 'Controls: WASD / Arrows to Drive · Space Handbrake · L-Shift Nitro · C Camera · L Lights · Esc Pause'}
        </div>
      </div>
    </div>
  );
};
