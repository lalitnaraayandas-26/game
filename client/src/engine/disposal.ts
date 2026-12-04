import * as THREE from 'three';

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'envMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
] as const;

export interface DisposeObjectOptions {
  /** Shared cached textures that must NOT be disposed by per-chunk/per-object cleanup. */
  protectedTextures?: Set<THREE.Texture>;
  /** Whether to dispose non-protected textures attached to materials (default false to protect shared caches). */
  disposeTextures?: boolean;
}

function disposeMaterial(
  material: THREE.Material,
  options: DisposeObjectOptions,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (options.disposeTextures) {
    const matRecord = material as unknown as Record<string, unknown>;
    for (const slot of TEXTURE_SLOTS) {
      const value = matRecord[slot];
      if (value instanceof THREE.Texture) {
        if (options.protectedTextures?.has(value)) continue;
        if (disposedTextures.has(value)) continue;
        disposedTextures.add(value);
        value.dispose();
      }
    }
  }
  material.dispose();
}

/**
 * Recursively disposes geometries and materials under `root` without double-disposing
 * geometries/materials or disposing shared cached textures unless explicitly requested.
 */
export function disposeObject3D(
  root: THREE.Object3D | null | undefined,
  options: DisposeObjectOptions = {},
): void {
  if (!root) return;

  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const meshLike = obj as THREE.Mesh;
    if (meshLike.geometry && !disposedGeometries.has(meshLike.geometry)) {
      disposedGeometries.add(meshLike.geometry);
      meshLike.geometry.dispose();
    }

    const mat = meshLike.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m && !disposedMaterials.has(m)) {
          disposedMaterials.add(m);
          disposeMaterial(m, options, disposedTextures);
        }
      }
    } else if (mat && !disposedMaterials.has(mat)) {
      disposedMaterials.add(mat);
      disposeMaterial(mat, options, disposedTextures);
    }
  });
}
