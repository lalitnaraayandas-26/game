import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SurfaceType, VehiclePhysicsConfig } from '@apex-horizon/shared';

export interface VehicleParticleSignal {
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  speedKmh: number;
  slipIntensity: number;
  handbrake: boolean;
  nitroActive: boolean;
  rpmNormalized: number;
  surfaceType: SurfaceType;
  isRaining: boolean;
  impactImpulse: number;
  groundedWheels: number;
}

export interface VehicleParticlesProps {
  physics: VehiclePhysicsConfig;
  signalRef: React.RefObject<VehicleParticleSignal | null>;
}

const MAX_PARTICLES = 180;

interface ParticleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
}

export const VehicleParticles: React.FC<VehicleParticlesProps> = ({
  physics,
  signalRef,
}) => {
  const pointsRef = useRef<THREE.Points | null>(null);
  const nextSlotRef = useRef(0);
  const emitAccumRef = useRef(0);
  const lastImpactRef = useRef(0);

  const slots = useMemo<ParticleSlot[]>(() => {
    return Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      age: 0,
      maxAge: 0.6,
      px: 0,
      py: -999,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      r: 0.85,
      g: 0.88,
      b: 0.92,
    }));
  }, []);

  const { geometry, positions, colors } = useMemo(() => {
    const posArr = new Float32Array(MAX_PARTICLES * 3);
    const colArr = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      posArr[i * 3 + 1] = -999;
      colArr[i * 3] = 0.85;
      colArr[i * 3 + 1] = 0.88;
      colArr[i * 3 + 2] = 0.92;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    return { geometry: geo, positions: posArr, colors: colArr };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const scratch = useMemo(
    () => ({
      localOffset: new THREE.Vector3(),
      worldPoint: new THREE.Vector3(),
      backward: new THREE.Vector3(),
    }),
    [],
  );

  const spawnParticle = (
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
  ) => {
    const idx = nextSlotRef.current;
    nextSlotRef.current = (idx + 1) % MAX_PARTICLES;
    const p = slots[idx];
    p.active = true;
    p.age = 0;
    p.maxAge = maxAge;
    p.px = px;
    p.py = py;
    p.pz = pz;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = r;
    p.g = g;
    p.b = b;
  };

  useFrame((_, delta) => {
    const sig = signalRef.current;
    if (!sig) return;
    const dt = Math.min(0.05, Math.max(0.001, delta));

    const halfTrack = physics.trackWidth * 0.5;
    const halfBase = physics.wheelbase * 0.5;
    const rearY = -physics.chassisDimensions[1] * 0.38;
    scratch.backward.set(0, 0, 1).applyQuaternion(sig.worldQuat).normalize();

    emitAccumRef.current += dt;
    const emitStep = 0.025;
    while (emitAccumRef.current >= emitStep) {
      emitAccumRef.current -= emitStep;

      // 1. Tire smoke / gravel dust on slip or handbrake
      const slipping =
        sig.groundedWheels >= 2 &&
        sig.speedKmh > 12 &&
        (sig.slipIntensity > 0.28 || sig.handbrake);
      if (slipping) {
        const isLoose = sig.surfaceType === 'gravel' || sig.surfaceType === 'dirt';
        const r = isLoose ? 0.72 : 0.85;
        const g = isLoose ? 0.62 : 0.87;
        const b = isLoose ? 0.48 : 0.92;
        for (const side of [-1, 1]) {
          scratch.localOffset
            .set(side * halfTrack, rearY, halfBase)
            .applyQuaternion(sig.worldQuat)
            .add(sig.worldPos);
          spawnParticle(
            scratch.localOffset.x + (Math.random() - 0.5) * 0.25,
            scratch.localOffset.y + 0.12,
            scratch.localOffset.z + (Math.random() - 0.5) * 0.25,
            scratch.backward.x * 1.6 + (Math.random() - 0.5) * 1.1,
            0.7 + Math.random() * 1.0,
            scratch.backward.z * 1.6 + (Math.random() - 0.5) * 1.1,
            0.55 + Math.random() * 0.3,
            r,
            g,
            b,
          );
        }
      }

      // 2. Wet road spray when driving on wet roads / rain
      if (
        sig.groundedWheels >= 2 &&
        (sig.surfaceType === 'wet' || sig.isRaining) &&
        sig.speedKmh > 28
      ) {
        for (const side of [-1, 1]) {
          scratch.localOffset
            .set(side * halfTrack, rearY + 0.05, halfBase + 0.25)
            .applyQuaternion(sig.worldQuat)
            .add(sig.worldPos);
          spawnParticle(
            scratch.localOffset.x,
            scratch.localOffset.y,
            scratch.localOffset.z,
            scratch.backward.x * 4.5 + (Math.random() - 0.5) * 0.9,
            1.2 + Math.random() * 1.4,
            scratch.backward.z * 4.5 + (Math.random() - 0.5) * 0.9,
            0.34,
            0.66,
            0.82,
            0.96,
          );
        }
      }

      // 3. Exhaust flames during Nitro boost or high-RPM shifts
      if (sig.nitroActive || sig.rpmNormalized > 0.91) {
        for (const pipeOffset of [-0.36, 0.36]) {
          scratch.localOffset
            .set(pipeOffset, rearY + 0.22, physics.chassisDimensions[2] * 0.49)
            .applyQuaternion(sig.worldQuat)
            .add(sig.worldPos);
          const isNitro = sig.nitroActive;
          spawnParticle(
            scratch.localOffset.x,
            scratch.localOffset.y,
            scratch.localOffset.z,
            scratch.backward.x * (isNitro ? 7.5 : 4.2) + (Math.random() - 0.5) * 0.4,
            0.15 + (Math.random() - 0.5) * 0.3,
            scratch.backward.z * (isNitro ? 7.5 : 4.2) + (Math.random() - 0.5) * 0.4,
            isNitro ? 0.18 : 0.11,
            isNitro ? 0.22 : 1.0,
            isNitro ? 0.85 : 0.55,
            isNitro ? 1.0 : 0.14,
          );
        }
      }
    }

    // 4. Collision sparks burst
    if (sig.impactImpulse > 500 && sig.impactImpulse !== lastImpactRef.current) {
      lastImpactRef.current = sig.impactImpulse;
      const count = Math.min(20, Math.max(6, Math.floor(sig.impactImpulse / 250)));
      for (let k = 0; k < count; k++) {
        spawnParticle(
          sig.worldPos.x + (Math.random() - 0.5) * 1.2,
          sig.worldPos.y + 0.15,
          sig.worldPos.z + (Math.random() - 0.5) * 1.8,
          (Math.random() - 0.5) * 10,
          2.5 + Math.random() * 5.5,
          (Math.random() - 0.5) * 10,
          0.35 + Math.random() * 0.25,
          1.0,
          0.76 + Math.random() * 0.22,
          0.2,
        );
      }
    } else if (sig.impactImpulse === 0) {
      lastImpactRef.current = 0;
    }

    // Advance all active particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = slots[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        positions[i * 3 + 1] = -999;
        continue;
      }
      p.px += p.vx * dt;
      p.py += p.vy * dt;
      p.pz += p.vz * dt;
      p.vy -= 2.4 * dt; // subtle gravity / settling
      const fade = 1 - p.age / p.maxAge;
      positions[i * 3] = p.px;
      positions[i * 3 + 1] = p.py;
      positions[i * 3 + 2] = p.pz;
      colors[i * 3] = p.r * fade;
      colors[i * 3 + 1] = p.g * fade;
      colors[i * 3 + 2] = p.b * fade;
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        size={0.48}
        vertexColors
        transparent
        opacity={0.78}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
};
