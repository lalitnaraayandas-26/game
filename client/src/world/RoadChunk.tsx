import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BRIDGE_BOUNDS,
  ROAD_NETWORK,
  TUNNEL_BOUNDS,
  getChunkCoords,
  type RoadPoint,
  type RoadSegment,
} from '@apex-horizon/shared';
import { useSettingsStore } from '../state/settingsStore.js';
import { getSharedWorldMaterial, getTextureSet } from './TextureRegistry.js';
import { clampChunkIndex } from './chunkUtils.js';

interface RoadChunkProps {
  cx: number;
  cz: number;
}

interface SubdividedRoadData {
  road: RoadSegment;
  points: RoadPoint[];
  normalsX: number[];
  normalsZ: number[];
  cumDist: number[];
  ownerChunks: Array<{ cx: number; cz: number }>;
}

const MAX_STEP_LEN = 32;

function buildSubdividedRoads(): SubdividedRoadData[] {
  const out: SubdividedRoadData[] = [];

  for (const road of ROAD_NETWORK) {
    const rawPts = road.points;
    const n = rawPts.length;
    if (n < 2) continue;

    const dense: RoadPoint[] = [];
    const segCount = road.closed ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const a = rawPts[i];
      const b = rawPts[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(len / MAX_STEP_LEN));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        dense.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
        });
      }
    }
    if (!road.closed) {
      dense.push(rawPts[n - 1]);
    }

    const dn = dense.length;
    const normalsX = new Array<number>(dn).fill(0);
    const normalsZ = new Array<number>(dn).fill(0);
    const cumDist = new Array<number>(dn).fill(0);

    let accDist = 0;
    for (let i = 0; i < dn; i++) {
      if (i > 0) {
        accDist += Math.hypot(
          dense[i].x - dense[i - 1].x,
          dense[i].z - dense[i - 1].z,
        );
      }
      cumDist[i] = accDist;

      const prevIdx = road.closed ? (i - 1 + dn) % dn : Math.max(0, i - 1);
      const nextIdx = road.closed ? (i + 1) % dn : Math.min(dn - 1, i + 1);
      const tx = dense[nextIdx].x - dense[prevIdx].x;
      const tz = dense[nextIdx].z - dense[prevIdx].z;
      const tLen = Math.hypot(tx, tz) || 1;
      // Right-hand lateral normal in XZ plane
      normalsX[i] = -tz / tLen;
      normalsZ[i] = tx / tLen;
    }

    const ownerCount = road.closed ? dn : dn - 1;
    const ownerChunks: Array<{ cx: number; cz: number }> = [];
    for (let i = 0; i < ownerCount; i++) {
      const a = dense[i];
      const b = dense[(i + 1) % dn];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const c = getChunkCoords(mx, mz);
      ownerChunks.push({
        cx: clampChunkIndex(c.cx),
        cz: clampChunkIndex(c.cz),
      });
    }

    out.push({
      road,
      points: dense,
      normalsX,
      normalsZ,
      cumDist,
      ownerChunks,
    });
  }

  return out;
}

const SUBDIVIDED_ROADS = buildSubdividedRoads();

interface MeshAccum {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function createAccum(): MeshAccum {
  return { positions: [], normals: [], uvs: [], indices: [] };
}

function pushQuad(
  acc: MeshAccum,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  n: [number, number, number],
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
): void {
  const base = acc.positions.length / 3;
  acc.positions.push(...p0, ...p1, ...p2, ...p3);
  acc.normals.push(...n, ...n, ...n, ...n);
  acc.uvs.push(...uv0, ...uv1, ...uv2, ...uv3);
  acc.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildGeometryFromAccum(acc: MeshAccum): THREE.BufferGeometry | null {
  if (acc.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(acc.positions, 3),
  );
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
  geo.setIndex(acc.indices);
  geo.computeBoundingSphere();
  return geo;
}

function appendStripeRibbon(
  acc: MeshAccum,
  a: RoadPoint,
  b: RoadPoint,
  nAx: number,
  nAz: number,
  nBx: number,
  nBz: number,
  lateralOffset: number,
  stripeWidth: number,
  yOffset: number,
): void {
  const hw = stripeWidth * 0.5;
  const offL = lateralOffset - hw;
  const offR = lateralOffset + hw;

  const p0: [number, number, number] = [
    a.x + nAx * offL,
    a.y + yOffset,
    a.z + nAz * offL,
  ];
  const p1: [number, number, number] = [
    a.x + nAx * offR,
    a.y + yOffset,
    a.z + nAz * offR,
  ];
  const p2: [number, number, number] = [
    b.x + nBx * offR,
    b.y + yOffset,
    b.z + nBz * offR,
  ];
  const p3: [number, number, number] = [
    b.x + nBx * offL,
    b.y + yOffset,
    b.z + nBz * offL,
  ];

  pushQuad(acc, p0, p1, p2, p3, [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
}

function appendDashedLine(
  acc: MeshAccum,
  a: RoadPoint,
  b: RoadPoint,
  nAx: number,
  nAz: number,
  nBx: number,
  nBz: number,
  lateralOffset: number,
  stripeWidth: number,
  yOffset: number,
  dashLen = 4.5,
  gapLen = 5.5,
): void {
  const segLen = Math.hypot(b.x - a.x, b.z - a.z);
  if (segLen < 0.5) return;
  const period = dashLen + gapLen;
  let dist = 0;
  while (dist < segLen) {
    const t0 = dist / segLen;
    const t1 = Math.min(1, (dist + dashLen) / segLen);
    if (t1 - t0 > 0.02) {
      const pA: RoadPoint = {
        x: a.x + (b.x - a.x) * t0,
        y: a.y + (b.y - a.y) * t0,
        z: a.z + (b.z - a.z) * t0,
      };
      const pB: RoadPoint = {
        x: a.x + (b.x - a.x) * t1,
        y: a.y + (b.y - a.y) * t1,
        z: a.z + (b.z - a.z) * t1,
      };
      const nx0 = nAx + (nBx - nAx) * t0;
      const nz0 = nAz + (nBz - nAz) * t0;
      const nx1 = nAx + (nBx - nAx) * t1;
      const nz1 = nAz + (nBz - nAz) * t1;
      appendStripeRibbon(
        acc,
        pA,
        pB,
        nx0,
        nz0,
        nx1,
        nz1,
        lateralOffset,
        stripeWidth,
        yOffset,
      );
    }
    dist += period;
  }
}

export const RoadChunk: React.FC<RoadChunkProps> = React.memo(({ cx, cz }) => {
  const weather = useSettingsStore((s) => s.weather);
  const isWet = weather === 'rain';

  const {
    roadGeosByFriction,
    whiteMarkingGeo,
    yellowMarkingGeo,
    bridgeUnderGeo,
    hasTunnelInChunk,
    hasBridgeInChunk,
  } = useMemo(() => {
    const frictionBuckets = new Map<number, MeshAccum>();
    const whiteAcc = createAccum();
    const yellowAcc = createAccum();
    const bridgeAcc = createAccum();
    let bridgeFound = false;

    for (const entry of SUBDIVIDED_ROADS) {
      const { road, points, normalsX, normalsZ, cumDist, ownerChunks } = entry;
      const dn = points.length;
      const halfW = road.width * 0.5;
      const uvScaleX = road.width / 8;

      let bucket = frictionBuckets.get(road.frictionMultiplier);
      if (!bucket) {
        bucket = createAccum();
        frictionBuckets.set(road.frictionMultiplier, bucket);
      }

      for (let i = 0; i < ownerChunks.length; i++) {
        const owner = ownerChunks[i];
        if (owner.cx !== cx || owner.cz !== cz) continue;

        const nextIdx = (i + 1) % dn;
        const a = points[i];
        const b = points[nextIdx];
        const nAx = normalsX[i];
        const nAz = normalsZ[i];
        const nBx = normalsX[nextIdx];
        const nBz = normalsZ[nextIdx];

        const p0: [number, number, number] = [
          a.x - nAx * halfW,
          a.y,
          a.z - nAz * halfW,
        ];
        const p1: [number, number, number] = [
          a.x + nAx * halfW,
          a.y,
          a.z + nAz * halfW,
        ];
        const p2: [number, number, number] = [
          b.x + nBx * halfW,
          b.y,
          b.z + nBz * halfW,
        ];
        const p3: [number, number, number] = [
          b.x - nBx * halfW,
          b.y,
          b.z - nBz * halfW,
        ];

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dy, dz) || 1;
        // Surface normal orthogonal to slope along road and lateral normal
        const avgNx = (nAx + nBx) * 0.5;
        const avgNz = (nAz + nBz) * 0.5;
        const ny = Math.max(0.5, Math.hypot(dx, dz) / segLen);
        const slopeFactor = -dy / segLen;
        const surfNormal: [number, number, number] = [
          (dx / segLen) * slopeFactor,
          ny,
          (dz / segLen) * slopeFactor,
        ];
        const sLen = Math.hypot(...surfNormal) || 1;
        surfNormal[0] /= sLen;
        surfNormal[1] /= sLen;
        surfNormal[2] /= sLen;

        const v0 = cumDist[i] / 8;
        const v1 = v0 + segLen / 8;

        pushQuad(
          bucket,
          p0,
          p1,
          p2,
          p3,
          surfNormal,
          [0, v0],
          [uvScaleX, v0],
          [uvScaleX, v1],
          [0, v1],
        );

        // Overpass bridge concrete slab thickness & side fascias
        if (road.isBridge) {
          bridgeFound = true;
          const thick = 0.85;
          const b0: [number, number, number] = [p0[0], p0[1] - thick, p0[2]];
          const b1: [number, number, number] = [p1[0], p1[1] - thick, p1[2]];
          const b2: [number, number, number] = [p2[0], p2[1] - thick, p2[2]];
          const b3: [number, number, number] = [p3[0], p3[1] - thick, p3[2]];
          // Underside
          pushQuad(bridgeAcc, b3, b2, b1, b0, [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
          // Left fascia
          pushQuad(
            bridgeAcc,
            b0,
            p0,
            p3,
            b3,
            [-avgNx, 0, -avgNz],
            [0, 0],
            [0, 1],
            [1, 1],
            [1, 0],
          );
          // Right fascia
          pushQuad(
            bridgeAcc,
            p1,
            b1,
            b2,
            p2,
            [avgNx, 0, avgNz],
            [0, 0],
            [0, 1],
            [1, 1],
            [1, 0],
          );
        }

        // Road Markings
        if (road.kind !== 'plaza') {
          const edgeOffset = halfW - 0.45;
          appendStripeRibbon(
            whiteAcc,
            a,
            b,
            nAx,
            nAz,
            nBx,
            nBz,
            -edgeOffset,
            0.2,
            0.015,
          );
          appendStripeRibbon(
            whiteAcc,
            a,
            b,
            nAx,
            nAz,
            nBx,
            nBz,
            edgeOffset,
            0.2,
            0.015,
          );

          if (road.kind === 'highway' || road.kind === 'avenue') {
            // Double yellow median line + dashed lane dividers
            appendStripeRibbon(
              yellowAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              -0.25,
              0.16,
              0.016,
            );
            appendStripeRibbon(
              yellowAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              0.25,
              0.16,
              0.016,
            );
            appendDashedLine(
              whiteAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              -halfW * 0.5,
              0.14,
              0.015,
            );
            appendDashedLine(
              whiteAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              halfW * 0.5,
              0.14,
              0.015,
            );
          } else if (road.kind === 'circuit') {
            // Dashed centerline on pit/track sections
            appendDashedLine(
              whiteAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              0,
              0.18,
              0.015,
              6,
              8,
            );
          } else {
            // Dashed yellow centerline for 2-lane roads
            appendDashedLine(
              yellowAcc,
              a,
              b,
              nAx,
              nAz,
              nBx,
              nBz,
              0,
              0.18,
              0.016,
            );
          }
        }
      }
    }

    // Add City intersection crosswalks in city chunks
    const cityIntersectionsX = [-140, 0, 140];
    const cityIntersectionsZ = [-260, -140, 140, 220];
    for (const ix of cityIntersectionsX) {
      for (const iz of cityIntersectionsZ) {
        const ic = getChunkCoords(ix, iz);
        if (ic.cx !== cx || ic.cz !== cz) continue;
        const y = 2.018;
        for (let s = -4; s <= 4; s++) {
          const offset = s * 1.3;
          // North-south crosswalk bars
          pushQuad(
            whiteAcc,
            [ix + offset - 0.3, y, iz - 10.5],
            [ix + offset + 0.3, y, iz - 10.5],
            [ix + offset + 0.3, y, iz - 7.5],
            [ix + offset - 0.3, y, iz - 7.5],
            [0, 1, 0],
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          );
          pushQuad(
            whiteAcc,
            [ix + offset - 0.3, y, iz + 7.5],
            [ix + offset + 0.3, y, iz + 7.5],
            [ix + offset + 0.3, y, iz + 10.5],
            [ix + offset - 0.3, y, iz + 10.5],
            [0, 1, 0],
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          );
        }
      }
    }

    const geos: Array<{ friction: number; geometry: THREE.BufferGeometry }> = [];
    for (const [friction, acc] of frictionBuckets.entries()) {
      const geo = buildGeometryFromAccum(acc);
      if (geo) geos.push({ friction, geometry: geo });
    }

    return {
      roadGeosByFriction: geos,
      whiteMarkingGeo: buildGeometryFromAccum(whiteAcc),
      yellowMarkingGeo: buildGeometryFromAccum(yellowAcc),
      bridgeUnderGeo: buildGeometryFromAccum(bridgeAcc),
      hasTunnelInChunk: cx === 0 && cz === -2,
      hasBridgeInChunk: bridgeFound,
    };
  }, [cx, cz]);

  const asphaltMaterial = useMemo(() => {
    const key = isWet ? 'road-asphalt-wet' : 'road-asphalt-dry';
    return getSharedWorldMaterial(key, () => {
      const tex = getTextureSet('asphalt_07', 1, 1);
      return new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(isWet ? 0.35 : 0.65, isWet ? 0.35 : 0.65),
        roughnessMap: tex.roughnessMap,
        roughness: isWet ? 0.24 : 0.84,
        metalness: isWet ? 0.25 : 0.05,
        color: new THREE.Color(isWet ? '#7b828d' : '#c8ccd2'),
      });
    });
  }, [isWet]);

  const concreteMaterial = useMemo(() => {
    return getSharedWorldMaterial('road-concrete-mat', () => {
      const tex = getTextureSet('brushed_concrete_2', 4, 4);
      return new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        roughnessMap: tex.roughnessMap,
        roughness: 0.85,
        metalness: 0.08,
        color: new THREE.Color('#c7cbd1'),
      });
    });
  }, []);

  const whiteStripeMaterial = useMemo(
    () =>
      getSharedWorldMaterial(
        'road-stripe-white',
        () =>
          new THREE.MeshStandardMaterial({
            color: '#e8edf2',
            roughness: 0.55,
            metalness: 0.02,
          }),
      ),
    [],
  );

  const yellowStripeMaterial = useMemo(
    () =>
      getSharedWorldMaterial(
        'road-stripe-yellow',
        () =>
          new THREE.MeshStandardMaterial({
            color: '#f5b727',
            roughness: 0.55,
            metalness: 0.02,
          }),
      ),
    [],
  );

  useEffect(() => {
    return () => {
      roadGeosByFriction.forEach((g) => g.geometry.dispose());
      whiteMarkingGeo?.dispose();
      yellowMarkingGeo?.dispose();
      bridgeUnderGeo?.dispose();
    };
  }, [roadGeosByFriction, whiteMarkingGeo, yellowMarkingGeo, bridgeUnderGeo]);

  const tunnelLen = TUNNEL_BOUNDS.maxZ - TUNNEL_BOUNDS.minZ; // 160m
  const tunnelCenterZ = (TUNNEL_BOUNDS.minZ + TUNNEL_BOUNDS.maxZ) * 0.5; // -400
  const tunnelHeight = TUNNEL_BOUNDS.ceilingY - TUNNEL_BOUNDS.floorY; // 6.5m

  return (
    <group>
      {roadGeosByFriction.map(({ friction, geometry }) => (
        <RigidBody
          key={friction}
          type="fixed"
          colliders="trimesh"
          friction={friction}
          restitution={0.02}
        >
          <mesh
            geometry={geometry}
            material={asphaltMaterial}
            receiveShadow
          />
        </RigidBody>
      ))}

      {whiteMarkingGeo && (
        <mesh
          geometry={whiteMarkingGeo}
          material={whiteStripeMaterial}
          receiveShadow
        />
      )}

      {yellowMarkingGeo && (
        <mesh
          geometry={yellowMarkingGeo}
          material={yellowStripeMaterial}
          receiveShadow
        />
      )}

      {bridgeUnderGeo && (
        <mesh
          geometry={bridgeUnderGeo}
          material={concreteMaterial}
          castShadow
          receiveShadow
        />
      )}

      {/* Bridge side concrete guardrails on the elevated span (chunk 0,0 and -1,0) */}
      {hasBridgeInChunk && cx === 0 && cz === 0 && (
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[155, 0.5, 0.35]} position={[0, BRIDGE_BOUNDS.deckY + 0.5, -BRIDGE_BOUNDS.halfWidth - 0.25]} />
          <CuboidCollider args={[155, 0.5, 0.35]} position={[0, BRIDGE_BOUNDS.deckY + 0.5, BRIDGE_BOUNDS.halfWidth + 0.25]} />
          <mesh
            position={[0, BRIDGE_BOUNDS.deckY + 0.48, -BRIDGE_BOUNDS.halfWidth - 0.25]}
            material={concreteMaterial}
            castShadow
          >
            <boxGeometry args={[310, 0.96, 0.6]} />
          </mesh>
          <mesh
            position={[0, BRIDGE_BOUNDS.deckY + 0.48, BRIDGE_BOUNDS.halfWidth + 0.25]}
            material={concreteMaterial}
            castShadow
          >
            <boxGeometry args={[310, 0.96, 0.6]} />
          </mesh>
        </RigidBody>
      )}

      {/* Mountain Concrete Tunnel Shell (X in [-12, 12], Z in [-480, -320]) */}
      {hasTunnelInChunk && (
        <group>
          <RigidBody type="fixed" colliders={false} friction={1.0}>
            {/* Left wall & retaining flange sealing carved terrain slot */}
            <CuboidCollider
              args={[3.5, tunnelHeight * 0.55, tunnelLen * 0.5]}
              position={[-12.2, TUNNEL_BOUNDS.floorY + tunnelHeight * 0.5, tunnelCenterZ]}
            />
            {/* Right wall & retaining flange */}
            <CuboidCollider
              args={[3.5, tunnelHeight * 0.55, tunnelLen * 0.5]}
              position={[12.2, TUNNEL_BOUNDS.floorY + tunnelHeight * 0.5, tunnelCenterZ]}
            />
            {/* Ceiling slab */}
            <CuboidCollider
              args={[16.5, 0.6, tunnelLen * 0.5]}
              position={[0, TUNNEL_BOUNDS.ceilingY + 0.6, tunnelCenterZ]}
            />

            <mesh
              position={[-12.2, TUNNEL_BOUNDS.floorY + tunnelHeight * 0.5, tunnelCenterZ]}
              material={concreteMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[7.0, tunnelHeight + 1.2, tunnelLen]} />
            </mesh>
            <mesh
              position={[12.2, TUNNEL_BOUNDS.floorY + tunnelHeight * 0.5, tunnelCenterZ]}
              material={concreteMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[7.0, tunnelHeight + 1.2, tunnelLen]} />
            </mesh>
            <mesh
              position={[0, TUNNEL_BOUNDS.ceilingY + 0.6, tunnelCenterZ]}
              material={concreteMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[33.0, 1.2, tunnelLen]} />
            </mesh>
          </RigidBody>

          {/* Portal frames at South (-320) & North (-480) */}
          {[-320.4, -479.6].map((pz) => (
            <group key={pz} position={[0, TUNNEL_BOUNDS.floorY, pz]}>
              <mesh position={[0, tunnelHeight + 1.1, 0]} material={concreteMaterial}>
                <boxGeometry args={[24, 1.6, 1.4]} />
              </mesh>
              <mesh position={[0, tunnelHeight + 0.15, 0]}>
                <boxGeometry args={[17, 0.35, 1.5]} />
                <meshStandardMaterial
                  color="#f59e0b"
                  emissive="#f59e0b"
                  emissiveIntensity={1.2}
                />
              </mesh>
            </group>
          ))}

          {/* Interior ceiling light bars + point lights */}
          {[-345, -380, -415, -455].map((lz) => (
            <group key={lz} position={[0, TUNNEL_BOUNDS.ceilingY - 0.12, lz]}>
              <mesh>
                <boxGeometry args={[4.2, 0.12, 1.4]} />
                <meshStandardMaterial
                  color="#fff7ed"
                  emissive="#fde68a"
                  emissiveIntensity={2.0}
                />
              </mesh>
            </group>
          ))}
          <pointLight position={[0, 7.6, -360]} intensity={35} distance={70} decay={1.6} color="#fde68a" />
          <pointLight position={[0, 7.6, -400]} intensity={35} distance={70} decay={1.6} color="#fde68a" />
          <pointLight position={[0, 7.6, -440]} intensity={35} distance={70} decay={1.6} color="#fde68a" />
        </group>
      )}
    </group>
  );
});
