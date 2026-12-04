import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'client', 'public', 'assets');
const VEHICLES_DIR = path.join(ASSETS_DIR, 'models', 'vehicles');
const PROPS_DIR = path.join(ASSETS_DIR, 'models', 'props');
const TEXTURES_DIR = path.join(ASSETS_DIR, 'textures');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function hexToRgbLinear(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const srgbToLin = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return [
    srgbToLin((n >> 16) & 255),
    srgbToLin((n >> 8) & 255),
    srgbToLin(n & 255),
    1.0,
  ];
}

// ============================================================================
// Minimal Pure-JS GLB Builder (glTF 2.0 Binary)
// ============================================================================
class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }

  addTriangle(p0, p1, p2, n0, n1, n2, uv0 = [0, 0], uv1 = [1, 0], uv2 = [1, 1]) {
    const base = this.positions.length / 3;
    this.positions.push(...p0, ...p1, ...p2);
    this.normals.push(...n0, ...n1, ...n2);
    this.uvs.push(...uv0, ...uv1, ...uv2);
    this.indices.push(base, base + 1, base + 2);
  }

  addQuad(p0, p1, p2, p3, uvScale = [1, 1]) {
    // p0 -> p1 -> p2 -> p3 CCW
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const n = [nx, ny, nz];
    const base = this.positions.length / 3;
    this.positions.push(...p0, ...p1, ...p2, ...p3);
    this.normals.push(...n, ...n, ...n, ...n);
    this.uvs.push(0, 0, uvScale[0], 0, uvScale[0], uvScale[1], 0, uvScale[1]);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  addBox(cx, cy, cz, w, h, l, taperTopX = 1, taperTopZ = 1, shiftTopZ = 0) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const hl = l * 0.5;
    const tw = hw * taperTopX;
    const tl = hl * taperTopZ;

    const b0 = [cx - hw, cy - hh, cz + hl];
    const b1 = [cx + hw, cy - hh, cz + hl];
    const b2 = [cx + hw, cy - hh, cz - hl];
    const b3 = [cx - hw, cy - hh, cz - hl];

    const t0 = [cx - tw, cy + hh, cz + tl + shiftTopZ];
    const t1 = [cx + tw, cy + hh, cz + tl + shiftTopZ];
    const t2 = [cx + tw, cy + hh, cz - tl + shiftTopZ];
    const t3 = [cx - tw, cy + hh, cz - tl + shiftTopZ];

    // +Z (rear)
    this.addQuad(b0, b1, t1, t0);
    // -Z (front)
    this.addQuad(b2, b3, t3, t2);
    // +X (right)
    this.addQuad(b1, b2, t2, t1);
    // -X (left)
    this.addQuad(b3, b0, t0, t3);
    // +Y (top)
    this.addQuad(t0, t1, t2, t3);
    // -Y (bottom)
    this.addQuad(b3, b2, b1, b0);
  }

  /**
   * Cylinder oriented along X axis (axle) for wheels, or Y axis for props/trees.
   */
  addCylinderX(cx, cy, cz, radius, width, segments = 20) {
    const hw = width * 0.5;
    const xL = cx - hw;
    const xR = cx + hw;

    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const y0 = Math.cos(a0) * radius;
      const z0 = Math.sin(a0) * radius;
      const y1 = Math.cos(a1) * radius;
      const z1 = Math.sin(a1) * radius;

      // Outer tread quad
      const p0 = [xL, cy + y0, cz + z0];
      const p1 = [xR, cy + y0, cz + z0];
      const p2 = [xR, cy + y1, cz + z1];
      const p3 = [xL, cy + y1, cz + z1];
      const n0 = [0, Math.cos(a0), Math.sin(a0)];
      const n1 = [0, Math.cos(a1), Math.sin(a1)];
      const base = this.positions.length / 3;
      this.positions.push(...p0, ...p1, ...p2, ...p3);
      this.normals.push(...n0, ...n0, ...n1, ...n1);
      this.uvs.push(0, i / segments, 1, i / segments, 1, (i + 1) / segments, 0, (i + 1) / segments);
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);

      // Left cap (-X)
      this.addTriangle(
        [xL, cy, cz],
        [xL, cy + y0, cz + z0],
        [xL, cy + y1, cz + z1],
        [-1, 0, 0],
        [-1, 0, 0],
        [-1, 0, 0],
      );
      // Right cap (+X)
      this.addTriangle(
        [xR, cy, cz],
        [xR, cy + y1, cz + z1],
        [xR, cy + y0, cz + z0],
        [1, 0, 0],
        [1, 0, 0],
        [1, 0, 0],
      );
    }
  }

  addCylinderY(cx, cy, cz, radiusBottom, radiusTop, height, segments = 12) {
    const hy = height * 0.5;
    const yB = cy - hy;
    const yT = cy + hy;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const b0 = [cx + c0 * radiusBottom, yB, cz + s0 * radiusBottom];
      const b1 = [cx + c1 * radiusBottom, yB, cz + s1 * radiusBottom];
      const t1 = [cx + c1 * radiusTop, yT, cz + s1 * radiusTop];
      const t0 = [cx + c0 * radiusTop, yT, cz + s0 * radiusTop];

      if (radiusTop > 0.001) {
        this.addQuad(b1, b0, t0, t1);
      } else {
        this.addTriangle(b1, b0, [cx, yT, cz], [c1, 0.35, s1], [c0, 0.35, s0], [0, 1, 0]);
      }
      this.addTriangle([cx, yB, cz], b0, b1, [0, -1, 0], [0, -1, 0], [0, -1, 0]);
    }
  }
}

function buildGlbFromScene({ materials, meshes, nodes }) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function pushTypedArray(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const padded = pad > 0 ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw;
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    chunks.push(padded);
    byteOffset += padded.length;
    return viewIndex;
  }

  function addVec3Accessor(arr, target) {
    const f32 = new Float32Array(arr);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < f32.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (f32[i + k] < min[k]) min[k] = f32[i + k];
        if (f32[i + k] > max[k]) max[k] = f32[i + k];
      }
    }
    const bv = pushTypedArray(f32, target);
    const idx = accessors.length;
    accessors.push({
      bufferView: bv,
      componentType: 5126, // FLOAT
      count: f32.length / 3,
      type: 'VEC3',
      min,
      max,
    });
    return idx;
  }

  function addVec2Accessor(arr, target) {
    const f32 = new Float32Array(arr);
    const bv = pushTypedArray(f32, target);
    const idx = accessors.length;
    accessors.push({
      bufferView: bv,
      componentType: 5126,
      count: f32.length / 2,
      type: 'VEC2',
    });
    return idx;
  }

  function addIndexAccessor(arr) {
    const maxIdx = arr.reduce((m, v) => (v > m ? v : m), 0);
    const useUint32 = maxIdx > 65534;
    const typed = useUint32 ? new Uint32Array(arr) : new Uint16Array(arr);
    const bv = pushTypedArray(typed, 34963); // ELEMENT_ARRAY_BUFFER
    const idx = accessors.length;
    accessors.push({
      bufferView: bv,
      componentType: useUint32 ? 5125 : 5123,
      count: arr.length,
      type: 'SCALAR',
      min: [0],
      max: [maxIdx],
    });
    return idx;
  }

  const gltfMeshes = meshes.map((m) => ({
    name: m.name,
    primitives: m.primitives.map((prim) => ({
      attributes: {
        POSITION: addVec3Accessor(prim.builder.positions, 34962),
        NORMAL: addVec3Accessor(prim.builder.normals, 34962),
        TEXCOORD_0: addVec2Accessor(prim.builder.uvs, 34962),
      },
      indices: addIndexAccessor(prim.builder.indices),
      material: prim.materialIndex,
    })),
  }));

  const rootNodeIndices = nodes
    .map((n, idx) => (n._isChild ? -1 : idx))
    .filter((idx) => idx >= 0);

  const gltfNodes = nodes.map((n) => {
    const copy = { ...n };
    delete copy._isChild;
    return copy;
  });

  const gltfJson = {
    asset: { version: '2.0', generator: 'APEX HORIZON Procedural GLB Builder' },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: rootNodeIndices }],
    nodes: gltfNodes,
    meshes: gltfMeshes,
    materials,
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const binBuf = Buffer.concat(chunks);
  const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuf.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonChunkHeader = Buffer.alloc(8);
  jsonChunkHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonChunkHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binChunkHeader = Buffer.alloc(8);
  binChunkHeader.writeUInt32LE(binBuf.length, 0);
  binChunkHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonChunkHeader, jsonBuf, binChunkHeader, binBuf]);
}

// ============================================================================
// Vehicle Definitions (matching shared/src/vehicles/catalog.ts dimensions)
// ============================================================================
const VEHICLE_BLUEPRINTS = [
  {
    id: 'sports',
    dims: [1.86, 1.28, 4.38],
    wheelbase: 2.62,
    trackWidth: 1.56,
    wheelRadius: 0.34,
    wheelWidth: 0.25,
    color: '#e11d48',
    style: 'coupe',
  },
  {
    id: 'supercar',
    dims: [1.98, 1.16, 4.56],
    wheelbase: 2.7,
    trackWidth: 1.66,
    wheelRadius: 0.36,
    wheelWidth: 0.29,
    color: '#0284c7',
    style: 'wedge',
  },
  {
    id: 'muscle',
    dims: [1.94, 1.36, 4.78],
    wheelbase: 2.76,
    trackWidth: 1.62,
    wheelRadius: 0.36,
    wheelWidth: 0.27,
    color: '#f97316',
    style: 'muscle',
  },
  {
    id: 'sedan',
    dims: [1.86, 1.42, 4.68],
    wheelbase: 2.78,
    trackWidth: 1.58,
    wheelRadius: 0.35,
    wheelWidth: 0.24,
    color: '#f1f5f9',
    style: 'sedan',
  },
  {
    id: 'suv',
    dims: [2.04, 1.72, 4.86],
    wheelbase: 2.88,
    trackWidth: 1.7,
    wheelRadius: 0.43,
    wheelWidth: 0.28,
    color: '#10b981',
    style: 'suv',
  },
  {
    id: 'racing',
    dims: [1.96, 1.06, 4.62],
    wheelbase: 2.74,
    trackWidth: 1.66,
    wheelRadius: 0.35,
    wheelWidth: 0.31,
    color: '#eab308',
    style: 'prototype',
  },
];

function generateVehicleGlb(bp) {
  const [w, h, l] = bp.dims;
  const clearance = bp.style === 'suv' ? 0.34 : bp.style === 'prototype' ? 0.12 : 0.2;
  const bodyBottom = clearance;
  const bodyMidH = (h - clearance) * (bp.style === 'suv' ? 0.52 : 0.56);
  const cabinH = (h - clearance) - bodyMidH;
  const bodyMidY = bodyBottom + bodyMidH * 0.5;
  const cabinY = bodyBottom + bodyMidH + cabinH * 0.5;

  const materials = [
    {
      name: 'BodyPaint',
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgbLinear(bp.color),
        metallicFactor: 0.55,
        roughnessFactor: 0.22,
      },
    },
    {
      name: 'Glass',
      pbrMetallicRoughness: {
        baseColorFactor: [0.05, 0.08, 0.12, 1.0],
        metallicFactor: 0.25,
        roughnessFactor: 0.08,
      },
    },
    {
      name: 'DarkTrim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.07, 0.08, 0.1, 1.0],
        metallicFactor: 0.2,
        roughnessFactor: 0.65,
      },
    },
    {
      name: 'TireRubber',
      pbrMetallicRoughness: {
        baseColorFactor: [0.04, 0.04, 0.05, 1.0],
        metallicFactor: 0.02,
        roughnessFactor: 0.88,
      },
    },
    {
      name: 'WheelRim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.72, 0.75, 0.8, 1.0],
        metallicFactor: 0.9,
        roughnessFactor: 0.22,
      },
    },
    {
      name: 'HeadlightEmissive',
      pbrMetallicRoughness: {
        baseColorFactor: [0.95, 0.98, 1.0, 1.0],
        metallicFactor: 0.1,
        roughnessFactor: 0.1,
      },
      emissiveFactor: [0.8, 0.9, 1.0],
    },
    {
      name: 'TaillightEmissive',
      pbrMetallicRoughness: {
        baseColorFactor: [0.9, 0.08, 0.12, 1.0],
        metallicFactor: 0.1,
        roughnessFactor: 0.15,
      },
      emissiveFactor: [0.55, 0.04, 0.06],
    },
    {
      name: 'IndicatorEmissive',
      pbrMetallicRoughness: {
        baseColorFactor: [0.98, 0.58, 0.05, 1.0],
        metallicFactor: 0.1,
        roughnessFactor: 0.15,
      },
      emissiveFactor: [0.1, 0.05, 0.0],
    },
  ];

  // Chassis builders
  const paintMb = new MeshBuilder();
  const glassMb = new MeshBuilder();
  const trimMb = new MeshBuilder();

  // Lower body shell (split front/mid/rear for automotive silhouette)
  if (bp.style === 'wedge' || bp.style === 'prototype') {
    // Low aggressive nose sloping into muscular rear haunches
    paintMb.addBox(0, bodyMidY - 0.05, -l * 0.28, w * 0.95, bodyMidH * 0.75, l * 0.44, 0.9, 0.95, 0.06);
    paintMb.addBox(0, bodyMidY + 0.03, l * 0.18, w, bodyMidH * 1.02, l * 0.52, 0.93, 0.94, -0.04);
    glassMb.addBox(0, cabinY - 0.02, l * 0.02, w * 0.72, cabinH * 0.92, l * 0.44, 0.78, 0.74, 0.06);
    if (bp.style === 'prototype') {
      // LMP dorsal shark fin + sidepods
      paintMb.addBox(0, cabinY + cabinH * 0.25, l * 0.26, 0.07, cabinH * 0.85, l * 0.34, 0.9, 0.7, 0.04);
      trimMb.addBox(-w * 0.44, bodyMidY - 0.04, 0, 0.18, bodyMidH * 0.65, l * 0.55);
      trimMb.addBox(w * 0.44, bodyMidY - 0.04, 0, 0.18, bodyMidH * 0.65, l * 0.55);
    }
  } else if (bp.style === 'muscle') {
    // Long power-bulge hood + fastback cabin
    paintMb.addBox(0, bodyMidY, 0, w, bodyMidH, l * 0.96, 0.94, 0.96, 0.02);
    paintMb.addBox(0, bodyBottom + bodyMidH + 0.04, -l * 0.2, w * 0.44, 0.1, l * 0.34, 0.85, 0.9);
    glassMb.addBox(0, cabinY - 0.01, l * 0.08, w * 0.78, cabinH * 0.92, l * 0.42, 0.84, 0.76, 0.08);
    paintMb.addBox(0, cabinY + cabinH * 0.42, l * 0.09, w * 0.72, 0.07, l * 0.26, 0.92, 0.9);
  } else if (bp.style === 'suv') {
    // Tall boxy off-road body + upright greenhouse + roof rails
    paintMb.addBox(0, bodyMidY, 0, w, bodyMidH, l * 0.96, 0.96, 0.97);
    glassMb.addBox(0, cabinY - 0.02, l * 0.08, w * 0.84, cabinH * 0.9, l * 0.6, 0.9, 0.88, 0.05);
    paintMb.addBox(0, cabinY + cabinH * 0.43, l * 0.1, w * 0.8, 0.08, l * 0.52, 0.94, 0.94);
    trimMb.addBox(-w * 0.36, h - 0.02, l * 0.1, 0.07, 0.07, l * 0.48);
    trimMb.addBox(w * 0.36, h - 0.02, l * 0.1, 0.07, 0.07, l * 0.48);
  } else if (bp.style === 'sedan') {
    // Balanced 3-box executive saloon
    paintMb.addBox(0, bodyMidY, 0, w, bodyMidH, l * 0.97, 0.95, 0.96);
    glassMb.addBox(0, cabinY - 0.02, l * 0.04, w * 0.78, cabinH * 0.9, l * 0.48, 0.84, 0.78, 0.04);
    paintMb.addBox(0, cabinY + cabinH * 0.42, l * 0.05, w * 0.72, 0.07, l * 0.34, 0.92, 0.92);
  } else {
    // Sports coupe: sculpted front fenders + sleek fastback cabin
    paintMb.addBox(0, bodyMidY, 0, w, bodyMidH, l * 0.96, 0.93, 0.95);
    glassMb.addBox(0, cabinY - 0.02, l * 0.06, w * 0.76, cabinH * 0.9, l * 0.44, 0.82, 0.74, 0.07);
    paintMb.addBox(0, cabinY + cabinH * 0.42, l * 0.08, w * 0.7, 0.07, l * 0.28, 0.92, 0.9);
  }

  // Undertray, front grille & rear diffuser
  trimMb.addBox(0, bodyBottom + 0.05, 0, w * 0.9, 0.1, l * 0.94);
  trimMb.addBox(0, bodyBottom + 0.18, -l * 0.485, w * 0.56, 0.18, 0.08);
  trimMb.addBox(0, bodyBottom + 0.14, l * 0.485, w * 0.68, 0.16, 0.1);

  // Wheel mesh (reusable across 4 wheel nodes)
  const tireMb = new MeshBuilder();
  tireMb.addCylinderX(0, 0, 0, bp.wheelRadius, bp.wheelWidth, 24);
  const rimMb = new MeshBuilder();
  rimMb.addCylinderX(0, 0, 0, bp.wheelRadius * 0.65, bp.wheelWidth * 1.03, 18);
  // 5-spoke accent bars on outer face
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2;
    const cy = Math.cos(a) * bp.wheelRadius * 0.32;
    const cz = Math.sin(a) * bp.wheelRadius * 0.32;
    rimMb.addBox(0, cy, cz, bp.wheelWidth * 1.06, 0.05, 0.05);
  }

  // Upgrade parts
  const spoilerLipMb = new MeshBuilder();
  spoilerLipMb.addBox(0, bodyBottom + bodyMidH + 0.05, l * 0.45, w * 0.82, 0.08, 0.16, 0.94, 0.8);

  const spoilerGtMb = new MeshBuilder();
  spoilerGtMb.addBox(-w * 0.28, bodyBottom + bodyMidH + 0.18, l * 0.43, 0.05, 0.28, 0.18);
  spoilerGtMb.addBox(w * 0.28, bodyBottom + bodyMidH + 0.18, l * 0.43, 0.05, 0.28, 0.18);
  spoilerGtMb.addBox(0, bodyBottom + bodyMidH + 0.33, l * 0.45, w * 0.96, 0.05, 0.28);
  spoilerGtMb.addBox(-w * 0.48, bodyBottom + bodyMidH + 0.33, l * 0.45, 0.03, 0.16, 0.32);
  spoilerGtMb.addBox(w * 0.48, bodyBottom + bodyMidH + 0.33, l * 0.45, 0.03, 0.16, 0.32);

  const aeroStreetMb = new MeshBuilder();
  aeroStreetMb.addBox(0, bodyBottom + 0.02, -l * 0.47, w * 0.98, 0.05, 0.22);
  aeroStreetMb.addBox(-w * 0.49, bodyBottom + 0.03, 0, 0.08, 0.06, bp.wheelbase * 0.72);
  aeroStreetMb.addBox(w * 0.49, bodyBottom + 0.03, 0, 0.08, 0.06, bp.wheelbase * 0.72);

  const aeroTrackMb = new MeshBuilder();
  aeroTrackMb.addBox(0, bodyBottom + 0.01, -l * 0.49, w * 1.04, 0.05, 0.34);
  aeroTrackMb.addBox(-w * 0.51, bodyBottom + 0.03, 0, 0.12, 0.07, bp.wheelbase * 0.76);
  aeroTrackMb.addBox(w * 0.51, bodyBottom + 0.03, 0, 0.12, 0.07, bp.wheelbase * 0.76);
  aeroTrackMb.addBox(-w * 0.22, bodyBottom + 0.07, l * 0.49, 0.04, 0.14, 0.22);
  aeroTrackMb.addBox(0, bodyBottom + 0.07, l * 0.49, 0.04, 0.14, 0.22);
  aeroTrackMb.addBox(w * 0.22, bodyBottom + 0.07, l * 0.49, 0.04, 0.14, 0.22);

  // Lights
  const hlY = bodyBottom + bodyMidH * 0.55;
  const hlZ = -l * 0.485;
  const tlZ = l * 0.485;

  const hlLeftMb = new MeshBuilder();
  hlLeftMb.addBox(-w * 0.34, hlY, hlZ, w * 0.2, 0.11, 0.07);
  const hlRightMb = new MeshBuilder();
  hlRightMb.addBox(w * 0.34, hlY, hlZ, w * 0.2, 0.11, 0.07);

  const tlLeftMb = new MeshBuilder();
  tlLeftMb.addBox(-w * 0.33, hlY + 0.03, tlZ, w * 0.22, 0.1, 0.07);
  const tlRightMb = new MeshBuilder();
  tlRightMb.addBox(w * 0.33, hlY + 0.03, tlZ, w * 0.22, 0.1, 0.07);

  const indLeftMb = new MeshBuilder();
  indLeftMb.addBox(-w * 0.45, hlY, hlZ + 0.02, 0.08, 0.09, 0.07);
  indLeftMb.addBox(-w * 0.45, hlY + 0.03, tlZ - 0.02, 0.08, 0.09, 0.07);
  const indRightMb = new MeshBuilder();
  indRightMb.addBox(w * 0.45, hlY, hlZ + 0.02, 0.08, 0.09, 0.07);
  indRightMb.addBox(w * 0.45, hlY + 0.03, tlZ - 0.02, 0.08, 0.09, 0.07);

  const meshes = [
    {
      name: 'chassis',
      primitives: [
        { builder: paintMb, materialIndex: 0 },
        { builder: glassMb, materialIndex: 1 },
        { builder: trimMb, materialIndex: 2 },
      ],
    },
    {
      name: 'wheel',
      primitives: [
        { builder: tireMb, materialIndex: 3 },
        { builder: rimMb, materialIndex: 4 },
      ],
    },
    { name: 'spoiler_lip', primitives: [{ builder: spoilerLipMb, materialIndex: 0 }] },
    { name: 'spoiler_gt', primitives: [{ builder: spoilerGtMb, materialIndex: 2 }] },
    { name: 'aero_street', primitives: [{ builder: aeroStreetMb, materialIndex: 2 }] },
    { name: 'aero_track', primitives: [{ builder: aeroTrackMb, materialIndex: 2 }] },
    { name: 'headlight_l', primitives: [{ builder: hlLeftMb, materialIndex: 5 }] },
    { name: 'headlight_r', primitives: [{ builder: hlRightMb, materialIndex: 5 }] },
    { name: 'taillight_l', primitives: [{ builder: tlLeftMb, materialIndex: 6 }] },
    { name: 'taillight_r', primitives: [{ builder: tlRightMb, materialIndex: 6 }] },
    { name: 'indicator_l', primitives: [{ builder: indLeftMb, materialIndex: 7 }] },
    { name: 'indicator_r', primitives: [{ builder: indRightMb, materialIndex: 7 }] },
  ];

  const halfTrack = bp.trackWidth * 0.5;
  const halfBase = bp.wheelbase * 0.5;

  const nodes = [
    { name: 'chassis', mesh: 0 },
    { name: 'wheel_fl', mesh: 1, translation: [-halfTrack, bp.wheelRadius, -halfBase] },
    { name: 'wheel_fr', mesh: 1, translation: [halfTrack, bp.wheelRadius, -halfBase] },
    { name: 'wheel_rl', mesh: 1, translation: [-halfTrack, bp.wheelRadius, halfBase] },
    { name: 'wheel_rr', mesh: 1, translation: [halfTrack, bp.wheelRadius, halfBase] },
    { name: 'spoiler_lip', mesh: 2 },
    { name: 'spoiler_gt', mesh: 3 },
    { name: 'aero_street', mesh: 4 },
    { name: 'aero_track', mesh: 5 },
    { name: 'headlight_l', mesh: 6 },
    { name: 'headlight_r', mesh: 7 },
    { name: 'taillight_l', mesh: 8 },
    { name: 'taillight_r', mesh: 9 },
    { name: 'indicator_l', mesh: 10 },
    { name: 'indicator_r', mesh: 11 },
  ];

  return buildGlbFromScene({ materials, meshes, nodes });
}

// ============================================================================
// Prop GLBs (gantry, grandstand, barrier, pine_tree, palm_tree)
// ============================================================================
function generatePropGlbs() {
  // 1. gantry.glb (18m clear span start/finish gantry)
  {
    const steel = new MeshBuilder();
    steel.addBox(-9.5, 4.2, 0, 0.7, 8.4, 0.9);
    steel.addBox(9.5, 4.2, 0, 0.7, 8.4, 0.9);
    steel.addBox(0, 8.1, 0, 20.0, 1.1, 1.1);
    const banner = new MeshBuilder();
    banner.addBox(0, 7.2, 0, 17.5, 1.3, 0.35);
    const lights = new MeshBuilder();
    for (let i = -2; i <= 2; i++) {
      lights.addBox(i * 1.4, 6.2, -0.35, 0.55, 0.45, 0.25);
    }
    const buf = buildGlbFromScene({
      materials: [
        { name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0.18, 0.2, 0.24, 1], metallicFactor: 0.7, roughnessFactor: 0.35 } },
        { name: 'Banner', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.1, 0.25, 1], metallicFactor: 0.2, roughnessFactor: 0.4 } },
        { name: 'LightBar', pbrMetallicRoughness: { baseColorFactor: [0.95, 0.2, 0.2, 1], metallicFactor: 0.1, roughnessFactor: 0.2 }, emissiveFactor: [0.6, 0.05, 0.05] },
      ],
      meshes: [{
        name: 'gantry',
        primitives: [
          { builder: steel, materialIndex: 0 },
          { builder: banner, materialIndex: 1 },
          { builder: lights, materialIndex: 2 },
        ],
      }],
      nodes: [{ name: 'gantry', mesh: 0 }],
    });
    fs.writeFileSync(path.join(PROPS_DIR, 'gantry.glb'), buf);
  }

  // 2. grandstand.glb
  {
    const frame = new MeshBuilder();
    frame.addBox(0, 2.5, 3.0, 26, 5.0, 1.2);
    frame.addBox(0, 6.8, 0.5, 27, 0.4, 9.5);
    const seats = new MeshBuilder();
    for (let row = 0; row < 5; row++) {
      seats.addBox(0, 0.7 + row * 0.85, -3.2 + row * 1.4, 25.5, 0.5, 1.3);
    }
    const buf = buildGlbFromScene({
      materials: [
        { name: 'SteelFrame', pbrMetallicRoughness: { baseColorFactor: [0.22, 0.25, 0.3, 1], metallicFactor: 0.6, roughnessFactor: 0.45 } },
        { name: 'Seats', pbrMetallicRoughness: { baseColorFactor: [0.1, 0.42, 0.72, 1], metallicFactor: 0.1, roughnessFactor: 0.6 } },
      ],
      meshes: [{ name: 'grandstand', primitives: [{ builder: frame, materialIndex: 0 }, { builder: seats, materialIndex: 1 }] }],
      nodes: [{ name: 'grandstand', mesh: 0 }],
    });
    fs.writeFileSync(path.join(PROPS_DIR, 'grandstand.glb'), buf);
  }

  // 3. barrier.glb (4m red/white FIA barrier)
  {
    const red = new MeshBuilder();
    red.addBox(-1.0, 0.5, 0, 2.0, 1.0, 0.65);
    const white = new MeshBuilder();
    white.addBox(1.0, 0.5, 0, 2.0, 1.0, 0.65);
    const buf = buildGlbFromScene({
      materials: [
        { name: 'BarrierRed', pbrMetallicRoughness: { baseColorFactor: [0.82, 0.12, 0.14, 1], metallicFactor: 0.05, roughnessFactor: 0.65 } },
        { name: 'BarrierWhite', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.92, 0.94, 1], metallicFactor: 0.05, roughnessFactor: 0.65 } },
      ],
      meshes: [{ name: 'barrier', primitives: [{ builder: red, materialIndex: 0 }, { builder: white, materialIndex: 1 }] }],
      nodes: [{ name: 'barrier', mesh: 0 }],
    });
    fs.writeFileSync(path.join(PROPS_DIR, 'barrier.glb'), buf);
  }

  // 4. pine_tree.glb
  {
    const trunk = new MeshBuilder();
    trunk.addCylinderY(0, 1.8, 0, 0.32, 0.18, 3.6, 8);
    const foliage = new MeshBuilder();
    foliage.addCylinderY(0, 4.2, 0, 2.1, 0.01, 3.4, 10);
    foliage.addCylinderY(0, 6.2, 0, 1.65, 0.01, 3.0, 10);
    foliage.addCylinderY(0, 8.0, 0, 1.15, 0.01, 2.6, 10);
    const buf = buildGlbFromScene({
      materials: [
        { name: 'Bark', pbrMetallicRoughness: { baseColorFactor: [0.22, 0.14, 0.08, 1], metallicFactor: 0.0, roughnessFactor: 0.9 } },
        { name: 'PineNeedles', pbrMetallicRoughness: { baseColorFactor: [0.08, 0.28, 0.12, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
      ],
      meshes: [{ name: 'pine_tree', primitives: [{ builder: trunk, materialIndex: 0 }, { builder: foliage, materialIndex: 1 }] }],
      nodes: [{ name: 'pine_tree', mesh: 0 }],
    });
    fs.writeFileSync(path.join(PROPS_DIR, 'pine_tree.glb'), buf);
  }

  // 5. palm_tree.glb
  {
    const trunk = new MeshBuilder();
    trunk.addCylinderY(0, 1.5, 0, 0.28, 0.22, 3.0, 8);
    trunk.addCylinderY(0.15, 4.3, 0, 0.22, 0.16, 2.8, 8);
    trunk.addCylinderY(0.35, 6.8, 0, 0.16, 0.11, 2.4, 8);
    const fronds = new MeshBuilder();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dx = Math.cos(a) * 1.4;
      const dz = Math.sin(a) * 1.4;
      fronds.addBox(0.35 + dx, 7.8, dz, 1.9, 0.12, 0.55);
    }
    const buf = buildGlbFromScene({
      materials: [
        { name: 'PalmBark', pbrMetallicRoughness: { baseColorFactor: [0.35, 0.25, 0.16, 1], metallicFactor: 0.0, roughnessFactor: 0.9 } },
        { name: 'PalmFronds', pbrMetallicRoughness: { baseColorFactor: [0.14, 0.42, 0.16, 1], metallicFactor: 0.0, roughnessFactor: 0.78 } },
      ],
      meshes: [{ name: 'palm_tree', primitives: [{ builder: trunk, materialIndex: 0 }, { builder: fronds, materialIndex: 1 }] }],
      nodes: [{ name: 'palm_tree', mesh: 0 }],
    });
    fs.writeFileSync(path.join(PROPS_DIR, 'palm_tree.glb'), buf);
  }
}

// ============================================================================
// Pure-JS Procedural PNG Texture Fallback Generator
// ============================================================================
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writeRgbPng(filePath, width, height, pixelFn) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelFn(x, y, width, height);
      const off = rowStart + 1 + x * 3;
      raw[off] = r & 255;
      raw[off + 1] = g & 255;
      raw[off + 2] = b & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

function hashPx(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export function generateFallbackTextures(force = false) {
  const sets = [
    { name: 'asphalt_07', base: [42, 44, 48], varAmt: 18, rough: 195 },
    { name: 'brushed_concrete_2', base: [132, 134, 136], varAmt: 14, rough: 175 },
    { name: 'gravel_floor_04', base: [110, 98, 82], varAmt: 28, rough: 225 },
    { name: 'aerial_grass_rock', base: [74, 96, 58], varAmt: 26, rough: 215 },
  ];

  for (const s of sets) {
    const dir = path.join(TEXTURES_DIR, s.name);
    ensureDir(dir);
    const diffPath = path.join(dir, 'diff.png');
    const norPath = path.join(dir, 'nor.png');
    const roughPath = path.join(dir, 'rough.png');

    const hasDiff = fs.existsSync(path.join(dir, 'diff.jpg')) || fs.existsSync(diffPath);
    if (force || !hasDiff) {
      writeRgbPng(diffPath, 256, 256, (x, y) => {
        const n = (hashPx(x, y) - 0.5) * s.varAmt;
        return [
          Math.max(0, Math.min(255, s.base[0] + n)),
          Math.max(0, Math.min(255, s.base[1] + n)),
          Math.max(0, Math.min(255, s.base[2] + n)),
        ];
      });
    }

    const hasNor = fs.existsSync(path.join(dir, 'nor.jpg')) || fs.existsSync(norPath);
    if (force || !hasNor) {
      writeRgbPng(norPath, 256, 256, (x, y) => {
        const nx = 128 + (hashPx(x + 1, y) - hashPx(x - 1, y)) * 26;
        const ny = 128 + (hashPx(x, y + 1) - hashPx(x, y - 1)) * 26;
        return [nx, ny, 250];
      });
    }

    const hasRough = fs.existsSync(path.join(dir, 'rough.jpg')) || fs.existsSync(roughPath);
    if (force || !hasRough) {
      writeRgbPng(roughPath, 256, 256, (x, y) => {
        const r = Math.max(40, Math.min(255, s.rough + (hashPx(x, y) - 0.5) * 30));
        return [r, r, r];
      });
    }
  }
}

export function generateAllFallbackAssets({ includeTextures = true } = {}) {
  ensureDir(VEHICLES_DIR);
  ensureDir(PROPS_DIR);
  ensureDir(TEXTURES_DIR);

  for (const bp of VEHICLE_BLUEPRINTS) {
    const outPath = path.join(VEHICLES_DIR, `${bp.id}.glb`);
    const buf = generateVehicleGlb(bp);
    fs.writeFileSync(outPath, buf);
  }

  generatePropGlbs();

  if (includeTextures) {
    generateFallbackTextures(false);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  generateAllFallbackAssets({ includeTextures: true });
  console.log('Generated all fallback vehicle GLBs, prop GLBs, and missing textures.');
}
