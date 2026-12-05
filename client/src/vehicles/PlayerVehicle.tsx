import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  CuboidCollider,
  RigidBody,
  useRapier,
  type ContactForcePayload,
  type RapierRigidBody,
} from '@react-three/rapier';
import * as THREE from 'three';
import {
  applyVehicleUpgrades,
  createInitialDriftState,
  getRoadDeckHeight,
  getSurfaceProperties,
  getTerrainHeight,
  getTrackById,
  getVehicleSpec,
  stepDriftScoring,
  type DriftState,
  type VehicleClassId,
  type VehicleCustomization,
} from '@apex-horizon/shared';
import {
  createInitialVehicleState,
  getVisualCenterY,
  getWheelMountsLocal,
  stepVehiclePhysics,
  type VehicleDynamicState,
  type WheelRaySample,
} from '../physics/vehiclePhysics';
import { inputManager } from '../input/InputManager';
import { soundEngine } from '../audio/SoundEngine';
import { useGameStore } from '../state/gameStore';
import { useGarageStore } from '../state/garageStore';
import { useRaceStore } from '../state/raceStore';
import { useMultiplayerStore } from '../state/multiplayerStore';
import { useSettingsStore } from '../state/settingsStore';
import { playerCameraTargets, triggerCameraShake } from '../camera/cameraRegistry';
import { VehicleRig, type VehicleRigLiveState } from './VehicleRig';
import {
  VehicleParticles,
  type VehicleParticleSignal,
} from './VehicleParticles';

export interface PlayerPoseSample {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  steerAngle: number;
  wheelSpin: number;
  speedKmh: number;
  rpmNormalized: number;
  braking: boolean;
  reversing: boolean;
  headlights: boolean;
  nitroActive: boolean;
  indicator: -1 | 0 | 1;
  driftScore: number;
}

export interface PlayerVehicleProps {
  slot: 0 | 1;
  participantId?: string;
  initialPosition: [number, number, number];
  initialYaw?: number;
  vehicleClass?: VehicleClassId;
  customization?: Partial<VehicleCustomization>;
  onPoseSample?: (sample: PlayerPoseSample) => void;
}

export function PlayerVehicle({
  slot,
  participantId,
  initialPosition,
  initialYaw = 0,
  vehicleClass: vehicleClassProp,
  customization: customizationProp,
  onPoseSample,
}: PlayerVehicleProps) {
  const { rapier, world } = useRapier();
  const rigidBodyRef = useRef<RapierRigidBody | null>(null);

  const storeVehicle = useGarageStore((s) =>
    slot === 0 ? s.p1Vehicle : s.p2Vehicle,
  );
  const storeCustomization = useGarageStore((s) =>
    slot === 0 ? s.customizations[storeVehicle] : s.p2Customizations[storeVehicle],
  );
  const storeUpgrades = useGarageStore((s) => s.upgrades[storeVehicle]);

  const vehicleClass = vehicleClassProp ?? storeVehicle;
  const customization = customizationProp ?? storeCustomization;
  const spec = getVehicleSpec(vehicleClass);
  const phys = useMemo(
    () =>
      slot === 0
        ? applyVehicleUpgrades(spec.physics, storeUpgrades)
        : spec.physics,
    [slot, spec.physics, storeUpgrades],
  );
  const visualCenterY = getVisualCenterY(phys);

  const physStateRef = useRef<VehicleDynamicState>(
    createInitialVehicleState(phys),
  );
  const driftStateRef = useRef<DriftState>(createInitialDriftState());
  const indicatorRef = useRef<-1 | 0 | 1>(0);
  const localHeadlightsRef = useRef<boolean>(false);
  const pendingImpactRef = useRef<number>(0);
  const lastTeleportSeqRef = useRef<number>(0);
  const telemetryTimerRef = useRef<number>(0);
  const poseTimerRef = useRef<number>(0);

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

  const particleSignalRef = useRef<VehicleParticleSignal>({
    worldPos: new THREE.Vector3(...initialPosition),
    worldQuat: new THREE.Quaternion(),
    speedKmh: 0,
    slipIntensity: 0,
    handbrake: false,
    nitroActive: false,
    rpmNormalized: 0,
    surfaceType: 'asphalt',
    isRaining: false,
    impactImpulse: 0,
    groundedWheels: 4,
  });

  // Scratch Three.js math objects for zero-GC useFrame
  const scratchRef = useRef({
    pos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    invQuat: new THREE.Quaternion(),
    euler: new THREE.Euler(0, 0, 0, 'YXZ'),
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
  });

  const resolvedParticipantId = participantId ?? (slot === 0 ? 'p1' : 'p2');

  // Re-initialize physics state when vehicle class changes
  useEffect(() => {
    physStateRef.current = createInitialVehicleState(phys);
    driftStateRef.current = createInitialDriftState();
  }, [phys]);

  // Apply initial spawn pose when initialPosition/yaw change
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
    driftStateRef.current = createInitialDriftState();
    useGameStore.getState().setFocusPosition(slot, initialPosition);
  }, [
    initialPosition[0],
    initialPosition[1],
    initialPosition[2],
    initialYaw,
    slot,
    phys,
  ]);

  // Silence engine when unmounting
  useEffect(() => {
    return () => {
      soundEngine.silenceEngine(slot);
    };
  }, [slot]);

  const handleContactForce = (payload: ContactForcePayload) => {
    const impulse = payload.totalForceMagnitude / 60;
    if (impulse > 500) {
      pendingImpactRef.current = Math.max(pendingImpactRef.current, impulse);
      soundEngine.playCollision(impulse);
      triggerCameraShake(slot, Math.min(1, (impulse - 500) / 3500));
    }
  };

  useFrame((_, delta) => {
    const rb = rigidBodyRef.current;
    if (!rb) return;

    const game = useGameStore.getState();
    const race = useRaceStore.getState();
    const settings = useSettingsStore.getState();
    const s = scratchRef.current;

    // Handle pending teleport / warp request
    const tpReq = game.teleportRequest;
    if (
      tpReq &&
      tpReq.slot === slot &&
      tpReq.seq !== lastTeleportSeqRef.current
    ) {
      lastTeleportSeqRef.current = tpReq.seq;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, tpReq.yaw, 0),
      );
      rb.setTranslation(
        { x: tpReq.position[0], y: tpReq.position[1], z: tpReq.position[2] },
        true,
      );
      rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      rb.resetForces(true);
      rb.resetTorques(true);
      physStateRef.current = createInitialVehicleState(phys);
      game.clearTeleportRequest(tpReq.seq);
    }

    const t = rb.translation();
    const r = rb.rotation();
    const lv = rb.linvel();
    const av = rb.angvel();

    s.pos.set(t.x, t.y, t.z);
    s.quat.set(r.x, r.y, r.z, r.w);
    s.invQuat.copy(s.quat).invert();
    s.linVel.set(lv.x, lv.y, lv.z);
    s.angVel.set(av.x, av.y, av.z);
    s.euler.setFromQuaternion(s.quat, 'YXZ');

    // Safety net if car ever drops beneath terrain during chunk streaming
    const minGroundY = getTerrainHeight(s.pos.x, s.pos.z);
    if (s.pos.y < minGroundY - 3.5) {
      rb.setTranslation({ x: s.pos.x, y: minGroundY + 1.2, z: s.pos.z }, true);
      rb.setLinvel({ x: lv.x * 0.5, y: 0, z: lv.z * 0.5 }, true);
    }

    // Update non-reactive focus position & camera target
    game.setFocusPosition(slot, [s.pos.x, s.pos.y, s.pos.z]);

    const camTarget = playerCameraTargets[slot];
    camTarget.position.copy(s.pos);
    camTarget.quaternion.copy(s.quat);
    camTarget.velocity.copy(s.linVel);

    // Pause / non-gameplay handling
    const inGameplayScreen = game.screen === 'hud' || game.screen === 'countdown';
    if (game.isPaused || !inGameplayScreen) {
      rb.resetForces(true);
      rb.resetTorques(true);
      soundEngine.silenceEngine(slot);
      return;
    }

    const dt = Math.min(0.033, Math.max(0.004, delta));
    const isCountdown =
      game.screen === 'countdown' || race.phase === 'countdown';
    const isFinished = race.phase === 'finished';

    // Edge-triggered toggles (headlights, indicators, reset)
    if (inputManager.consumeActionJustPressed(slot, 'headlights', game.mode)) {
      if (slot === 0) {
        game.toggleHeadlights();
      } else {
        localHeadlightsRef.current = !localHeadlightsRef.current;
      }
    }
    const headlightsOn =
      slot === 0
        ? useGameStore.getState().headlightsOn ||
          settings.timeOfDay < 6.2 ||
          settings.timeOfDay > 19.2
        : localHeadlightsRef.current ||
          settings.timeOfDay < 6.2 ||
          settings.timeOfDay > 19.2;

    if (inputManager.consumeActionJustPressed(slot, 'indicatorLeft', game.mode)) {
      indicatorRef.current = indicatorRef.current === -1 ? 0 : -1;
    }
    if (inputManager.consumeActionJustPressed(slot, 'indicatorRight', game.mode)) {
      indicatorRef.current = indicatorRef.current === 1 ? 0 : 1;
    }

    if (
      !isCountdown &&
      inputManager.consumeActionJustPressed(slot, 'reset', game.mode)
    ) {
      const terrainY = getTerrainHeight(s.pos.x, s.pos.z);
      const roadDeck = getRoadDeckHeight(s.pos.x, s.pos.y, s.pos.z);
      const surfaceY = roadDeck.onRoad ? roadDeck.surfaceY : terrainY;
      let resetPos: [number, number, number] = [s.pos.x, surfaceY + 1.4, s.pos.z];
      let resetYaw = s.euler.y;

      const isFreeRoamReset =
        game.mode === 'free_roam' ||
        (game.mode === 'local_multiplayer' &&
          Object.keys(race.participants).length === 0);

      if (!isFreeRoamReset) {
        if (game.mode === 'online_multiplayer') {
          const mp = useMultiplayerStore.getState();
          const track = getTrackById(mp.trackId || game.selectedTrackId);
          const mpPlayer = mp.players[resolvedParticipantId];
          const nextCp = mpPlayer?.nextCheckpoint ?? 0;
          const slotIdx = mpPlayer?.slotIndex ?? 0;
          const hasPassedCp = mpPlayer
            ? mpPlayer.nextCheckpoint > 0 || mpPlayer.lap > 0
            : false;
          if (hasPassedCp && track.checkpoints.length > 0) {
            const lastCpIdx =
              (nextCp - 1 + track.checkpoints.length) %
              track.checkpoints.length;
            const cp = track.checkpoints[lastCpIdx];
            resetPos = [cp.x, cp.y + 1.4, cp.z];
            resetYaw = cp.yaw;
          } else {
            const sp = track.spawnSlots[slotIdx] ?? track.spawnSlots[0];
            resetPos = [sp.x, sp.y + 0.6, sp.z];
            resetYaw = sp.yaw;
          }
        } else {
          const track = getTrackById(game.selectedTrackId);
          const participant = race.participants[resolvedParticipantId];
          const passedCount = participant?.progress.totalCheckpointsPassed ?? 0;
          if (passedCount > 0 && track.checkpoints.length > 0) {
            const lastCpIdx =
              (participant!.progress.nextCheckpoint -
                1 +
                track.checkpoints.length) %
              track.checkpoints.length;
            const cp = track.checkpoints[lastCpIdx];
            resetPos = [cp.x, cp.y + 1.4, cp.z];
            resetYaw = cp.yaw;
          } else {
            const sp = track.spawnSlots[slot] ?? track.spawnSlots[0];
            resetPos = [sp.x, sp.y + 0.6, sp.z];
            resetYaw = sp.yaw;
          }
        }
      }
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, resetYaw, 0),
      );
      rb.setTranslation(
        { x: resetPos[0], y: resetPos[1], z: resetPos[2] },
        true,
      );
      rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      rb.resetForces(true);
      rb.resetTorques(true);
      physStateRef.current = createInitialVehicleState(phys);
      return;
    }

    // Gather driving controls (locked during countdown / finished)
    const controls =
      isCountdown || isFinished
        ? {
            throttle: 0,
            brake: 1,
            steer: 0,
            handbrake: true,
            nitro: false,
            transmissionMode: settings.transmissionMode,
            manualShiftDelta: 0 as const,
          }
        : {
            ...inputManager.getPlayerControls(slot, game.mode),
            ...inputManager.getTransmissionInput(slot, game.mode),
          };

    // Local velocity & angular velocity
    s.localLinVel.copy(s.linVel).applyQuaternion(s.invQuat);
    s.localAngVel.copy(s.angVel).applyQuaternion(s.invQuat);

    // 4-wheel Rapier raycasts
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
        const hitX = s.rayOrigin.x + s.rayDir.x * hit.timeOfImpact;
        const hitY = s.rayOrigin.y + s.rayDir.y * hit.timeOfImpact;
        const hitZ = s.rayOrigin.z + s.rayDir.z * hit.timeOfImpact;
        const deck = getRoadDeckHeight(hitX, hitY, hitZ);
        const surf = getSurfaceProperties(deck, settings.weather === 'rain');
        wheelSamples.push({
          hit: true,
          hitDistance: hit.timeOfImpact,
          surfaceFriction: surf.frictionMultiplier,
          surfaceType: surf.surfaceType,
          rollingResistanceN: surf.rollingResistanceN,
        });
      } else {
        wheelSamples.push({
          hit: false,
          hitDistance: maxRayLen,
          surfaceFriction: 1.0,
          surfaceType: 'dirt',
          rollingResistanceN: 95,
        });
      }
    }

    // Step pure vehicle physics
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

    // Apply forces to Rapier RigidBody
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

    // Aero drag + downforce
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

    // Yaw stabilizing torque + upright roll guard if excessively tilted
    s.worldTorque
      .set(
        stepResult.stabilizingTorqueLocal[0],
        stepResult.stabilizingTorqueLocal[1],
        stepResult.stabilizingTorqueLocal[2],
      )
      .applyQuaternion(s.quat);

    s.upVec.set(0, 1, 0).applyQuaternion(s.quat);
    if (s.upVec.y < 0.72) {
      // Gently pull chassis upright if tipped heavily on curbs/slopes
      const corrAxis = new THREE.Vector3()
        .crossVectors(s.upVec, new THREE.Vector3(0, 1, 0))
        .multiplyScalar(phys.massKg * 14);
      s.worldTorque.add(corrAxis);
    }
    rb.addTorque(
      { x: s.worldTorque.x, y: s.worldTorque.y, z: s.worldTorque.z },
      true,
    );

    // Update live 3D wheel & light rig (zero React re-renders)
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
    liveRig.braking = stepResult.nextState.braking || controls.handbrake;
    liveRig.reversing = stepResult.nextState.reversing;
    liveRig.indicator = indicatorRef.current;
    liveRig.nitroActive = stepResult.nextState.nitroActive;

    // Update camera target metadata
    camTarget.speedKmh = stepResult.nextState.speedKmh;
    camTarget.slipAngleDeg = stepResult.nextState.slipAngleDeg;
    camTarget.nitroActive = stepResult.nextState.nitroActive;

    // Drift scoring
    const impactImpulse = pendingImpactRef.current;
    pendingImpactRef.current = 0;

    // Update GPU particle emitter signal
    const psig = particleSignalRef.current;
    psig.worldPos.copy(s.pos);
    psig.worldQuat.copy(s.quat);
    psig.speedKmh = stepResult.nextState.speedKmh;
    psig.slipIntensity = stepResult.nextState.lateralSlipIntensity;
    psig.handbrake = controls.handbrake;
    psig.nitroActive = stepResult.nextState.nitroActive;
    psig.rpmNormalized = stepResult.nextState.rpmNormalized;
    psig.surfaceType = stepResult.nextState.surfaceType;
    psig.isRaining = settings.weather === 'rain';
    psig.impactImpulse = impactImpulse;
    psig.groundedWheels = stepResult.groundedCount;
    const trackMode = getTrackById(game.selectedTrackId).mode;
    const isDriftPark =
      game.mode === 'drift' ||
      (game.mode === 'local_multiplayer' && trackMode === 'drift') ||
      (s.pos.x < -460 && s.pos.z > 460 && s.pos.z < 960);
    driftStateRef.current = stepDriftScoring(driftStateRef.current, {
      dt,
      speedKmh: stepResult.nextState.speedKmh,
      slipAngleDeg: stepResult.nextState.slipAngleDeg,
      groundedWheels: stepResult.groundedCount,
      impactImpulse,
      clippingZoneBonus: isDriftPark ? 1.5 : 1.0,
    });

    // Race checkpoint & drift score evaluation
    if (race.phase === 'racing') {
      const cpRes = race.recordCheckpoint(resolvedParticipantId, {
        x: s.pos.x,
        y: s.pos.y,
        z: s.pos.z,
      });
      if (cpRes?.completedLap) {
        soundEngine.playLapFanfare();
      } else if (cpRes?.passedCheckpoint) {
        soundEngine.playCheckpointChime();
      }

      if (
        game.mode === 'drift' ||
        game.mode === 'online_multiplayer' ||
        (game.mode === 'local_multiplayer' && trackMode === 'drift')
      ) {
        race.updateDriftScore(
          resolvedParticipantId,
          driftStateRef.current.totalScore +
            Math.round(
              driftStateRef.current.pendingScore *
                driftStateRef.current.multiplier,
            ),
        );
      }
    }

    // Audio synthesis updates
    soundEngine.updateEngine(
      slot,
      stepResult.nextState.rpmNormalized,
      controls.throttle,
      vehicleClass,
      game.mode === 'local_multiplayer',
      stepResult.nextState.nitroActive,
    );
    if (slot === 0) {
      soundEngine.updateScreech(
        stepResult.nextState.lateralSlipIntensity,
        stepResult.nextState.speedKmh,
      );
      soundEngine.updateAmbience(
        stepResult.nextState.speedKmh,
        settings.weather === 'rain',
      );
    }

    // Throttled HUD telemetry sync (~15 Hz)
    telemetryTimerRef.current += dt;
    if (telemetryTimerRef.current >= 0.066) {
      telemetryTimerRef.current = 0;
      game.setPlayerTelemetry(slot, {
        speedKmh: Math.round(stepResult.nextState.speedKmh),
        rpm: Math.round(stepResult.nextState.rpm),
        rpmNormalized: stepResult.nextState.rpmNormalized,
        gear: stepResult.nextState.gear,
        nitroNormalized:
          stepResult.nextState.nitroRemainingSec /
          Math.max(0.1, phys.nitroCapacitySec),
        nitroActive: stepResult.nextState.nitroActive,
        slipAngleDeg: Math.round(stepResult.nextState.slipAngleDeg),
        isDrifting: driftStateRef.current.isDrifting,
        pendingDriftScore: Math.round(
          driftStateRef.current.pendingScore * driftStateRef.current.multiplier,
        ),
        driftMultiplier: driftStateRef.current.multiplier,
        totalDriftScore: driftStateRef.current.totalScore,
        headlightsOn,
        braking: liveRig.braking,
        reversing: liveRig.reversing,
        indicator: indicatorRef.current,
        cameraMode: camTarget.cameraMode,
        surfaceType: stepResult.nextState.surfaceType,
        gamepadConnected: inputManager.isGamepadConnected(slot),
        position: [s.pos.x, s.pos.y, s.pos.z],
        yaw: s.euler.y,
        groundedWheels: stepResult.groundedCount,
      });
    }

    // Throttled multiplayer pose sample (~25 Hz)
    if (onPoseSample) {
      poseTimerRef.current += dt;
      if (poseTimerRef.current >= 0.04) {
        poseTimerRef.current = 0;
        onPoseSample({
          x: s.pos.x,
          y: s.pos.y,
          z: s.pos.z,
          qx: s.quat.x,
          qy: s.quat.y,
          qz: s.quat.z,
          qw: s.quat.w,
          vx: s.linVel.x,
          vy: s.linVel.y,
          vz: s.linVel.z,
          steerAngle: stepResult.nextState.steerAngle,
          wheelSpin: stepResult.nextState.wheelSpin,
          speedKmh: stepResult.nextState.speedKmh,
          rpmNormalized: stepResult.nextState.rpmNormalized,
          braking: liveRig.braking,
          reversing: liveRig.reversing,
          headlights: headlightsOn,
          nitroActive: stepResult.nextState.nitroActive,
          indicator: indicatorRef.current,
          driftScore:
            driftStateRef.current.totalScore +
            Math.round(
              driftStateRef.current.pendingScore *
                driftStateRef.current.multiplier,
            ),
        });
      }
    }
  });

  const [bodyW, bodyH, bodyL] = phys.chassisDimensions;

  return (
    <>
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
        onContactForce={handleContactForce}
        name={`player_vehicle_${slot}`}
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
      <VehicleParticles physics={phys} signalRef={particleSignalRef} />
    </>
  );
}

export default PlayerVehicle;
