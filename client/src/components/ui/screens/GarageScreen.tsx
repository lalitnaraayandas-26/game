import React from 'react';
import {
  AERO_KIT_STYLE_OPTIONS,
  PAINT_COLOR_PRESETS,
  PAINT_FINISH_OPTIONS,
  RIM_STYLE_OPTIONS,
  SPOILER_STYLE_OPTIONS,
  VEHICLE_LIST,
  WHEEL_COLOR_PRESETS,
  getVehicleSpec,
} from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { HeadlightIcon, ManufacturerBadge } from '../brand/BrandAssets';
import { ScreenHeader, playClick } from '../common/UiPrimitives';

export const GarageScreen: React.FC = () => {
  const setScreen = useGameStore((s) => s.setScreen);
  const headlightsOn = useGameStore((s) => s.headlightsOn);
  const toggleHeadlights = useGameStore((s) => s.toggleHeadlights);

  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const customizations = useGarageStore((s) => s.customizations);
  const setPlayerVehicle = useGarageStore((s) => s.setPlayerVehicle);
  const updateCustomization = useGarageStore((s) => s.updateCustomization);
  const resetCustomization = useGarageStore((s) => s.resetCustomization);

  const spec = getVehicleSpec(p1Vehicle);
  const current = customizations[p1Vehicle] ?? spec.defaultCustomization;

  return (
    <div
      data-testid="screen-garage"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        display: 'flex',
        justifyContent: 'space-between',
        padding: 24,
        pointerEvents: 'none',
      }}
    >
      {/* Left Header + Vehicle Class Switcher */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          pointerEvents: 'none',
          maxWidth: 360,
        }}
      >
        <div
          className="apex-panel"
          style={{
            padding: 18,
            borderRadius: 16,
            pointerEvents: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <ScreenHeader
            title="Garage"
            subtitle="Drag 3D showroom to orbit"
            onBack={() => setScreen('main_menu')}
            backLabel="Menu"
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ManufacturerBadge badgeId={spec.badgeId} size={36} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{spec.displayName}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                {spec.manufacturer} · {spec.physics.driveType} · {spec.physics.topSpeedKmh} km/h
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {VEHICLE_LIST.map((v) => {
              const active = v.id === p1Vehicle;
              return (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`garage-car-tab-${v.id}`}
                  className={active ? 'apex-card-selected' : 'apex-card'}
                  style={{
                    padding: '8px 6px',
                    borderRadius: 9,
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#f8fafc',
                    textTransform: 'uppercase',
                  }}
                  onClick={() => {
                    playClick();
                    setPlayerVehicle(0, v.id);
                  }}
                >
                  {v.id}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="apex-panel"
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            pointerEvents: 'auto',
            display: 'flex',
            gap: 10,
          }}
        >
          <button
            type="button"
            data-testid="btn-garage-headlights"
            className={headlightsOn ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
            style={{ padding: '9px 14px', fontSize: 12, flex: 1 }}
            onClick={() => {
              playClick();
              toggleHeadlights();
            }}
          >
            <HeadlightIcon size={16} />
            <span>Lights: {headlightsOn ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-garage-reset"
            className="apex-btn apex-btn-ghost"
            style={{ padding: '9px 14px', fontSize: 12 }}
            onClick={() => {
              playClick();
              resetCustomization(0, p1Vehicle);
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Right Customization Inspector */}
      <div
        className="apex-panel apex-scroll"
        style={{
          width: 390,
          maxHeight: 'calc(100vh - 48px)',
          borderRadius: 16,
          padding: 20,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        {/* Body Color */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
              Body Paint Color
            </span>
            <input
              data-testid="garage-color-picker"
              type="color"
              value={current.bodyColor}
              onChange={(e) => updateCustomization(0, p1Vehicle, { bodyColor: e.target.value })}
              style={{ width: 32, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {PAINT_COLOR_PRESETS.map((c) => {
              const selected = current.bodyColor.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.id}
                  type="button"
                  data-testid={`garage-color-${c.id}`}
                  title={c.name}
                  onClick={() => {
                    playClick();
                    updateCustomization(0, p1Vehicle, { bodyColor: c.hex });
                  }}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: c.hex,
                    border: selected ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                    boxShadow: selected ? '0 0 0 2px #38bdf8' : 'none',
                  }}
                />
              );
            })}
          </div>
        </section>

        {/* Paint Finish */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Paint Finish
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            {PAINT_FINISH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`garage-finish-${opt.id}`}
                className={current.paintFinish === opt.id ? 'apex-card-selected' : 'apex-card'}
                style={{ padding: '8px 6px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#f8fafc' }}
                onClick={() => {
                  playClick();
                  updateCustomization(0, p1Vehicle, { paintFinish: opt.id });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Wheel Color */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Wheel Rim Finish
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {WHEEL_COLOR_PRESETS.map((c) => {
              const selected = current.wheelColor.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.id}
                  type="button"
                  data-testid={`garage-wheel-color-${c.id}`}
                  title={c.name}
                  onClick={() => {
                    playClick();
                    updateCustomization(0, p1Vehicle, { wheelColor: c.hex });
                  }}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: c.hex,
                    border: selected ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                    boxShadow: selected ? '0 0 0 2px #38bdf8' : 'none',
                  }}
                />
              );
            })}
          </div>
        </section>

        {/* Rim Style */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Wheel Rim Style
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            {RIM_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`garage-rim-${opt.id}`}
                className={current.rimStyle === opt.id ? 'apex-card-selected' : 'apex-card'}
                style={{ padding: '9px 8px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#f8fafc' }}
                onClick={() => {
                  playClick();
                  updateCustomization(0, p1Vehicle, { rimStyle: opt.id });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Spoiler */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Rear Spoiler
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {SPOILER_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`garage-spoiler-${opt.id}`}
                className={current.spoilerStyle === opt.id ? 'apex-card-selected' : 'apex-card'}
                style={{ padding: '9px 6px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#f8fafc' }}
                onClick={() => {
                  playClick();
                  updateCustomization(0, p1Vehicle, { spoilerStyle: opt.id });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Aero Kit */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Aero Body Kit
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {AERO_KIT_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`garage-aero-${opt.id}`}
                className={current.aeroKitStyle === opt.id ? 'apex-card-selected' : 'apex-card'}
                style={{ padding: '9px 6px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#f8fafc' }}
                onClick={() => {
                  playClick();
                  updateCustomization(0, p1Vehicle, { aeroKitStyle: opt.id });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        <button
          type="button"
          data-testid="btn-garage-save"
          className="apex-btn apex-btn-primary"
          style={{ padding: '13px 18px', fontSize: 14, marginTop: 'auto' }}
          onClick={() => {
            playClick();
            setScreen('main_menu');
          }}
        >
          Save & Back to Menu
        </button>
      </div>
    </div>
  );
};
