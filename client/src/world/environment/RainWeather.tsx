import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useSettingsStore } from '../../state/settingsStore.js';
import { useGameStore } from '../../state/gameStore.js';

const VOLUME_XZ = 72;
const VOLUME_Y = 34;

export const RainWeather: React.FC = () => {
  const weather = useSettingsStore((s) => s.weather);
  const rainParticles = useSettingsStore((s) => s.rainParticles);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const count = Math.max(100, rainParticles);

  const offsets = useMemo(() => {
    const arr = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random distribution inside rain volume
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 45.164) * 43758.5453;
      const s4 = Math.sin(i * 93.719) * 43758.5453;
      arr[i * 4] = ((s1 - Math.floor(s1)) - 0.5) * VOLUME_XZ;
      arr[i * 4 + 1] = (s2 - Math.floor(s2)) * VOLUME_Y;
      arr[i * 4 + 2] = ((s3 - Math.floor(s3)) - 0.5) * VOLUME_XZ;
      arr[i * 4 + 3] = 28 + (s4 - Math.floor(s4)) * 14; // fall speed m/s
    }
    return arr;
  }, [count]);

  const streakGeo = useMemo(() => new THREE.BoxGeometry(0.03, 1.15, 0.03), []);
  const streakMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    [],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const fallPhaseRef = useRef(0);

  useEffect(() => {
    return () => {
      streakGeo.dispose();
      streakMat.dispose();
    };
  }, [streakGeo, streakMat]);

  useFrame((_, delta) => {
    if (weather !== 'rain' || !meshRef.current) return;
    const { isPaused, mode, focusPositions } = useGameStore.getState();
    if (!isPaused) {
      fallPhaseRef.current += delta;
    }
    const t = fallPhaseRef.current;
    const p1 = focusPositions.p1;
    const p2 = mode === 'local_multiplayer' ? focusPositions.p2 : null;

    for (let i = 0; i < count; i++) {
      const center = p2 && (i & 1) === 1 ? p2 : p1;
      const ox = offsets[i * 4];
      const oy = offsets[i * 4 + 1];
      const oz = offsets[i * 4 + 2];
      const speed = offsets[i * 4 + 3];

      const yMod = ((oy - t * speed) % VOLUME_Y + VOLUME_Y) % VOLUME_Y;
      dummy.position.set(center[0] + ox, center[1] - 2 + yMod, center[2] + oz);
      dummy.rotation.set(0.08, 0, 0.04);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  if (weather !== 'rain') return null;

  return (
    <instancedMesh
      key={count}
      ref={meshRef}
      args={[streakGeo, streakMat, count]}
      frustumCulled={false}
    />
  );
};
