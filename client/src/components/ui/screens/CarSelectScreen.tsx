import React, { useState } from 'react';
import { VEHICLE_LIST, getVehicleSpec } from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { ManufacturerBadge } from '../brand/BrandAssets';
import { ScreenHeader, StatBar, playClick } from '../common/UiPrimitives';

export const CarSelectScreen: React.FC<{
  activePreviewSlot: 0 | 1;
  onPreviewSlotChange: (slot: 0 | 1) => void;
}> = ({ activePreviewSlot, onPreviewSlotChange }) => {
  const mode = useGameStore((s) => s.mode);
  const setScreen = useGameStore((s) => s.setScreen);

  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const p2Vehicle = useGarageStore((s) => s.p2Vehicle);
  const setPlayerVehicle = useGarageStore((s) => s.setPlayerVehicle);

  const isLocal2P = mode === 'local_multiplayer';
  const [slot, setSlot] = useState<0 | 1>(isLocal2P ? activePreviewSlot : 0);

  const activeSlot: 0 | 1 = isLocal2P ? slot : 0;
  const selectedId = activeSlot === 0 ? p1Vehicle : p2Vehicle;
  const selectedSpec = getVehicleSpec(selectedId);

  const handleSelectSlot = (nextSlot: 0 | 1) => {
    playClick();
    setSlot(nextSlot);
    onPreviewSlotChange(nextSlot);
  };

  return (
    <div
      data-testid="screen-car-select"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 24,
        background:
          'linear-gradient(90deg, rgba(6,9,17,0.92) 0%, rgba(6,9,17,0.52) 55%, rgba(6,9,17,0.82) 100%)',
        pointerEvents: 'none',
      }}
    >
      {/* Top Bar */}
      <div
        className="apex-panel"
        style={{
          padding: '16px 22px',
          borderRadius: 16,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <ScreenHeader
          title="Vehicle Selection"
          subtitle="Select from 6 original manufacturer classes — orbit preview on right"
          onBack={() => setScreen('play_mode')}
          backLabel="Modes"
          rightSlot={
            isLocal2P ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  data-testid="car-slot-tab-p1"
                  className={activeSlot === 0 ? 'apex-btn apex-btn-cyan' : 'apex-btn apex-btn-secondary'}
                  style={{ padding: '8px 16px', fontSize: 13 }}
                  onClick={() => handleSelectSlot(0)}
                >
                  Player 1 ({getVehicleSpec(p1Vehicle).displayName})
                </button>
                <button
                  type="button"
                  data-testid="car-slot-tab-p2"
                  className={activeSlot === 1 ? 'apex-btn apex-btn-primary' : 'apex-btn apex-btn-secondary'}
                  style={{ padding: '8px 16px', fontSize: 13 }}
                  onClick={() => handleSelectSlot(1)}
                >
                  Player 2 ({getVehicleSpec(p2Vehicle).displayName})
                </button>
              </div>
            ) : undefined
          }
        />
      </div>

      {/* Middle Row: 6 Car Cards on Left, Specs on Right */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 20,
          flex: 1,
          margin: '16px 0',
          minHeight: 0,
        }}
      >
        {/* 6 Vehicle Cards */}
        <div
          className="apex-scroll"
          style={{
            width: 410,
            maxHeight: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            paddingRight: 4,
            pointerEvents: 'auto',
          }}
        >
          {VEHICLE_LIST.map((v) => {
            const isSelected = v.id === selectedId;
            return (
              <button
                key={v.id}
                type="button"
                data-testid={`car-card-${v.id}`}
                className={isSelected ? 'apex-card-selected' : 'apex-card'}
                onClick={() => {
                  playClick();
                  setPlayerVehicle(activeSlot, v.id);
                }}
                style={{
                  padding: '13px 16px',
                  borderRadius: 12,
                  textAlign: 'left',
                  color: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <ManufacturerBadge badgeId={v.badgeId} size={36} />
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{v.displayName}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      {v.manufacturer} · {v.id.toUpperCase()}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 12 }}>
                  <div className="tabular-nums" style={{ fontWeight: 800, color: '#38bdf8' }}>
                    {v.physics.topSpeedKmh} km/h
                  </div>
                  <div style={{ color: '#94a3b8' }}>{v.physics.driveType}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Vehicle Specs Panel */}
        <div
          className="apex-panel"
          style={{
            width: 340,
            padding: 20,
            borderRadius: 16,
            pointerEvents: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ManufacturerBadge badgeId={selectedSpec.badgeId} size={38} />
            <div>
              <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700, textTransform: 'uppercase' }}>
                {isLocal2P ? `Player ${activeSlot + 1} Selection` : selectedSpec.manufacturer}
              </div>
              <div style={{ fontSize: 19, fontWeight: 800 }}>{selectedSpec.displayName}</div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.45 }}>
            {selectedSpec.tagline}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              padding: '10px 0',
              borderTop: '1px solid rgba(148,163,184,0.14)',
              borderBottom: '1px solid rgba(148,163,184,0.14)',
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ color: '#94a3b8', fontSize: 11 }}>MASS</div>
              <div className="tabular-nums" style={{ fontWeight: 700 }}>
                {selectedSpec.physics.massKg} kg
              </div>
            </div>
            <div>
              <div style={{ color: '#94a3b8', fontSize: 11 }}>DRIVE</div>
              <div style={{ fontWeight: 700 }}>{selectedSpec.physics.driveType}</div>
            </div>
            <div>
              <div style={{ color: '#94a3b8', fontSize: 11 }}>TORQUE</div>
              <div className="tabular-nums" style={{ fontWeight: 700 }}>
                {selectedSpec.physics.maxEngineTorqueNm} Nm
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <StatBar label="Top Speed" value={selectedSpec.statsDisplay.topSpeed} color="#f43f5e" />
            <StatBar label="Acceleration" value={selectedSpec.statsDisplay.acceleration} color="#fb923c" />
            <StatBar label="Handling" value={selectedSpec.statsDisplay.handling} color="#38bdf8" />
            <StatBar label="Drift Control" value={selectedSpec.statsDisplay.drift} color="#a855f7" />
            <StatBar label="Durability" value={selectedSpec.statsDisplay.durability} color="#10b981" />
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          className="apex-btn apex-btn-secondary"
          style={{ padding: '12px 18px', fontSize: 13 }}
          onClick={() => {
            playClick();
            setScreen('garage');
          }}
        >
          Customize in Garage
        </button>

        <button
          type="button"
          data-testid="btn-car-continue"
          className="apex-btn apex-btn-primary"
          style={{ padding: '14px 28px', fontSize: 15 }}
          onClick={() => {
            playClick();
            setScreen('map_select');
          }}
        >
          Continue to Map & Event Select →
        </button>
      </div>
    </div>
  );
};
