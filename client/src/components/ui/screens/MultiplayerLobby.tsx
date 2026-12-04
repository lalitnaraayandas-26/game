import React, { useEffect, useState } from 'react';
import {
  MULTIPLAYER_TRACK_IDS,
  VEHICLE_LIST,
  getTrackById,
  getVehicleSpec,
  normalizeRoomCode,
  type VehicleClassId,
} from '@apex-horizon/shared';
import {
  colyseusClient,
  getSavedReconnectSession,
} from '../../../network/ColyseusClient';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';
import { CopyIcon, ManufacturerBadge } from '../brand/BrandAssets';
import { ScreenHeader, playClick } from '../common/UiPrimitives';
import { launchOnlineSession } from '../common/sessionActions';

export const MultiplayerLobby: React.FC = () => {
  const setScreen = useGameStore((s) => s.setScreen);
  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const setPlayerVehicle = useGarageStore((s) => s.setPlayerVehicle);
  const customizations = useGarageStore((s) => s.customizations);

  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const roomCode = useMultiplayerStore((s) => s.roomCode);
  const roomId = useMultiplayerStore((s) => s.roomId);
  const localSessionId = useMultiplayerStore((s) => s.localSessionId);
  const hostSessionId = useMultiplayerStore((s) => s.hostSessionId);
  const phase = useMultiplayerStore((s) => s.phase);
  const trackId = useMultiplayerStore((s) => s.trackId);
  const players = useMultiplayerStore((s) => s.players);
  const statusMessage = useMultiplayerStore((s) => s.statusMessage);
  const errorMessage = useMultiplayerStore((s) => s.errorMessage);
  const latencyMs = useMultiplayerStore((s) => s.latencyMs);

  const [playerName, setPlayerName] = useState('ApexDriver');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const savedSession = getSavedReconnectSession();
  const inRoom = Boolean(roomId && colyseusClient.getActiveRoom());
  const localPlayer = players[localSessionId];
  const isHost = Boolean(localSessionId && localSessionId === hostSessionId);
  const playerList = Object.values(players).sort((a, b) => a.slotIndex - b.slotIndex);
  const connectedPlayers = playerList.filter((p) => p.connected);
  const canStartRace =
    isHost &&
    phase === 'lobby' &&
    connectedPlayers.length >= 2 &&
    connectedPlayers.every((p) => p.ready);

  // Automatically transition into the 3D world when server starts countdown or racing
  useEffect(() => {
    if (inRoom && (phase === 'countdown' || phase === 'racing')) {
      launchOnlineSession();
    }
  }, [inRoom, phase]);

  const handleCreateRoom = async () => {
    playClick();
    setBusy(true);
    try {
      await colyseusClient.createPrivateRoom({
        playerName: playerName.trim() || 'Driver 1',
        vehicleClass: p1Vehicle,
        customization: customizations[p1Vehicle],
        trackId: 'apex_circuit',
        mode: 'circuit',
      });
    } catch {
      // error stored in multiplayerStore
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async () => {
    playClick();
    setBusy(true);
    try {
      await colyseusClient.joinRoomByCode(joinCode, {
        playerName: playerName.trim() || 'Driver 2',
        vehicleClass: p1Vehicle,
        customization: customizations[p1Vehicle],
      });
    } catch {
      // error stored in multiplayerStore
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    playClick();
    setBusy(true);
    try {
      await colyseusClient.reconnectWithToken();
    } catch {
      // error stored in multiplayerStore
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    playClick();
    try {
      await navigator.clipboard?.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleVehicleChange = (nextClass: VehicleClassId) => {
    playClick();
    setPlayerVehicle(0, nextClass);
    if (inRoom) {
      colyseusClient.sendLoadout({
        vehicleClass: nextClass,
        customization: customizations[nextClass],
        playerName: playerName.trim() || undefined,
      });
    }
  };

  const statusColor =
    connectionStatus === 'connected'
      ? '#10b981'
      : connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
        ? '#f59e0b'
        : '#64748b';

  return (
    <div
      data-testid="screen-multiplayer-lobby"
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
          maxWidth: 1020,
          maxHeight: '92vh',
          borderRadius: 18,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <ScreenHeader
          title="Online Multiplayer Lobby"
          subtitle="Private 1v1 Colyseus rooms via 6-character code — real network sync only"
          onBack={async () => {
            if (inRoom) {
              await colyseusClient.leaveRoom();
            }
            setScreen('play_mode');
          }}
          backLabel="Modes"
          rightSlot={
            <div
              data-testid="connection-status-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 14px',
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.85)',
                border: `1px solid ${statusColor}66`,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: statusColor,
                }}
              />
              <span>{connectionStatus}</span>
              {connectionStatus === 'connected' && latencyMs > 0 && (
                <span className="tabular-nums" style={{ color: '#94a3b8' }}>
                  · {latencyMs} ms
                </span>
              )}
            </div>
          }
        />

        {/* Error / Status / Reconnect Banner */}
        {(errorMessage || statusMessage || (!inRoom && savedSession)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {errorMessage && (
              <div
                data-testid="mp-error-banner"
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(244, 63, 94, 0.14)',
                  border: '1px solid rgba(244, 63, 94, 0.45)',
                  color: '#fecdd3',
                  fontSize: 13,
                }}
              >
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div
                data-testid="mp-status-banner"
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#bae6fd',
                  fontSize: 13,
                }}
              >
                {statusMessage}
              </div>
            )}
            {!inRoom && savedSession && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 10,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 13, color: '#fde68a' }}>
                  Saved session found for room <strong>{savedSession.roomCode || savedSession.roomId}</strong>
                </span>
                <button
                  type="button"
                  data-testid="btn-reconnect"
                  className="apex-btn apex-btn-cyan"
                  style={{ padding: '8px 14px', fontSize: 12 }}
                  disabled={busy}
                  onClick={handleReconnect}
                >
                  Reconnect to Session
                </button>
              </div>
            )}
          </div>
        )}

        {!inRoom ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: 18,
            }}
          >
            {/* Driver Identity & Car */}
            <div
              className="apex-card"
              style={{ padding: 20, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                1. Driver Profile & Vehicle
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#94a3b8' }}>
                Driver Name
                <input
                  data-testid="input-player-name"
                  type="text"
                  maxLength={24}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#090e1a',
                    color: '#f8fafc',
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#94a3b8' }}>
                Vehicle Class
                <select
                  data-testid="select-mp-vehicle"
                  value={p1Vehicle}
                  onChange={(e) => handleVehicleChange(e.target.value as VehicleClassId)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#090e1a',
                    color: '#f8fafc',
                    fontSize: 14,
                  }}
                >
                  {VEHICLE_LIST.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.manufacturer} — {v.displayName} ({v.id.toUpperCase()})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Host Private Room */}
            <div
              className="apex-card"
              style={{ padding: 20, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 14, justifyContent: 'space-between' }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  2. Host Private Room
                </div>
                <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.5, marginTop: 8 }}>
                  Create a private 2-player Colyseus lobby and share the generated 6-character code with your rival.
                </p>
              </div>
              <button
                type="button"
                data-testid="btn-create-room"
                className="apex-btn apex-btn-primary"
                style={{ padding: '13px 18px', fontSize: 14 }}
                disabled={busy}
                onClick={handleCreateRoom}
              >
                {busy ? 'Connecting...' : 'Create Private Room'}
              </button>
            </div>

            {/* Join By Room Code */}
            <div
              className="apex-card"
              style={{ padding: 20, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 14, justifyContent: 'space-between' }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  3. Join by Room Code
                </div>
                <p style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.5, marginTop: 8 }}>
                  Enter the 6-character room code provided by the host.
                </p>
                <input
                  data-testid="input-room-code"
                  type="text"
                  maxLength={6}
                  placeholder="E.G. K7M2P9"
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  style={{
                    width: '100%',
                    marginTop: 8,
                    padding: '11px 14px',
                    borderRadius: 8,
                    border: '1px solid rgba(56,189,248,0.35)',
                    background: '#090e1a',
                    color: '#f8fafc',
                    fontSize: 18,
                    fontWeight: 800,
                    letterSpacing: '0.24em',
                    textAlign: 'center',
                    textTransform: 'uppercase',
                  }}
                />
              </div>
              <button
                type="button"
                data-testid="btn-join-room"
                className="apex-btn apex-btn-cyan"
                style={{ padding: '13px 18px', fontSize: 14 }}
                disabled={busy || joinCode.length !== 6}
                onClick={handleJoinRoom}
              >
                Join Room
              </button>
            </div>
          </div>
        ) : (
          /* Active Room Lobby */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Room Code & Track Bar */}
            <div
              className="apex-card"
              style={{
                padding: 18,
                borderRadius: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div>
                  <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                    Private Room Code
                  </div>
                  <div
                    data-testid="room-code-display"
                    style={{
                      fontSize: 28,
                      fontWeight: 900,
                      letterSpacing: '0.22em',
                      color: '#38bdf8',
                    }}
                  >
                    {roomCode || '------'}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="btn-copy-code"
                  className="apex-btn apex-btn-secondary"
                  style={{ padding: '8px 12px', fontSize: 12 }}
                  onClick={handleCopyCode}
                >
                  <CopyIcon size={15} />
                  <span>{copied ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  Event Track {isHost ? '(Host)' : '(Host Controls)'}
                </div>
                <select
                  data-testid="select-mp-track"
                  disabled={!isHost}
                  value={trackId}
                  onChange={(e) => {
                    const tr = getTrackById(e.target.value);
                    playClick();
                    colyseusClient.sendSelectTrack(tr.id, tr.mode);
                  }}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.28)',
                    background: '#090e1a',
                    color: '#f8fafc',
                    fontSize: 13,
                    opacity: isHost ? 1 : 0.7,
                  }}
                >
                  {MULTIPLAYER_TRACK_IDS.map((id) => {
                    const tr = getTrackById(id);
                    return (
                      <option key={id} value={id}>
                        {tr.name} ({tr.mode.toUpperCase()})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* P1 & P2 Player Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {[0, 1].map((slotIdx) => {
                const p = playerList.find((item) => item.slotIndex === slotIdx);
                if (!p) {
                  return (
                    <div
                      key={slotIdx}
                      data-testid={`lobby-player-${slotIdx}`}
                      className="apex-card"
                      style={{
                        padding: 20,
                        borderRadius: 14,
                        borderStyle: 'dashed',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 146,
                        color: '#64748b',
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700 }}>
                        Slot {slotIdx + 1} — Waiting for opponent...
                      </div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>
                        Share room code <strong>{roomCode}</strong> to invite Player 2
                      </div>
                    </div>
                  );
                }
                const spec = getVehicleSpec(p.vehicleClass);
                const isSelf = p.sessionId === localSessionId;
                return (
                  <div
                    key={p.sessionId}
                    data-testid={`lobby-player-${slotIdx}`}
                    className={isSelf ? 'apex-card-selected' : 'apex-card'}
                    style={{
                      padding: 18,
                      borderRadius: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ManufacturerBadge badgeId={spec.badgeId} size={32} />
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 800 }}>
                            {p.playerName} {isSelf ? '(You)' : ''}
                          </div>
                          <div style={{ fontSize: 12, color: '#94a3b8' }}>
                            {p.sessionId === hostSessionId ? 'HOST · ' : ''}
                            Slot {p.slotIndex + 1} · {!p.connected ? 'Disconnected' : 'Connected'}
                          </div>
                        </div>
                      </div>
                      <span
                        data-testid={`lobby-ready-badge-${slotIdx}`}
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: p.ready ? 'rgba(16,185,129,0.2)' : 'rgba(100,116,139,0.2)',
                          color: p.ready ? '#34d399' : '#94a3b8',
                          border: p.ready
                            ? '1px solid rgba(16,185,129,0.45)'
                            : '1px solid rgba(100,116,139,0.35)',
                        }}
                      >
                        {p.ready ? 'READY' : 'NOT READY'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 5,
                            background: p.customization.bodyColor,
                            border: '1px solid rgba(255,255,255,0.4)',
                          }}
                        />
                        <span style={{ fontSize: 13, fontWeight: 600 }}>
                          {spec.manufacturer} {spec.displayName}
                        </span>
                      </div>
                      {isSelf && (
                        <select
                          aria-label="Change Lobby Vehicle"
                          value={p1Vehicle}
                          onChange={(e) => handleVehicleChange(e.target.value as VehicleClassId)}
                          style={{
                            padding: '5px 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(148,163,184,0.25)',
                            background: '#090e1a',
                            color: '#f8fafc',
                            fontSize: 12,
                          }}
                        >
                          {VEHICLE_LIST.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.displayName}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Lobby Controls */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="btn-leave-room"
                className="apex-btn apex-btn-secondary"
                style={{ padding: '12px 18px', fontSize: 13 }}
                onClick={async () => {
                  playClick();
                  await colyseusClient.leaveRoom();
                }}
              >
                Leave Room
              </button>

              <div style={{ display: 'flex', gap: 12 }}>
                <button
                  type="button"
                  data-testid="btn-ready"
                  className={localPlayer?.ready ? 'apex-btn apex-btn-secondary' : 'apex-btn apex-btn-cyan'}
                  style={{ padding: '12px 22px', fontSize: 14 }}
                  onClick={() => {
                    playClick();
                    colyseusClient.sendReady(!localPlayer?.ready);
                  }}
                >
                  {localPlayer?.ready ? 'Cancel Ready' : 'Ready Up'}
                </button>

                {isHost && (
                  <button
                    type="button"
                    data-testid="btn-start-race"
                    className="apex-btn apex-btn-primary"
                    style={{ padding: '12px 24px', fontSize: 14 }}
                    disabled={!canStartRace}
                    onClick={() => {
                      playClick();
                      colyseusClient.sendStartRace();
                    }}
                  >
                    {connectedPlayers.length < 2
                      ? 'Waiting for 2nd Player'
                      : !canStartRace
                        ? 'Both Players Must Ready'
                        : 'Start Online Race'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
