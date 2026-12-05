import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { getBiomeAt, getTerrainHeight } from '@apex-horizon/shared';
import {
  getChunkBounds,
  getRoadClearanceAt,
  hash2DUnit,
} from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

interface TreeInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  isOak: boolean;
  nearRoad: boolean;
}

interface BarnSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export const CountrysideForest: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const trunkMeshRef = useRef<THREE.InstancedMesh>(null);
  const pineCrownMeshRef = useRef<THREE.InstancedMesh>(null);
  const oakCrownMeshRef = useRef<THREE.InstancedMesh>(null);

  const { pines, oaks, collidableTrees, barns } = useMemo(() => {
    const cb = getChunkBounds(cx, cz);
    // Quick biome presence check across chunk grid
    let hasCountryside = false;
    for (let sx = cb.minX + 30; sx < cb.maxX; sx += 80) {
      for (let sz = cb.minZ + 30; sz < cb.maxZ; sz += 80) {
        if (getBiomeAt(sx, sz) === 'countryside') {
          hasCountryside = true;
          break;
        }
      }
      if (hasCountryside) break;
    }

    if (!hasCountryside) {
      return {
        pines: [] as TreeInstance[],
        oaks: [] as TreeInstance[],
        collidableTrees: [] as TreeInstance[],
        barns: [] as BarnSpec[],
      };
    }

    const pList: TreeInstance[] = [];
    const oList: TreeInstance[] = [];
    const colList: TreeInstance[] = [];
    const bList: BarnSpec[] = [];

    for (let gx = cb.minX + 14; gx < cb.maxX; gx += 26) {
      for (let gz = cb.minZ + 14; gz < cb.maxZ; gz += 26) {
        const jx = gx + (hash2DUnit(gx, gz, 51) - 0.5) * 16;
        const jz = gz + (hash2DUnit(gx, gz, 52) - 0.5) * 16;
        if (getBiomeAt(jx, jz) !== 'countryside') continue;

        const roadClearance = getRoadClearanceAt(jx, jz);
        if (roadClearance < 7.0) continue;

        const y = getTerrainHeight(jx, jz);
        const r = hash2DUnit(gx, gz, 53);

        if (r > 0.36) {
          const isOak = hash2DUnit(gx, gz, 54) > 0.52;
          const item: TreeInstance = {
            x: jx,
            y,
            z: jz,
            scale: 0.85 + hash2DUnit(gx, gz, 55) * 0.65,
            isOak,
            nearRoad: roadClearance < 24,
          };
          if (isOak) oList.push(item);
          else pList.push(item);

          if (item.nearRoad) {
            colList.push(item);
          }
        }
      }
    }

    // Iconic red-roofed rural farm barns in Solis Valley West & NE Countryside
    const barnCandidates: Array<[number, number, number]> = [
      [-980, -140, 0.3],
      [-860, 190, -0.4],
      [940, -780, 0.8],
    ];
    for (const [bx, bz, rotY] of barnCandidates) {
      if (bx >= cb.minX && bx < cb.maxX && bz >= cb.minZ && bz < cb.maxZ) {
        bList.push({ x: bx, y: getTerrainHeight(bx, bz), z: bz, rotY });
      }
    }

    return {
      pines: pList,
      oaks: oList,
      collidableTrees: colList,
      barns: bList,
    };
  }, [cx, cz]);

  const allTrees = useMemo(() => [...pines, ...oaks], [pines, oaks]);

  const trunkGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.18, 0.32, 3.6, 6);
    g.translate(0, 1.8, 0);
    return g;
  }, []);
  const pineCrownGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(2.2, 6.8, 7);
    g.translate(0, 5.6, 0);
    return g;
  }, []);
  const oakCrownGeo = useMemo(() => {
    const g = new THREE.DodecahedronGeometry(2.6, 1);
    g.translate(0, 5.2, 0);
    return g;
  }, []);

  const trunkMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#4a2e19', roughness: 0.92 }),
    [],
  );
  const pineMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#1e4d2b', roughness: 0.85 }),
    [],
  );
  const oakMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#2e6f34', roughness: 0.82 }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (trunkMeshRef.current && allTrees.length > 0) {
      allTrees.forEach((t, i) => {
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

    if (pineCrownMeshRef.current && pines.length > 0) {
      pines.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        pineCrownMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pineCrownMeshRef.current.instanceMatrix.needsUpdate = true;
      pineCrownMeshRef.current.computeBoundingBox();
      pineCrownMeshRef.current.computeBoundingSphere();
    }

    if (oakCrownMeshRef.current && oaks.length > 0) {
      oaks.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        oakCrownMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      oakCrownMeshRef.current.instanceMatrix.needsUpdate = true;
      oakCrownMeshRef.current.computeBoundingBox();
      oakCrownMeshRef.current.computeBoundingSphere();
    }
  }, [allTrees, pines, oaks]);

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
      pineCrownGeo.dispose();
      oakCrownGeo.dispose();
      trunkMat.dispose();
      pineMat.dispose();
      oakMat.dispose();
    };
  }, [trunkGeo, pineCrownGeo, oakCrownGeo, trunkMat, pineMat, oakMat]);

  if (allTrees.length === 0 && barns.length === 0) return null;

  return (
    <group>
      {allTrees.length > 0 && (
        <instancedMesh
          ref={trunkMeshRef}
          args={[trunkGeo, trunkMat, allTrees.length]}
          castShadow
        />
      )}
      {pines.length > 0 && (
        <instancedMesh
          ref={pineCrownMeshRef}
          args={[pineCrownGeo, pineMat, pines.length]}
          castShadow
        />
      )}
      {oaks.length > 0 && (
        <instancedMesh
          ref={oakCrownMeshRef}
          args={[oakCrownGeo, oakMat, oaks.length]}
          castShadow
        />
      )}

      {collidableTrees.length > 0 && (
        <RigidBody type="fixed" colliders={false}>
          {collidableTrees.map((t, idx) => (
            <CuboidCollider
              key={idx}
              args={[0.42 * t.scale, 2.2 * t.scale, 0.42 * t.scale]}
              position={[t.x, t.y + 2.2 * t.scale, t.z]}
            />
          ))}
        </RigidBody>
      )}

      {barns.map((b, idx) => (
        <RigidBody
          key={idx}
          type="fixed"
          colliders={false}
          position={[b.x, b.y, b.z]}
          rotation={[0, b.rotY, 0]}
        >
          <CuboidCollider args={[5.5, 3.5, 8.0]} position={[0, 3.5, 0]} />
          <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[11, 6.4, 16]} />
            <meshStandardMaterial color="#991b1b" roughness={0.82} />
          </mesh>
          <mesh position={[0, 7.6, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[9.2, 3.4, 4]} />
            <meshStandardMaterial color="#334155" roughness={0.7} />
          </mesh>
          {/* Silo */}
          <CuboidCollider args={[2.0, 5.5, 2.0]} position={[8.5, 5.5, 0]} />
          <mesh position={[8.5, 5.5, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[2.0, 2.0, 11, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.4} />
          </mesh>
        </RigidBody>
      ))}
    </group>
  );
});
