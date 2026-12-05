import React, { useEffect, useState } from 'react';
import {
  detectRendererCapabilities,
  type RendererCapabilities,
} from '../../../engine/capabilities';
import { soundEngine } from '../../../audio/SoundEngine';
import {
  useSettingsStore,
  type ControlAction,
  type DrawDistanceLevel,
  type GraphicsPresetId,
  type ShadowQuality,
  type SplitOrientation,
  type TransmissionMode,
} from '../../../state/settingsStore';
import { ScreenHeader, formatKeyCode, playClick } from '../common/UiPrimitives';

const PRESETS: Array<{ id: Exclude<GraphicsPresetId, 'custom'>; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const CONTROL_ACTIONS: Array<{ id: ControlAction; label: string }> = [
  { id: 'throttle', label: 'Throttle' },
  { id: 'brake', label: 'Brake / Reverse' },
  { id: 'steerLeft', label: 'Steer Left' },
  { id: 'steerRight', label: 'Steer Right' },
  { id: 'handbrake', label: 'Handbrake' },
  { id: 'nitro', label: 'Nitro Boost' },
  { id: 'shiftUp', label: 'Shift Up (MT)' },
  { id: 'shiftDown', label: 'Shift Down (MT)' },
  { id: 'camera', label: 'Cycle Camera' },
  { id: 'headlights', label: 'Headlights' },
  { id: 'reset', label: 'Reset Car' },
  { id: 'indicatorLeft', label: 'Left Signal' },
  { id: 'indicatorRight', label: 'Right Signal' },
];

export const SettingsScreen: React.FC<{
  onBack: () => void;
}> = ({ onBack }) => {
  const settings = useSettingsStore();
  const [caps, setCaps] = useState<RendererCapabilities | null>(null);
  const [listening, setListening] = useState<{ slot: 0 | 1; action: ControlAction } | null>(null);

  useEffect(() => {
    void detectRendererCapabilities().then(setCaps);
  }, []);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        settings.setKeyBinding(listening.slot, listening.action, e.code);
      }
      setListening(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listening, settings]);

  const webgpuSupported = Boolean(caps?.webgpu);

  return (
    <div
      data-testid="screen-settings"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 25,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(6, 9, 17, 0.9)',
      }}
    >
      <div
        className="apex-panel apex-scroll"
        style={{
          width: '100%',
          maxWidth: 1080,
          maxHeight: '92vh',
          borderRadius: 18,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <ScreenHeader
          title="Settings"
          subtitle="Graphics presets, environment, audio mix, and conflict-free 2P keybindings"
          onBack={onBack}
          backLabel="Back"
          rightSlot={
            <button
              type="button"
              data-testid="btn-settings-back"
              className="apex-btn apex-btn-cyan"
              style={{ padding: '9px 18px', fontSize: 13 }}
              onClick={() => {
                playClick();
                onBack();
              }}
            >
              Done
            </button>
          }
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: 18,
          }}
        >
          {/* Graphics Card */}
          <div className="apex-card" style={{ padding: 18, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase' }}>
                Graphics Quality
              </span>
              <span
                data-testid="active-preset-badge"
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(56,189,248,0.18)',
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                }}
              >
                {settings.preset}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`preset-btn-${p.id}`}
                  className={settings.preset === p.id ? 'apex-card-selected' : 'apex-card'}
                  style={{ padding: '8px 6px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#f8fafc' }}
                  onClick={() => {
                    playClick();
                    settings.applyPreset(p.id);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Resolution Scale</span>
                <span className="tabular-nums">{Math.round(settings.resolutionScale * 100)}%</span>
              </div>
              <input
                data-testid="slider-resolution"
                className="apex-range"
                type="range"
                min={0.5}
                max={1.0}
                step={0.05}
                value={settings.resolutionScale}
                onChange={(e) => settings.setSetting('resolutionScale', Number(e.target.value))}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Shadow Quality</span>
              <select
                data-testid="select-shadow"
                value={settings.shadowQuality}
                onChange={(e) => settings.setSetting('shadowQuality', e.target.value as ShadowQuality)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#090e1a',
                  color: '#f8fafc',
                }}
              >
                <option value="off">Off</option>
                <option value="low">Low (1024)</option>
                <option value="medium">Medium (2048)</option>
                <option value="high">High (4096)</option>
              </select>
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Draw Distance</span>
              <select
                data-testid="select-draw-distance"
                value={settings.drawDistance}
                onChange={(e) => settings.setSetting('drawDistance', e.target.value as DrawDistanceLevel)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#090e1a',
                  color: '#f8fafc',
                }}
              >
                <option value="low">Low (9 chunks)</option>
                <option value="medium">Medium (25 chunks)</option>
                <option value="high">High (49 chunks)</option>
                <option value="ultra">Ultra (81 chunks)</option>
              </select>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Post-Processing (Bloom / AO)</span>
              <button
                type="button"
                data-testid="toggle-postprocessing"
                className={settings.postProcessing ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                style={{ padding: '6px 14px', fontSize: 12 }}
                onClick={() => {
                  playClick();
                  settings.setSetting('postProcessing', !settings.postProcessing);
                }}
              >
                {settings.postProcessing ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Speed Motion Blur</span>
              <button
                type="button"
                data-testid="toggle-motion-blur"
                className={settings.motionBlur ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                style={{ padding: '6px 14px', fontSize: 12 }}
                onClick={() => {
                  playClick();
                  settings.setSetting('motionBlur', !settings.motionBlur);
                }}
              >
                {settings.motionBlur ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: '#cbd5e1' }}>Experimental WebGPU</span>
                <button
                  type="button"
                  data-testid="toggle-webgpu"
                  disabled={!webgpuSupported}
                  className={settings.preferWebGPU && webgpuSupported ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                  style={{ padding: '6px 14px', fontSize: 12 }}
                  onClick={() => {
                    playClick();
                    settings.setSetting('preferWebGPU', !settings.preferWebGPU);
                  }}
                >
                  {!webgpuSupported ? 'Unavailable' : settings.preferWebGPU ? 'Enabled' : 'Disabled'}
                </button>
              </div>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                {webgpuSupported
                  ? `Adapter detected: ${caps?.adapterName ?? 'WebGPU'}`
                  : 'WebGPU adapter unavailable in this browser; running WebGL2 baseline.'}
              </span>
            </div>
          </div>

          {/* Environment, Split-Screen & Audio Card */}
          <div className="apex-card" style={{ padding: 18, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase' }}>
              World, Split-Screen & Audio
            </span>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Dynamic Day/Night Cycle</span>
              <button
                type="button"
                data-testid="toggle-daynight"
                className={settings.dayNightCycle ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                style={{ padding: '6px 14px', fontSize: 12 }}
                onClick={() => {
                  playClick();
                  settings.setSetting('dayNightCycle', !settings.dayNightCycle);
                }}
              >
                {settings.dayNightCycle ? 'Active' : 'Locked'}
              </button>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                <span>Time of Day</span>
                <span className="tabular-nums">{settings.timeOfDay.toFixed(1)}h</span>
              </div>
              <input
                data-testid="slider-timeofday"
                className="apex-range"
                type="range"
                min={0}
                max={23.9}
                step={0.1}
                value={settings.timeOfDay}
                onChange={(e) => settings.setTimeOfDay(Number(e.target.value))}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Weather</span>
              <button
                type="button"
                data-testid="toggle-weather"
                className={settings.weather === 'rain' ? 'apex-btn apex-btn-primary' : 'apex-btn apex-btn-secondary'}
                style={{ padding: '6px 14px', fontSize: 12 }}
                onClick={() => {
                  playClick();
                  settings.setWeather(settings.weather === 'rain' ? 'clear' : 'rain');
                }}
              >
                {settings.weather === 'rain' ? 'Rain (Wet Road)' : 'Clear'}
              </button>
            </div>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>Transmission</span>
              <select
                data-testid="select-transmission"
                value={settings.transmissionMode}
                onChange={(e) => settings.setSetting('transmissionMode', e.target.value as TransmissionMode)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#090e1a',
                  color: '#f8fafc',
                }}
              >
                <option value="auto">Automatic (AT)</option>
                <option value="manual">Manual (MT — F/V or RB/LB)</option>
              </select>
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#cbd5e1' }}>2P Split-Screen Layout</span>
              <select
                data-testid="select-split-orientation"
                value={settings.splitOrientation}
                onChange={(e) => settings.setSetting('splitOrientation', e.target.value as SplitOrientation)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#090e1a',
                  color: '#f8fafc',
                }}
              >
                <option value="vertical">Vertical (Left / Right)</option>
                <option value="horizontal">Horizontal (Top / Bottom)</option>
              </select>
            </label>

            <div style={{ borderTop: '1px solid rgba(148,163,184,0.14)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(
                [
                  { key: 'masterVolume', label: 'Master Volume', testId: 'slider-master-vol' },
                  { key: 'engineVolume', label: 'Engine Volume', testId: 'slider-engine-vol' },
                  { key: 'sfxVolume', label: 'SFX & Tires Volume', testId: 'slider-sfx-vol' },
                  { key: 'musicVolume', label: 'Synth Music Volume', testId: 'slider-music-vol' },
                ] as const
              ).map((item) => (
                <label key={item.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#cbd5e1' }}>
                    <span>{item.label}</span>
                    <span className="tabular-nums">{Math.round(settings.audio[item.key] * 100)}%</span>
                  </div>
                  <input
                    data-testid={item.testId}
                    className="apex-range"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio[item.key]}
                    onChange={(e) => {
                      settings.setAudio({ [item.key]: Number(e.target.value) });
                      soundEngine.applyVolumes();
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Keybindings Remapper */}
        <div className="apex-card" style={{ padding: 18, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase' }}>
                Keyboard Bindings (Player 1 & Player 2)
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                {listening
                  ? `Press any key to bind ${listening.action} for Player ${listening.slot + 1} (Esc to cancel)`
                  : 'Click any binding to remap. P1 & P2 use strictly disjoint keys in split-screen.'}
              </div>
            </div>
            <button
              type="button"
              data-testid="btn-reset-bindings"
              className="apex-btn apex-btn-secondary"
              style={{ padding: '7px 14px', fontSize: 12 }}
              onClick={() => {
                playClick();
                settings.resetBindings();
              }}
            >
              Reset Default Keys
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto auto',
              gap: '8px 14px',
              alignItems: 'center',
              fontSize: 13,
            }}
          >
            <div style={{ color: '#64748b', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>Action</div>
            <div style={{ color: '#38bdf8', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', textAlign: 'center' }}>Player 1</div>
            <div style={{ color: '#f43f5e', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', textAlign: 'center' }}>Player 2</div>

            {CONTROL_ACTIONS.map((act) => {
              const p1Listening = listening?.slot === 0 && listening.action === act.id;
              const p2Listening = listening?.slot === 1 && listening.action === act.id;
              return (
                <React.Fragment key={act.id}>
                  <div style={{ color: '#e2e8f0', fontWeight: 600 }}>{act.label}</div>
                  <button
                    type="button"
                    className={p1Listening ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                    style={{ padding: '6px 12px', minWidth: 98, fontSize: 12 }}
                    onClick={() => {
                      playClick();
                      setListening({ slot: 0, action: act.id });
                    }}
                  >
                    {p1Listening ? 'Press Key...' : formatKeyCode(settings.bindings.p1[act.id])}
                  </button>
                  <button
                    type="button"
                    className={p2Listening ? 'apex-btn apex-btn-primary' : 'apex-btn apex-btn-secondary'}
                    style={{ padding: '6px 12px', minWidth: 98, fontSize: 12 }}
                    onClick={() => {
                      playClick();
                      setListening({ slot: 1, action: act.id });
                    }}
                  >
                    {p2Listening ? 'Press Key...' : formatKeyCode(settings.bindings.p2[act.id])}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
