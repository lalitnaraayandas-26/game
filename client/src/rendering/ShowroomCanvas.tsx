import React, { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { VehicleClassId, VehicleCustomization } from '@apex-horizon/shared';
import { VehicleRig } from '../vehicles/VehicleRig';
import { useSettingsStore } from '../state/settingsStore';
import { recordFrameMetrics } from '../engine/profiler';

export interface ShowroomCanvasProps {
  vehicleClass: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
  interactive?: boolean;
  headlightsOn?: boolean;
  autoRotateSpeed?: number;
}

const ShowroomTurntable: React.FC<{
  vehicleClass: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
  headlightsOn: boolean;
  autoRotateSpeed: number;
}> = ({ vehicleClass, customization, headlightsOn, autoRotateSpeed }) => {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ gl }, delta) => {
    recordFrameMetrics(delta, {
      calls: gl.info?.render?.calls,
      triangles: gl.info?.render?.triangles,
      geometries: gl.info?.memory?.geometries,
      textures: gl.info?.memory?.textures,
    });
    if (groupRef.current && autoRotateSpeed !== 0) {
      groupRef.current.rotation.y += delta * autoRotateSpeed;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Polished Showroom Turntable Pad */}
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <cylinderGeometry args={[3.6, 3.85, 0.12, 48]} />
        <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.45, 3.62, 64]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.55, 2.6, 64]} />
        <meshBasicMaterial color="#f43f5e" transparent opacity={0.45} />
      </mesh>

      <VehicleRig
        vehicleClass={vehicleClass}
        customization={customization}
        headlightsOn={headlightsOn}
        enableSpotLight={headlightsOn}
        castShadow
      />
    </group>
  );
};

export const ShowroomCanvas: React.FC<ShowroomCanvasProps> = ({
  vehicleClass,
  customization,
  interactive = false,
  headlightsOn = true,
  autoRotateSpeed = 0.25,
}) => {
  const resolutionScale = useSettingsStore((s) => s.resolutionScale);
  const shadowQuality = useSettingsStore((s) => s.shadowQuality);
  const baseDpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const dpr = Math.max(0.5, baseDpr * resolutionScale);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        pointerEvents: interactive ? 'auto' : 'none',
      }}
    >
      <Canvas
        dpr={dpr}
        shadows={shadowQuality !== 'off'}
        camera={{ position: [4.6, 2.1, 5.2], fov: 42, near: 0.1, far: 120 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
        }}
      >
        <color attach="background" args={['#060911']} />
        <fog attach="fog" args={['#060911', 12, 34]} />

        <ambientLight intensity={0.45} />
        <directionalLight
          position={[6, 9, 5]}
          intensity={2.4}
          color="#f8fafc"
          castShadow={shadowQuality !== 'off'}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[-6, 3.5, -4]} intensity={28} color="#38bdf8" distance={18} />
        <pointLight position={[5, 2.5, -5]} intensity={24} color="#f43f5e" distance={18} />

        {/* Showroom Floor */}
        <mesh position={[0, -0.125, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#090d16" roughness={0.55} metalness={0.3} />
        </mesh>

        <ShowroomTurntable
          vehicleClass={vehicleClass}
          customization={customization}
          headlightsOn={headlightsOn}
          autoRotateSpeed={interactive ? autoRotateSpeed : 0.32}
        />

        <ContactShadows
          position={[0, 0.005, 0]}
          opacity={0.55}
          scale={11}
          blur={2.1}
          far={4}
        />

        <Environment resolution={128} frames={1}>
          <Lightformer
            form="rect"
            intensity={2.4}
            color="#e0f2fe"
            scale={[14, 4, 1]}
            position={[0, 8, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.6}
            color="#38bdf8"
            scale={[10, 2, 1]}
            position={[-8, 3, 2]}
            rotation={[0, Math.PI / 2, 0]}
          />
          <Lightformer
            form="rect"
            intensity={1.5}
            color="#fb923c"
            scale={[10, 2, 1]}
            position={[8, 3, -2]}
            rotation={[0, -Math.PI / 2, 0]}
          />
        </Environment>

        {interactive && (
          <OrbitControls
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            minDistance={3.4}
            maxDistance={9.5}
            minPolarAngle={0.25}
            maxPolarAngle={Math.PI / 2 - 0.04}
            target={[0, 0.72, 0]}
          />
        )}
      </Canvas>
    </div>
  );
};
