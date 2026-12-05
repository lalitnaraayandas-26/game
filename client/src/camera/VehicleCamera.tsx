import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getTerrainHeight, getVehicleSpec } from '@apex-horizon/shared';
import {
  playerCameraTargets,
  registerPlayerCamera,
} from './cameraRegistry';
import { useGameStore, type CameraMode } from '../state/gameStore';
import { useGarageStore } from '../state/garageStore';
import { inputManager } from '../input/InputManager';

const CAMERA_MODES: CameraMode[] = [
  'chase_near',
  'chase_far',
  'hood',
  'bumper',
  'cockpit',
  'cinematic',
];

export interface VehicleCameraProps {
  slot: 0 | 1;
  fovBase?: number;
}

export function VehicleCamera({ slot, fovBase = 62 }: VehicleCameraProps) {
  const camRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modeIndexRef = useRef<number>(0);
  const smoothedPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 5, 148));
  const smoothedLookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 2.5, 140));
  const initializedRef = useRef(false);

  const mode = useGameStore((s) => s.mode);
  const screen = useGameStore((s) => s.screen);
  const isPaused = useGameStore((s) => s.isPaused);
  const vehicleClass = useGarageStore((s) =>
    slot === 0 ? s.p1Vehicle : s.p2Vehicle,
  );

  // Scratch vectors to avoid allocations in useFrame
  const scratch = useRef({
    forward: new THREE.Vector3(),
    up: new THREE.Vector3(),
    velDir: new THREE.Vector3(),
    lookDir: new THREE.Vector3(),
    desiredPos: new THREE.Vector3(),
    desiredLook: new THREE.Vector3(),
    shakeOffset: new THREE.Vector3(),
  });

  useThree();

  useEffect(() => {
    const cam = camRef.current;
    registerPlayerCamera(slot, cam);
    return () => {
      registerPlayerCamera(slot, null);
    };
  }, [slot]);

  useFrame(({ camera, clock }, delta) => {
    const cam = camRef.current;
    if (!cam) return;

    const dt = Math.min(0.05, Math.max(0.001, delta));
    const target = playerCameraTargets[slot];
    const gameplayActive =
      (screen === 'hud' || screen === 'countdown') && !isPaused;

    // Cycle camera mode on key press
    if (
      gameplayActive &&
      inputManager.consumeActionJustPressed(slot, 'camera', mode)
    ) {
      modeIndexRef.current = (modeIndexRef.current + 1) % CAMERA_MODES.length;
      const nextMode = CAMERA_MODES[modeIndexRef.current];
      target.cameraMode = nextMode;
      useGameStore.getState().setPlayerTelemetry(slot, {
        cameraMode: nextMode,
      });
    }

    const activeCamMode = CAMERA_MODES[modeIndexRef.current];
    const spec = getVehicleSpec(vehicleClass);
    const [, bodyH, bodyL] = spec.physics.chassisDimensions;
    const bodyW = spec.physics.chassisDimensions[0];
    const s = scratch.current;

    // Chassis world forward (-Z) and up (+Y)
    s.forward.set(0, 0, -1).applyQuaternion(target.quaternion).normalize();
    s.up.set(0, 1, 0).applyQuaternion(target.quaternion).normalize();

    if (!initializedRef.current) {
      smoothedPosRef.current
        .copy(target.position)
        .addScaledVector(s.forward, -6.2)
        .add(new THREE.Vector3(0, 2.3, 0));
      smoothedLookAtRef.current
        .copy(target.position)
        .addScaledVector(s.forward, 4.0);
      initializedRef.current = true;
    }

    const speedRatio = Math.min(1, target.speedKmh / 280);
    let targetFov = fovBase;

    if (activeCamMode === 'hood') {
      // Mounted above hood looking forward over front fenders
      s.desiredPos
        .copy(target.position)
        .addScaledVector(s.forward, 0.35)
        .addScaledVector(s.up, bodyH * 0.45 + 0.12);
      s.desiredLook
        .copy(target.position)
        .addScaledVector(s.forward, 18)
        .addScaledVector(s.up, bodyH * 0.25);

      smoothedPosRef.current.copy(s.desiredPos);
      smoothedLookAtRef.current.copy(s.desiredLook);
      targetFov = fovBase + 4 + speedRatio * 10 + (target.nitroActive ? 5 : 0);
    } else if (activeCamMode === 'bumper') {
      // Low asphalt-level speed camera
      s.desiredPos
        .copy(target.position)
        .addScaledVector(s.forward, bodyL * 0.49)
        .addScaledVector(s.up, -bodyH * 0.14);
      s.desiredLook
        .copy(target.position)
        .addScaledVector(s.forward, 22)
        .addScaledVector(s.up, -0.05);

      smoothedPosRef.current.copy(s.desiredPos);
      smoothedLookAtRef.current.copy(s.desiredLook);
      targetFov = fovBase + 8 + speedRatio * 12 + (target.nitroActive ? 6 : 0);
    } else if (activeCamMode === 'cockpit') {
      // Interior driver-seat perspective looking through the windshield
      const right = s.velDir.crossVectors(s.forward, s.up).normalize();
      s.desiredPos
        .copy(target.position)
        .addScaledVector(s.forward, -0.08)
        .addScaledVector(s.up, bodyH * 0.27)
        .addScaledVector(right, -bodyW * 0.17);
      s.desiredLook
        .copy(s.desiredPos)
        .addScaledVector(s.forward, 20)
        .addScaledVector(s.up, -0.08);

      smoothedPosRef.current.copy(s.desiredPos);
      smoothedLookAtRef.current.copy(s.desiredLook);
      targetFov = fovBase + 5 + speedRatio * 9 + (target.nitroActive ? 4 : 0);
    } else if (activeCamMode === 'cinematic') {
      // Dynamic sweeping aerial / trackside cinematic camera
      const orbitAngle = Math.sin(clock.elapsedTime * 0.38) * 0.65;
      const cosA = Math.cos(orbitAngle);
      const sinA = Math.sin(orbitAngle);
      s.lookDir
        .set(
          s.forward.x * cosA - s.forward.z * sinA,
          0,
          s.forward.x * sinA + s.forward.z * cosA,
        )
        .normalize();

      const camDist = 9.5 + speedRatio * 3.5;
      const camHeight = 3.8 + Math.sin(clock.elapsedTime * 0.52) * 1.1;
      s.desiredPos
        .copy(target.position)
        .addScaledVector(s.lookDir, -camDist)
        .add(new THREE.Vector3(0, camHeight, 0));

      const groundY = getTerrainHeight(s.desiredPos.x, s.desiredPos.z);
      if (s.desiredPos.y < groundY + 1.4) {
        s.desiredPos.y = groundY + 1.4;
      }

      s.desiredLook
        .copy(target.position)
        .addScaledVector(s.forward, 3.0)
        .add(new THREE.Vector3(0, 0.7, 0));

      const posAlpha = 1 - Math.exp(-4.5 * dt);
      const lookAlpha = 1 - Math.exp(-8.0 * dt);
      smoothedPosRef.current.lerp(s.desiredPos, posAlpha);
      smoothedLookAtRef.current.lerp(s.desiredLook, lookAlpha);
      targetFov = fovBase - 4 + speedRatio * 10 + (target.nitroActive ? 4 : 0);
    } else {
      // Chase Near / Chase Far with drift look-ahead & terrain clearance
      const isFar = activeCamMode === 'chase_far';
      const dist = isFar ? 9.0 : 6.2;
      const height = isFar ? 3.4 : 2.3;

      // Blend chassis forward with horizontal velocity vector during drifts
      s.lookDir.copy(s.forward);
      const horizSpeed = Math.hypot(target.velocity.x, target.velocity.z);
      if (horizSpeed > 6) {
        s.velDir.set(target.velocity.x, 0, target.velocity.z).normalize();
        const driftBlend = Math.min(0.42, Math.abs(target.slipAngleDeg) / 90);
        s.lookDir.lerp(s.velDir, 0.22 + driftBlend).normalize();
      }
      // Keep chase horizon level even on steep climbs
      s.lookDir.y = Math.max(-0.22, Math.min(0.22, s.forward.y * 0.55));
      s.lookDir.normalize();

      s.desiredPos
        .copy(target.position)
        .addScaledVector(s.lookDir, -dist)
        .add(new THREE.Vector3(0, height, 0));

      const groundY = getTerrainHeight(s.desiredPos.x, s.desiredPos.z);
      if (s.desiredPos.y < groundY + 0.9) {
        s.desiredPos.y = groundY + 0.9;
      }

      s.desiredLook
        .copy(target.position)
        .addScaledVector(s.lookDir, 5.5)
        .add(new THREE.Vector3(0, 0.85, 0));

      const posAlpha = 1 - Math.exp(-9.5 * dt);
      const lookAlpha = 1 - Math.exp(-13.0 * dt);
      smoothedPosRef.current.lerp(s.desiredPos, posAlpha);
      smoothedLookAtRef.current.lerp(s.desiredLook, lookAlpha);

      targetFov =
        (isFar ? 65 : fovBase) +
        speedRatio * 14 +
        (target.nitroActive ? 5 : 0);
    }

    // Apply decaying collision camera shake
    s.shakeOffset.set(0, 0, 0);
    if (target.shakeAmount > 0.002) {
      const t = clock.elapsedTime * 55;
      s.shakeOffset.set(
        Math.sin(t * 1.13) * target.shakeAmount * 0.26,
        Math.cos(t * 1.71) * target.shakeAmount * 0.2,
        Math.sin(t * 0.89) * target.shakeAmount * 0.18,
      );
      target.shakeAmount *= Math.exp(-9.0 * dt);
    } else {
      target.shakeAmount = 0;
    }

    cam.position.copy(smoothedPosRef.current).add(s.shakeOffset);
    cam.lookAt(smoothedLookAtRef.current);
    cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-8 * dt));
    cam.updateProjectionMatrix();

    // In 1P mode, keep R3F's active default camera synchronized so default pipeline / EffectComposer matches
    if (slot === 0 && mode !== 'local_multiplayer' && camera !== cam) {
      camera.position.copy(cam.position);
      camera.quaternion.copy(cam.quaternion);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = cam.fov;
        camera.near = cam.near;
        camera.far = cam.far;
        camera.updateProjectionMatrix();
      }
    }
  });

  return (
    <perspectiveCamera
      ref={camRef}
      fov={fovBase}
      near={0.25}
      far={2600}
      position={[0, 5, 148]}
    />
  );
}

export default VehicleCamera;
