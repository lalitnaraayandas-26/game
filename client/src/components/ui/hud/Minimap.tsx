import React, { useMemo } from 'react';
import {
  BIOME_DEFINITIONS,
  ROAD_NETWORK,
  WORLD_MAX,
  WORLD_MIN,
  WORLD_SIZE,
  getBiomeAt,
  getTrackById,
} from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useRaceStore } from '../../../state/raceStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';

const MAP_SIZE = 148;

function worldToSvg(x: number, z: number): [number, number] {
  const nx = (x - WORLD_MIN) / WORLD_SIZE;
  const nz = (z - WORLD_MIN) / WORLD_SIZE;
  return [nx * MAP_SIZE, nz * MAP_SIZE];
}

export const Minimap: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const p1Telemetry = useGameStore((s) => s.p1Telemetry);
  const p2Telemetry = useGameStore((s) => s.p2Telemetry);

  const raceParticipants = useRaceStore((s) => s.participants);
  const racePhase = useRaceStore((s) => s.phase);

  const mpTrackId = useMultiplayerStore((s) => s.trackId);
  const mpPlayers = useMultiplayerStore((s) => s.players);
  const mpLocalId = useMultiplayerStore((s) => s.localSessionId);

  const roadPaths = useMemo(() => {
    return ROAD_NETWORK.map((road) => {
      const coords = road.points.map((pt) => {
        const [sx, sy] = worldToSvg(pt.x, pt.z);
        return `${sx.toFixed(1)},${sy.toFixed(1)}`;
      });
      if (road.closed && coords.length > 1) {
        coords.push(coords[0]);
      }
      return {
        id: road.id,
        d: `M ${coords.join(' L ')}`,
        strokeWidth: road.kind === 'highway' || road.kind === 'circuit' ? 2.2 : 1.4,
        color:
          road.kind === 'circuit'
            ? '#ef4444'
            : road.kind === 'drift'
              ? '#a855f7'
              : road.kind === 'mountain'
                ? '#f59e0b'
                : '#475569',
      };
    });
  }, []);

  const isOnline = mode === 'online_multiplayer';
  const track = getTrackById(isOnline ? mpTrackId : selectedTrackId);
  const isTrackActive =
    mode === 'circuit' ||
    mode === 'sprint' ||
    mode === 'drift' ||
    mode === 'time_trial' ||
    isOnline ||
    (mode === 'local_multiplayer' && racePhase !== 'idle' && Object.keys(raceParticipants).length > 0);

  let nextCpPt: [number, number] | null = null;
  if (isTrackActive && track.checkpoints.length > 0) {
    const idx = isOnline
      ? mpPlayers[mpLocalId]?.nextCheckpoint ?? 0
      : raceParticipants.p1?.progress.nextCheckpoint ?? 0;
    const cp = track.checkpoints[idx % track.checkpoints.length];
    if (cp) {
      nextCpPt = worldToSvg(cp.x, cp.z);
    }
  }

  const p1Pt = worldToSvg(
    Math.max(WORLD_MIN, Math.min(WORLD_MAX, p1Telemetry.position[0])),
    Math.max(WORLD_MIN, Math.min(WORLD_MAX, p1Telemetry.position[2])),
  );

  const p2Pt =
    mode === 'local_multiplayer'
      ? worldToSvg(p2Telemetry.position[0], p2Telemetry.position[2])
      : null;

  const remotePlayer = isOnline
    ? Object.values(mpPlayers).find((p) => p.sessionId !== mpLocalId)
    : null;
  const remotePt = remotePlayer ? worldToSvg(remotePlayer.x, remotePlayer.z) : null;

  const biome = BIOME_DEFINITIONS[getBiomeAt(p1Telemetry.position[0], p1Telemetry.position[2])];
  const displayDim = compact ? 116 : 148;

  return (
    <div
      data-testid="minimap"
      className="apex-panel"
      style={{
        padding: 8,
        borderRadius: 14,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 5,
      }}
    >
      <svg
        width={displayDim}
        height={displayDim}
        viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
        style={{
          borderRadius: 9,
          background: '#080d19',
          border: '1px solid rgba(148,163,184,0.18)',
        }}
      >
        {/* Ocean strip on south */}
        <rect x={0} y={(980 - WORLD_MIN) / WORLD_SIZE * MAP_SIZE} width={MAP_SIZE} height={30} fill="#0c2a44" opacity={0.75} />

        {/* Road Network */}
        {roadPaths.map((r) => (
          <path
            key={r.id}
            d={r.d}
            fill="none"
            stroke={r.color}
            strokeWidth={r.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.82}
          />
        ))}

        {/* Next Checkpoint */}
        {nextCpPt && (
          <circle
            cx={nextCpPt[0]}
            cy={nextCpPt[1]}
            r={4.8}
            fill="none"
            stroke="#eab308"
            strokeWidth={2}
          />
        )}

        {/* Opponent / P2 Dot */}
        {p2Pt && <circle cx={p2Pt[0]} cy={p2Pt[1]} r={4.2} fill="#f43f5e" stroke="#ffffff" strokeWidth={1.2} />}
        {remotePt && <circle cx={remotePt[0]} cy={remotePt[1]} r={4.2} fill="#fb923c" stroke="#ffffff" strokeWidth={1.2} />}

        {/* P1 Player Arrow */}
        <g transform={`translate(${p1Pt[0]}, ${p1Pt[1]}) rotate(${(-p1Telemetry.yaw * 180) / Math.PI})`}>
          <polygon points="0,-6 4.2,4.5 0,2.5 -4.2,4.5" fill="#38bdf8" stroke="#ffffff" strokeWidth={1} />
        </g>
      </svg>

      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          color: biome.accentColor,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}
      >
        {biome.name}
      </div>
    </div>
  );
};
