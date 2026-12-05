import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BIOME_DEFINITIONS,
  ROAD_NETWORK,
  getTerrainHeight,
} from '@apex-horizon/shared';
import { boundsOverlapChunk, getChunkBounds } from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

interface BarrierInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  len: number;
}

interface GantryInstance {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const HighwayProps: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.highway.bounds, cx, cz, 40);
  const barrierMeshRef = useRef<THREE.InstancedMesh>(null);
  const lampMeshRef = useRef<THREE.InstancedMesh>(null);

  const { barriers, gantries, lampPositions } = useMemo(() => {
    if (!overlaps) {
      return {
        barriers: [] as BarrierInstance[],
        gantries: [] as GantryInstance[],
        lampPositions: [] as Array<{ x: number; y: number; z: number; yaw: number }>,
      };
    }

    const cb = getChunkBounds(cx, cz);
    const ring = ROAD_NETWORK.find((r) => r.id === 'highway_ring');
    const bList: BarrierInstance[] = [];
    const gList: GantryInstance[] = [];
    const lList: Array<{ x: number; y: number; z: number; yaw: number }> = [];

    if (ring) {
      const pts = ring.points;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        if (mx < cb.minX || mx >= cb.maxX || mz < cb.minZ || mz >= cb.maxZ) {
          continue;
        }

        // Leave clean openings at N/S/E/W radial connectors and drift connector
        const nearNorth = Math.abs(mx) < 28 && mz < -400;
        const nearSouth = Math.abs(mx) < 28 && mz > 400;
        const nearEast = Math.abs(mz) < 28 && mx > 350;
        const nearWest = Math.abs(mz) < 28 && mx < -400;
        const nearDrift = Math.hypot(mx - -523, mz - 523) < 35;

        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const my = (a.y + b.y) * 0.5;

        if (!nearNorth && !nearSouth && !nearEast && !nearWest && !nearDrift) {
          bList.push({
            x: mx,
            y: my,
            z: mz,
            yaw,
            len: Math.max(4, segLen * 0.85),
          });
        }

        if (i % 8 === 0) {
          gList.push({ x: mx, y: my, z: mz, yaw });
        }
        if (i % 2 === 0) {
          lList.push({ x: mx, y: my, z: mz, yaw });
        }
      }
    }

    // Also place median barriers on south radial highway connector
    const southRadial = ROAD_NETWORK.find((r) => r.id === 'highway_radial_south');
    if (southRadial) {
      for (let z = 300; z <= 700; z += 36) {
        if (0 >= cb.minX && 0 < cb.maxX && z >= cb.minZ && z < cb.maxZ) {
          bList.push({
            x: 0,
            y: getTerrainHeight(0, z),
            z,
            yaw: 0,
            len: 28,
          });
        }
      }
    }

    return { barriers: bList, gantries: gList, lampPositions: lList };
  }, [cx, cz, overlaps]);

  const unitBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.14, 0.2, 8.5, 6), []);

  const barrierMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        roughness: 0.82,
        metalness: 0.1,
      }),
    [],
  );
  const poleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.45,
        metalness: 0.7,
      }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (barrierMeshRef.current && barriers.length > 0) {
      barriers.forEach((b, i) => {
        dummy.position.set(b.x, b.y + 0.52, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(0.65, 1.04, b.len);
        dummy.updateMatrix();
        barrierMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      barrierMeshRef.current.instanceMatrix.needsUpdate = true;
      barrierMeshRef.current.computeBoundingBox();
      barrierMeshRef.current.computeBoundingSphere();
    }

    if (lampMeshRef.current && lampPositions.length > 0) {
      lampPositions.forEach((l, i) => {
        dummy.position.set(l.x, l.y + 4.25, l.z);
        dummy.rotation.set(0, l.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampMeshRef.current.instanceMatrix.needsUpdate = true;
      lampMeshRef.current.computeBoundingBox();
      lampMeshRef.current.computeBoundingSphere();
    }
  }, [barriers, lampPositions]);

  useEffect(() => {
    return () => {
      unitBoxGeo.dispose();
      poleGeo.dispose();
      barrierMat.dispose();
      poleMat.dispose();
    };
  }, [unitBoxGeo, poleGeo, barrierMat, poleMat]);

  if (!overlaps) return null;

  return (
    <group>
      {barriers.length > 0 && (
        <>
          <instancedMesh
            ref={barrierMeshRef}
            args={[unitBoxGeo, barrierMat, barriers.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {barriers.map((b, idx) => (
              <CuboidCollider
                key={idx}
                args={[0.35, 0.55, b.len * 0.5]}
                position={[b.x, b.y + 0.52, b.z]}
                rotation={[0, b.yaw, 0]}
              />
            ))}
          </RigidBody>
        </>
      )}

      {lampPositions.length > 0 && (
        <instancedMesh
          ref={lampMeshRef}
          args={[poleGeo, poleMat, lampPositions.length]}
          castShadow
        />
      )}

      {gantries.map((g, idx) => (
        <group key={idx} position={[g.x, g.y, g.z]} rotation={[0, g.yaw, 0]}>
          <mesh position={[-10.2, 4.2, 0]} castShadow>
            <boxGeometry args={[0.55, 8.4, 0.55]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[10.2, 4.2, 0]} castShadow>
            <boxGeometry args={[0.55, 8.4, 0.55]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 8.1, 0]} castShadow>
            <boxGeometry args={[21.2, 0.85, 0.6]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 7.6, 0]}>
            <boxGeometry args={[12.0, 2.1, 0.25]} />
            <meshStandardMaterial color="#065f46" roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
});
