import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  getVehicleSpec,
  VEHICLE_IDS,
  type PaintFinish,
  type RimStyle,
  type VehicleClassId,
  type VehicleCustomization,
  type VehicleSpec,
} from '@apex-horizon/shared';

export interface WheelRigHandles {
  flPivot: THREE.Group;
  frPivot: THREE.Group;
  rlPivot: THREE.Group;
  rrPivot: THREE.Group;
  flSpin: THREE.Group;
  frSpin: THREE.Group;
  rlSpin: THREE.Group;
  rrSpin: THREE.Group;
  restPositions: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
}

export interface VehicleLightMaterials {
  headlightMats: THREE.MeshStandardMaterial[];
  taillightMats: THREE.MeshStandardMaterial[];
  reverseMats: THREE.MeshStandardMaterial[];
  indicatorLeftMats: THREE.MeshStandardMaterial[];
  indicatorRightMats: THREE.MeshStandardMaterial[];
  nitroGlowMats: THREE.MeshBasicMaterial[];
}

export interface PreparedVehicleRig {
  root: THREE.Group;
  wheels: WheelRigHandles;
  lights: VehicleLightMaterials;
  bodyPaintMaterials: THREE.MeshPhysicalMaterial[];
  wheelRimMaterials: THREE.MeshStandardMaterial[];
  rimOverlays: {
    stock: THREE.Object3D[];
    sport5: THREE.Object3D[];
    mesh: THREE.Object3D[];
    aeroDisc: THREE.Object3D[];
  };
  spoilers: {
    lip: THREE.Object3D | null;
    gt: THREE.Object3D | null;
  };
  aeroKits: {
    street: THREE.Object3D | null;
    track: THREE.Object3D | null;
  };
  exhaustGlowMeshes: THREE.Mesh[];
}

const loader = new GLTFLoader();
const gltfPromiseCache = new Map<string, Promise<THREE.Group>>();

function findNodeByNames(root: THREE.Object3D, names: string[]): THREE.Object3D | null {
  const lowered = new Set(names.map((n) => n.toLowerCase()));
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (lowered.has(obj.name.toLowerCase())) {
      found = obj;
    }
  });
  return found;
}

function buildFallbackGroup(spec: VehicleSpec): THREE.Group {
  const [w, h, l] = spec.physics.chassisDimensions;
  const group = new THREE.Group();
  group.name = `${spec.id}_fallback_root`;

  const bodyMat = new THREE.MeshStandardMaterial({
    name: 'BodyPaint',
    color: spec.defaultCustomization.bodyColor,
    metalness: 0.55,
    roughness: 0.25,
  });
  const bodyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h * 0.65, l * 0.94),
    bodyMat,
  );
  bodyMesh.name = 'chassis';
  bodyMesh.position.set(0, spec.physics.wheelRadius + h * 0.35, 0);
  group.add(bodyMesh);

  const tireMat = new THREE.MeshStandardMaterial({
    name: 'TireRubber',
    color: '#111827',
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    name: 'WheelRim',
    color: '#cbd5e1',
    roughness: 0.25,
    metalness: 0.85,
  });

  const halfTrack = spec.physics.trackWidth * 0.5;
  const halfBase = spec.physics.wheelbase * 0.5;
  const wheelCoords: Array<[string, number, number]> = [
    ['wheel_fl', -halfTrack, -halfBase],
    ['wheel_fr', halfTrack, -halfBase],
    ['wheel_rl', -halfTrack, halfBase],
    ['wheel_rr', halfTrack, halfBase],
  ];

  for (const [name, wx, wz] of wheelCoords) {
    const wg = new THREE.Group();
    wg.name = name;
    wg.position.set(wx, spec.physics.wheelRadius, wz);
    const tireGeo = new THREE.CylinderGeometry(
      spec.physics.wheelRadius,
      spec.physics.wheelRadius,
      spec.physics.wheelWidth,
      18,
    );
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    const rimGeo = new THREE.CylinderGeometry(
      spec.physics.wheelRadius * 0.62,
      spec.physics.wheelRadius * 0.62,
      spec.physics.wheelWidth * 1.04,
      14,
    );
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wg.add(tire, rim);
    group.add(wg);
  }

  return group;
}

/**
 * Loads raw GLB template for a vehicle class (cached across instances).
 */
export async function loadVehicleTemplate(
  vehicleClass: VehicleClassId,
): Promise<THREE.Group> {
  const spec = getVehicleSpec(vehicleClass);
  const existing = gltfPromiseCache.get(spec.modelUrl);
  if (existing) {
    return existing;
  }

  const promise = new Promise<THREE.Group>((resolve) => {
    loader.load(
      spec.modelUrl,
      (gltf: GLTF) => {
        resolve(gltf.scene);
      },
      undefined,
      () => {
        resolve(buildFallbackGroup(spec));
      },
    );
  });

  gltfPromiseCache.set(spec.modelUrl, promise);
  return promise;
}

export function preloadAllVehicleModels(): void {
  for (const id of VEHICLE_IDS) {
    void loadVehicleTemplate(id);
  }
}

export function clearVehicleModelCache(): void {
  gltfPromiseCache.clear();
}

function isBodyPaintMaterial(mat: THREE.Material, meshName: string): boolean {
  const matName = mat.name.toLowerCase();
  const objName = meshName.toLowerCase();
  if (
    matName.includes('bodypaint') ||
    matName.includes('paint') ||
    matName.includes('carpaint')
  ) {
    return true;
  }
  if (
    objName.includes('spoiler_lip') &&
    !matName.includes('trim') &&
    !matName.includes('glass')
  ) {
    return true;
  }
  return false;
}

function isWheelRimMaterial(mat: THREE.Material): boolean {
  const n = mat.name.toLowerCase();
  return n.includes('wheelrim') || n.includes('rim') || n.includes('alloy');
}

function cloneMaterialAsPhysicalPaint(
  src: THREE.Material,
): THREE.MeshPhysicalMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshPhysicalMaterial({
    name: src.name || 'BodyPaint',
    color: std.color ? std.color.clone() : new THREE.Color('#e11d48'),
    metalness: std.metalness ?? 0.55,
    roughness: std.roughness ?? 0.22,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  return mat;
}

function createRimOverlayMeshes(
  radius: number,
  width: number,
  isLeft: boolean,
  rimMat: THREE.MeshStandardMaterial,
): {
  stock: THREE.Object3D;
  sport5: THREE.Object3D;
  mesh: THREE.Object3D;
  aeroDisc: THREE.Object3D;
} {
  const outerX = (isLeft ? -1 : 1) * (width * 0.53);

  const stock = new THREE.Group();
  stock.name = 'rim_overlay_stock';

  const sport5 = new THREE.Group();
  sport5.name = 'rim_overlay_sport5';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, radius * 0.55, 0.045),
      rimMat,
    );
    spoke.position.set(
      outerX,
      Math.cos(a) * radius * 0.28,
      Math.sin(a) * radius * 0.28,
    );
    spoke.rotation.x = -a;
    sport5.add(spoke);
  }

  const mesh = new THREE.Group();
  mesh.name = 'rim_overlay_mesh';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, radius * 0.58, 0.024),
      rimMat,
    );
    spoke.position.set(
      outerX,
      Math.cos(a) * radius * 0.29,
      Math.sin(a) * radius * 0.29,
    );
    spoke.rotation.x = -a + (i % 2 === 0 ? 0.25 : -0.25);
    mesh.add(spoke);
  }

  const aeroDisc = new THREE.Group();
  aeroDisc.name = 'rim_overlay_aeroDisc';
  const discGeo = new THREE.CylinderGeometry(
    radius * 0.68,
    radius * 0.68,
    0.03,
    20,
  );
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, rimMat);
  disc.position.set(outerX, 0, 0);
  aeroDisc.add(disc);

  return { stock, sport5, mesh, aeroDisc };
}

function wrapWheelNode(
  root: THREE.Group,
  nodeNames: string[],
  fallbackPos: [number, number, number],
  pivotName: string,
  spinName: string,
): { pivot: THREE.Group; spin: THREE.Group; restPos: [number, number, number] } {
  const existing = findNodeByNames(root, nodeNames);
  const pivot = new THREE.Group();
  pivot.name = pivotName;
  const spin = new THREE.Group();
  spin.name = spinName;

  if (existing) {
    // Compute world-aligned local bounding box center relative to root
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(existing);
    const center = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getCenter(center);
    } else {
      center.set(...fallbackPos);
    }

    pivot.position.copy(center);
    root.add(pivot);
    pivot.add(spin);

    // Re-parent wheel while preserving visual alignment centered at (0,0,0) in spin group
    const origWorldPos = new THREE.Vector3();
    existing.getWorldPosition(origWorldPos);
    existing.parent?.remove(existing);
    existing.position.sub(center);
    spin.add(existing);

    return {
      pivot,
      spin,
      restPos: [center.x, center.y, center.z],
    };
  }

  pivot.position.set(...fallbackPos);
  root.add(pivot);
  pivot.add(spin);
  return {
    pivot,
    spin,
    restPos: [...fallbackPos],
  };
}

function collectEmissiveMaterials(
  obj: THREE.Object3D | null,
  fallbackColor: string,
): THREE.MeshStandardMaterial[] {
  const list: THREE.MeshStandardMaterial[] = [];
  if (!obj) return list;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        if (m instanceof THREE.MeshStandardMaterial) {
          list.push(m);
          return m;
        }
        const replacement = new THREE.MeshStandardMaterial({ color: fallbackColor });
        list.push(replacement);
        return replacement;
      });
    } else if (mesh.material) {
      if (mesh.material instanceof THREE.MeshStandardMaterial) {
        list.push(mesh.material);
      } else {
        const replacement = new THREE.MeshStandardMaterial({ color: fallbackColor });
        mesh.material = replacement;
        list.push(replacement);
      }
    }
  });
  return list;
}

function ensureLightNode(
  root: THREE.Group,
  names: string[],
  createName: string,
  pos: [number, number, number],
  size: [number, number, number],
  color: string,
): THREE.Object3D {
  const found = findNodeByNames(root, names);
  if (found) return found;

  const mat = new THREE.MeshStandardMaterial({
    name: createName,
    color,
    emissive: color,
    emissiveIntensity: 0.4,
    roughness: 0.15,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.name = createName;
  mesh.position.set(...pos);
  root.add(mesh);
  return mesh;
}

/**
 * Clones a cached GLB template and wires wheel pivots, lights, materials, and upgrade nodes.
 */
export function prepareVehicleInstance(
  template: THREE.Group,
  vehicleClass: VehicleClassId,
  customization?: Partial<VehicleCustomization>,
): PreparedVehicleRig {
  const spec = getVehicleSpec(vehicleClass);
  const root = template.clone(true);
  root.name = `${vehicleClass}_rig`;

  // Normalize orientation & floor placement if external model differs from canonical bounds
  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  if (!rawBox.isEmpty()) {
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const [targetW, , targetL] = spec.physics.chassisDimensions;
    // Detect if model is oriented sideways (width > length) and rotate 90deg
    if (rawSize.x > rawSize.z * 1.15) {
      root.rotation.y = Math.PI / 2;
      root.updateMatrixWorld(true);
    }
    const postRotBox = new THREE.Box3().setFromObject(root);
    const postSize = new THREE.Vector3();
    postRotBox.getSize(postSize);
    if (postSize.z > 0.1 && postSize.x > 0.1) {
      const scaleZ = targetL / postSize.z;
      const scaleX = targetW / postSize.x;
      const avgScale = (scaleZ + scaleX) * 0.5;
      // Only rescale if significantly off (>12%) to preserve exact generated dimensions
      if (Math.abs(avgScale - 1) > 0.12) {
        root.scale.multiplyScalar(avgScale);
        root.updateMatrixWorld(true);
      }
    }
    const groundedBox = new THREE.Box3().setFromObject(root);
    if (Math.abs(groundedBox.min.y) > 0.03) {
      root.position.y -= groundedBox.min.y;
      root.updateMatrixWorld(true);
    }
  }

  const bodyPaintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const wheelRimMaterials: THREE.MeshStandardMaterial[] = [];
  const clonedMaterialCache = new Map<THREE.Material, THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry = mesh.geometry.clone();
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const mapMat = (src: THREE.Material): THREE.Material => {
      const existingClone = clonedMaterialCache.get(src);
      if (existingClone) return existingClone;

      let cloned: THREE.Material;
      if (isBodyPaintMaterial(src, mesh.name)) {
        const phys = cloneMaterialAsPhysicalPaint(src);
        bodyPaintMaterials.push(phys);
        cloned = phys;
      } else {
        cloned = src.clone();
        if (
          cloned instanceof THREE.MeshStandardMaterial &&
          isWheelRimMaterial(cloned)
        ) {
          wheelRimMaterials.push(cloned);
        }
      }
      clonedMaterialCache.set(src, cloned);
      return cloned;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(mapMat);
    } else if (mesh.material) {
      mesh.material = mapMat(mesh.material);
    }
  });

  // Wrap 4 wheels around their exact bounding-box centers
  const halfTrack = spec.physics.trackWidth * 0.5;
  const halfBase = spec.physics.wheelbase * 0.5;
  const wr = spec.physics.wheelRadius;

  const fl = wrapWheelNode(
    root,
    ['wheel_fl', 'wheel-front-left'],
    [-halfTrack, wr, -halfBase],
    'wheel_pivot_fl',
    'wheel_spin_fl',
  );
  const fr = wrapWheelNode(
    root,
    ['wheel_fr', 'wheel-front-right'],
    [halfTrack, wr, -halfBase],
    'wheel_pivot_fr',
    'wheel_spin_fr',
  );
  const rl = wrapWheelNode(
    root,
    ['wheel_rl', 'wheel-back-left'],
    [-halfTrack, wr, halfBase],
    'wheel_pivot_rl',
    'wheel_spin_rl',
  );
  const rr = wrapWheelNode(
    root,
    ['wheel_rr', 'wheel-back-right'],
    [halfTrack, wr, halfBase],
    'wheel_pivot_rr',
    'wheel_spin_rr',
  );

  // Add customizable rim style overlays on each wheel spin group
  const sharedOverlayRimMat = new THREE.MeshStandardMaterial({
    name: 'WheelRimOverlay',
    color: spec.defaultCustomization.wheelColor,
    metalness: 0.88,
    roughness: 0.22,
  });
  wheelRimMaterials.push(sharedOverlayRimMat);

  const rimOverlays: PreparedVehicleRig['rimOverlays'] = {
    stock: [],
    sport5: [],
    mesh: [],
    aeroDisc: [],
  };

  const wheelSpins: Array<{ spin: THREE.Group; isLeft: boolean }> = [
    { spin: fl.spin, isLeft: true },
    { spin: fr.spin, isLeft: false },
    { spin: rl.spin, isLeft: true },
    { spin: rr.spin, isLeft: false },
  ];
  for (const { spin, isLeft } of wheelSpins) {
    const overlays = createRimOverlayMeshes(
      wr,
      spec.physics.wheelWidth,
      isLeft,
      sharedOverlayRimMat,
    );
    spin.add(overlays.stock, overlays.sport5, overlays.mesh, overlays.aeroDisc);
    rimOverlays.stock.push(overlays.stock);
    rimOverlays.sport5.push(overlays.sport5);
    rimOverlays.mesh.push(overlays.mesh);
    rimOverlays.aeroDisc.push(overlays.aeroDisc);
  }

  // Upgrade nodes
  const spoilerLip = findNodeByNames(root, ['spoiler_lip']);
  const spoilerGt = findNodeByNames(root, ['spoiler_gt', 'spoiler']);
  const aeroStreet = findNodeByNames(root, ['aero_street']);
  const aeroTrack = findNodeByNames(root, ['aero_track']);

  // Lights
  const [w, h, l] = spec.physics.chassisDimensions;
  const lightY = wr + h * 0.28;
  const hlL = ensureLightNode(
    root,
    ['headlight_l'],
    'headlight_l',
    [-w * 0.34, lightY, -l * 0.48],
    [w * 0.2, 0.1, 0.06],
    '#f8fafc',
  );
  const hlR = ensureLightNode(
    root,
    ['headlight_r'],
    'headlight_r',
    [w * 0.34, lightY, -l * 0.48],
    [w * 0.2, 0.1, 0.06],
    '#f8fafc',
  );
  const tlL = ensureLightNode(
    root,
    ['taillight_l'],
    'taillight_l',
    [-w * 0.33, lightY + 0.03, l * 0.48],
    [w * 0.22, 0.09, 0.06],
    '#ef4444',
  );
  const tlR = ensureLightNode(
    root,
    ['taillight_r'],
    'taillight_r',
    [w * 0.33, lightY + 0.03, l * 0.48],
    [w * 0.22, 0.09, 0.06],
    '#ef4444',
  );
  const indL = ensureLightNode(
    root,
    ['indicator_l'],
    'indicator_l',
    [-w * 0.45, lightY, l * 0.46],
    [0.08, 0.08, 0.06],
    '#f59e0b',
  );
  const indR = ensureLightNode(
    root,
    ['indicator_r'],
    'indicator_r',
    [w * 0.45, lightY, l * 0.46],
    [0.08, 0.08, 0.06],
    '#f59e0b',
  );

  // Reverse lights (crisp white rear lenses inboard of taillights)
  const revMat = new THREE.MeshStandardMaterial({
    name: 'ReverseLightEmissive',
    color: '#e2e8f0',
    emissive: '#ffffff',
    emissiveIntensity: 0,
    roughness: 0.15,
  });
  const revL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), revMat);
  revL.position.set(-w * 0.18, lightY + 0.02, l * 0.486);
  const revR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), revMat);
  revR.position.set(w * 0.18, lightY + 0.02, l * 0.486);
  root.add(revL, revR);

  // Nitro exhaust flame cones at rear bumper
  const nitroMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const flameGeo = new THREE.ConeGeometry(0.085, 0.65, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameL = new THREE.Mesh(flameGeo, nitroMat);
  flameL.position.set(-w * 0.24, wr * 0.72, l * 0.52);
  flameL.visible = false;
  const flameR = new THREE.Mesh(flameGeo, nitroMat);
  flameR.position.set(w * 0.24, wr * 0.72, l * 0.52);
  flameR.visible = false;
  root.add(flameL, flameR);

  const rig: PreparedVehicleRig = {
    root,
    wheels: {
      flPivot: fl.pivot,
      frPivot: fr.pivot,
      rlPivot: rl.pivot,
      rrPivot: rr.pivot,
      flSpin: fl.spin,
      frSpin: fr.spin,
      rlSpin: rl.spin,
      rrSpin: rr.spin,
      restPositions: [fl.restPos, fr.restPos, rl.restPos, rr.restPos],
    },
    lights: {
      headlightMats: [
        ...collectEmissiveMaterials(hlL, '#f8fafc'),
        ...collectEmissiveMaterials(hlR, '#f8fafc'),
      ],
      taillightMats: [
        ...collectEmissiveMaterials(tlL, '#ef4444'),
        ...collectEmissiveMaterials(tlR, '#ef4444'),
      ],
      reverseMats: [revMat],
      indicatorLeftMats: collectEmissiveMaterials(indL, '#f59e0b'),
      indicatorRightMats: collectEmissiveMaterials(indR, '#f59e0b'),
      nitroGlowMats: [nitroMat],
    },
    bodyPaintMaterials,
    wheelRimMaterials,
    rimOverlays,
    spoilers: {
      lip: spoilerLip,
      gt: spoilerGt,
    },
    aeroKits: {
      street: aeroStreet,
      track: aeroTrack,
    },
    exhaustGlowMeshes: [flameL, flameR],
  };

  applyVehicleCustomization(rig, {
    ...spec.defaultCustomization,
    ...customization,
  });

  return rig;
}

function getPaintFinishProperties(finish: PaintFinish): {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
} {
  switch (finish) {
    case 'gloss':
      return {
        metalness: 0.22,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        iridescence: 0,
      };
    case 'metallic':
      return {
        metalness: 0.76,
        roughness: 0.22,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        iridescence: 0,
      };
    case 'matte':
      return {
        metalness: 0.1,
        roughness: 0.82,
        clearcoat: 0.0,
        clearcoatRoughness: 0.6,
        iridescence: 0,
      };
    case 'pearl':
      return {
        metalness: 0.48,
        roughness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        iridescence: 0.7,
      };
  }
}

export function applyVehicleCustomization(
  rig: PreparedVehicleRig,
  customization: VehicleCustomization,
): void {
  const finishProps = getPaintFinishProperties(customization.paintFinish);
  for (const mat of rig.bodyPaintMaterials) {
    mat.color.set(customization.bodyColor);
    mat.metalness = finishProps.metalness;
    mat.roughness = finishProps.roughness;
    mat.clearcoat = finishProps.clearcoat;
    mat.clearcoatRoughness = finishProps.clearcoatRoughness;
    mat.iridescence = finishProps.iridescence;
    mat.needsUpdate = true;
  }

  for (const mat of rig.wheelRimMaterials) {
    mat.color.set(customization.wheelColor);
    mat.needsUpdate = true;
  }

  const rimStyles: RimStyle[] = ['stock', 'sport5', 'mesh', 'aeroDisc'];
  for (const style of rimStyles) {
    const visible = customization.rimStyle === style;
    for (const obj of rig.rimOverlays[style]) {
      obj.visible = visible;
    }
  }

  if (rig.spoilers.lip) {
    rig.spoilers.lip.visible = customization.spoilerStyle === 'lip';
  }
  if (rig.spoilers.gt) {
    rig.spoilers.gt.visible = customization.spoilerStyle === 'gtWing';
  }

  if (rig.aeroKits.street) {
    rig.aeroKits.street.visible = customization.aeroKitStyle === 'street';
  }
  if (rig.aeroKits.track) {
    rig.aeroKits.track.visible = customization.aeroKitStyle === 'track';
  }
}
