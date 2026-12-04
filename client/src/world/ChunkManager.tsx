import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getChunkCoords } from '@apex-horizon/shared';
import { useGameStore } from '../state/gameStore.js';
import { useSettingsStore } from '../state/settingsStore.js';
import { setLoadedChunksMetric } from '../engine/profiler.js';
import {
  clampChunkIndex,
  computeActiveChunkSet,
  extractXZ,
  getTrackPinnedChunks,
  type ChunkCoord,
  type FocusPosition,
} from './chunkUtils.js';
import { disposeTextureRegistry } from './TextureRegistry.js';
import { TerrainChunk } from './TerrainChunk.js';
import { RoadChunk } from './RoadChunk.js';
import { CityProps } from './biomes/CityProps.js';
import { HighwayProps } from './biomes/HighwayProps.js';
import { ShowroomPlaza } from './biomes/ShowroomPlaza.js';
import { CoastalOcean } from './biomes/CoastalOcean.js';
import { MountainPass } from './biomes/MountainPass.js';
import { CountrysideForest } from './biomes/CountrysideForest.js';
import { RacingCircuitProps } from './biomes/RacingCircuitProps.js';
import { DriftParkProps } from './biomes/DriftParkProps.js';

function getCurrentFocusArray(): FocusPosition[] {
  const { mode, focusPositions } = useGameStore.getState();
  const list: FocusPosition[] = [focusPositions.p1];
  if (mode === 'local_multiplayer' && focusPositions.p2) {
    list.push(focusPositions.p2);
  }
  return list;
}

function getSignatureForFocus(
  focus: readonly FocusPosition[],
  radius: number,
  trackKey: string,
): string {
  const parts = focus.map((f) => {
    const xz = extractXZ(f);
    if (!xz) return '0,0';
    const c = getChunkCoords(xz.x, xz.z);
    return `${clampChunkIndex(c.cx)},${clampChunkIndex(c.cz)}`;
  });
  return `${radius}|${trackKey}|${parts.join(';')}`;
}

export const ChunkManager: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const drawDistance = useSettingsStore((s) => s.drawDistance);
  const getDrawRadiusChunks = useSettingsStore((s) => s.getDrawRadiusChunks);

  const radiusChunks = getDrawRadiusChunks();

  const pinnedChunks = useMemo(() => {
    if (
      mode === 'circuit' ||
      mode === 'sprint' ||
      mode === 'time_trial' ||
      mode === 'drift'
    ) {
      return getTrackPinnedChunks(selectedTrackId);
    }
    return [];
  }, [mode, selectedTrackId]);

  const trackKey =
    mode === 'circuit' ||
    mode === 'sprint' ||
    mode === 'time_trial' ||
    mode === 'drift'
      ? selectedTrackId
      : 'free';

  const [activeChunks, setActiveChunks] = useState<ChunkCoord[]>(() =>
    computeActiveChunkSet(getCurrentFocusArray(), radiusChunks, pinnedChunks),
  );

  const lastSignatureRef = useRef<string>(
    getSignatureForFocus(getCurrentFocusArray(), radiusChunks, trackKey),
  );

  // Immediately recompute if drawDistance, mode, or selectedTrackId changes
  useEffect(() => {
    const focus = getCurrentFocusArray();
    const sig = getSignatureForFocus(focus, radiusChunks, trackKey);
    lastSignatureRef.current = sig;
    const next = computeActiveChunkSet(focus, radiusChunks, pinnedChunks);
    setActiveChunks(next);
  }, [radiusChunks, pinnedChunks, trackKey, drawDistance]);

  // Report loadedChunks metric whenever activeChunks updates
  useEffect(() => {
    setLoadedChunksMetric(activeChunks.length);
  }, [activeChunks]);

  // Cleanup GPU texture registry & reset chunk metric on world unmount
  useEffect(() => {
    return () => {
      setLoadedChunksMetric(0);
      disposeTextureRegistry();
    };
  }, []);

  // Poll non-reactive focusPositions inside useFrame; update React state ONLY on chunk boundary crossing
  useFrame(() => {
    const focus = getCurrentFocusArray();
    const sig = getSignatureForFocus(focus, radiusChunks, trackKey);
    if (sig !== lastSignatureRef.current) {
      lastSignatureRef.current = sig;
      setActiveChunks(computeActiveChunkSet(focus, radiusChunks, pinnedChunks));
    }
  });

  return (
    <group name="open-world-chunks">
      {activeChunks.map(({ cx, cz, key }) => (
        <group key={key} name={`chunk_${key}`}>
          <TerrainChunk cx={cx} cz={cz} />
          <RoadChunk cx={cx} cz={cz} />
          <CityProps cx={cx} cz={cz} />
          <HighwayProps cx={cx} cz={cz} />
          <ShowroomPlaza cx={cx} cz={cz} />
          <CoastalOcean cx={cx} cz={cz} />
          <MountainPass cx={cx} cz={cz} />
          <CountrysideForest cx={cx} cz={cz} />
          <RacingCircuitProps cx={cx} cz={cz} />
          <DriftParkProps cx={cx} cz={cz} />
        </group>
      ))}
    </group>
  );
};
