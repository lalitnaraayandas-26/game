import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  useRapier,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import {
  getRoadDeckHeight,
  getTerrainHeight,
  getTrackById,
  getVehicleSpec,
  type TrackId,
  type VehicleClassId,
  type VehicleCustomization,
} from '@apex-horizon/shared';
import {
  createInitialVehicleState,
  getVisualCenterY,
  getWheelMountsLocal,
  stepVehiclePhysics,
  type VehicleControlsInput,
  type VehicleDynamicState,
  type WheelRaySample,
} from '../physics/vehiclePhysics';
import { useGameStore } from '../state/gameStore';
import { useRaceStore } from '../state/raceStore';
import { useSettingsStore } from '../state/settingsStore';
import { VehicleRig, type VehicleRigLiveState } from './VehicleRig';

export interface AIRivalVehicleProps {
  participantId?: string;
  trackId: TrackId;
  vehicleClass?: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
  initialPosition: [number, number, number];
  initialYaw?: number;
  paceFactor?: number; // 0.8..1.02 competitive skill factor
}

export function AIRivalVehicle({
  participantId = 'ai_rival',
  trackId,
  vehicleClass = 'supercar',
  customization,
  initialPosition,
  initialYaw = 0,
  paceFactor = 0.92,
}: AIRivalVehicleProps) {
  const { rapier, world } = useRapier();
  const rigidBodyRef = useRef<RapierRigidBody | null>(null);

  const spec = getVehicleSpec(vehicleClass);
  const phys = spec.physics;
  const visualCenterY = getVisualCenterY(phys);

  const physStateRef = useRef<VehicleDynamicState>(
    createInitialVehicleState(phys),
  );
  const stuckTimerRef = useRef<number>(0);

  const liveRigRef = useRef<VehicleRigLiveState>({
    steerAngle: 0,
    wheelSpin: 0,
    suspensionOffsets: [0, 0, 0, 0],
    headlightsOn: false,
    braking: false,
    reversing: false,
    indicator: 0,
    nitroActive: false,
  });

  const scratchRef = useRef({
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    invQuat: new THREE.Quaternion(),
    linVel: new THREE.Vector3(),
    angVel: new THREE.Vector3(),
    localLinVel: new THREE.Vector3(),
    localAngVel: new THREE.Vector3(),
    rayOrigin: new THREE.Vector3(),
    rayDir: new THREE.Vector3(),
    worldForce: new THREE.Vector3(),
    worldPoint: new THREE.Vector3(),
    worldTorque: new THREE.Vector3(),
    upVec: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    right: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    toNext: new THREE.Vector3(),
  });

  useEffect(() => {
    const rb = rigidBodyRef.current;
    if (!rb) return;
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, initialYaw, 0),
    );
    rb.setTranslation(
      { x: initialPosition[0], y: initialPosition[1], z: initialPosition[2] },
      true,
    );
    rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    rb.resetForces(true);
    rb.resetTorques(true);
    physStateRef.current = createInitialVehicleState(phys);
    stuckTimerRef.current = 0;
  }, [
    initialPosition[0],
    initialPosition[1],
    initialPosition[2],
    initialYaw,
    phys,
  ]);

  useFrame((_, delta) => {
    const rb = rigidBodyRef.current;
    if (!rb) return;

    const game = useGameStore.getState();
    const race = useRaceStore.getState();
    const settings = useSettingsStore.getState();
    const s = scratchRef.current;

    if (game.isPaused || (game.screen !== 'hud' && game.screen !== 'countdown')) {
      rb.resetForces(true);
      rb.resetTorques(true);
      return;
    }

    const dt = Math.min(0.033, Math.max(0.004, delta));
    const t = rb.translation();
    const r = rb.rotation();
    const lv = rb.linvel();
    const av = rb.angvel();

    s.pos.set(t.x, t.y, t.z);
    s.quat.set(r.x, r.y, r.z, r.w);
    s.invQuat.copy(s.quat).invert();
    s.linVel.set(lv.x, lv.y, lv.z);
    s.angVel.set(av.x, av.y, av.z);

    // Safety net if chunk is still loading
    const terrainY = getTerrainHeight(s.pos.x, s.pos.z);
    if (s.pos.y < terrainY - 3.5) {
      rb.setTranslation({ x: s.pos.x, y: terrainY + 1.2, z: s.pos.z }, true);
      rb.setLinvel({ x: lv.x * 0.5, y: 0, z: lv.z * 0.5 }, true);
    }

    const track = getTrackById(trackId);
    const participant = race.participants[participantId];
    const cpCount = track.checkpoints.length;
    const cpIdx = (participant?.progress.nextCheckpoint ?? 0) % Math.max(1, cpCount);
    const nextCpIdx =
      track.mode === 'sprint'
        ? Math.min(cpCount - 1, cpIdx + 1)
        : (cpIdx + 1) % Math.max(1, cpCount);

    const cp = track.checkpoints[cpIdx];
    const nextCp = track.checkpoints[nextCpIdx];

    let controls: VehicleControlsInput = {
      throttle: 0,
      brake: 1,
      steer: 0,
      handbrake: true,
      nitro: false,
    };

    const isRacing = race.phase === 'racing' && !participant?.progress.finished;
    if (isRacing && cp) {
      s.forward.set(0, 0, -1).applyQuaternion(s.quat);
      s.forward.y = 0;
      s.forward.normalize();
      s.right.set(1, 0, 0).applyQuaternion(s.quat);
      s.right.y = 0;
      s.right.normalize();

      s.toTarget.set(cp.x - s.pos.x, 0, cp.z - s.pos.z);
      const distToTarget = s.toTarget.length();
      if (distToTarget > 0.01) s.toTarget.divideScalar(distToTarget);

      // Signed angle error: positive means target is to the LEFT (-X in local)
      const rightDot = s.toTarget.dot(s.right);
      const forwardDot = s.toTarget.dot(s.forward);
      const headingErr = Math.atan2(-rightDot, Math.max(-0.99, forwardDot));

      // Look-ahead curvature calculation for speed control
      let cornerSeverity = Math.abs(headingErr);
      if (nextCp && nextCp !== cp) {
        s.toNext.set(nextCp.x - cp.x, 0, nextCp.z - cp.z).normalize();
        const turnDot = Math.max(-1, Math.min(1, s.toTarget.dot(s.toNext)));
        const upcomingAngle = Math.acos(turnDot);
        if (distToTarget < 75) {
          cornerSeverity = Math.max(cornerSeverity, upcomingAngle * 0.85);
        }
      }

      const targetSpeedKmh = Math.max(
        52,
        Math.min(
          phys.topSpeedKmh * paceFactor,
          240 * paceFactor - cornerSeverity * 125,
        ),
      );
      const currentSpeedKmh = physStateRef.current.speedKmh;

      const steer = Math.max(-1, Math.min(1, headingErr * 1.95));
      let throttle = 0;
      let brake = 0;
      if (currentSpeedKmh > targetSpeedKmh + 14) {
        brake = Math.min(0.85, (currentSpeedKmh - targetSpeedKmh) / 45);
      } else if (currentSpeedKmh < targetSpeedKmh) {
        throttle = Math.min(1, 0.55 + (targetSpeedKmh - currentSpeedKmh) / 40);
      }

      const nitro =
        cornerSeverity < 0.14 &&
        distToTarget > 70 &&
        currentSpeedKmh < phys.topSpeedKmh * 0.9 &&
        physStateRef.current.nitroRemainingSec > 1.5;

      controls = {
        throttle,
        brake,
        steer,
        handbrake: false,
        nitro,
      };

      // Stuck recovery
      if (currentSpeedKmh < 8) {
        stuckTimerRef.current += dt;
        if (stuckTimerRef.current > 2.6) {
          stuckTimerRef.current = 0;
          const prevIdx =
            track.mode === 'sprint'
              ? Math.max(0, cpIdx - 1)
              : (cpIdx - 1 + cpCount) % cpCount;
          const resetCp = track.checkpoints[prevIdx] ?? cp;
          const q = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(0, resetCp.yaw, 0),
          );
          rb.setTranslation(
            { x: resetCp.x, y: resetCp.y + 1.3, z: resetCp.z },
            true,
          );
          rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
          rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
          rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      } else {
        stuckTimerRef.current = 0;
      }
    }

    s.localLinVel.copy(s.linVel).applyQuaternion(s.invQuat);
    s.localAngVel.copy(s.angVel).applyQuaternion(s.invQuat);

    // 4-wheel raycast
    const mounts = getWheelMountsLocal(phys);
    s.rayDir.set(0, -1, 0).applyQuaternion(s.quat).normalize();
    const maxRayLen = phys.suspensionRestLength + phys.wheelRadius + 0.08;
    const wheelSamples: WheelRaySample[] = [];

    for (let i = 0; i < 4; i++) {
      const m = mounts[i];
      s.rayOrigin.set(m[0], m[1], m[2]).applyQuaternion(s.quat).add(s.pos);
      const ray = new rapier.Ray(
        { x: s.rayOrigin.x, y: s.rayOrigin.y, z: s.rayOrigin.z },
        { x: s.rayDir.x, y: s.rayDir.y, z: s.rayDir.z },
      );
      const hit = world.castRay(
        ray,
        maxRayLen,
        true,
        undefined,
        undefined,
        undefined,
        rb,
      );
      if (hit) {
        const hx = s.rayOrigin.x + s.rayDir.x * hit.timeOfImpact;
        const hy = s.rayOrigin.y + s.rayDir.y * hit.timeOfImpact;
        const hz = s.rayOrigin.z + s.rayDir.z * hit.timeOfImpact;
        wheelSamples.push({
          hit: true,
          hitDistance: hit.timeOfImpact,
          surfaceFriction: getRoadDeckHeight(hx, hy, hz).frictionMultiplier,
        });
      } else {
        wheelSamples.push({
          hit: false,
          hitDistance: maxRayLen,
          surfaceFriction: 1.0,
        });
      }
    }

    const stepResult = stepVehiclePhysics(
      phys,
      physStateRef.current,
      controls,
      wheelSamples as [
        WheelRaySample,
        WheelRaySample,
        WheelRaySample,
        WheelRaySample,
      ],
      [s.localLinVel.x, s.localLinVel.y, s.localLinVel.z],
      [s.localAngVel.x, s.localAngVel.y, s.localAngVel.z],
      dt,
      settings.weather === 'rain',
    );
    physStateRef.current = stepResult.nextState;

    rb.resetForces(true);
    rb.resetTorques(true);

    for (let i = 0; i < 4; i++) {
      const wf = stepResult.wheelForces[i];
      if (!wf.grounded) continue;
      s.worldForce
        .set(wf.forceLocal[0], wf.forceLocal[1], wf.forceLocal[2])
        .applyQuaternion(s.quat);
      s.worldPoint
        .set(wf.mountLocal[0], wf.mountLocal[1], wf.mountLocal[2])
        .applyQuaternion(s.quat)
        .add(s.pos);
      rb.addForceAtPoint(
        { x: s.worldForce.x, y: s.worldForce.y, z: s.worldForce.z },
        { x: s.worldPoint.x, y: s.worldPoint.y, z: s.worldPoint.z },
        true,
      );
    }

    s.worldForce
      .set(
        stepResult.chassisDragForceLocal[0],
        stepResult.chassisDragForceLocal[1] + stepResult.chassisDownforceLocal,
        stepResult.chassisDragForceLocal[2],
      )
      .applyQuaternion(s.quat);
    rb.addForce(
      { x: s.worldForce.x, y: s.worldForce.y, z: s.worldForce.z },
      true,
    );

    s.worldTorque
      .set(
        stepResult.stabilizingTorqueLocal[0],
        stepResult.stabilizingTorqueLocal[1],
        stepResult.stabilizingTorqueLocal[2],
      )
      .applyQuaternion(s.quat);
    s.upVec.set(0, 1, 0).applyQuaternion(s.quat);
    if (s.upVec.y < 0.72) {
      const corrAxis = new THREE.Vector3()
        .crossVectors(s.upVec, new THREE.Vector3(0, 1, 0))
        .multiplyScalar(phys.massKg * 14);
      s.worldTorque.add(corrAxis);
    }
    rb.addTorque(
      { x: s.worldTorque.x, y: s.worldTorque.y, z: s.worldTorque.z },
      true,
    );

    if (race.phase === 'racing') {
      race.recordCheckpoint(participantId, {
        x: s.pos.x,
        y: s.pos.y,
        z: s.pos.z,
      });
    }

    const headlightsOn =
      settings.timeOfDay < 6.2 || settings.timeOfDay > 19.2;
    const liveRig = liveRigRef.current;
    liveRig.steerAngle = stepResult.nextState.steerAngle;
    liveRig.wheelSpin = stepResult.nextState.wheelSpin;
    liveRig.suspensionOffsets = [
      stepResult.wheelForces[0].visualOffsetY,
      stepResult.wheelForces[1].visualOffsetY,
      stepResult.wheelForces[2].visualOffsetY,
      stepResult.wheelForces[3].visualOffsetY,
    ];
    liveRig.headlightsOn = headlightsOn;
    liveRig.braking = stepResult.nextState.braking || controls.brake > 0.2;
    liveRig.reversing = stepResult.nextState.reversing;
    liveRig.nitroActive = stepResult.nextState.nitroActive;
  });

  const [bodyW, bodyH, bodyL] = phys.chassisDimensions;

  return (
    <RigidBody
      ref={rigidBodyRef}
      type="dynamic"
      colliders={false}
      position={initialPosition}
      rotation={[0, initialYaw, 0]}
      ccd
      canSleep={false}
      linearDamping={0.06}
      angularDamping={0.35}
      name={`ai_rival_vehicle_${participantId}`}
    >
      <CuboidCollider
        args={[bodyW * 0.47, bodyH * 0.36, bodyL * 0.48]}
        position={[0, 0.08 + phys.centerOfMassOffset[1] * 0.2, phys.centerOfMassOffset[2]]}
        mass={phys.massKg}
        friction={0.12}
        restitution={0.08}
      />
      <group position={[0, -visualCenterY, 0]}>
        <VehicleRig
          vehicleClass={vehicleClass}
          customization={customization}
          liveStateRef={liveRigRef}
          enableSpotLight
        />
      </group>
    </RigidBody>
  );
}

export default AIRivalVehicle;
