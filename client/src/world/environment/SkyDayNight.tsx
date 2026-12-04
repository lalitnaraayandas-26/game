import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import {
  SHADOW_MAP_SIZES,
  useSettingsStore,
} from '../../state/settingsStore.js';
import { useGameStore } from '../../state/gameStore.js';

function getSunState(timeOfDay: number, isRain: boolean) {
  // 0 = midnight, 6 = dawn, 12 = noon, 18 = dusk, 24 = midnight
  const hourAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
  const sinElev = Math.sin(hourAngle);
  const cosAzim = Math.cos(hourAngle);

  const isDay = sinElev > -0.05;
  const sunHeight = Math.max(-0.2, sinElev);
  const lightDir = new THREE.Vector3(
    cosAzim * 0.75,
    isDay ? Math.max(0.14, sunHeight) : 0.45,
    0.45,
  ).normalize();

  const dayFactor = THREE.MathUtils.clamp((sinElev + 0.1) / 0.45, 0, 1);
  const goldenFactor =
    Math.exp(-Math.pow((sinElev - 0.12) / 0.18, 2)) * (isDay ? 1 : 0);

  // Sky / Fog / Light colors
  const noonSun = new THREE.Color('#fffbeb');
  const goldenSun = new THREE.Color('#fb923c');
  const moonColor = new THREE.Color('#93c5fd');

  const sunColor = new THREE.Color()
    .copy(moonColor)
    .lerp(noonSun, dayFactor)
    .lerp(goldenSun, goldenFactor * 0.75);

  const dayFog = new THREE.Color(isRain ? '#64748b' : '#bae6fd');
  const duskFog = new THREE.Color('#fdba74');
  const nightFog = new THREE.Color('#090f1e');

  const fogColor = new THREE.Color()
    .copy(nightFog)
    .lerp(dayFog, dayFactor)
    .lerp(duskFog, goldenFactor * (isRain ? 0.2 : 0.45));

  const sunIntensity = isDay
    ? (isRain ? 1.15 : 2.3) * THREE.MathUtils.lerp(0.35, 1.0, dayFactor)
    : 0.42;

  const hemiIntensity = isDay
    ? (isRain ? 0.65 : 0.85) * THREE.MathUtils.lerp(0.45, 1.0, dayFactor)
    : 0.26;

  const fogDensity = isRain ? 0.0022 : THREE.MathUtils.lerp(0.0014, 0.00075, dayFactor);

  return {
    lightDir,
    sunColor: `#${sunColor.getHexString()}`,
    fogColor: `#${fogColor.getHexString()}`,
    sunIntensity,
    hemiIntensity,
    hemiSky: isDay ? (isRain ? '#94a3b8' : '#7dd3fc') : '#1e293b',
    hemiGround: isDay ? '#364135' : '#0f172a',
    fogDensity,
    dayFactor,
    sunPosition: [
      lightDir.x * 400,
      sinElev * 400,
      lightDir.z * 400,
    ] as [number, number, number],
  };
}

export const SkyDayNight: React.FC = () => {
  const shadowQuality = useSettingsStore((s) => s.shadowQuality);
  const dayNightCycle = useSettingsStore((s) => s.dayNightCycle);
  const dayNightSpeed = useSettingsStore((s) => s.dayNightSpeed);
  const timeOfDay = useSettingsStore((s) => s.timeOfDay);
  const weather = useSettingsStore((s) => s.weather);
  const envReflectionDetail = useSettingsStore((s) => s.envReflectionDetail);
  const advanceTimeOfDay = useSettingsStore((s) => s.advanceTimeOfDay);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);
  const cloudGroupRef = useRef<THREE.Group>(null);

  const shadowMapSize = SHADOW_MAP_SIZES[shadowQuality];
  const shadowsEnabled = shadowQuality !== 'off' && shadowMapSize > 0;
  const isRain = weather === 'rain';

  const skyState = useMemo(
    () => getSunState(timeOfDay, isRain),
    [timeOfDay, isRain],
  );

  // Static deterministic cloud deck coordinates
  const cloudPositions = useMemo(() => {
    const list: Array<{ x: number; y: number; z: number; sx: number; sz: number }> = [];
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const dist = 350 + (i % 3) * 280;
      list.push({
        x: Math.cos(angle) * dist,
        y: 230 + (i % 4) * 24,
        z: Math.sin(angle) * dist,
        sx: 120 + (i % 3) * 45,
        sz: 65 + (i % 2) * 35,
      });
    }
    return list;
  }, []);

  useFrame((_, delta) => {
    const isPaused = useGameStore.getState().isPaused;
    if (dayNightCycle && !isPaused) {
      // At speed 1.0, advance ~0.25 in-game hours per real second (~96s full cycle)
      advanceTimeOfDay(delta * dayNightSpeed * 0.25);
    }

    // Center shadow frustum around player 1 quantized to 16m steps to avoid shadow shimmer
    if (dirLightRef.current) {
      const p1 = useGameStore.getState().focusPositions.p1;
      const qx = Math.round(p1[0] / 16) * 16;
      const qz = Math.round(p1[2] / 16) * 16;
      targetObj.position.set(qx, 2, qz);
      targetObj.updateMatrixWorld();
      dirLightRef.current.position.set(
        qx + skyState.lightDir.x * 160,
        Math.max(25, skyState.lightDir.y * 160),
        qz + skyState.lightDir.z * 160,
      );
      dirLightRef.current.target = targetObj;
    }

    if (cloudGroupRef.current && !isPaused) {
      cloudGroupRef.current.rotation.y += delta * 0.004;
    }
  });

  return (
    <group>
      <color attach="background" args={[skyState.fogColor]} />
      <fogExp2 attach="fog" args={[skyState.fogColor, skyState.fogDensity]} />

      <Sky
        distance={4500}
        sunPosition={skyState.sunPosition}
        turbidity={isRain ? 12 : 4.5}
        rayleigh={skyState.dayFactor > 0.2 ? 1.4 : 0.45}
        mieCoefficient={0.005}
        mieDirectionalG={0.82}
      />

      <primitive object={targetObj} />

      <hemisphereLight
        args={[skyState.hemiSky, skyState.hemiGround, skyState.hemiIntensity]}
      />

      <directionalLight
        key={shadowMapSize}
        ref={dirLightRef}
        color={skyState.sunColor}
        intensity={skyState.sunIntensity}
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize || 512}
        shadow-mapSize-height={shadowMapSize || 512}
        shadow-camera-near={10}
        shadow-camera-far={420}
        shadow-camera-left={-120}
        shadow-camera-right={120}
        shadow-camera-top={120}
        shadow-camera-bottom={-120}
        shadow-bias={-0.0005}
      />

      {/* Procedural Cloud Layer */}
      <group ref={cloudGroupRef}>
        {cloudPositions.map((c, idx) => (
          <mesh key={idx} position={[c.x, c.y, c.z]}>
            <boxGeometry args={[c.sx, 14, c.sz]} />
            <meshBasicMaterial
              color={isRain ? '#64748b' : skyState.dayFactor > 0.3 ? '#f1f5f9' : '#334155'}
              transparent
              opacity={isRain ? 0.55 : 0.4}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Dynamic Environment Map Reflections scaled strictly by envReflectionDetail */}
      <Environment
        key={`${envReflectionDetail}-${Math.round(skyState.dayFactor * 4)}-${isRain}`}
        resolution={envReflectionDetail}
        frames={1}
      >
        <Lightformer
          form="rect"
          intensity={1.6 * Math.max(0.25, skyState.dayFactor)}
          color={isRain ? '#94a3b8' : '#e0f2fe'}
          scale={[40, 20, 1]}
          position={[0, 15, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="circle"
          intensity={3.0 * Math.max(0.15, skyState.dayFactor)}
          color={skyState.sunColor}
          scale={10}
          position={[
            skyState.lightDir.x * 20,
            Math.max(4, skyState.lightDir.y * 20),
            skyState.lightDir.z * 20,
          ]}
        />
        <Lightformer
          form="rect"
          intensity={0.65}
          color={skyState.hemiGround}
          scale={[40, 40, 1]}
          position={[0, -10, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>
    </group>
  );
};
