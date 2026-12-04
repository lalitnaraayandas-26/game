import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import {
  useMultiplayerStore,
  type MultiplayerPlayerView,
} from '../state/multiplayerStore';
import { VehicleRig, type VehicleRigLiveState } from '../vehicles/VehicleRig';
import { colyseusClient } from './ColyseusClient';

export interface RemoteVehicleProps {
  player: MultiplayerPlayerView;
}

export function RemoteVehicle({ player }: RemoteVehicleProps) {
  const groupRef = useRef<THREE.Group>(null);
  const liveStateRef = useRef<VehicleRigLiveState>({
    steerAngle: player.steerAngle,
    wheelSpin: player.wheelSpin,
    suspensionOffsets: [0, 0, 0, 0],
    headlightsOn: player.headlights,
    braking: player.braking,
    reversing: player.reversing,
    indicator: player.indicator,
    nitroActive: player.nitroActive,
  });

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;

    const interpolator = colyseusClient.getRemoteInterpolator(player.sessionId);
    const sampled = interpolator?.sampleDelayed(performance.now());

    if (sampled) {
      group.position.set(sampled.x, sampled.y, sampled.z);
      group.quaternion.set(sampled.qx, sampled.qy, sampled.qz, sampled.qw);

      const live = liveStateRef.current;
      live.steerAngle = sampled.steerAngle;
      live.wheelSpin = sampled.wheelSpin;
      live.headlightsOn = sampled.headlights;
      live.braking = sampled.braking;
      live.reversing = sampled.reversing;
      live.indicator = sampled.indicator;
      live.nitroActive = sampled.nitroActive;
    } else {
      group.position.set(player.x, player.y, player.z);
      group.quaternion.set(player.qx, player.qy, player.qz, player.qw);

      const live = liveStateRef.current;
      live.steerAngle = player.steerAngle;
      live.wheelSpin = player.wheelSpin;
      live.headlightsOn = player.headlights;
      live.braking = player.braking;
      live.reversing = player.reversing;
      live.indicator = player.indicator;
      live.nitroActive = player.nitroActive;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[player.x, player.y, player.z]}
      quaternion={[player.qx, player.qy, player.qz, player.qw]}
      name={`remote-vehicle-${player.sessionId}`}
    >
      <VehicleRig
        vehicleClass={player.vehicleClass}
        customization={player.customization}
        liveStateRef={liveStateRef}
        enableSpotLight={false}
        castShadow
      />
      <Html
        position={[0, 2.25, 0]}
        center
        distanceFactor={20}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        <div
          style={{
            background: 'rgba(10, 14, 23, 0.82)',
            border: player.connected
              ? '1px solid rgba(56, 189, 248, 0.7)'
              : '1px solid rgba(245, 158, 11, 0.85)',
            borderRadius: '6px',
            padding: '2px 8px',
            color: '#f8fafc',
            fontSize: '12px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            letterSpacing: '0.03em',
            boxShadow: '0 2px 8px rgba(0,0,0,0.45)',
          }}
        >
          {player.playerName}
          {!player.connected ? ' (Reconnecting...)' : ''}
        </div>
      </Html>
    </group>
  );
}

export function RemoteVehicles() {
  const players = useMultiplayerStore((s) => s.players);
  const localSessionId = useMultiplayerStore((s) => s.localSessionId);

  const remotes = Object.values(players).filter(
    (p) => p.sessionId !== localSessionId,
  );

  return (
    <>
      {remotes.map((player) => (
        <RemoteVehicle key={player.sessionId} player={player} />
      ))}
    </>
  );
}

export default RemoteVehicle;
