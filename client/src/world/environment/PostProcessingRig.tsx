import React from 'react';
import {
  Bloom,
  EffectComposer,
  N8AO,
  ToneMapping,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useSettingsStore } from '../../state/settingsStore.js';
import { useGameStore } from '../../state/gameStore.js';

export const PostProcessingRig: React.FC = () => {
  const postProcessing = useSettingsStore((s) => s.postProcessing);
  const preset = useSettingsStore((s) => s.preset);
  const mode = useGameStore((s) => s.mode);
  const webGPUActive = useGameStore((s) => s.webGPUActive);

  // Strictly unmount EffectComposer in split-screen (handled by SplitScreenRenderer),
  // when WebGPU is active, or when post-processing is disabled by the user.
  if (!postProcessing || mode === 'local_multiplayer' || webGPUActive) {
    return null;
  }

  const enableAO = preset === 'high' || preset === 'ultra';
  const isUltra = preset === 'ultra';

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
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    );
  }

  return (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.45} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
};
