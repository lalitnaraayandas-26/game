import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { BIOME_DEFINITIONS } from '@apex-horizon/shared';
import { boundsOverlapChunk } from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

const PILLAR_POSITIONS: Array<[number, number]> = [
  [282, 282],
  [318, 282],
  [282, 318],
  [318, 318],
];

const DISPLAY_PADS: Array<[number, number]> = [
  [290, 296],
  [310, 296],
  [300, 312],
];

export const ShowroomPlaza: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.showroom.bounds, cx, cz, 20);
  const isMainPavilionChunk = cx === 1 && cz === 1;
  const stallLineRef = useRef<THREE.InstancedMesh>(null);

  const stallLines = useMemo(() => {
    if (!isMainPavilionChunk) return [];
    const lines: Array<{ x: number; z: number }> = [];
    // Two rows of 12 parking stalls (24 total) east of the main showroom pavilion
    for (let row = 0; row < 2; row++) {
      const z = 272 + row * 18;
      for (let i = 0; i <= 12; i++) {
        lines.push({ x: 344 + i * 4.2, z });
      }
    }
    return lines;
  }, [isMainPavilionChunk]);

  const stallGeo = useMemo(() => new THREE.BoxGeometry(0.16, 0.03, 5.8), []);
  const stallMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.5,
      }),
    [],
  );

  useLayoutEffect(() => {
    if (!stallLineRef.current || stallLines.length === 0) return;
    const dummy = new THREE.Object3D();
    stallLines.forEach((s, i) => {
      dummy.position.set(s.x, 2.02, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stallLineRef.current!.setMatrixAt(i, dummy.matrix);
    });
    stallLineRef.current.instanceMatrix.needsUpdate = true;
    stallLineRef.current.computeBoundingBox();
    stallLineRef.current.computeBoundingSphere();
  }, [stallLines]);

  useEffect(() => {
    return () => {
      stallGeo.dispose();
      stallMat.dispose();
    };
  }, [stallGeo, stallMat]);

  if (!overlaps || !isMainPavilionChunk) return null;

  return (
    <group>
      {/* Showroom Concrete Plaza Apron */}
      <mesh position={[332, 2.005, 310]} receiveShadow>
        <boxGeometry args={[124, 0.03, 118]} />
        <meshStandardMaterial color="#3b4252" roughness={0.62} metalness={0.12} />
      </mesh>

      {/* Glass-Roofed Apex Showroom Pavilion (open drivable ground level!) */}
      <group>
        {/* Steel Roof Frame */}
        <mesh position={[300, 9.6, 300]} castShadow>
          <boxGeometry args={[40, 0.65, 40]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.25} />
        </mesh>
        {/* Tinted Glass Skylight */}
        <mesh position={[300, 9.95, 300]}>
          <boxGeometry args={[34, 0.12, 34]} />
          <meshPhysicalMaterial
            color="#38bdf8"
            transparent
            opacity={0.42}
            roughness={0.08}
            metalness={0.2}
          />
        </mesh>
        {/* Glowing Apex Fascia Sign */}
        <mesh position={[300, 9.5, 279.6]}>
          <boxGeometry args={[18, 1.3, 0.35]} />
          <meshStandardMaterial
            color="#f43f5e"
            emissive="#f43f5e"
            emissiveIntensity={1.6}
          />
        </mesh>

        {/* 4 Corner Steel Pillars with Colliders */}
        <RigidBody type="fixed" colliders={false}>
          {PILLAR_POSITIONS.map(([px, pz], idx) => (
            <group key={idx} position={[px, 5.8, pz]}>
              <CuboidCollider args={[0.7, 3.8, 0.7]} />
              <mesh castShadow receiveShadow>
                <boxGeometry args={[1.4, 7.6, 1.4]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
              </mesh>
            </group>
          ))}
        </RigidBody>

        {/* Illuminated Circular Display Pads */}
        {DISPLAY_PADS.map(([dx, dz], idx) => (
          <group key={idx} position={[dx, 2.04, dz]}>
            <mesh receiveShadow>
              <cylinderGeometry args={[3.4, 3.6, 0.08, 32]} />
              <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[3.15, 3.4, 32]} />
              <meshStandardMaterial
                color={idx === 2 ? '#f43f5e' : '#38bdf8'}
                emissive={idx === 2 ? '#f43f5e' : '#38bdf8'}
                emissiveIntensity={1.8}
              />
            </mesh>
          </group>
        ))}

        <pointLight position={[300, 8.2, 300]} intensity={40} distance={48} decay={1.6} color="#e0f2fe" />
      </group>

      {/* 24 Marked Parking Stalls */}
      {stallLines.length > 0 && (
        <instancedMesh
          ref={stallLineRef}
          args={[stallGeo, stallMat, stallLines.length]}
          receiveShadow
        />
      )}

      {/* 4 Tuning / Service Garage Bays along South edge of Plaza */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[24, 3.2, 5.5]} position={[300, 5.2, 362]} />
        <mesh position={[300, 5.2, 362]} castShadow receiveShadow>
          <boxGeometry args={[48, 6.4, 11]} />
          <meshStandardMaterial color="#27303f" roughness={0.65} metalness={0.35} />
        </mesh>
      </RigidBody>
      {[-15, -5, 5, 15].map((ox, i) => (
        <group key={i} position={[300 + ox, 4.1, 356.3]}>
          <mesh>
            <boxGeometry args={[6.8, 4.1, 0.2]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.6} />
          </mesh>
          <mesh position={[0, 2.45, -0.05]}>
            <boxGeometry args={[6.6, 0.3, 0.25]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={1.3}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});
