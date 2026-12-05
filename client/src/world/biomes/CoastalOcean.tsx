import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BIOME_DEFINITIONS,
  CHUNK_SIZE,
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

interface PalmSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

interface RockSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

export const CoastalOcean: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.coastal.bounds, cx, cz, 24);
  const trunkMeshRef = useRef<THREE.InstancedMesh>(null);
  const crownMeshRef = useRef<THREE.InstancedMesh>(null);
  const rockMeshRef = useRef<THREE.InstancedMesh>(null);
  const waterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const foamMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const hasOcean = cz >= 4; // z >= 1000m (ocean plane starts cleanly at z > 1020)

  const { palms, rocks, waterZStart, waterLength } = useMemo(() => {
    if (!overlaps) {
      return {
        palms: [] as PalmSpec[],
        rocks: [] as RockSpec[],
        waterZStart: 1020,
        waterLength: 0,
      };
    }

    const cb = getChunkBounds(cx, cz);
    const zStart = Math.max(cb.minZ, 1020);
    const zEnd = cb.maxZ;
    const wLen = Math.max(0, zEnd - zStart);

    const pList: PalmSpec[] = [];
    const rList: RockSpec[] = [];

    if (cz === 3 || cz === 4) {
      // Deterministic grid of palm trees along the beach & coastal corniche
      for (let gx = cb.minX + 12; gx < cb.maxX; gx += 26) {
        for (let gz = Math.max(cb.minZ + 10, 946); gz < Math.min(cb.maxZ, 1022); gz += 20) {
          const jx = gx + (hash2DUnit(gx, gz, 11) - 0.5) * 12;
          const jz = gz + (hash2DUnit(gx, gz, 12) - 0.5) * 8;
          if (jx < -1420 || jx > 1420) continue;
          if (getRoadClearanceAt(jx, jz) < 5.5) continue;
          const y = getTerrainHeight(jx, jz);
          if (y < 0.3) continue;

          if (hash2DUnit(gx, gz, 13) > 0.35) {
            pList.push({
              x: jx,
              y,
              z: jz,
              scale: 0.85 + hash2DUnit(gx, gz, 14) * 0.45,
              rotY: hash2DUnit(gx, gz, 15) * Math.PI * 2,
            });
          } else if (jz > 995 && hash2DUnit(gx, gz, 16) > 0.68) {
            rList.push({
              x: jx,
              y,
              z: jz,
              sx: 1.8 + hash2DUnit(gx, gz, 17) * 2.4,
              sy: 1.1 + hash2DUnit(gx, gz, 18) * 1.4,
              sz: 1.8 + hash2DUnit(gx, gz, 19) * 2.2,
              rotY: hash2DUnit(gx, gz, 20) * Math.PI,
            });
          }
        }
      }
    }

    return {
      palms: pList,
      rocks: rList,
      waterZStart: zStart,
      waterLength: wLen,
    };
  }, [cx, cz, overlaps]);

  const trunkGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.14, 0.28, 7.6, 7);
    g.translate(0, 3.8, 0);
    return g;
  }, []);
  const crownGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(2.6, 1.8, 7);
    g.translate(0, 7.8, 0);
    return g;
  }, []);
  const rockGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);

  const trunkMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6b4c35', roughness: 0.92 }),
    [],
  );
  const crownMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#1f6f3b', roughness: 0.78 }),
    [],
  );
  const rockMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.9 }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (trunkMeshRef.current && palms.length > 0) {
      palms.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0.05, p.rotY, 0.04);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        trunkMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkMeshRef.current.instanceMatrix.needsUpdate = true;
      trunkMeshRef.current.computeBoundingBox();
      trunkMeshRef.current.computeBoundingSphere();
    }

    if (crownMeshRef.current && palms.length > 0) {
      palms.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0.05, p.rotY, 0.04);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        crownMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      crownMeshRef.current.instanceMatrix.needsUpdate = true;
      crownMeshRef.current.computeBoundingBox();
      crownMeshRef.current.computeBoundingSphere();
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
  }, [palms, rocks]);

  useFrame((state) => {
    if (!hasOcean) return;
    const t = state.clock.elapsedTime;
    if (waterMatRef.current) {
      // Subtle wave shimmer via emissive & roughness modulation
      waterMatRef.current.emissiveIntensity = 0.14 + Math.sin(t * 1.4 + cx) * 0.04;
    }
    if (foamMatRef.current) {
      foamMatRef.current.opacity = 0.45 + Math.sin(t * 2.1 + cx * 0.7) * 0.2;
    }
  });

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
      crownGeo.dispose();
      rockGeo.dispose();
      trunkMat.dispose();
      crownMat.dispose();
      rockMat.dispose();
    };
  }, [trunkGeo, crownGeo, rockGeo, trunkMat, crownMat, rockMat]);

  if (!overlaps) return null;

  const cb = getChunkBounds(cx, cz);

  return (
    <group>
      {/* Animated Ocean Surface (y = 0.0m for z > 1020) */}
      {hasOcean && waterLength > 0 && (
        <group>
          <mesh
            position={[cb.centerX, 0.0, waterZStart + waterLength * 0.5]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[CHUNK_SIZE, waterLength, 16, 16]} />
            <meshStandardMaterial
              ref={waterMatRef}
              color="#0284c7"
              emissive="#0369a1"
              emissiveIntensity={0.14}
              roughness={0.12}
              metalness={0.45}
              transparent
              opacity={0.88}
            />
          </mesh>

          {/* Shoreline Foam Strip along z ≈ 1023 */}
          {cz === 4 && (
            <mesh
              position={[cb.centerX, 0.03, 1024]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[CHUNK_SIZE, 6.5]} />
              <meshStandardMaterial
                ref={foamMatRef}
                color="#e0f2fe"
                emissive="#bae6fd"
                emissiveIntensity={0.25}
                roughness={0.4}
                transparent
                opacity={0.5}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Instanced Palm Trees */}
      {palms.length > 0 && (
        <>
          <instancedMesh
            ref={trunkMeshRef}
            args={[trunkGeo, trunkMat, palms.length]}
            castShadow
          />
          <instancedMesh
            ref={crownMeshRef}
            args={[crownGeo, crownMat, palms.length]}
            castShadow
          />
        </>
      )}

      {/* Coastal Boulders with Colliders */}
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
                args={[r.sx * 0.7, r.sy * 0.7, r.sz * 0.7]}
                position={[r.x, r.y + r.sy * 0.35, r.z]}
              />
            ))}
          </RigidBody>
        </>
      )}
    </group>
  );
});
