import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BIOME_DEFINITIONS,
  BRIDGE_BOUNDS,
  getBiomeAt,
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

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hue: number;
}

interface LampSpec {
  x: number;
  z: number;
  rotY: number;
}

const CITY_LOT_X = [-255, -195, -85, -48, 48, 85, 195];
const CITY_LOT_Z = [-295, -200, -78, 72, 180];

export const CityProps: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.city.bounds, cx, cz, 32);
  const towerMeshRef = useRef<THREE.InstancedMesh>(null);
  const windowBandMeshRef = useRef<THREE.InstancedMesh>(null);
  const lampPoleMeshRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadMeshRef = useRef<THREE.InstancedMesh>(null);

  const { buildings, lamps, bridgePiers } = useMemo(() => {
    if (!overlaps) {
      return {
        buildings: [] as BuildingSpec[],
        lamps: [] as LampSpec[],
        bridgePiers: [] as Array<[number, number, number]>,
      };
    }

    const cb = getChunkBounds(cx, cz);
    const bList: BuildingSpec[] = [];

    for (const bx of CITY_LOT_X) {
      for (const bz of CITY_LOT_Z) {
        if (bx < cb.minX || bx >= cb.maxX || bz < cb.minZ || bz >= cb.maxZ) {
          continue;
        }
        if (getBiomeAt(bx, bz) !== 'city') continue;
        if (getRoadClearanceAt(bx, bz) < 13) continue;

        const r1 = hash2DUnit(bx, bz, 1);
        const r2 = hash2DUnit(bx, bz, 2);
        const r3 = hash2DUnit(bx, bz, 3);
        const distCenter = Math.hypot(bx, bz);
        const heightBoost = Math.max(0.35, 1 - distCenter / 380);
        const w = 20 + r1 * 12;
        const d = 20 + r2 * 12;
        const h = 24 + (0.35 + r3 * 0.65) * 68 * heightBoost;

        bList.push({ x: bx, z: bz, w, h, d, hue: r1 });
      }
    }

    const lList: LampSpec[] = [];
    // Streetlamps along main city avenues (x = -140, 0, 140)
    const aveX = [-140, 0, 140];
    for (const ax of aveX) {
      const offset = ax === 0 ? 13.5 : 8.5;
      for (let z = -300; z <= 220; z += 40) {
        if (Math.abs(z) < 22) continue; // Skip overpass intersection
        if (Math.abs(z - -140) < 16 || Math.abs(z - 140) < 16 || Math.abs(z - -260) < 16 || Math.abs(z - 220) < 16) continue;
        for (const side of [-1, 1]) {
          const lx = ax + side * offset;
          if (lx >= cb.minX && lx < cb.maxX && z >= cb.minZ && z < cb.maxZ) {
            lList.push({ x: lx, z, rotY: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
          }
        }
      }
    }

    const piers: Array<[number, number, number]> = [];
    for (const px of [-120, -65, 65, 120]) {
      if (px >= cb.minX && px < cb.maxX && 0 >= cb.minZ && 0 < cb.maxZ) {
        piers.push([px, 2.0, -BRIDGE_BOUNDS.halfWidth + 1.2]);
        piers.push([px, 2.0, BRIDGE_BOUNDS.halfWidth - 1.2]);
      }
    }

    return { buildings: bList, lamps: lList, bridgePiers: piers };
  }, [cx, cz, overlaps]);

  const unitBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.12, 0.18, 7.2, 6), []);
  const lampHeadGeo = useMemo(() => new THREE.BoxGeometry(1.1, 0.22, 0.45), []);

  const towerMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.45,
        metalness: 0.55,
      }),
    [],
  );
  const windowBandMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#93c5fd',
        emissive: '#38bdf8',
        emissiveIntensity: 0.55,
        roughness: 0.15,
        metalness: 0.85,
      }),
    [],
  );
  const poleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.5,
        metalness: 0.75,
      }),
    [],
  );
  const lampHeadMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#fde68a',
        emissiveIntensity: 1.6,
        roughness: 0.2,
      }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (towerMeshRef.current && buildings.length > 0) {
      buildings.forEach((b, i) => {
        dummy.position.set(b.x, 2.0 + b.h * 0.5, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        towerMeshRef.current!.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.58 + b.hue * 0.06, 0.18, 0.24 + b.hue * 0.16);
        towerMeshRef.current!.setColorAt(i, color);
      });
      towerMeshRef.current.instanceMatrix.needsUpdate = true;
      towerMeshRef.current.computeBoundingBox();
      towerMeshRef.current.computeBoundingSphere();
      if (towerMeshRef.current.instanceColor) {
        towerMeshRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (windowBandMeshRef.current && buildings.length > 0) {
      buildings.forEach((b, i) => {
        dummy.position.set(b.x, 2.0 + b.h * 0.55, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.w + 0.25, b.h * 0.78, b.d + 0.25);
        dummy.updateMatrix();
        windowBandMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      windowBandMeshRef.current.instanceMatrix.needsUpdate = true;
      windowBandMeshRef.current.computeBoundingBox();
      windowBandMeshRef.current.computeBoundingSphere();
    }

    if (lampPoleMeshRef.current && lamps.length > 0) {
      lamps.forEach((l, i) => {
        dummy.position.set(l.x, 2.0 + 3.6, l.z);
        dummy.rotation.set(0, l.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPoleMeshRef.current.instanceMatrix.needsUpdate = true;
      lampPoleMeshRef.current.computeBoundingBox();
      lampPoleMeshRef.current.computeBoundingSphere();
    }

    if (lampHeadMeshRef.current && lamps.length > 0) {
      lamps.forEach((l, i) => {
        dummy.position.set(l.x, 2.0 + 7.2, l.z);
        dummy.rotation.set(0, l.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampHeadMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampHeadMeshRef.current.instanceMatrix.needsUpdate = true;
      lampHeadMeshRef.current.computeBoundingBox();
      lampHeadMeshRef.current.computeBoundingSphere();
    }
  }, [buildings, lamps]);

  useEffect(() => {
    return () => {
      unitBoxGeo.dispose();
      poleGeo.dispose();
      lampHeadGeo.dispose();
      towerMat.dispose();
      windowBandMat.dispose();
      poleMat.dispose();
      lampHeadMat.dispose();
    };
  }, [
    unitBoxGeo,
    poleGeo,
    lampHeadGeo,
    towerMat,
    windowBandMat,
    poleMat,
    lampHeadMat,
  ]);

  if (!overlaps) return null;

  return (
    <group>
      {buildings.length > 0 && (
        <>
          <instancedMesh
            ref={towerMeshRef}
            args={[unitBoxGeo, towerMat, buildings.length]}
            castShadow
            receiveShadow
          />
          <instancedMesh
            ref={windowBandMeshRef}
            args={[unitBoxGeo, windowBandMat, buildings.length]}
          />
          <RigidBody type="fixed" colliders={false}>
            {buildings.map((b, idx) => (
              <CuboidCollider
                key={idx}
                args={[b.w * 0.5, b.h * 0.5, b.d * 0.5]}
                position={[b.x, 2.0 + b.h * 0.5, b.z]}
              />
            ))}
          </RigidBody>
        </>
      )}

      {lamps.length > 0 && (
        <>
          <instancedMesh
            ref={lampPoleMeshRef}
            args={[poleGeo, poleMat, lamps.length]}
            castShadow
          />
          <instancedMesh
            ref={lampHeadMeshRef}
            args={[lampHeadGeo, lampHeadMat, lamps.length]}
          />
        </>
      )}

      {bridgePiers.length > 0 && (
        <RigidBody type="fixed" colliders={false}>
          {bridgePiers.map(([px, py, pz], idx) => (
            <group key={idx} position={[px, py + 3.4, pz]}>
              <CuboidCollider args={[0.9, 3.4, 0.9]} />
              <mesh castShadow receiveShadow>
                <boxGeometry args={[1.8, 6.8, 1.8]} />
                <meshStandardMaterial color="#64748b" roughness={0.85} />
              </mesh>
            </group>
          ))}
        </RigidBody>
      )}
    </group>
  );
});
