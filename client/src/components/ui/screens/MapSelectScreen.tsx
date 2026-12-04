import React, { useState } from 'react';
import {
  BIOME_DEFINITIONS,
  BIOME_IDS,
  MULTIPLAYER_TRACK_IDS,
  TRACK_LIST,
  getTrackById,
  type MapRegionId,
  type TrackId,
} from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useSettingsStore } from '../../../state/settingsStore';
import { ScreenHeader, playClick } from '../common/UiPrimitives';
import { launchOfflineSession } from '../common/sessionActions';

const TIME_PRESETS = [
  { id: 'dawn', label: 'Dawn', hour: 6.2 },
  { id: 'noon', label: 'Noon', hour: 12.5 },
  { id: 'dusk', label: 'Dusk', hour: 18.0 },
  { id: 'night', label: 'Night', hour: 22.5 },
];

export const MapSelectScreen: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const selectedSpawnId = useGameStore((s) => s.selectedSpawnId);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSelectedTrackId = useGameStore((s) => s.setSelectedTrackId);
  const setSelectedSpawnId = useGameStore((s) => s.setSelectedSpawnId);

  const timeOfDay = useSettingsStore((s) => s.timeOfDay);
  const weather = useSettingsStore((s) => s.weather);
  const setTimeOfDay = useSettingsStore((s) => s.setTimeOfDay);
  const setWeather = useSettingsStore((s) => s.setWeather);

  const [local2pFreeRoam, setLocal2pFreeRoam] = useState(false);

  const isFreeRoam = mode === 'free_roam';
  const isLocal2P = mode === 'local_multiplayer';

  const availableTracks = TRACK_LIST.filter((tr) => {
    if (isLocal2P) return MULTIPLAYER_TRACK_IDS.includes(tr.id);
    if (mode === 'circuit') return tr.mode === 'circuit';
    if (mode === 'sprint') return tr.mode === 'sprint';
    if (mode === 'drift') return tr.mode === 'drift';
    if (mode === 'time_trial') return tr.mode === 'time_trial';
    return true;
  });

  const activeTrack = getTrackById(
    availableTracks.some((t) => t.id === selectedTrackId)
      ? selectedTrackId
      : availableTracks[0]?.id ?? 'apex_circuit',
  );

  const handleLaunch = () => {
    playClick();
    if (isFreeRoam) {
      launchOfflineSession({ spawnId: selectedSpawnId });
      return;
    }
    if (isLocal2P && local2pFreeRoam) {
      launchOfflineSession({ spawnId: selectedSpawnId, localFreeRoam: true });
      return;
    }
    launchOfflineSession({ trackId: activeTrack.id });
  };

  return (
    <div
      data-testid="screen-map-select"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(6, 9, 17, 0.88)',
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
          gap: 20,
        }}
      >
        <ScreenHeader
          title={isFreeRoam ? 'Select Starting Biome (8 Regions)' : 'Select Track & Environment'}
          subtitle={
            isFreeRoam
              ? 'All 8 biomes are seamlessly connected across the 3000m × 3000m open world'
              : 'Pick your circuit, sprint, or drift arena and dial in time of day & weather'
          }
          onBack={() => setScreen('car_select')}
          backLabel="Cars"
        />

        {/* Environment Quick Toggles (Time of Day + Weather) */}
        <div
          className="apex-card"
          style={{
            padding: '14px 18px',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Time of Day:
            </span>
            {TIME_PRESETS.map((tp) => {
              const active = Math.abs(timeOfDay - tp.hour) < 1.5;
              return (
                <button
                  key={tp.id}
                  type="button"
                  data-testid={`tod-btn-${tp.id}`}
                  className={active ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                  style={{ padding: '7px 13px', fontSize: 12 }}
                  onClick={() => {
                    playClick();
                    setTimeOfDay(tp.hour);
                  }}
                >
                  {tp.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Weather:
            </span>
            {(['clear', 'rain'] as const).map((w) => (
              <button
                key={w}
                type="button"
                data-testid={`weather-btn-${w}`}
                className={weather === w ? 'apex-btn apex-btn-primary' : 'apex-btn apex-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: 12, textTransform: 'capitalize' }}
                onClick={() => {
                  playClick();
                  setWeather(w);
                }}
              >
                {w === 'rain' ? 'Rain (Wet Road)' : 'Clear'}
              </button>
            ))}
          </div>
        </div>

        {/* Local 2P toggle between Race Tracks vs Open World Free Roam */}
        {isLocal2P && (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={!local2pFreeRoam ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
              style={{ padding: '9px 16px', fontSize: 13 }}
              onClick={() => {
                playClick();
                setLocal2pFreeRoam(false);
              }}
            >
              Competitive Race Tracks
            </button>
            <button
              type="button"
              className={local2pFreeRoam ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
              style={{ padding: '9px 16px', fontSize: 13 }}
              onClick={() => {
                playClick();
                setLocal2pFreeRoam(true);
              }}
            >
              2P Split-Screen Free Roam (8 Biomes)
            </button>
          </div>
        )}

        {/* Track Selector OR 8-Biome Selector */}
        {!isFreeRoam && !(isLocal2P && local2pFreeRoam) ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 14,
            }}
          >
            {availableTracks.map((tr) => {
              const selected = tr.id === activeTrack.id;
              const biome = BIOME_DEFINITIONS[tr.biome];
              return (
                <button
                  key={tr.id}
                  type="button"
                  data-testid={`track-card-${tr.id}`}
                  className={selected ? 'apex-card-selected' : 'apex-card'}
                  onClick={() => {
                    playClick();
                    setSelectedTrackId(tr.id as TrackId);
                  }}
                  style={{
                    padding: 18,
                    borderRadius: 14,
                    textAlign: 'left',
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: biome.accentColor,
                        textTransform: 'uppercase',
                      }}
                    >
                      {biome.name}
                    </span>
                    <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700 }}>
                      {tr.totalLaps > 0
                        ? `${tr.totalLaps} LAP${tr.totalLaps > 1 ? 'S' : ''}`
                        : `${tr.timeLimitSec ?? 120}s TIMED`}
                    </span>
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 800 }}>{tr.name}</div>
                  <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.45 }}>
                    {tr.description}
                  </p>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 12,
            }}
          >
            {BIOME_IDS.map((bId) => {
              const b = BIOME_DEFINITIONS[bId];
              const selected = selectedSpawnId === bId;
              return (
                <button
                  key={bId}
                  type="button"
                  data-testid={`map-card-${bId}`}
                  className={selected ? 'apex-card-selected' : 'apex-card'}
                  onClick={() => {
                    playClick();
                    setSelectedSpawnId(bId as MapRegionId);
                  }}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    textAlign: 'left',
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 800, color: b.accentColor, textTransform: 'uppercase' }}>
                    {b.subtitle}
                  </span>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{b.name}</div>
                  <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>
                    {b.description}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6 }}>
          <button
            type="button"
            data-testid="btn-start-session"
            className="apex-btn apex-btn-primary"
            style={{ padding: '14px 32px', fontSize: 16 }}
            onClick={handleLaunch}
          >
            {isFreeRoam || (isLocal2P && local2pFreeRoam) ? 'Launch Free Roam →' : 'Start Event →'}
          </button>
        </div>
      </div>
    </div>
  );
};
