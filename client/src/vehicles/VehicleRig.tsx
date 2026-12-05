import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getVehicleSpec,
  type VehicleClassId,
  type VehicleCustomization,
} from '@apex-horizon/shared';
import {
  applyVehicleCustomization,
  loadVehicleTemplate,
  prepareVehicleInstance,
  type PreparedVehicleRig,
} from './VehicleModelLoader';
import { disposeObject3D } from '../engine/disposal';

export interface VehicleRigLiveState {
  steerAngle: number;
  wheelSpin: number;
  suspensionOffsets: [number, number, number, number]; // [FL, FR, RL, RR]
  headlightsOn: boolean;
  braking: boolean;
  reversing: boolean;
  indicator: -1 | 0 | 1;
  nitroActive: boolean;
}

export interface VehicleRigProps {
  vehicleClass: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
  steerAngle?: number;
  wheelSpin?: number;
  suspensionOffsets?: [number, number, number, number];
  headlightsOn?: boolean;
  braking?: boolean;
  reversing?: boolean;
  indicator?: -1 | 0 | 1;
  nitroActive?: boolean;
  enableSpotLight?: boolean;
  castShadow?: boolean;
  /** Optional mutable ref read in useFrame for 60fps zero-re-render animation updates. */
  liveStateRef?: React.RefObject<VehicleRigLiveState | null>;
}

const ZERO_SUSPENSION: [number, number, number, number] = [0, 0, 0, 0];

export function VehicleRig({
  vehicleClass,
  customization,
  steerAngle = 0,
  wheelSpin = 0,
  suspensionOffsets = ZERO_SUSPENSION,
  headlightsOn = false,
  braking = false,
  reversing = false,
  indicator = 0,
  nitroActive = false,
  enableSpotLight = true,
  castShadow = true,
  liveStateRef,
}: VehicleRigProps) {
  const spec = getVehicleSpec(vehicleClass);
  const mergedCustomization = useMemo<VehicleCustomization>(
    () => ({
      ...spec.defaultCustomization,
      ...customization,
    }),
    [spec, customization],
  );

  const [rig, setRig] = useState<PreparedVehicleRig | null>(null);
  const spotLightRef = useRef<THREE.SpotLight | null>(null);
  const spotTargetRef = useRef<THREE.Object3D | null>(null);
  const customizationRef = useRef(mergedCustomization);
  customizationRef.current = mergedCustomization;

  useEffect(() => {
    let cancelled = false;
    let activeRig: PreparedVehicleRig | null = null;
    setRig(null);

    loadVehicleTemplate(vehicleClass).then((template) => {
      if (cancelled) return;
      activeRig = prepareVehicleInstance(
        template,
        vehicleClass,
        customizationRef.current,
      );
      activeRig.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = castShadow;
        }
      });
      setRig(activeRig);
    });

    return () => {
      cancelled = true;
      if (activeRig) {
        disposeObject3D(activeRig.root);
      }
    };
  }, [vehicleClass, castShadow]);

  useEffect(() => {
    if (!rig) return;
    applyVehicleCustomization(rig, mergedCustomization);
  }, [rig, mergedCustomization]);

  useEffect(() => {
    if (spotLightRef.current && spotTargetRef.current) {
      spotLightRef.current.target = spotTargetRef.current;
    }
  }, [rig, enableSpotLight]);

  useFrame(({ clock }) => {
    if (!rig) return;
    const live = liveStateRef?.current;
    const activeSteer = live ? live.steerAngle : steerAngle;
    const activeSpin = live ? live.wheelSpin : wheelSpin;
    const activeSusp = live ? live.suspensionOffsets : suspensionOffsets;
    const activeHeadlights = live ? live.headlightsOn : headlightsOn;
    const activeBraking = live ? live.braking : braking;
    const activeReversing = live ? live.reversing : reversing;
    const activeIndicator = live ? live.indicator : indicator;
    const activeNitro = live ? live.nitroActive : nitroActive;

    const { wheels, lights, exhaustGlowMeshes } = rig;

    // Front wheel steering
    wheels.flPivot.rotation.y = activeSteer;
    wheels.frPivot.rotation.y = activeSteer;

    // 4-wheel rotation (forward = -Z => negative rotation around +X)
    wheels.flSpin.rotation.x = -activeSpin;
    wheels.frSpin.rotation.x = -activeSpin;
    wheels.rlSpin.rotation.x = -activeSpin;
    wheels.rrSpin.rotation.x = -activeSpin;

    // Vertical suspension travel
    wheels.flPivot.position.y = wheels.restPositions[0][1] + activeSusp[0];
    wheels.frPivot.position.y = wheels.restPositions[1][1] + activeSusp[1];
    wheels.rlPivot.position.y = wheels.restPositions[2][1] + activeSusp[2];
    wheels.rrPivot.position.y = wheels.restPositions[3][1] + activeSusp[3];

    // Headlight emissive & single non-shadow-casting SpotLight beam
    const hlIntensity = activeHeadlights ? 3.2 : 0.25;
    for (const mat of lights.headlightMats) {
      mat.emissive.set('#f8fafc');
      mat.emissiveIntensity = hlIntensity;
    }
    if (spotLightRef.current) {
      spotLightRef.current.intensity = activeHeadlights ? 42 : 0;
      if (spotTargetRef.current && spotLightRef.current.target !== spotTargetRef.current) {
        spotLightRef.current.target = spotTargetRef.current;
      }
    }

    // Taillights & brake lights
    const tlIntensity = activeBraking ? 4.4 : activeHeadlights ? 1.45 : 0.25;
    for (const mat of lights.taillightMats) {
      mat.emissive.set('#ef4444');
      mat.emissiveIntensity = tlIntensity;
    }

    // Reverse lights
    const revIntensity = activeReversing ? 3.4 : 0;
    for (const mat of lights.reverseMats) {
      mat.emissiveIntensity = revIntensity;
    }

    // Turn indicators (2.2 Hz blink)
    const blinkOn = Math.floor(clock.elapsedTime * 4.4) % 2 === 0;
    const leftInd = activeIndicator === -1 && blinkOn ? 3.5 : 0.08;
    const rightInd = activeIndicator === 1 && blinkOn ? 3.5 : 0.08;
    for (const mat of lights.indicatorLeftMats) {
      mat.emissive.set('#f59e0b');
      mat.emissiveIntensity = leftInd;
    }
    for (const mat of lights.indicatorRightMats) {
      mat.emissive.set('#f59e0b');
      mat.emissiveIntensity = rightInd;
    }

    // Nitro exhaust glow
    const flicker = 0.8 + Math.sin(clock.elapsedTime * 45) * 0.2;
    for (const mat of lights.nitroGlowMats) {
      mat.opacity = activeNitro ? 0.85 * flicker : 0;
    }
    for (const mesh of exhaustGlowMeshes) {
      mesh.visible = activeNitro;
      if (activeNitro) {
        mesh.scale.set(1, 1, 0.85 + Math.random() * 0.45);
      }
    }
  });

  const [, bodyH, bodyL] = spec.physics.chassisDimensions;
  const beamY = spec.physics.wheelRadius + bodyH * 0.34;
  const beamZ = -bodyL * 0.47;

  return (
    <group name={`vehicle_rig_wrapper_${vehicleClass}`}>
      {rig && <primitive object={rig.root} />}
      {enableSpotLight && (
        <>
          <spotLight
            ref={spotLightRef}
            position={[0, beamY, beamZ]}
            angle={0.58}
            penumbra={0.45}
            distance={68}
            decay={1.4}
            color="#f8fafc"
            intensity={headlightsOn ? 42 : 0}
            castShadow={false}
          />
          <object3D ref={spotTargetRef} position={[0, 0.15, beamZ - 20]} />
        </>
      )}
    </group>
  );
}

export default VehicleRig;
