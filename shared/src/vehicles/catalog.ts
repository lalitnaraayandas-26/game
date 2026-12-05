export type VehicleClassId = 'sports' | 'supercar' | 'muscle' | 'sedan' | 'suv' | 'racing';

export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'pearl';
export type RimStyle = 'stock' | 'sport5' | 'mesh' | 'aeroDisc';
export type SpoilerStyle = 'none' | 'lip' | 'gtWing';
export type AeroKitStyle = 'stock' | 'street' | 'track';

export interface VehicleCustomization {
  bodyColor: string;
  paintFinish: PaintFinish;
  wheelColor: string;
  rimStyle: RimStyle;
  spoilerStyle: SpoilerStyle;
  aeroKitStyle: AeroKitStyle;
}

export interface VehiclePhysicsConfig {
  massKg: number;
  chassisDimensions: [number, number, number]; // width, height, length in meters
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  wheelWidth: number;
  centerOfMassOffset: [number, number, number];
  driveType: 'RWD' | 'AWD' | 'FWD';
  maxEngineTorqueNm: number;
  idleRpm: number;
  redlineRpm: number;
  gearRatios: number[];
  finalDrive: number;
  topSpeedKmh: number;
  brakeForceN: number;
  maxSteerRad: number;
  highSpeedSteerFactor: number;
  lateralGripMu: number;
  driftGripMultiplier: number;
  suspensionRestLength: number;
  suspensionTravel: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  aeroDragCoeff: number;
  downforceCoeff: number;
  nitroTorqueBoost: number;
  nitroCapacitySec: number;
}

export interface VehicleStatsDisplay {
  topSpeed: number;
  acceleration: number;
  handling: number;
  drift: number;
  durability: number;
}

export interface VehicleSpec {
  id: VehicleClassId;
  displayName: string;
  manufacturer: string;
  badgeId: VehicleClassId;
  tagline: string;
  modelUrl: string;
  defaultCustomization: VehicleCustomization;
  physics: VehiclePhysicsConfig;
  statsDisplay: VehicleStatsDisplay;
}

export interface ColorPreset {
  id: string;
  name: string;
  hex: string;
}

export const PAINT_COLOR_PRESETS: ColorPreset[] = [
  { id: 'crimson', name: 'Apex Crimson', hex: '#e11d48' },
  { id: 'cobalt', name: 'Stratos Cobalt', hex: '#0284c7' },
  { id: 'obsidian', name: 'Obsidian Carbon', hex: '#1e293b' },
  { id: 'pearl_white', name: 'Glacier Pearl', hex: '#f1f5f9' },
  { id: 'solar', name: 'Solar Flare', hex: '#f97316' },
  { id: 'emerald', name: 'Circuit Emerald', hex: '#10b981' },
  { id: 'amber', name: 'Gold Rush', hex: '#eab308' },
  { id: 'violet', name: 'Midnight Indigo', hex: '#6366f1' },
];

export const WHEEL_COLOR_PRESETS: ColorPreset[] = [
  { id: 'gunmetal', name: 'Gunmetal', hex: '#1f2937' },
  { id: 'silver', name: 'Brushed Alloy', hex: '#cbd5e1' },
  { id: 'bronze', name: 'Track Bronze', hex: '#b45309' },
  { id: 'gold', name: 'Champagne Gold', hex: '#d97706' },
  { id: 'satin_black', name: 'Satin Black', hex: '#0f172a' },
  { id: 'arctic', name: 'Arctic White', hex: '#e2e8f0' },
];

export const PAINT_FINISH_OPTIONS: { id: PaintFinish; label: string }[] = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
  { id: 'pearl', label: 'Pearl' },
];

export const RIM_STYLE_OPTIONS: { id: RimStyle; label: string }[] = [
  { id: 'stock', label: 'Stock' },
  { id: 'sport5', label: '5-Spoke' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'aeroDisc', label: 'Aero Disc' },
];

export const SPOILER_STYLE_OPTIONS: { id: SpoilerStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'lip', label: 'Lip' },
  { id: 'gtWing', label: 'GT Wing' },
];

export const AERO_KIT_STYLE_OPTIONS: { id: AeroKitStyle; label: string }[] = [
  { id: 'stock', label: 'Stock' },
  { id: 'street', label: 'Street' },
  { id: 'track', label: 'Track' },
];

export const VEHICLE_CATALOG: Record<VehicleClassId, VehicleSpec> = {
  sports: {
    id: 'sports',
    displayName: 'K-77 Apex',
    manufacturer: 'Kurogane Motors',
    badgeId: 'sports',
    tagline: 'Razor-sharp RWD balance engineered for canyon switchbacks and sustained slides.',
    modelUrl: '/assets/models/vehicles/sports.glb',
    defaultCustomization: {
      bodyColor: '#e11d48',
      paintFinish: 'metallic',
      wheelColor: '#1f2937',
      rimStyle: 'sport5',
      spoilerStyle: 'lip',
      aeroKitStyle: 'street',
    },
    physics: {
      massKg: 1340,
      chassisDimensions: [1.86, 1.28, 4.38],
      wheelbase: 2.62,
      trackWidth: 1.56,
      wheelRadius: 0.34,
      wheelWidth: 0.25,
      centerOfMassOffset: [0, -0.22, -0.05],
      driveType: 'RWD',
      maxEngineTorqueNm: 465,
      idleRpm: 900,
      redlineRpm: 8200,
      gearRatios: [3.35, 2.15, 1.54, 1.18, 0.96, 0.78],
      finalDrive: 3.73,
      topSpeedKmh: 248,
      brakeForceN: 16500,
      maxSteerRad: 0.54,
      highSpeedSteerFactor: 0.42,
      lateralGripMu: 1.18,
      driftGripMultiplier: 0.62,
      suspensionRestLength: 0.32,
      suspensionTravel: 0.18,
      suspensionStiffness: 42000,
      suspensionDamping: 4200,
      aeroDragCoeff: 0.31,
      downforceCoeff: 0.35,
      nitroTorqueBoost: 1.38,
      nitroCapacitySec: 5.5,
    },
    statsDisplay: {
      topSpeed: 76,
      acceleration: 78,
      handling: 86,
      drift: 90,
      durability: 70,
    },
  },
  supercar: {
    id: 'supercar',
    displayName: 'V12 Stratos',
    manufacturer: 'Valken Dynamics',
    badgeId: 'supercar',
    tagline: 'Active-aero AWD hyper-coupe built to own straightaways and high-speed sweepers.',
    modelUrl: '/assets/models/vehicles/supercar.glb',
    defaultCustomization: {
      bodyColor: '#0284c7',
      paintFinish: 'pearl',
      wheelColor: '#cbd5e1',
      rimStyle: 'mesh',
      spoilerStyle: 'gtWing',
      aeroKitStyle: 'track',
    },
    physics: {
      massKg: 1420,
      chassisDimensions: [1.98, 1.16, 4.56],
      wheelbase: 2.7,
      trackWidth: 1.66,
      wheelRadius: 0.36,
      wheelWidth: 0.29,
      centerOfMassOffset: [0, -0.25, 0.08],
      driveType: 'AWD',
      maxEngineTorqueNm: 690,
      idleRpm: 1050,
      redlineRpm: 9000,
      gearRatios: [3.18, 2.12, 1.56, 1.21, 0.98, 0.81],
      finalDrive: 3.42,
      topSpeedKmh: 325,
      brakeForceN: 21500,
      maxSteerRad: 0.5,
      highSpeedSteerFactor: 0.38,
      lateralGripMu: 1.34,
      driftGripMultiplier: 0.68,
      suspensionRestLength: 0.28,
      suspensionTravel: 0.14,
      suspensionStiffness: 56000,
      suspensionDamping: 5200,
      aeroDragCoeff: 0.28,
      downforceCoeff: 0.72,
      nitroTorqueBoost: 1.42,
      nitroCapacitySec: 6.0,
    },
    statsDisplay: {
      topSpeed: 98,
      acceleration: 96,
      handling: 90,
      drift: 74,
      durability: 68,
    },
  },
  muscle: {
    id: 'muscle',
    displayName: 'Thunderbolt 440',
    manufacturer: 'Ironforge Auto',
    badgeId: 'muscle',
    tagline: 'Brutal V8 low-end torque with effortless power-oversteer and ironclad presence.',
    modelUrl: '/assets/models/vehicles/muscle.glb',
    defaultCustomization: {
      bodyColor: '#f97316',
      paintFinish: 'gloss',
      wheelColor: '#0f172a',
      rimStyle: 'sport5',
      spoilerStyle: 'lip',
      aeroKitStyle: 'street',
    },
    physics: {
      massKg: 1720,
      chassisDimensions: [1.94, 1.36, 4.78],
      wheelbase: 2.76,
      trackWidth: 1.62,
      wheelRadius: 0.36,
      wheelWidth: 0.27,
      centerOfMassOffset: [0, -0.2, -0.08],
      driveType: 'RWD',
      maxEngineTorqueNm: 680,
      idleRpm: 750,
      redlineRpm: 6800,
      gearRatios: [3.08, 1.98, 1.42, 1.09, 0.88, 0.72],
      finalDrive: 3.55,
      topSpeedKmh: 260,
      brakeForceN: 17500,
      maxSteerRad: 0.52,
      highSpeedSteerFactor: 0.4,
      lateralGripMu: 1.1,
      driftGripMultiplier: 0.56,
      suspensionRestLength: 0.35,
      suspensionTravel: 0.2,
      suspensionStiffness: 44000,
      suspensionDamping: 4300,
      aeroDragCoeff: 0.36,
      downforceCoeff: 0.25,
      nitroTorqueBoost: 1.4,
      nitroCapacitySec: 5.5,
    },
    statsDisplay: {
      topSpeed: 82,
      acceleration: 84,
      handling: 70,
      drift: 94,
      durability: 92,
    },
  },
  sedan: {
    id: 'sedan',
    displayName: 'Solis GT',
    manufacturer: 'Aurelia Automotive',
    badgeId: 'sedan',
    tagline: 'Composed AWD grand tourer offering forgiving stability across city and wet tarmac.',
    modelUrl: '/assets/models/vehicles/sedan.glb',
    defaultCustomization: {
      bodyColor: '#f1f5f9',
      paintFinish: 'pearl',
      wheelColor: '#1f2937',
      rimStyle: 'stock',
      spoilerStyle: 'none',
      aeroKitStyle: 'stock',
    },
    physics: {
      massKg: 1580,
      chassisDimensions: [1.86, 1.42, 4.68],
      wheelbase: 2.78,
      trackWidth: 1.58,
      wheelRadius: 0.35,
      wheelWidth: 0.24,
      centerOfMassOffset: [0, -0.22, -0.02],
      driveType: 'AWD',
      maxEngineTorqueNm: 450,
      idleRpm: 800,
      redlineRpm: 7200,
      gearRatios: [3.42, 2.18, 1.52, 1.14, 0.91, 0.74],
      finalDrive: 3.62,
      topSpeedKmh: 232,
      brakeForceN: 17000,
      maxSteerRad: 0.55,
      highSpeedSteerFactor: 0.46,
      lateralGripMu: 1.2,
      driftGripMultiplier: 0.7,
      suspensionRestLength: 0.36,
      suspensionTravel: 0.22,
      suspensionStiffness: 40000,
      suspensionDamping: 4400,
      aeroDragCoeff: 0.32,
      downforceCoeff: 0.28,
      nitroTorqueBoost: 1.34,
      nitroCapacitySec: 5.0,
    },
    statsDisplay: {
      topSpeed: 72,
      acceleration: 74,
      handling: 82,
      drift: 70,
      durability: 84,
    },
  },
  suv: {
    id: 'suv',
    displayName: 'Ridgeback X8',
    manufacturer: 'TerraPeak Works',
    badgeId: 'suv',
    tagline: 'Long-travel AWD expedition rig built to conquer Kurogane Pass and rural backroads.',
    modelUrl: '/assets/models/vehicles/suv.glb',
    defaultCustomization: {
      bodyColor: '#10b981',
      paintFinish: 'matte',
      wheelColor: '#b45309',
      rimStyle: 'stock',
      spoilerStyle: 'none',
      aeroKitStyle: 'stock',
    },
    physics: {
      massKg: 2150,
      chassisDimensions: [2.04, 1.72, 4.86],
      wheelbase: 2.88,
      trackWidth: 1.7,
      wheelRadius: 0.43,
      wheelWidth: 0.28,
      centerOfMassOffset: [0, -0.28, 0.0],
      driveType: 'AWD',
      maxEngineTorqueNm: 590,
      idleRpm: 720,
      redlineRpm: 6400,
      gearRatios: [3.65, 2.28, 1.58, 1.18, 0.94, 0.76],
      finalDrive: 3.91,
      topSpeedKmh: 210,
      brakeForceN: 19500,
      maxSteerRad: 0.56,
      highSpeedSteerFactor: 0.48,
      lateralGripMu: 1.14,
      driftGripMultiplier: 0.66,
      suspensionRestLength: 0.44,
      suspensionTravel: 0.36,
      suspensionStiffness: 38000,
      suspensionDamping: 3900,
      aeroDragCoeff: 0.41,
      downforceCoeff: 0.18,
      nitroTorqueBoost: 1.36,
      nitroCapacitySec: 6.0,
    },
    statsDisplay: {
      topSpeed: 64,
      acceleration: 70,
      handling: 72,
      drift: 68,
      durability: 98,
    },
  },
  racing: {
    id: 'racing',
    displayName: 'R-Zero Prototype',
    manufacturer: 'Scuderia Nova',
    badgeId: 'racing',
    tagline: 'Featherweight endurance track weapon with slick-tire lateral grip and ruthless downforce.',
    modelUrl: '/assets/models/vehicles/racing.glb',
    defaultCustomization: {
      bodyColor: '#eab308',
      paintFinish: 'gloss',
      wheelColor: '#0f172a',
      rimStyle: 'aeroDisc',
      spoilerStyle: 'gtWing',
      aeroKitStyle: 'track',
    },
    physics: {
      massKg: 1080,
      chassisDimensions: [1.96, 1.06, 4.62],
      wheelbase: 2.74,
      trackWidth: 1.66,
      wheelRadius: 0.35,
      wheelWidth: 0.31,
      centerOfMassOffset: [0, -0.26, 0.04],
      driveType: 'RWD',
      maxEngineTorqueNm: 610,
      idleRpm: 1200,
      redlineRpm: 9500,
      gearRatios: [3.15, 2.15, 1.62, 1.28, 1.04, 0.86],
      finalDrive: 3.55,
      topSpeedKmh: 310,
      brakeForceN: 24000,
      maxSteerRad: 0.48,
      highSpeedSteerFactor: 0.36,
      lateralGripMu: 1.48,
      driftGripMultiplier: 0.72,
      suspensionRestLength: 0.25,
      suspensionTravel: 0.12,
      suspensionStiffness: 68000,
      suspensionDamping: 5800,
      aeroDragCoeff: 0.29,
      downforceCoeff: 0.95,
      nitroTorqueBoost: 1.35,
      nitroCapacitySec: 5.0,
    },
    statsDisplay: {
      topSpeed: 94,
      acceleration: 94,
      handling: 98,
      drift: 76,
      durability: 62,
    },
  },
};

export const VEHICLE_IDS: VehicleClassId[] = [
  'sports',
  'supercar',
  'muscle',
  'sedan',
  'suv',
  'racing',
];

export const VEHICLE_LIST: VehicleSpec[] = VEHICLE_IDS.map((id) => VEHICLE_CATALOG[id]);

export function getVehicleSpec(id: VehicleClassId): VehicleSpec {
  return VEHICLE_CATALOG[id] ?? VEHICLE_CATALOG.sports;
}

export interface VehiclePerformanceUpgrades {
  engineLevel: number; // 0..3
  turboLevel: number; // 0..3
  tiresLevel: number; // 0..3
  brakesLevel: number; // 0..3
  suspensionLevel: number; // 0..3
}

export const DEFAULT_UPGRADES: VehiclePerformanceUpgrades = {
  engineLevel: 0,
  turboLevel: 0,
  tiresLevel: 0,
  brakesLevel: 0,
  suspensionLevel: 0,
};

export const UPGRADE_PART_COSTS = [0, 1200, 2800, 5200] as const;

export const VEHICLE_UNLOCK_PRICES: Record<VehicleClassId, number> = {
  sports: 0,
  sedan: 0,
  muscle: 0,
  suv: 3500,
  supercar: 7500,
  racing: 12000,
};

function clampUpgradeLevel(val: unknown): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
  return Math.max(0, Math.min(3, n));
}

export function applyVehicleUpgrades(
  base: VehiclePhysicsConfig,
  upgrades?: Partial<VehiclePerformanceUpgrades>,
): VehiclePhysicsConfig {
  if (!upgrades) return base;
  const eng = clampUpgradeLevel(upgrades.engineLevel);
  const trb = clampUpgradeLevel(upgrades.turboLevel);
  const tir = clampUpgradeLevel(upgrades.tiresLevel);
  const brk = clampUpgradeLevel(upgrades.brakesLevel);
  const sus = clampUpgradeLevel(upgrades.suspensionLevel);

  return {
    ...base,
    maxEngineTorqueNm: Math.round(base.maxEngineTorqueNm * (1 + eng * 0.08 + trb * 0.05)),
    topSpeedKmh: Math.round(base.topSpeedKmh * (1 + eng * 0.04 + trb * 0.03)),
    nitroTorqueBoost: base.nitroTorqueBoost + trb * 0.06,
    nitroCapacitySec: base.nitroCapacitySec + trb * 0.6,
    lateralGripMu: Number((base.lateralGripMu * (1 + tir * 0.055)).toFixed(3)),
    brakeForceN: Math.round(base.brakeForceN * (1 + brk * 0.09)),
    suspensionStiffness: Math.round(base.suspensionStiffness * (1 + sus * 0.08)),
    suspensionDamping: Math.round(base.suspensionDamping * (1 + sus * 0.07)),
    downforceCoeff: Number((base.downforceCoeff * (1 + sus * 0.08)).toFixed(3)),
  };
}
