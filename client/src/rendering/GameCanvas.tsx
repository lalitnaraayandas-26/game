import React, { useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { detectRendererCapabilities } from '../engine/capabilities';
import { recordFrameMetrics, setRendererBackendMetric } from '../engine/profiler';
import { useGameStore } from '../state/gameStore';
import { useSettingsStore } from '../state/settingsStore';
import { ChunkManager } from '../world/ChunkManager';
import { SkyDayNight } from '../world/environment/SkyDayNight';
import { RainWeather } from '../world/environment/RainWeather';
import { PostProcessingRig } from '../world/environment/PostProcessingRig';
import { ModeController } from '../modes/ModeController';
import { SplitScreenRenderer } from './SplitScreenRenderer';

const MetricsReporter: React.FC = () => {
  useFrame(({ gl }, delta) => {
    recordFrameMetrics(delta, {
      calls: gl.info?.render?.calls,
      triangles: gl.info?.render?.triangles,
      geometries: gl.info?.memory?.geometries,
      textures: gl.info?.memory?.textures,
    });
  });
  return null;
};

async function createPreferredRenderer(
  canvas: HTMLCanvasElement | EventTarget,
  preferWebGPU: boolean,
): Promise<THREE.WebGLRenderer> {
  if (preferWebGPU) {
    try {
      const caps = await detectRendererCapabilities();
      if (caps.webgpu) {
        const webgpuMod = await import('three/webgpu');
        const WebGPURendererCtor = webgpuMod.WebGPURenderer;
        if (WebGPURendererCtor) {
          const gpuRenderer = new WebGPURendererCtor({
            canvas: canvas as HTMLCanvasElement,
            antialias: true,
            powerPreference: 'high-performance',
          });
          await gpuRenderer.init();
          gpuRenderer.toneMapping = THREE.ACESFilmicToneMapping;
          useGameStore.getState().setWebGPUActive(true);
          setRendererBackendMetric('webgpu');
          return gpuRenderer as unknown as THREE.WebGLRenderer;
        }
      }
    } catch {
      // Automatic fallback to WebGL2 baseline
    }
  }

  useGameStore.getState().setWebGPUActive(false);
  setRendererBackendMetric('webgl2');
  const glRenderer = new THREE.WebGLRenderer({
    canvas: canvas as HTMLCanvasElement,
    antialias: true,
    powerPreference: 'high-performance',
  });
  glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  glRenderer.toneMappingExposure = 1.0;
  return glRenderer;
}

export const GameCanvas: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const screen = useGameStore((s) => s.screen);
  const isPaused = useGameStore((s) => s.isPaused);
  const webGPUActive = useGameStore((s) => s.webGPUActive);

  const resolutionScale = useSettingsStore((s) => s.resolutionScale);
  const shadowQuality = useSettingsStore((s) => s.shadowQuality);
  const preferWebGPU = useSettingsStore((s) => s.preferWebGPU);
  const splitOrientation = useSettingsStore((s) => s.splitOrientation);

  const [capabilitiesReady, setCapabilitiesReady] = useState(false);

  useEffect(() => {
    let active = true;
    void detectRendererCapabilities().finally(() => {
      if (active) setCapabilitiesReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const baseDpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const dpr = Math.max(0.5, baseDpr * resolutionScale);
  const isSplitScreen = mode === 'local_multiplayer';
  const physicsPaused =
    screen === 'loading' || (isPaused && mode !== 'online_multiplayer');

  if (!capabilitiesReady) {
    return <div style={{ position: 'absolute', inset: 0, background: '#060911' }} />;
  }

  return (
    <div
      data-testid="game-canvas-container"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        background: '#060911',
      }}
    >
      <Canvas
        key={preferWebGPU ? 'renderer-webgpu' : 'renderer-webgl2'}
        dpr={dpr}
        shadows={shadowQuality !== 'off'}
        camera={{ fov: 62, near: 0.25, far: 2600, position: [0, 5, 148] }}
        gl={(defaultProps) => createPreferredRenderer(defaultProps.canvas, preferWebGPU)}
      >
        <MetricsReporter />
        <SkyDayNight />
        <RainWeather />

        <Physics timeStep={1 / 60} paused={physicsPaused}>
          <ChunkManager />
          <ModeController />
        </Physics>

        {isSplitScreen ? (
          <SplitScreenRenderer />
        ) : (
          !webGPUActive && <PostProcessingRig />
        )}
      </Canvas>

      {/* Split-screen divider line */}
      {isSplitScreen && (
        <div
          aria-hidden="true"
          style={
            splitOrientation === 'horizontal'
              ? {
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: '50%',
                  height: 3,
                  transform: 'translateY(-50%)',
                  background: 'linear-gradient(90deg, #38bdf8, #0f172a, #f43f5e)',
                  pointerEvents: 'none',
                  zIndex: 5,
                }
              : {
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: '50%',
                  width: 3,
                  transform: 'translateX(-50%)',
                  background: 'linear-gradient(180deg, #38bdf8, #0f172a, #f43f5e)',
                  pointerEvents: 'none',
                  zIndex: 5,
                }
          }
        />
      )}
    </div>
  );
};
