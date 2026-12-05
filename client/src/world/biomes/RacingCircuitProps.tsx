import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { BIOME_DEFINITIONS, ROAD_NETWORK } from '@apex-horizon/shared';
import { boundsOverlapChunk, getChunkBounds } from '../chunkUtils.js';

interface BiomeChunkProps {
  cx: number;
  cz: number;
}

interface CurbSeg {
  x: number;
  z: number;
  yaw: number;
  len: number;
  isRed: boolean;
}

interface BarrierSeg {
  x: number;
  z: number;
  yaw: number;
  len: number;
}

const StartFinishGantryModel: React.FC = () => {
  const { scene } = useGLTF('/assets/models/props/gantry.glb');
  const cloned = useMemo(() => scene.clone(), [scene]);
  return <primitive object={cloned} position={[560, 2.0, 165]} />;
};

const ProceduralGantryFallback: React.FC = () => (
  <group position={[560, 2.0, 165]}>
    <mesh position={[-9.5, 4.2, 0]} castShadow>
      <boxGeometry args={[0.7, 8.4, 0.9]} />
      <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
    </mesh>
    <mesh position={[9.5, 4.2, 0]} castShadow>
      <boxGeometry args={[0.7, 8.4, 0.9]} />
      <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
    </mesh>
    <mesh position={[0, 8.1, 0]} castShadow>
      <boxGeometry args={[20, 1.1, 1.1]} />
      <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
    </mesh>
    <mesh position={[0, 7.2, 0]}>
      <boxGeometry args={[17.5, 1.3, 0.35]} />
      <meshStandardMaterial color="#e11d48" emissive="#e11d48" emissiveIntensity={0.4} />
    </mesh>
  </group>
);

export const RacingCircuitProps: React.FC<BiomeChunkProps> = React.memo(({ cx, cz }) => {
  const overlaps = boundsOverlapChunk(BIOME_DEFINITIONS.circuit.bounds, cx, cz, 32);
  const redCurbRef = useRef<THREE.InstancedMesh>(null);
  const whiteCurbRef = useRef<THREE.InstancedMesh>(null);
  const barrierRef = useRef<THREE.InstancedMesh>(null);

  const { redCurbs, whiteCurbs, barriers, isMainStraightChunk } = useMemo(() => {
    if (!overlaps) {
      return {
        redCurbs: [] as CurbSeg[],
        whiteCurbs: [] as CurbSeg[],
        barriers: [] as BarrierSeg[],
        isMainStraightChunk: false,
      };
    }

    const cb = getChunkBounds(cx, cz);
    const rCurbs: CurbSeg[] = [];
    const wCurbs: CurbSeg[] = [];
    const bList: BarrierSeg[] = [];

    const circuit = ROAD_NETWORK.find((r) => r.id === 'apex_circuit_loop');
    if (circuit) {
      const pts = circuit.points;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        if (mx < cb.minX || mx >= cb.maxX || mz < cb.minZ || mz >= cb.maxZ) {
          continue;
        }
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const yaw = Math.atan2(dx, dz);

        // Alternating red/white apex curbs on both edges
        for (const side of [-1, 1]) {
          const c: CurbSeg = {
            x: mx + nx * side * 8.6,
            z: mz + nz * side * 8.6,
            yaw,
            len: len * 0.96,
            isRed: i % 2 === 0,
          };
          if (c.isRed) rCurbs.push(c);
          else wCurbs.push(c);
        }

        // Safety barriers set back 4.5m outside track edges (leave East connector open at x=560, z=0)
        const nearConnector = Math.abs(mx - 560) < 25 && Math.abs(mz) < 28;
        if (!nearConnector) {
          bList.push({
            x: mx + nx * 13.5,
            z: mz + nz * 13.5,
            yaw,
            len: len * 0.92,
          });
        }
      }
    }

    const mainStraight =
      560 >= cb.minX && 560 < cb.maxX && 165 >= cb.minZ && 165 < cb.maxZ;

    return {
      redCurbs: rCurbs,
      whiteCurbs: wCurbs,
      barriers: bList,
      isMainStraightChunk: mainStraight,
    };
  }, [cx, cz, overlaps]);

  const curbGeo = useMemo(() => new THREE.BoxGeometry(1.1, 0.14, 1), []);
  const barrierGeo = useMemo(() => new THREE.BoxGeometry(0.85, 1.05, 1), []);

  const redMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.65 }),
    [],
  );
  const whiteMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.65 }),
    [],
  );
  const barrierMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 }),
    [],
  );

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (redCurbRef.current && redCurbs.length > 0) {
      redCurbs.forEach((c, i) => {
        dummy.position.set(c.x, 2.04, c.z);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(1, 1, c.len);
        dummy.updateMatrix();
        redCurbRef.current!.setMatrixAt(i, dummy.matrix);
      });
      redCurbRef.current.instanceMatrix.needsUpdate = true;
      redCurbRef.current.computeBoundingBox();
      redCurbRef.current.computeBoundingSphere();
    }

    if (whiteCurbRef.current && whiteCurbs.length > 0) {
      whiteCurbs.forEach((c, i) => {
        dummy.position.set(c.x, 2.04, c.z);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(1, 1, c.len);
        dummy.updateMatrix();
        whiteCurbRef.current!.setMatrixAt(i, dummy.matrix);
      });
      whiteCurbRef.current.instanceMatrix.needsUpdate = true;
      whiteCurbRef.current.computeBoundingBox();
      whiteCurbRef.current.computeBoundingSphere();
    }

    if (barrierRef.current && barriers.length > 0) {
      barriers.forEach((b, i) => {
        dummy.position.set(b.x, 2.52, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(1, 1, b.len);
        dummy.updateMatrix();
        barrierRef.current!.setMatrixAt(i, dummy.matrix);
      });
      barrierRef.current.instanceMatrix.needsUpdate = true;
      barrierRef.current.computeBoundingBox();
      barrierRef.current.computeBoundingSphere();
    }
  }, [redCurbs, whiteCurbs, barriers]);

  useEffect(() => {
    return () => {
      curbGeo.dispose();
      barrierGeo.dispose();
      redMat.dispose();
      whiteMat.dispose();
      barrierMat.dispose();
    };
  }, [curbGeo, barrierGeo, redMat, whiteMat, barrierMat]);

  if (!overlaps) return null;

  return (
    <group>
      {redCurbs.length > 0 && (
        <instancedMesh
          ref={redCurbRef}
          args={[curbGeo, redMat, redCurbs.length]}
          receiveShadow
        />
      )}
      {whiteCurbs.length > 0 && (
        <instancedMesh
          ref={whiteCurbRef}
          args={[curbGeo, whiteMat, whiteCurbs.length]}
          receiveShadow
        />
      )}
      {barriers.length > 0 && (
        <>
          <instancedMesh
            ref={barrierRef}
            args={[barrierGeo, barrierMat, barriers.length]}
            castShadow
            receiveShadow
          />
          <RigidBody type="fixed" colliders={false}>
            {barriers.map((b, idx) => (
              <CuboidCollider
                key={idx}
                args={[0.45, 0.55, b.len * 0.5]}
                position={[b.x, 2.52, b.z]}
                rotation={[0, b.yaw, 0]}
              />
            ))}
          </RigidBody>
        </>
      )}

      {/* Main Straight: Start/Finish Gantry, Grandstands & Pit Complex */}
      {isMainStraightChunk && (
        <group>
          <Suspense fallback={<ProceduralGantryFallback />}>
            <StartFinishGantryModel />
          </Suspense>

          {/* Gantry upright colliders */}
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[0.5, 4.2, 0.6]} position={[550.5, 6.2, 165]} />
            <CuboidCollider args={[0.5, 4.2, 0.6]} position={[569.5, 6.2, 165]} />

            {/* West Grandstands overlooking main straight */}
            {[115, 160, 205].map((gz) => (
              <group key={gz} position={[532, 2.0, gz]} rotation={[0, Math.PI / 2, 0]}>
                <CuboidCollider args={[13.5, 3.6, 5.0]} position={[0, 3.6, 0]} />
                <mesh position={[0, 2.6, 3.0]} castShadow receiveShadow>
                  <boxGeometry args={[26, 5.2, 1.4]} />
                  <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
                </mesh>
                <mesh position={[0, 6.6, 0.4]} castShadow>
                  <boxGeometry args={[27, 0.4, 9.5]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
                </mesh>
                <mesh position={[0, 2.0, -0.5]} castShadow receiveShadow>
                  <boxGeometry args={[25.5, 3.4, 6.2]} />
                  <meshStandardMaterial color="#1d4ed8" roughness={0.65} />
                </mesh>
              </group>
            ))}

            {/* East Pit Lane Building */}
            <group position={[596, 2.0, 155]}>
              <CuboidCollider args={[7, 3.2, 48]} position={[0, 3.2, 0]} />
              <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[14, 6.4, 96]} />
                <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.35} />
              </mesh>
              <mesh position={[-7.1, 5.5, 0]}>
                <boxGeometry args={[0.25, 1.1, 90]} />
                <meshStandardMaterial
                  color="#ef4444"
                  emissive="#ef4444"
                  emissiveIntensity={1.1}
                />
              </mesh>
            </group>
          </RigidBody>
        </group>
      )}
    </group>
  );
});
