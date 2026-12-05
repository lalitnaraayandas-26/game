import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { BIOME_DEFINITIONS, ROAD_NETWORK } from '@apex-horizon/shared';
import { boundsOverlapChunk, getChunkBounds } from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

interface ContainerSpec {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hue: number;
}

interface TireWallSpec {
  x: number;
  z: number;
  yaw: number;
  len: number;
}

const CONTAINER_LOTS: Array<[number, number, number]> = [
  [-785, 620, 0.2],
  [-860, 625, 1.5],
  [-875, 680, 0.0],
  [-920, 770, 0.7],
  [-790, 825, -0.3],
  [-745, 765, 1.57],
];

export const DriftParkProps: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.drift_zone.bounds, cx, cz, 32);
  const containerRef = useRef<THREE.InstancedMesh>(null);
  const tireWallRef = useRef<THREE.InstancedMesh>(null);

  const { containers, tireWalls, hasSkidpad } = useMemo(() => {
    if (!overlaps) {
      return {
        containers: [] as ContainerSpec[],
        tireWalls: [] as TireWallSpec[],
        hasSkidpad: false,
      };
    }

    const cb = getChunkBounds(cx, cz);
    const cList: ContainerSpec[] = [];
    CONTAINER_LOTS.forEach(([lx, lz, yaw], idx) => {
      if (lx >= cb.minX && lx < cb.maxX && lz >= cb.minZ && lz < cb.maxZ) {
        cList.push({ x: lx, y: 2.0, z: lz, yaw, hue: (idx * 0.23) % 1 });
      }
    });

    const tList: TireWallSpec[] = [];
    const hairpins = ROAD_NETWORK.find((r) => r.id === 'drift_hairpins');
    if (hairpins) {
      const pts = hairpins.points;
      for (let i = 0; i < pts.length - 1; i += 2) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        if (mx < cb.minX || mx >= cb.maxX || mz < cb.minZ || mz >= cb.maxZ) {
          continue;
        }
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1.5) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const yaw = Math.atan2(dx, dz);

        tList.push({
          x: mx + nx * 10.5,
          z: mz + nz * 10.5,
          yaw,
          len: Math.min(len * 0.8, 16),
        });
      }
    }

    const skidpadInChunk =
      -680 >= cb.minX && -680 < cb.maxX && 660 >= cb.minZ && 660 < cb.maxZ;

    return { containers: cList, tireWalls: tList, hasSkidpad: skidpadInChunk };
  }, [cx, cz, overlaps]);

  const containerGeo = useMemo(() => new THREE.BoxGeometry(2.6, 2.9, 12.0), []);
  const tireWallGeo = useMemo(() => new THREE.BoxGeometry(0.95, 0.95, 1), []);

  const containerMat = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.45 }),
    [],
  );
  const tireWallMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.9 }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (containerRef.current && containers.length > 0) {
      containers.forEach((c, i) => {
        dummy.position.set(c.x, c.y + 1.45, c.z);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        containerRef.current!.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.75 + c.hue * 0.3, 0.72, 0.45);
        containerRef.current!.setColorAt(i, color);
      });
      containerRef.current.instanceMatrix.needsUpdate = true;
      containerRef.current.computeBoundingBox();
      containerRef.current.computeBoundingSphere();
      if (containerRef.current.instanceColor) {
        containerRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (tireWallRef.current && tireWalls.length > 0) {
      tireWalls.forEach((t, i) => {
        dummy.position.set(t.x, 2.48, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(1, 1, t.len);
        dummy.updateMatrix();
        tireWallRef.current!.setMatrixAt(i, dummy.matrix);
      });
      tireWallRef.current.instanceMatrix.needsUpdate = true;
      tireWallRef.current.computeBoundingBox();
      tireWallRef.current.computeBoundingSphere();
    }
  }, [containers, tireWalls]);

  useEffect(() => {
    return () => {
      containerGeo.dispose();
      tireWallGeo.dispose();
      containerMat.dispose();
      tireWallMat.dispose();
    };
  }, [containerGeo, tireWallGeo, containerMat, tireWallMat]);

  if (!overlaps) return null;

  return (
    <group>
      {/* 140m Skidpad Markings, Center Donut Island & Clipping Zone Arcs */}
      {hasSkidpad && (
        <group position={[-680, 2.02, 660]}>
          {/* Center donut pylon */}
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[5.5, 1.0, 5.5]} position={[0, 1.0, 0]} />
            <mesh position={[0, 0.4, 0]} receiveShadow castShadow>
              <cylinderGeometry args={[5.5, 6.0, 0.8, 24]} />
              <meshStandardMaterial color="#334155" roughness={0.8} />
            </mesh>
          </RigidBody>

          {/* Skidpad concentric drift rings */}
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[45, 45.8, 48]} />
            <meshStandardMaterial color="#a855f7" emissive="#a855f7" emissiveIntensity={0.8} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[68, 69.2, 48]} />
            <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.8} />
          </mesh>

          {/* Painted Clipping Zone Arcs */}
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[54, 57.5, 32, 1, 0, Math.PI * 0.45]} />
            <meshStandardMaterial color="#f43f5e" emissive="#f43f5e" emissiveIntensity={0.9} />
          </mesh>
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, Math.PI]}>
            <ringGeometry args={[54, 57.5, 32, 1, 0, Math.PI * 0.45]} />
            <meshStandardMaterial color="#f43f5e" emissive="#f43f5e" emissiveIntensity={0.9} />
          </mesh>
        </group>
      )}

      {containers.length > 0 && (
        <>
          <instancedMesh
            ref={containerRef}
            args={[containerGeo, containerMat, containers.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {containers.map((c, idx) => (
              <CuboidCollider
                key={idx}
                args={[1.3, 1.45, 6.0]}
                position={[c.x, c.y + 1.45, c.z]}
                rotation={[0, c.yaw, 0]}
              />
            ))}
          </RigidBody>
        </>
      )}

      {tireWalls.length > 0 && (
        <>
          <instancedMesh
            ref={tireWallRef}
            args={[tireWallGeo, tireWallMat, tireWalls.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {tireWalls.map((t, idx) => (
              <CuboidCollider
                key={idx}
                args={[0.5, 0.5, t.len * 0.5]}
                position={[t.x, 2.48, t.z]}
                rotation={[0, t.yaw, 0]}
              />
            ))}
          </RigidBody>
        </>
      )}
    </group>
  );
});
