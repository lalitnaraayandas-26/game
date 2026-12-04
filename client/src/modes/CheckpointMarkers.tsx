import React, { useMemo } from 'react';
import { getTrackById } from '@apex-horizon/shared';
import { useGameStore } from '../state/gameStore';
import { useRaceStore } from '../state/raceStore';
import { useMultiplayerStore } from '../state/multiplayerStore';

interface GateRingProps {
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  color: string;
  opacity: number;
  isFinish?: boolean;
  label?: string;
}

const GateMarker: React.FC<GateRingProps> = ({
  x,
  y,
  z,
  yaw,
  radius,
  color,
  opacity,
  isFinish = false,
}) => {
  const gateHalfWidth = Math.min(11, Math.max(7.5, radius * 0.52));
  const pillarHeight = isFinish ? 7.2 : 5.6;

  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]}>
      {/* Left & Right glowing gate pillars */}
      <mesh position={[-gateHalfWidth, pillarHeight * 0.5, 0]}>
        <cylinderGeometry args={[0.26, 0.34, pillarHeight, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={opacity > 0.6 ? 2.4 : 0.8}
          transparent
          opacity={opacity}
        />
      </mesh>
      <mesh position={[gateHalfWidth, pillarHeight * 0.5, 0]}>
        <cylinderGeometry args={[0.26, 0.34, pillarHeight, 12]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={opacity > 0.6 ? 2.4 : 0.8}
          transparent
          opacity={opacity}
        />
      </mesh>

      {/* Overhead beacon beam */}
      <mesh position={[0, pillarHeight, 0]}>
        <boxGeometry args={[gateHalfWidth * 2 + 0.8, 0.45, 0.45]} />
        <meshStandardMaterial
          color={isFinish ? '#f8fafc' : color}
          emissive={isFinish ? '#f43f5e' : color}
          emissiveIntensity={opacity > 0.6 ? 2.2 : 0.65}
          transparent
          opacity={opacity}
        />
      </mesh>

      {/* Ground target ring */}
      <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.max(2, radius * 0.42), Math.max(2.5, radius * 0.48), 32]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity * 0.55}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
};

export const CheckpointMarkers: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const raceParticipants = useRaceStore((s) => s.participants);
  const racePhase = useRaceStore((s) => s.phase);

  const mpTrackId = useMultiplayerStore((s) => s.trackId);
  const mpPlayers = useMultiplayerStore((s) => s.players);
  const mpLocalId = useMultiplayerStore((s) => s.localSessionId);

  const isOnline = mode === 'online_multiplayer';
  const activeTrackId = isOnline ? mpTrackId : selectedTrackId;
  const isTrackMode =
    mode === 'circuit' ||
    mode === 'sprint' ||
    mode === 'drift' ||
    mode === 'time_trial' ||
    mode === 'online_multiplayer' ||
    (mode === 'local_multiplayer' && racePhase !== 'idle' && Object.keys(raceParticipants).length > 0);

  const track = useMemo(() => getTrackById(activeTrackId), [activeTrackId]);

  if (!isTrackMode || track.checkpoints.length === 0) {
    return null;
  }

  const cps = track.checkpoints;
  const count = cps.length;

  let p1Idx = 0;
  let p2Idx: number | null = null;

  if (isOnline) {
    const localPlayer = mpPlayers[mpLocalId];
    p1Idx = (localPlayer?.nextCheckpoint ?? 0) % count;
  } else {
    const p1 = raceParticipants.p1;
    p1Idx = (p1?.progress.nextCheckpoint ?? 0) % count;
    if (mode === 'local_multiplayer' && raceParticipants.p2) {
      p2Idx = raceParticipants.p2.progress.nextCheckpoint % count;
    }
  }

  const activeCp = cps[p1Idx];
  const previewIdx =
    track.mode === 'sprint'
      ? Math.min(count - 1, p1Idx + 1)
      : (p1Idx + 1) % count;
  const previewCp = previewIdx !== p1Idx ? cps[previewIdx] : null;
  const p2Cp = p2Idx !== null && p2Idx !== p1Idx ? cps[p2Idx] : null;

  const isFinishCp = (idx: number) =>
    (track.mode === 'sprint' && idx === count - 1) ||
    (track.mode !== 'sprint' && track.mode !== 'drift' && idx === 0);

  return (
    <group name="checkpoint-markers">
      {activeCp && (
        <GateMarker
          x={activeCp.x}
          y={activeCp.y}
          z={activeCp.z}
          yaw={activeCp.yaw}
          radius={activeCp.radius}
          color={mode === 'drift' ? '#a855f7' : '#38bdf8'}
          opacity={0.92}
          isFinish={isFinishCp(p1Idx)}
        />
      )}
      {previewCp && (
        <GateMarker
          x={previewCp.x}
          y={previewCp.y}
          z={previewCp.z}
          yaw={previewCp.yaw}
          radius={previewCp.radius}
          color="#fb923c"
          opacity={0.34}
          isFinish={isFinishCp(previewIdx)}
        />
      )}
      {p2Cp && (
        <GateMarker
          x={p2Cp.x}
          y={p2Cp.y}
          z={p2Cp.z}
          yaw={p2Cp.yaw}
          radius={p2Cp.radius}
          color="#f43f5e"
          opacity={0.85}
          isFinish={p2Idx !== null && isFinishCp(p2Idx)}
        />
      )}
    </group>
  );
};
