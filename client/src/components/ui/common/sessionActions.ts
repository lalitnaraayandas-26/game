import {
  MAP_SPAWN_POINTS,
  getTrackById,
  type MapRegionId,
  type TrackId,
  type VehicleClassId,
} from '@apex-horizon/shared';
import { useGameStore } from '../../../state/gameStore';
import { useGarageStore } from '../../../state/garageStore';
import { useRaceStore } from '../../../state/raceStore';
import { useMultiplayerStore } from '../../../state/multiplayerStore';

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

export function launchOfflineSession(options?: {
  trackId?: TrackId;
  spawnId?: MapRegionId;
  localFreeRoam?: boolean;
}): void {
  const game = useGameStore.getState();
  const garage = useGarageStore.getState();
  const race = useRaceStore.getState();

  const mode = game.mode;
  const trackId = options?.trackId ?? game.selectedTrackId;
  const spawnId = options?.spawnId ?? game.selectedSpawnId;

  if (options?.trackId) game.setSelectedTrackId(options.trackId);
  if (options?.spawnId) game.setSelectedSpawnId(options.spawnId);

  game.resetSessionState();

  if (mode === 'free_roam' || (mode === 'local_multiplayer' && options?.localFreeRoam)) {
    race.resetRace();
    const sp = MAP_SPAWN_POINTS[spawnId] ?? MAP_SPAWN_POINTS.city;
    game.setFocusPosition(0, [sp.x, sp.y, sp.z]);
    game.setFocusPosition(1, mode === 'local_multiplayer' ? [sp.x + 4.5, sp.y, sp.z + 3.5] : null);
    game.setScreen('loading');
    return;
  }

  const track = getTrackById(trackId);
  const s0 = track.spawnSlots[0];
  const s1 = track.spawnSlots[1];

  if (mode === 'local_multiplayer') {
    race.initRace({
      mode: 'local_multiplayer',
      trackId: track.id,
      participants: [
        { id: 'p1', slot: 0, name: 'Player 1', vehicleClass: garage.p1Vehicle },
        { id: 'p2', slot: 1, name: 'Player 2', vehicleClass: garage.p2Vehicle },
      ],
    });
    race.startCountdown();
    game.setFocusPosition(0, [s0.x, s0.y, s0.z]);
    game.setFocusPosition(1, [s1.x, s1.y, s1.z]);
  } else if (mode === 'circuit' || mode === 'sprint') {
    race.initRace({
      mode,
      trackId: track.id,
      participants: [
        { id: 'p1', slot: 0, name: 'Player 1', vehicleClass: garage.p1Vehicle },
        {
          id: 'ai_rival',
          slot: 1,
          name: 'Apex Rival',
          isAI: true,
          vehicleClass: pickRivalClass(garage.p1Vehicle),
        },
      ],
    });
    race.startCountdown();
    game.setFocusPosition(0, [s0.x, s0.y, s0.z]);
    game.setFocusPosition(1, null);
  } else {
    // drift or time_trial
    race.initRace({
      mode,
      trackId: track.id,
      participants: [
        { id: 'p1', slot: 0, name: 'Player 1', vehicleClass: garage.p1Vehicle },
      ],
    });
    race.startCountdown();
    game.setFocusPosition(0, [s0.x, s0.y, s0.z]);
    game.setFocusPosition(1, null);
  }

  game.setScreen('loading');
}

export function launchOnlineSession(): void {
  const game = useGameStore.getState();
  const mp = useMultiplayerStore.getState();
  const race = useRaceStore.getState();

  race.resetRace();
  game.resetSessionState();
  game.setMode('online_multiplayer');
  game.setSelectedTrackId(mp.trackId as TrackId);

  const track = getTrackById(mp.trackId);
  const localPlayer = mp.players[mp.localSessionId];
  const slotIdx = localPlayer?.slotIndex === 1 ? 1 : 0;
  const sp = track.spawnSlots[slotIdx] ?? track.spawnSlots[0];
  game.setFocusPosition(0, [sp.x, sp.y, sp.z]);
  game.setFocusPosition(1, null);
  game.setScreen('loading');
}

export function getDefaultTrackForMode(mode: string): TrackId {
  switch (mode) {
    case 'sprint':
      return 'kurogane_sprint';
    case 'drift':
      return 'dockside_drift';
    case 'time_trial':
      return 'apex_time_trial';
    default:
      return 'apex_circuit';
  }
}
