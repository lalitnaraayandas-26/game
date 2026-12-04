import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { RigidBody } from '@react-three/rapier';
import {
  CHUNK_SIZE,
  getBiomeAt,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainRenderHeight,
  isInsideTunnelBore,
} from '@apex-horizon/shared';
import { getSharedWorldMaterial, getTextureSet } from './TextureRegistry.js';

interface TerrainChunkProps {
  cx: number;
  cz: number;
}

const SEGMENTS = 32;

function computeTerrainVertexColor(
  wx: number,
  wy: number,
  wz: number,
  ny: number,
  recessDepth: number,
  out: THREE.Color,
): void {
  const biome = getBiomeAt(wx, wz);

  // Base palette by biome
  let r = 0.27;
  let g = 0.42;
  let b = 0.22;

  if (biome === 'coastal') {
    if (wz > 982 && wy < 2.6) {
      // Sandy beach & shallow ocean bed
      const depthMix = THREE.MathUtils.clamp((0.4 - wy) / 5.0, 0, 1);
      r = THREE.MathUtils.lerp(0.84, 0.45, depthMix);
      g = THREE.MathUtils.lerp(0.75, 0.44, depthMix);
      b = THREE.MathUtils.lerp(0.55, 0.36, depthMix);
    } else {
      r = 0.36;
      g = 0.47;
      b = 0.27;
    }
  } else if (biome === 'city') {
    r = 0.28;
    g = 0.31;
    b = 0.30;
  } else if (biome === 'showroom') {
    r = 0.34;
    g = 0.36;
    b = 0.38;
  } else if (biome === 'drift_zone') {
    r = 0.31;
    g = 0.31;
    b = 0.33;
  } else if (biome === 'circuit') {
    r = 0.25;
    g = 0.43;
    b = 0.21;
  } else if (biome === 'mountain') {
    const elevMix = THREE.MathUtils.clamp((wy - 12) / 95, 0, 1);
    r = THREE.MathUtils.lerp(0.28, 0.44, elevMix);
    g = THREE.MathUtils.lerp(0.37, 0.42, elevMix);
    b = THREE.MathUtils.lerp(0.23, 0.40, elevMix);
  } else if (biome === 'highway') {
    r = 0.30;
    g = 0.40;
    b = 0.24;
  } else {
    // Countryside hills
    const hillMix = THREE.MathUtils.clamp((wy - 6) / 28, 0, 1);
    r = THREE.MathUtils.lerp(0.24, 0.33, hillMix);
    g = THREE.MathUtils.lerp(0.42, 0.46, hillMix);
    b = THREE.MathUtils.lerp(0.19, 0.23, hillMix);
  }

  // Steep slope rock exposure
  if (ny < 0.88) {
    const rockMix = THREE.MathUtils.clamp((0.88 - ny) / 0.28, 0, 1);
    r = THREE.MathUtils.lerp(r, 0.46, rockMix);
    g = THREE.MathUtils.lerp(g, 0.45, rockMix);
    b = THREE.MathUtils.lerp(b, 0.43, rockMix);
  }

  // Gravel shoulder blend right under road corridors
  if (recessDepth > 0.005) {
    const roadMix = THREE.MathUtils.clamp(recessDepth / 0.08, 0, 1);
    r = THREE.MathUtils.lerp(r, 0.28, roadMix * 0.65);
    g = THREE.MathUtils.lerp(g, 0.28, roadMix * 0.65);
    b = THREE.MathUtils.lerp(b, 0.29, roadMix * 0.65);
  }

  out.setRGB(r, g, b);
}

export const TerrainChunk: React.FC<TerrainChunkProps> = React.memo(({ cx, cz }) => {
  const geometry = useMemo(() => {
    const minX = cx * CHUNK_SIZE;
    const minZ = cz * CHUNK_SIZE;
    const step = CHUNK_SIZE / SEGMENTS;
    const gridCount = SEGMENTS + 1;
    const vertCount = gridCount * gridCount;

    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const tempColor = new THREE.Color();

    for (let iz = 0; iz <= SEGMENTS; iz++) {
      const wz = minZ + iz * step;
      for (let ix = 0; ix <= SEGMENTS; ix++) {
        const wx = minX + ix * step;
        const idx = iz * gridCount + ix;

        const baseH = getTerrainHeight(wx, wz);
        const renderH = getTerrainRenderHeight(wx, wz);
        const [nx, ny, nz] = getTerrainNormal(wx, wz);

        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = renderH;
        positions[idx * 3 + 2] = wz;

        normals[idx * 3] = nx;
        normals[idx * 3 + 1] = ny;
        normals[idx * 3 + 2] = nz;

        uvs[idx * 2] = ix / SEGMENTS;
        uvs[idx * 2 + 1] = iz / SEGMENTS;

        computeTerrainVertexColor(
          wx,
          baseH,
          wz,
          ny,
          Math.max(0, baseH - renderH),
          tempColor,
        );
        colors[idx * 3] = tempColor.r;
        colors[idx * 3 + 1] = tempColor.g;
        colors[idx * 3 + 2] = tempColor.b;
      }
    }

    const indices: number[] = [];
    for (let iz = 0; iz < SEGMENTS; iz++) {
      for (let ix = 0; ix < SEGMENTS; ix++) {
        const cellCenterX = minX + (ix + 0.5) * step;
        const cellCenterZ = minZ + (iz + 0.5) * step;

        // Carve out terrain inside the mountain tunnel bore so cars enter cleanly
        if (isInsideTunnelBore(cellCenterX, cellCenterZ)) {
          continue;
        }

        const a = iz * gridCount + ix;
        const b = a + 1;
        const c = (iz + 1) * gridCount + ix;
        const d = c + 1;

        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }, [cx, cz]);

  const material = useMemo(() => {
    return getSharedWorldMaterial('terrain-pbr-mat', () => {
      const tex = getTextureSet('aerial_grass_rock', 16, 16);
      return new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: tex.roughnessMap,
        roughness: 0.92,
        metalness: 0.02,
        vertexColors: true,
      });
    });
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <RigidBody
      type="fixed"
      colliders="trimesh"
      friction={1.0}
      restitution={0.05}
    >
      <mesh geometry={geometry} material={material} receiveShadow />
    </RigidBody>
  );
});
