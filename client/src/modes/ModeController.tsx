import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  MAP_SPAWN_POINTS,
  getTrackById,
  type VehicleClassId,
} from '@apex-horizon/shared';
import { PlayerVehicle, type PlayerPoseSample } from '../vehicles/PlayerVehicle';
import { AIRivalVehicle } from '../vehicles/AIRivalVehicle';
import { VehicleCamera } from '../camera/VehicleCamera';
import { RemoteVehicles } from '../network/RemoteVehicle';
import { colyseusClient } from '../network/ColyseusClient';
import { inputManager } from '../input/InputManager';
import { soundEngine } from '../audio/SoundEngine';
import { useGameStore } from '../state/gameStore';
import { useGarageStore } from '../state/garageStore';
import { useRaceStore } from '../state/raceStore';
import { useMultiplayerStore } from '../state/multiplayerStore';
import { CheckpointMarkers } from './CheckpointMarkers';

function pickRivalClass(playerClass: VehicleClassId): VehicleClassId {
  switch (playerClass) {
    case 'supercar':
      return 'racing';
    case 'racing':
      return 'supercar';
    case 'muscle':
      return 'sports';
    case 'suv':
      return 'sedan';
    default:
      return 'supercar';
  }
}

export const ModeController: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const mode = useGameStore((s) => s.mode);
  const selectedTrackId = useGameStore((s) => s.selectedTrackId);
  const selectedSpawnId = useGameStore((s) => s.selectedSpawnId);
  const isPaused = useGameStore((s) => s.isPaused);

  const p1Vehicle = useGarageStore((s) => s.p1Vehicle);
  const p2Vehicle = useGarageStore((s) => s.p2Vehicle);
  const p1Customization = useGarageStore((s) => s.customizations[p1Vehicle]);
  const p2Customization = useGarageStore((s) => s.p2Customizations[p2Vehicle]);

  const mpPhase = useMultiplayerStore((s) => s.phase);
  const mpTrackId = useMultiplayerStore((s) => s.trackId);
  const mpCountdownSec = useMultiplayerStore((s) => s.countdownSec);
  const mpLocalSessionId = useMultiplayerStore((s) => s.localSessionId);
  const mpPlayers = useMultiplayerStore((s) => s.players);

  const countdownTimerRef = useRef<number>(3);
  const countdownStartWallMsRef = useRef<number>(0);
  const lastCountdownBeepRef = useRef<number>(-1);
  const prevMpPhaseRef = useRef<string>('lobby');
  const prevOfflineRacePhaseRef = useRef<string>('idle');
  const lockedOnlineSpawnRef = useRef<{
    key: string;
    spawn: { pos: [number, number, number]; yaw: number };
  } | null>(null);
  const prevOnlineProgressRef = useRef<{
    lap: number;
    nextCheckpoint: number;
  } | null>(null);

  const raceMode = useRaceStore((s) => s.mode);
  const raceParticipantCount = useRaceStore((s) => Object.keys(s.participants).length);

  const isOnline = mode === 'online_multiplayer';
  const isLocal2P = mode === 'local_multiplayer';
  const isLocalFreeRoam2P =
    isLocal2P && raceMode === 'free_roam' && raceParticipantCount === 0;

  const activeTrack = useMemo(
    () => getTrackById(isOnline ? mpTrackId : selectedTrackId),
    [isOnline, mpTrackId, selectedTrackId],
  );

  // Compute deterministic spawn positions
  const { p1Spawn, p2Spawn } = useMemo(() => {
    if (isOnline) {
      if (mpPhase === 'lobby' || mpPhase === 'finished') {
        lockedOnlineSpawnRef.current = null;
      }

      const localPlayer = mpPlayers[mpLocalSessionId];
      const slotIdx = localPlayer?.slotIndex === 1 ? 1 : 0;
      const sp = activeTrack.spawnSlots[slotIdx] ?? activeTrack.spawnSlots[0];
      const slotSpawn = {
        pos: [sp.x, sp.y, sp.z] as [number, number, number],
        yaw: sp.yaw,
      };

      if (localPlayer && (mpPhase === 'countdown' || mpPhase === 'racing')) {
        const lockKey = `${mpLocalSessionId}:${activeTrack.id}:${slotIdx}`;
        if (lockedOnlineSpawnRef.current?.key === lockKey) {
          return {
            p1Spawn: lockedOnlineSpawnRef.current.spawn,
            p2Spawn: null,
          };
        }

        let resolvedSpawn = slotSpawn;
        if (mpPhase === 'racing') {
          const hasValidServerPose =
            localPlayer.lastSeq > 0 ||
            localPlayer.nextCheckpoint > 0 ||
            Math.hypot(
              localPlayer.x - slotSpawn.pos[0],
              localPlayer.z - slotSpawn.pos[2],
            ) > 2;

          if (hasValidServerPose) {
            const q = new THREE.Quaternion(
              localPlayer.qx,
              localPlayer.qy,
              localPlayer.qz,
              localPlayer.qw,
            );
            let yaw = slotSpawn.yaw;
            if (q.lengthSq() > 1e-6) {
              q.normalize();
              const euler = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(
                q,
                'YXZ',
              );
              if (Number.isFinite(euler.y)) {
                yaw = euler.y;
              }
            }
            resolvedSpawn = {
              pos: [
                localPlayer.x,
                Math.max(localPlayer.y, -20),
                localPlayer.z,
              ],
              yaw,
            };
          }
        }

        lockedOnlineSpawnRef.current = { key: lockKey, spawn: resolvedSpawn };
        return {
          p1Spawn: resolvedSpawn,
          p2Spawn: null,
        };
      }

      return {
        p1Spawn: slotSpawn,
        p2Spawn: null,
      };
    }

    lockedOnlineSpawnRef.current = null;

    if (mode === 'free_roam' || isLocalFreeRoam2P) {
      const sp = MAP_SPAWN_POINTS[selectedSpawnId] ?? MAP_SPAWN_POINTS.city;
      return {
        p1Spawn: { pos: [sp.x, sp.y, sp.z] as [number, number, number], yaw: sp.yaw },
        p2Spawn: isLocal2P
          ? {
              pos: [sp.x + 4.5, sp.y, sp.z + 3.5] as [number, number, number],
              yaw: sp.yaw,
            }
          : null,
      };
    }

    const s0 = activeTrack.spawnSlots[0];
    const s1 = activeTrack.spawnSlots[1];
    return {
      p1Spawn: { pos: [s0.x, s0.y, s0.z] as [number, number, number], yaw: s0.yaw },
      p2Spawn: { pos: [s1.x, s1.y, s1.z] as [number, number, number], yaw: s1.yaw },
    };
  }, [
    isOnline,
    mpPhase,
    mpPlayers,
    mpLocalSessionId,
    activeTrack,
    mode,
    isLocalFreeRoam2P,
    isLocal2P,
    selectedSpawnId,
  ]);

  // Attach InputManager and Escape pause toggle while mounted in GameCanvas
  useEffect(() => {
    inputManager.attach();
    const unsubEscape = inputManager.onEscape(() => {
      const game = useGameStore.getState();
      if (game.screen === 'hud' || game.screen === 'countdown') {
        game.setPaused(true);
        game.setScreen('pause');
        soundEngine.stopAllDrivingLoops();
        soundEngine.playUiClick();
      } else if (game.screen === 'pause') {
        game.setPaused(false);
        const racePhase = useRaceStore.getState().phase;
        const mp = useMultiplayerStore.getState();
        const restoreCountdown =
          game.mode === 'online_multiplayer'
            ? mp.phase === 'countdown'
            : racePhase === 'countdown';
        game.setScreen(restoreCountdown ? 'countdown' : 'hud');
        soundEngine.playUiClick();
      }
    });

    return () => {
      unsubEscape();
      inputManager.clear();
      soundEngine.stopAllDrivingLoops();
    };
  }, []);

  // Sync countdown reset whenever entering countdown screen in offline mode
  useEffect(() => {
    if (!isOnline && screen === 'countdown') {
      countdownTimerRef.current = 3.0;
      countdownStartWallMsRef.current = performance.now();
      lastCountdownBeepRef.current = -1;
      useGameStore.getState().setCountdownValue(3);
    }
  }, [screen, isOnline]);

  // Drive Online Multiplayer screen state from Colyseus authoritative RaceState.phase
  useEffect(() => {
    if (!isOnline) {
      prevMpPhaseRef.current = 'lobby';
      return;
    }

    const game = useGameStore.getState();
    const prevPhase = prevMpPhaseRef.current;
    prevMpPhaseRef.current = mpPhase;

    if (mpPhase === 'countdown') {
      game.setCountdownValue(mpCountdownSec);
      if (game.screen !== 'loading' && game.screen !== 'pause') {
        game.setScreen('countdown');
      }
    } else if (mpPhase === 'racing') {
      if (prevPhase === 'countdown') {
        soundEngine.playCountdownTone(true);
      }
      if (game.screen !== 'pause' && game.screen !== 'loading') {
        game.setScreen('hud');
      }
    } else if (mpPhase === 'finished') {
      game.setPaused(false);
      game.setScreen('results');
      soundEngine.stopAllDrivingLoops();
    } else if (mpPhase === 'lobby' && prevPhase === 'finished') {
      game.setPaused(false);
      game.setScreen('multiplayer_lobby');
      soundEngine.stopAllDrivingLoops();
    }
  }, [isOnline, mpPhase, mpCountdownSec]);

  // Play countdown chimes when server countdown ticks 3 -> 2 -> 1
  useEffect(() => {
    if (!isOnline || mpPhase !== 'countdown') return;
    useGameStore.getState().setCountdownValue(mpCountdownSec);
    if (mpCountdownSec >= 1 && mpCountdownSec <= 3) {
      soundEngine.playCountdownTone(false);
    }
  }, [isOnline, mpPhase, mpCountdownSec]);

  // Keep offline race end -> Results screen synchronized
  const racePhase = useRaceStore((s) => s.phase);
  useEffect(() => {
    if (isOnline) return;
    const prev = prevOfflineRacePhaseRef.current;
    prevOfflineRacePhaseRef.current = racePhase;
    if (racePhase === 'finished' && prev !== 'finished') {
      const game = useGameStore.getState();
      game.setPaused(false);
      game.setScreen('results');
      soundEngine.playLapFanfare();
      soundEngine.stopAllDrivingLoops();
    }
  }, [isOnline, racePhase]);

  // Step offline countdown and race timer inside useFrame
  useFrame((_, delta) => {
    if (isOnline) return;
    const game = useGameStore.getState();
    if (game.isPaused || game.screen === 'loading' || game.screen === 'results') {
      return;
    }

    const race = useRaceStore.getState();
    const dt = Math.min(0.05, Math.max(0.001, delta));

    if (race.phase === 'countdown' && game.screen === 'countdown') {
      if (countdownStartWallMsRef.current <= 0) {
        countdownStartWallMsRef.current = performance.now();
      }
      const wallElapsedSec = (performance.now() - countdownStartWallMsRef.current) / 1000;
      const remaining = Math.max(0, 3.0 - wallElapsedSec);
      countdownTimerRef.current = remaining;
      const currentCeil = Math.max(1, Math.ceil(remaining));
      if (currentCeil !== lastCountdownBeepRef.current && currentCeil <= 3 && remaining > 0) {
        lastCountdownBeepRef.current = currentCeil;
        game.setCountdownValue(currentCeil);
        soundEngine.playCountdownTone(false);
      }

      if (remaining <= 0) {
        countdownStartWallMsRef.current = 0;
        game.setCountdownValue(0);
        soundEngine.playCountdownTone(true);
        race.beginRacing(performance.now());
        game.setScreen('hud');
      }
      return;
    }

    if (race.phase === 'racing') {
      race.tickRace(dt, performance.now());
    }
  });

  // Forward local player pose at ~25Hz to Colyseus server when in online_multiplayer
  const handleOnlinePoseSample = useCallback((sample: PlayerPoseSample) => {
    colyseusClient.sendPose(sample);
  }, []);

  // Silence driving loops when paused
  useEffect(() => {
    if (isPaused) {
      soundEngine.stopAllDrivingLoops();
    }
  }, [isPaused]);

  const localOnlinePlayer = isOnline ? mpPlayers[mpLocalSessionId] : undefined;
  const localNextCheckpoint = localOnlinePlayer?.nextCheckpoint;
  const localLap = localOnlinePlayer?.lap;

  // Play online checkpoint chime / lap fanfare when server-authoritative progress advances
  useEffect(() => {
    if (
      !isOnline ||
      mpPhase !== 'racing' ||
      localNextCheckpoint === undefined ||
      localLap === undefined
    ) {
      prevOnlineProgressRef.current = null;
      return;
    }

    const prev = prevOnlineProgressRef.current;
    prevOnlineProgressRef.current = {
      lap: localLap,
      nextCheckpoint: localNextCheckpoint,
    };

    if (!prev) {
      return;
    }

    if (localLap > prev.lap) {
      soundEngine.playLapFanfare();
    } else if (localNextCheckpoint !== prev.nextCheckpoint) {
      soundEngine.playCheckpointChime();
    }
  }, [isOnline, mpPhase, localNextCheckpoint, localLap]);

  const p1Class = localOnlinePlayer?.vehicleClass ?? p1Vehicle;
  const p1Cust = localOnlinePlayer?.customization ?? p1Customization;

  const showAIRival = mode === 'circuit' || mode === 'sprint';
  const rivalClass = useMemo(() => pickRivalClass(p1Vehicle), [p1Vehicle]);

  return (
    <group name="mode-controller">
      <CheckpointMarkers />

      {/* Primary Local Player (Slot 0) */}
      <PlayerVehicle
        slot={0}
        participantId={isOnline ? mpLocalSessionId || 'p1' : 'p1'}
        initialPosition={p1Spawn.pos}
        initialYaw={p1Spawn.yaw}
        vehicleClass={p1Class}
        customization={p1Cust}
        onPoseSample={isOnline ? handleOnlinePoseSample : undefined}
      />
      <VehicleCamera slot={0} />

      {/* Local 2P Split-Screen Second Player (Slot 1) */}
      {isLocal2P && p2Spawn && (
        <>
          <PlayerVehicle
            slot={1}
            participantId="p2"
            initialPosition={p2Spawn.pos}
            initialYaw={p2Spawn.yaw}
            vehicleClass={p2Vehicle}
            customization={p2Customization}
          />
          <VehicleCamera slot={1} />
        </>
      )}

      {/* Offline 1P Race AI Rival (ONLY in circuit & sprint; NEVER in online_multiplayer) */}
      {showAIRival && !isOnline && p2Spawn && (
        <AIRivalVehicle
          participantId="ai_rival"
          trackId={activeTrack.id}
          vehicleClass={rivalClass}
          customization={{
            bodyColor: '#f97316',
            paintFinish: 'metallic',
            wheelColor: '#0f172a',
            rimStyle: 'sport5',
            spoilerStyle: 'gtWing',
            aeroKitStyle: 'track',
          }}
          initialPosition={p2Spawn.pos}
          initialYaw={p2Spawn.yaw}
          paceFactor={0.92}
        />
      )}

      {/* Remote Players in Online Multiplayer */}
      {isOnline && <RemoteVehicles />}
    </group>
  );
};
