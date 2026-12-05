import * as THREE from 'three';

export type TextureSetId =
  | 'asphalt_07'
  | 'brushed_concrete_2'
  | 'gravel_floor_04'
  | 'aerial_grass_rock';

export interface PBRTextureSet {
  id: TextureSetId;
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const TEXTURE_PATHS: Record<
  TextureSetId,
  { diff: string; nor: string; rough: string }
> = {
  asphalt_07: {
    diff: '/assets/textures/asphalt_07/diff.jpg',
    nor: '/assets/textures/asphalt_07/nor.jpg',
    rough: '/assets/textures/asphalt_07/rough.jpg',
  },
  brushed_concrete_2: {
    diff: '/assets/textures/brushed_concrete_2/diff.jpg',
    nor: '/assets/textures/brushed_concrete_2/nor.jpg',
    rough: '/assets/textures/brushed_concrete_2/rough.jpg',
  },
  gravel_floor_04: {
    diff: '/assets/textures/gravel_floor_04/diff.jpg',
    nor: '/assets/textures/gravel_floor_04/nor.jpg',
    rough: '/assets/textures/gravel_floor_04/rough.jpg',
  },
  aerial_grass_rock: {
    diff: '/assets/textures/aerial_grass_rock/diff.jpg',
    nor: '/assets/textures/aerial_grass_rock/nor.jpg',
    rough: '/assets/textures/aerial_grass_rock/rough.jpg',
  },
};

const baseTextureSetCache = new Map<TextureSetId, PBRTextureSet>();
const repeatVariantCache = new Map<string, PBRTextureSet>();
const trackedTextures = new Set<THREE.Texture>();
const trackedMaterials = new Map<string, THREE.MeshStandardMaterial>();
let loaderInstance: THREE.TextureLoader | null = null;

function getLoader(): THREE.TextureLoader {
  if (!loaderInstance) {
    loaderInstance = new THREE.TextureLoader();
  }
  return loaderInstance;
}

function configureTexture(
  tex: THREE.Texture,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  trackedTextures.add(tex);
  return tex;
}

function toPngFallbackUrl(url: string): string {
  return url.replace(/\.jpe?g($|\?)/i, '.png$1');
}

function loadTextureSafe(
  url: string,
  isColor: boolean,
  onReady?: () => void,
): THREE.Texture {
  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(
      new Uint8Array([128, 128, 128, 255]),
      1,
      1,
    );
    return configureTexture(fallback, isColor);
  }
  const loader = getLoader();
  const pngUrl = toPngFallbackUrl(url);
  const tex = loader.load(
    url,
    () => {
      tex.needsUpdate = true;
      onReady?.();
    },
    undefined,
    () => {
      if (pngUrl !== url) {
        loader.load(
          pngUrl,
          (fallbackTex) => {
            tex.image = fallbackTex.image;
            tex.needsUpdate = true;
            onReady?.();
          },
          undefined,
          () => {
            // Both .jpg and .png failed; leave texture configured safely
          },
        );
      }
    },
  );
  return configureTexture(tex, isColor);
}

async function loadTextureAsyncWithPngFallback(
  url: string,
  isColor: boolean,
): Promise<THREE.Texture> {
  const loader = getLoader();
  try {
    const tex = await loader.loadAsync(url);
    return configureTexture(tex, isColor);
  } catch {
    const pngUrl = toPngFallbackUrl(url);
    if (pngUrl !== url) {
      try {
        const fallbackTex = await loader.loadAsync(pngUrl);
        return configureTexture(fallbackTex, isColor);
      } catch {
        // Fall through to safe synchronous fallback
      }
    }
    return loadTextureSafe(url, isColor);
  }
}

/**
 * Loads and caches a Poly Haven PBR texture set from `/assets/textures/<id>/`.
 * Returns cached textures synchronously; image decoding completes asynchronously.
 */
export function getTextureSet(
  id: TextureSetId,
  repeatX = 1,
  repeatY = 1,
): PBRTextureSet {
  let base = baseTextureSetCache.get(id);
  if (!base) {
    const paths = TEXTURE_PATHS[id];
    base = {
      id,
      map: loadTextureSafe(paths.diff, true),
      normalMap: loadTextureSafe(paths.nor, false),
      roughnessMap: loadTextureSafe(paths.rough, false),
    };
    baseTextureSetCache.set(id, base);
  }

  if (repeatX === 1 && repeatY === 1) {
    return base;
  }

  const key = `${id}:${repeatX.toFixed(3)}x${repeatY.toFixed(3)}`;
  const existing = repeatVariantCache.get(key);
  if (existing) {
    return existing;
  }

  const cloneWithRepeat = (
    src: THREE.Texture,
    isColor: boolean,
  ): THREE.Texture => {
    const cloned = src.clone();
    // Share image source once loaded; clone metadata with independent UV repeat
    cloned.source = src.source;
    return configureTexture(cloned, isColor, repeatX, repeatY);
  };

  const variant: PBRTextureSet = {
    id,
    map: cloneWithRepeat(base.map, true),
    normalMap: cloneWithRepeat(base.normalMap, false),
    roughnessMap: cloneWithRepeat(base.roughnessMap, false),
  };
  repeatVariantCache.set(key, variant);
  return variant;
}

/**
 * Preloads all 4 Poly Haven PBR texture sets asynchronously (for Loading screen).
 */
export async function preloadAllTextureSets(): Promise<void> {
  const ids = Object.keys(TEXTURE_PATHS) as TextureSetId[];
  if (typeof document === 'undefined') {
    ids.forEach((id) => getTextureSet(id));
    return;
  }
  await Promise.all(
    ids.map(async (id) => {
      if (baseTextureSetCache.has(id)) {
        return;
      }
      const paths = TEXTURE_PATHS[id];
      const [map, normalMap, roughnessMap] = await Promise.all([
        loadTextureAsyncWithPngFallback(paths.diff, true),
        loadTextureAsyncWithPngFallback(paths.nor, false),
        loadTextureAsyncWithPngFallback(paths.rough, false),
      ]);
      if (!baseTextureSetCache.has(id)) {
        baseTextureSetCache.set(id, {
          id,
          map,
          normalMap,
          roughnessMap,
        });
      }
    }),
  );
}

/**
 * Returns a cached shared MeshStandardMaterial backed by the TextureRegistry.
 */
export function getSharedWorldMaterial(
  key: string,
  factory: () => THREE.MeshStandardMaterial,
): THREE.MeshStandardMaterial {
  let mat = trackedMaterials.get(key);
  if (!mat) {
    mat = factory();
    trackedMaterials.set(key, mat);
  }
  return mat;
}

/**
 * Disposes all cached PBR textures and shared world materials.
 */
export function disposeTextureRegistry(): void {
  for (const tex of trackedTextures) {
    tex.dispose();
  }
  trackedTextures.clear();
  baseTextureSetCache.clear();
  repeatVariantCache.clear();

  for (const mat of trackedMaterials.values()) {
    mat.dispose();
  }
  trackedMaterials.clear();
}
