import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateAllFallbackAssets } from './generate-fallback-assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'client', 'public', 'assets');
const TEXTURES_DIR = path.join(ASSETS_DIR, 'textures');
const HDRI_DIR = path.join(ASSETS_DIR, 'hdri');
const VEHICLES_DIR = path.join(ASSETS_DIR, 'models', 'vehicles');
const PROPS_DIR = path.join(ASSETS_DIR, 'models', 'props');

const POLY_HAVEN_TEXTURES = [
  'asphalt_07',
  'brushed_concrete_2',
  'gravel_floor_04',
  'aerial_grass_rock',
];

const POLY_HAVEN_HDRIS = [
  'kloofendal_48d_partly_cloudy',
  'kloppenheim_02',
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 256) {
    return { status: 'cached', path: destPath };
  }
  const res = await fetchWithTimeout(url, 25000);
  const arr = await res.arrayBuffer();
  ensureDir(path.dirname(destPath));
  fs.writeFileSync(destPath, Buffer.from(arr));
  return { status: 'downloaded', path: destPath };
}

async function fetchPolyHavenTextures() {
  const results = {};
  for (const id of POLY_HAVEN_TEXTURES) {
    const dir = path.join(TEXTURES_DIR, id);
    ensureDir(dir);

    const diffJpg = path.join(dir, 'diff.jpg');
    const norJpg = path.join(dir, 'nor.jpg');
    const roughJpg = path.join(dir, 'rough.jpg');

    if (
      fs.existsSync(diffJpg) &&
      fs.existsSync(norJpg) &&
      fs.existsSync(roughJpg) &&
      fs.statSync(diffJpg).size > 256
    ) {
      results[id] = { source: 'polyhaven-cached' };
      continue;
    }

    try {
      const metaRes = await fetchWithTimeout(`https://api.polyhaven.com/files/${id}`, 12000);
      const meta = await metaRes.json();
      const diffUrl = meta.Diffuse?.['1k']?.jpg?.url;
      const norUrl = meta.nor_gl?.['1k']?.jpg?.url;
      const roughUrl = meta.Rough?.['1k']?.jpg?.url || meta.arm?.['1k']?.jpg?.url;

      if (diffUrl) await downloadFile(diffUrl, diffJpg);
      if (norUrl) await downloadFile(norUrl, norJpg);
      if (roughUrl) await downloadFile(roughUrl, roughJpg);

      results[id] = { source: 'polyhaven-cc0', diffUrl, norUrl, roughUrl };
      console.log(`[assets] Downloaded Poly Haven texture: ${id}`);
    } catch (err) {
      console.warn(`[assets] Poly Haven texture fallback for ${id}: ${err.message}`);
      results[id] = { source: 'procedural-fallback' };
    }
  }
  return results;
}

async function fetchPolyHavenHdris() {
  const results = {};
  for (const id of POLY_HAVEN_HDRIS) {
    const dest = path.join(HDRI_DIR, `${id}_1k.hdr`);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1024) {
      results[id] = { source: 'polyhaven-cached', file: `${id}_1k.hdr` };
      continue;
    }
    try {
      const metaRes = await fetchWithTimeout(`https://api.polyhaven.com/files/${id}`, 12000);
      const meta = await metaRes.json();
      const hdrUrl = meta.hdri?.['1k']?.hdr?.url;
      if (hdrUrl) {
        await downloadFile(hdrUrl, dest);
        results[id] = { source: 'polyhaven-cc0', hdrUrl, file: `${id}_1k.hdr` };
        console.log(`[assets] Downloaded Poly Haven HDRI: ${id}_1k.hdr`);
      }
    } catch (err) {
      console.warn(`[assets] Poly Haven HDRI skipped (${id}): ${err.message}`);
      results[id] = { source: 'skipped-offline' };
    }
  }
  return results;
}

function validateGlbFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const buf = fs.readFileSync(filePath);
  if (buf.length < 20) return false;
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  return magic === 0x46546c67 && version === 2 && length === buf.length;
}

function resolveTextureRel(id, mapName) {
  const jpg = path.join(TEXTURES_DIR, id, `${mapName}.jpg`);
  const png = path.join(TEXTURES_DIR, id, `${mapName}.png`);
  if (fs.existsSync(jpg) && fs.statSync(jpg).size > 0) {
    return `/assets/textures/${id}/${mapName}.jpg`;
  }
  if (fs.existsSync(png) && fs.statSync(png).size > 0) {
    return `/assets/textures/${id}/${mapName}.png`;
  }
  return null;
}

async function main() {
  ensureDir(ASSETS_DIR);
  ensureDir(TEXTURES_DIR);
  ensureDir(HDRI_DIR);
  ensureDir(VEHICLES_DIR);
  ensureDir(PROPS_DIR);

  const texResults = await fetchPolyHavenTextures();
  const hdriResults = await fetchPolyHavenHdris();

  // Generate canonical multi-part vehicle GLBs, prop GLBs, and any missing procedural textures
  generateAllFallbackAssets({ includeTextures: true });

  const vehicleFiles = ['sports.glb', 'supercar.glb', 'muscle.glb', 'sedan.glb', 'suv.glb', 'racing.glb'];
  const propFiles = ['gantry.glb', 'grandstand.glb', 'barrier.glb', 'pine_tree.glb', 'palm_tree.glb'];

  for (const f of vehicleFiles) {
    const p = path.join(VEHICLES_DIR, f);
    if (!validateGlbFile(p)) {
      throw new Error(`Invalid vehicle GLB: ${p}`);
    }
  }
  for (const f of propFiles) {
    const p = path.join(PROPS_DIR, f);
    if (!validateGlbFile(p)) {
      throw new Error(`Invalid prop GLB: ${p}`);
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    vehicles: Object.fromEntries(
      vehicleFiles.map((f) => [f.replace('.glb', ''), `/assets/models/vehicles/${f}`]),
    ),
    props: Object.fromEntries(
      propFiles.map((f) => [f.replace('.glb', ''), `/assets/models/props/${f}`]),
    ),
    textures: Object.fromEntries(
      POLY_HAVEN_TEXTURES.map((id) => [
        id,
        {
          source: texResults[id]?.source ?? 'unknown',
          diff: resolveTextureRel(id, 'diff'),
          nor: resolveTextureRel(id, 'nor'),
          rough: resolveTextureRel(id, 'rough'),
        },
      ]),
    ),
    hdris: Object.fromEntries(
      POLY_HAVEN_HDRIS.map((id) => {
        const hdrPath = path.join(HDRI_DIR, `${id}_1k.hdr`);
        return [
          id,
          fs.existsSync(hdrPath) && fs.statSync(hdrPath).size > 0
            ? `/assets/hdri/${id}_1k.hdr`
            : null,
        ];
      }),
    ),
    hdriMeta: hdriResults,
  };

  fs.writeFileSync(
    path.join(ASSETS_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );

  console.log('[assets] All 6 vehicle GLBs, 5 prop GLBs, textures, and manifest.json verified.');
}

main().catch((err) => {
  console.error('[assets] Asset preparation failed:', err);
  process.exit(1);
});
