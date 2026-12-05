import React, { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  Bloom,
  EffectComposer,
  N8AO,
  ToneMapping,
} from '@react-three/postprocessing';
import { Effect, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useSettingsStore } from '../../state/settingsStore.js';
import { useGameStore } from '../../state/gameStore.js';
import { playerCameraTargets } from '../../camera/cameraRegistry.js';

const MOTION_BLUR_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    if (uIntensity <= 0.001) {
      outputColor = inputColor;
      return;
    }
    vec2 center = vec2(0.5);
    vec2 dir = uv - center;
    float dist = length(dir);
    float blurWeight = smoothstep(0.18, 0.72, dist) * uIntensity;
    vec2 stepUv = dir * blurWeight * 0.025;
    vec4 acc = inputColor;
    acc += texture2D(inputBuffer, clamp(uv - stepUv, 0.001, 0.999));
    acc += texture2D(inputBuffer, clamp(uv - stepUv * 2.0, 0.001, 0.999));
    acc += texture2D(inputBuffer, clamp(uv - stepUv * 3.0, 0.001, 0.999));
    outputColor = acc * 0.25;
  }
`;

class RadialMotionBlurEffectImpl extends Effect {
  constructor() {
    super('RadialMotionBlurEffect', MOTION_BLUR_FRAGMENT, {
      uniforms: new Map([['uIntensity', new THREE.Uniform(0)]]),
    });
  }

  setIntensity(val: number): void {
    const u = this.uniforms.get('uIntensity');
    if (u) {
      u.value = val;
    }
  }
}

const SpeedMotionBlur: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const effect = useMemo(() => new RadialMotionBlurEffectImpl(), []);

  useFrame(() => {
    if (!enabled) {
      effect.setIntensity(0);
      return;
    }
    const t = playerCameraTargets[0];
    const speedRatio = Math.max(0, Math.min(1, (t.speedKmh - 70) / 220));
    const nitroBoost = t.nitroActive ? 0.35 : 0;
    effect.setIntensity(Math.min(1, speedRatio * 0.75 + nitroBoost));
  });

  return <primitive object={effect} dispose={null} />;
};

export const PostProcessingRig: React.FC = () => {
  const postProcessing = useSettingsStore((s) => s.postProcessing);
  const motionBlur = useSettingsStore((s) => s.motionBlur);
  const preset = useSettingsStore((s) => s.preset);
  const shadowQuality = useSettingsStore((s) => s.shadowQuality);
  const envReflectionDetail = useSettingsStore((s) => s.envReflectionDetail);
  const mode = useGameStore((s) => s.mode);
  const screen = useGameStore((s) => s.screen);
  const webGPUActive = useGameStore((s) => s.webGPUActive);

  // Strictly unmount EffectComposer in split-screen (handled by SplitScreenRenderer),
  // during loading screen, when WebGPU is active, or when post-processing is disabled by the user.
  if (!postProcessing || mode === 'local_multiplayer' || screen === 'loading' || webGPUActive) {
    return null;
  }

  const enableAO =
    shadowQuality === 'medium' ||
    shadowQuality === 'high' ||
    envReflectionDetail >= 256;
  const isUltra =
    preset === 'ultra' ||
    (shadowQuality === 'high' && envReflectionDetail >= 512);

  if (enableAO) {
    return (
      <EffectComposer multisampling={0}>
        <N8AO
          aoRadius={1.2}
          intensity={isUltra ? 1.8 : 1.2}
          quality={isUltra ? 'high' : 'medium'}
          halfRes={!isUltra}
        />
        <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.45} />
        <SpeedMotionBlur enabled={motionBlur} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    );
  }

  return (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.45} />
      <SpeedMotionBlur enabled={motionBlur} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
};
