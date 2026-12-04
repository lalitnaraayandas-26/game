import React from 'react';
import type { GameModeId } from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import {
  FlagIcon,
  FlameIcon,
  GlobeIcon,
  PlayIcon,
  TimerIcon,
  UsersIcon,
} from '../brand/BrandAssets';
import { ScreenHeader, playClick } from '../common/UiPrimitives';
import { getDefaultTrackForMode } from '../common/sessionActions';

interface ModeCardDef {
  id: GameModeId;
  title: string;
  subtitle: string;
  description: string;
  accent: string;
  badge: string;
  icon: React.ReactNode;
}

const MODES: ModeCardDef[] = [
  {
    id: 'free_roam',
    title: 'Free Roam',
    subtitle: 'Open-World Exploration',
    description:
      'Drive freely across all 8 seamless biomes with Quick Warp, dynamic day/night, and zero race restrictions.',
    accent: '#38bdf8',
    badge: '1P SANDBOX',
    icon: <PlayIcon size={20} color="#38bdf8" />,
  },
  {
    id: 'circuit',
    title: 'Circuit Racing',
    subtitle: '3-Lap Championship',
    description:
      'Wheel-to-wheel 3-lap duel against an AI rival on Apex International Circuit with strict sector checkpoints.',
    accent: '#ef4444',
    badge: '1P VS AI',
    icon: <FlagIcon size={20} color="#ef4444" />,
  },
  {
    id: 'sprint',
    title: 'Sprint Racing',
    subtitle: 'Point-to-Point Showdown',
    description:
      'High-stakes point-to-point battle on Kurogane Mountain Pass or Azure Coastline Corniche.',
    accent: '#fb923c',
    badge: '1P VS AI',
    icon: <FlagIcon size={20} color="#fb923c" />,
  },
  {
    id: 'drift',
    title: 'Drift Mode',
    subtitle: '120s Timed Combo',
    description:
      'Link high-angle slides around Dockside Drift Park, build up to 5.0x multipliers, and bank huge scores.',
    accent: '#a855f7',
    badge: '120S TIMED',
    icon: <FlameIcon size={20} color="#a855f7" />,
  },
  {
    id: 'time_trial',
    title: 'Time Trial',
    subtitle: 'Solo Medal Attack',
    description:
      '3-lap solo hotlap challenge chasing Gold, Silver, and Bronze benchmark times on clean asphalt.',
    accent: '#eab308',
    badge: 'MEDAL ATTACK',
    icon: <TimerIcon size={20} color="#eab308" />,
  },
  {
    id: 'local_multiplayer',
    title: 'Local 2P Split-Screen',
    subtitle: 'Same-Keyboard Duel',
    description:
      'Vertical or horizontal split-screen for two players on one keyboard with independent cameras & HUDs.',
    accent: '#10b981',
    badge: '2P LOCAL',
    icon: <UsersIcon size={20} color="#10b981" />,
  },
  {
    id: 'online_multiplayer',
    title: 'Online Multiplayer',
    subtitle: 'Colyseus Private Room',
    description:
      'Host or join a live 1v1 room via 6-character room code with server-authoritative sync and reconnect.',
    accent: '#06b6d4',
    badge: '2P ONLINE',
    icon: <GlobeIcon size={20} color="#06b6d4" />,
  },
];

export const PlayModeSelect: React.FC = () => {
  const setMode = useGameStore((s) => s.setMode);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSelectedTrackId = useGameStore((s) => s.setSelectedTrackId);

  const handleSelectMode = (modeId: GameModeId) => {
    playClick();
    setMode(modeId);
    if (modeId === 'online_multiplayer') {
      setScreen('multiplayer_lobby');
      return;
    }
    if (modeId !== 'free_roam') {
      setSelectedTrackId(getDefaultTrackForMode(modeId));
    }
    setScreen('car_select');
  };

  return (
    <div
      data-testid="screen-play-mode"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 28,
        background: 'rgba(6, 9, 17, 0.84)',
      }}
    >
      <div
        className="apex-panel apex-scroll"
        style={{
          width: '100%',
          maxWidth: 1120,
          maxHeight: '92vh',
          borderRadius: 18,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <ScreenHeader
          title="Select Game Mode"
          subtitle="Choose from 7 complete driving, racing, and multiplayer disciplines"
          onBack={() => setScreen('main_menu')}
          backLabel="Main Menu"
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
            gap: 14,
          }}
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`mode-card-${m.id}`}
              className="apex-card"
              onClick={() => handleSelectMode(m.id)}
              style={{
                textAlign: 'left',
                padding: 18,
                borderRadius: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                color: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: `${m.accent}20`,
                    border: `1px solid ${m.accent}55`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {m.icon}
                </div>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: '0.1em',
                    padding: '4px 9px',
                    borderRadius: 999,
                    background: `${m.accent}22`,
                    color: m.accent,
                    border: `1px solid ${m.accent}44`,
                  }}
                >
                  {m.badge}
                </span>
              </div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{m.title}</div>
                <div style={{ fontSize: 12, color: m.accent, fontWeight: 600, marginTop: 2 }}>
                  {m.subtitle}
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: '#94a3b8', lineHeight: 1.45 }}>
                {m.description}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
