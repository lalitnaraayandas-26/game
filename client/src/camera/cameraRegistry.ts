import * as THREE from 'three';
import type { CameraMode } from '../state/gameStore';

export interface CameraRegistry {
  camera1: THREE.PerspectiveCamera | null;
  camera2: THREE.PerspectiveCamera | null;
}

export interface PlayerCameraTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
  speedKmh: number;
  slipAngleDeg: number;
  nitroActive: boolean;
  shakeAmount: number;
  cameraMode: CameraMode;
}

export const cameraRegistry: CameraRegistry = {
  camera1: null,
  camera2: null,
};

export const playerCameraTargets: Record<0 | 1, PlayerCameraTarget> = {
  0: {
    position: new THREE.Vector3(0, 2.6, 140),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    speedKmh: 0,
    slipAngleDeg: 0,
    nitroActive: false,
    shakeAmount: 0,
    cameraMode: 'chase_near',
  },
  1: {
    position: new THREE.Vector3(4, 2.6, 144),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    speedKmh: 0,
    slipAngleDeg: 0,
    nitroActive: false,
    shakeAmount: 0,
    cameraMode: 'chase_near',
  },
};

export function registerPlayerCamera(
  slot: 0 | 1,
  camera: THREE.PerspectiveCamera | null,
): void {
  if (slot === 0) {
    cameraRegistry.camera1 = camera;
  } else {
    cameraRegistry.camera2 = camera;
  }
}

export function getPlayerCamera(slot: 0 | 1): THREE.PerspectiveCamera | null {
  return slot === 0 ? cameraRegistry.camera1 : cameraRegistry.camera2;
}

export function triggerCameraShake(slot: 0 | 1, intensity: number): void {
  const target = playerCameraTargets[slot];
  target.shakeAmount = Math.min(1.0, Math.max(target.shakeAmount, intensity));
}
