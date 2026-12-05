import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BIOME_DEFINITIONS,
  ROAD_NETWORK,
  getBiomeAt,
  getTerrainHeight,
} from '@apex-horizon/shared';
import {
  boundsOverlapChunk,
  getChunkBounds,
  getRoadClearanceAt,
  hash2DUnit,
} from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

const MAX_GUARDRAIL_STEP = 24;

interface GuardrailSeg {
  x: number;
  y: number;
  z: number;
  quat: [number, number, number, number];
  len: number;
}

interface RockItem {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

interface TreeItem {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export const MountainPass: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.mountain.bounds, cx, cz, 40);
  const railMeshRef = useRef<THREE.InstancedMesh>(null);
  const rockMeshRef = useRef<THREE.InstancedMesh>(null);
  const trunkMeshRef = useRef<THREE.InstancedMesh>(null);
  const needleMeshRef = useRef<THREE.InstancedMesh>(null);

  const { guardrails, rocks, pines } = useMemo(() => {
    if (!overlaps) {
      return {
        guardrails: [] as GuardrailSeg[],
        rocks: [] as RockItem[],
        pines: [] as TreeItem[],
      };
    }

    const cb = getChunkBounds(cx, cz);
    const gList: GuardrailSeg[] = [];
    const rList: RockItem[] = [];
    const tList: TreeItem[] = [];

    const mtnRoad = ROAD_NETWORK.find((r) => r.id === 'mountain_kurogane_pass');
    if (mtnRoad) {
      const pts = mtnRoad.points;
      const euler = new THREE.Euler(0, 0, 0, 'YXZ');
      const quatObj = new THREE.Quaternion();

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const horizLen = Math.hypot(dx, dz);
        if (horizLen < 2) continue;

        const segLen3D = Math.hypot(dx, dy, dz);
        const nx = -dz / horizLen;
        const nz = dx / horizLen;
        const yaw = Math.atan2(dx, dz);
        const pitch = Math.atan2(-dy, horizLen);
        euler.set(pitch, yaw, 0, 'YXZ');
        quatObj.setFromEuler(euler);
        const quat: [number, number, number, number] = [
          quatObj.x,
          quatObj.y,
          quatObj.z,
          quatObj.w,
        ];

        const steps = Math.max(1, Math.ceil(segLen3D / MAX_GUARDRAIL_STEP));
        const subLen = (segLen3D / steps) * 0.96;

        for (let s = 0; s < steps; s++) {
          const tm = (s + 0.5) / steps;
          const mx = a.x + dx * tm;
          const my = a.y + dy * tm;
          const mz = a.z + dz * tm;
          if (mx < cb.minX || mx >= cb.maxX || mz < cb.minZ || mz >= cb.maxZ) {
            continue;
          }

          // Place W-beam steel guardrails on both shoulders of the mountain pass
          for (const side of [-1, 1]) {
            gList.push({
              x: mx + nx * side * 6.8,
              y: my,
              z: mz + nz * side * 6.8,
              quat,
              len: subLen,
            });
          }
        }
      }
    }

    // Alpine rocks & mountain pines
    for (let gx = cb.minX + 12; gx < cb.maxX; gx += 24) {
      for (let gz = cb.minZ + 12; gz < cb.maxZ; gz += 24) {
        const jx = gx + (hash2DUnit(gx, gz, 31) - 0.5) * 14;
        const jz = gz + (hash2DUnit(gx, gz, 32) - 0.5) * 14;
        if (getBiomeAt(jx, jz) !== 'mountain') continue;
        if (getRoadClearanceAt(jx, jz) < 7.5) continue;

        const y = getTerrainHeight(jx, jz);
        const roll = hash2DUnit(gx, gz, 33);
        if (roll > 0.65) {
          rList.push({
            x: jx,
            y,
            z: jz,
            sx: 2.2 + hash2DUnit(gx, gz, 34) * 3.8,
            sy: 1.5 + hash2DUnit(gx, gz, 35) * 3.0,
            sz: 2.2 + hash2DUnit(gx, gz, 36) * 3.8,
            rotY: hash2DUnit(gx, gz, 37) * Math.PI,
          });
        } else if (roll < 0.42 && y < 118) {
          tList.push({
            x: jx,
            y,
            z: jz,
            scale: 0.8 + hash2DUnit(gx, gz, 38) * 0.65,
          });
        }
      }
    }

    return { guardrails: gList, rocks: rList, pines: tList };
  }, [cx, cz, overlaps]);

  const railGeo = useMemo(() => new THREE.BoxGeometry(0.28, 0.72, 1), []);
  const rockGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const trunkGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.18, 0.3, 3.2, 6);
    g.translate(0, 1.6, 0);
    return g;
  }, []);
  const needleGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(2.1, 6.4, 7);
    g.translate(0, 5.4, 0);
    return g;
  }, []);

  const railMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.78,
        roughness: 0.35,
      }),
    [],
  );
  const rockMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 }),
    [],
  );
  const trunkMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#452b18', roughness: 0.92 }),
    [],
  );
  const needleMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.86 }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (railMeshRef.current && guardrails.length > 0) {
      guardrails.forEach((g, i) => {
        dummy.position.set(g.x, g.y + 0.45, g.z);
        dummy.quaternion.set(g.quat[0], g.quat[1], g.quat[2], g.quat[3]);
        dummy.scale.set(1, 1, g.len);
        dummy.updateMatrix();
        railMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      railMeshRef.current.instanceMatrix.needsUpdate = true;
      railMeshRef.current.computeBoundingBox();
      railMeshRef.current.computeBoundingSphere();
    }

    if (rockMeshRef.current && rocks.length > 0) {
      rocks.forEach((r, i) => {
        dummy.position.set(r.x, r.y + r.sy * 0.35, r.z);
        dummy.rotation.set(0, r.rotY, 0);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rockMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      rockMeshRef.current.instanceMatrix.needsUpdate = true;
      rockMeshRef.current.computeBoundingBox();
      rockMeshRef.current.computeBoundingSphere();
    }

    if (trunkMeshRef.current && pines.length > 0) {
      pines.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunkMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkMeshRef.current.instanceMatrix.needsUpdate = true;
      trunkMeshRef.current.computeBoundingBox();
      trunkMeshRef.current.computeBoundingSphere();
    }

    if (needleMeshRef.current && pines.length > 0) {
      pines.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        needleMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      needleMeshRef.current.instanceMatrix.needsUpdate = true;
      needleMeshRef.current.computeBoundingBox();
      needleMeshRef.current.computeBoundingSphere();
    }
  }, [guardrails, rocks, pines]);

  useEffect(() => {
    return () => {
      railGeo.dispose();
      rockGeo.dispose();
      trunkGeo.dispose();
      needleGeo.dispose();
      railMat.dispose();
      rockMat.dispose();
      trunkMat.dispose();
      needleMat.dispose();
    };
  }, [
    railGeo,
    rockGeo,
    trunkGeo,
    needleGeo,
    railMat,
    rockMat,
    trunkMat,
    needleMat,
  ]);

  if (!overlaps) return null;

  const isSummitChunk = cx === -2 && cz === -6;

  return (
    <group>
      {guardrails.length > 0 && (
        <>
          <instancedMesh
            ref={railMeshRef}
            args={[railGeo, railMat, guardrails.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {guardrails.map((g, idx) => (
              <CuboidCollider
                key={idx}
                args={[0.2, 0.55, g.len * 0.5]}
                position={[g.x, g.y + 0.45, g.z]}
                quaternion={g.quat}
              />
            ))}
          </RigidBody>
        </>
      )}

      {rocks.length > 0 && (
        <>
          <instancedMesh
            ref={rockMeshRef}
            args={[rockGeo, rockMat, rocks.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {rocks.map((r, idx) => (
              <CuboidCollider
                key={idx}
                args={[r.sx * 0.65, r.sy * 0.65, r.sz * 0.65]}
                position={[r.x, r.y + r.sy * 0.35, r.z]}
              />
            ))}
          </RigidBody>
        </>
      )}

      {pines.length > 0 && (
        <>
          <instancedMesh
            ref={trunkMeshRef}
            args={[trunkGeo, trunkMat, pines.length]}
            castShadow
          />
          <instancedMesh
            ref={needleMeshRef}
            args={[needleGeo, needleMat, pines.length]}
            castShadow
          />
        </>
      )}

      {/* Summit Turnaround Overlook Platform at (-420, 142, -1300) */}
      {isSummitChunk && (
        <group position={[-420, 142, -1300]}>
          <mesh position={[0, 0.06, 0]} receiveShadow>
            <cylinderGeometry args={[18, 19, 0.14, 24]} />
            <meshStandardMaterial color="#334155" roughness={0.78} />
          </mesh>
          <mesh position={[0, 2.8, -17.5]} castShadow>
            <boxGeometry args={[10, 2.2, 0.4]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.4} />
          </mesh>
        </group>
      )}
    </group>
  );
});
