import { afterEach, describe, expect, it } from 'vitest';
import { Client, getStateCallbacks, type Room } from '@colyseus/sdk';
import {
  CLIENT_MESSAGES,
  RACE_TRACKS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_NAME,
  SERVER_MESSAGES,
  type PlayerStatusMessage,
  type RaceState,
  type RoomLookupError,
  type RoomLookupSuccess,
} from '@apex-horizon/shared';
import { createGameServer, type RunningGameServer } from '../src/index.js';
import { roomCodeRegistry } from '../src/rooms/roomCodeRegistry.js';

function waitFor(
  predicate: () => boolean,
  timeoutMs = 5000,
  intervalMs = 20,
): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for condition`));
        return;
      }
      setTimeout(check, intervalMs);
    };
    check();
  });
}

describe('Colyseus RaceRoom & Room Code Registry Integration', () => {
  const serversToClose: RunningGameServer[] = [];
  const roomsToLeave: Room[] = [];

  afterEach(async () => {
    for (const room of roomsToLeave.splice(0)) {
      try {
        room.reconnection.maxRetries = 0;
        await room.leave(true);
      } catch {
        // Ignore already-left rooms
      }
    }
    for (const srv of serversToClose.splice(0)) {
      await srv.close();
    }
    roomCodeRegistry.clear();
  });

  async function bootTestServer() {
    const srv = await createGameServer({
      port: 0,
      host: '127.0.0.1',
      greet: false,
      gracefullyShutdown: false,
    });
    serversToClose.push(srv);
    const httpBase = `http://127.0.0.1:${srv.port}`;
    const wsBase = `ws://127.0.0.1:${srv.port}`;
    return { srv, httpBase, wsBase };
  }

  it('serves /health, creates 6-char private room codes, and enforces lookup status codes', async () => {
    const { httpBase, wsBase } = await bootTestServer();

    const healthRes = await fetch(`${httpBase}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, service: 'apex-horizon-server' });

    const missingRes = await fetch(`${httpBase}/api/rooms/lookup/ZZZZZZ`);
    expect(missingRes.status).toBe(404);
    expect((await missingRes.json()) as RoomLookupError).toEqual({
      error: 'ROOM_NOT_FOUND',
    });

    const c1 = new Client(wsBase);
    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'Aria',
      vehicleClass: 'sports',
    });
    roomsToLeave.push(r1);

    await waitFor(() => Boolean(r1.state?.roomCode));
    const code = r1.state.roomCode;
    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    for (const ch of code) {
      expect(ROOM_CODE_ALPHABET.includes(ch)).toBe(true);
    }

    const lookup1 = await fetch(`${httpBase}/api/rooms/lookup/${code}`);
    expect(lookup1.status).toBe(200);
    const body1 = (await lookup1.json()) as RoomLookupSuccess;
    expect(body1).toEqual({
      roomId: r1.roomId,
      roomCode: code,
      phase: 'lobby',
      playerCount: 1,
      maxPlayers: 2,
    });

    const c2 = new Client(wsBase);
    const r2 = await c2.joinById<RaceState>(body1.roomId, {
      playerName: 'Kaito',
      vehicleClass: 'supercar',
    });
    roomsToLeave.push(r2);

    await waitFor(() => r1.state.players.size === 2 && r2.state.players.size === 2);
    expect(r1.state.hostSessionId).toBe(r1.sessionId);
    expect(r1.state.players.get(r1.sessionId)?.slotIndex).toBe(0);
    expect(r1.state.players.get(r2.sessionId)?.slotIndex).toBe(1);

    const lookupFull = await fetch(`${httpBase}/api/rooms/lookup/${code}`);
    expect(lookupFull.status).toBe(409);
    expect((await lookupFull.json()) as RoomLookupError).toEqual({
      error: 'ROOM_FULL',
    });

    const c3 = new Client(wsBase);
    await expect(c3.joinById(body1.roomId)).rejects.toBeDefined();

    // Closing both clients disposes the room and purges the registry
    await r1.leave(true);
    await r2.leave(true);
    roomsToLeave.length = 0;

    await waitFor(() => roomCodeRegistry.size() === 0);
    const lookupDisposed = await fetch(`${httpBase}/api/rooms/lookup/${code}`);
    expect(lookupDisposed.status).toBe(404);
  });

  it('runs authoritative countdown, sequential checkpoint validation, winner detection, and rematch reset', async () => {
    const { httpBase, wsBase } = await bootTestServer();

    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'HostOne',
      countdownStepMs: 40,
      finishGraceSec: 1,
    });
    roomsToLeave.push(r1);
    r1.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r1.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => Boolean(r1.state?.roomCode));
    const roomCode = r1.state.roomCode;

    const r2 = await c2.joinById<RaceState>(r1.roomId, {
      playerName: 'RivalTwo',
    });
    roomsToLeave.push(r2);
    r2.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r2.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => r1.state.players.size === 2);

    // Non-host cannot select track
    r2.send(CLIENT_MESSAGES.SELECT_TRACK, { trackId: 'coastal_sprint', mode: 'sprint' });
    // Host selects coastal_sprint then switches to apex_circuit (3-lap circuit)
    r1.send(CLIENT_MESSAGES.SELECT_TRACK, { trackId: 'coastal_sprint', mode: 'sprint' });
    await waitFor(() => r2.state.trackId === 'coastal_sprint');
    r1.send(CLIENT_MESSAGES.SELECT_TRACK, { trackId: 'apex_circuit', mode: 'circuit' });
    await waitFor(() => r2.state.trackId === 'apex_circuit');

    // Loadout customization update via getStateCallbacks
    let observedCustomization = false;
    const $1 = getStateCallbacks(r1);
    $1(r1.state).players.onAdd((player, sessionId) => {
      if (sessionId === r2.sessionId) {
        $1(player).onChange(() => {
          if (player.vehicleClass === 'muscle' && player.bodyColor === '#f97316') {
            observedCustomization = true;
          }
        });
      }
    }, true);

    r2.send(CLIENT_MESSAGES.SELECT_LOADOUT, {
      vehicleClass: 'muscle',
      customization: {
        bodyColor: '#f97316',
        paintFinish: 'gloss',
        wheelColor: '#0f172a',
        rimStyle: 'sport5',
        spoilerStyle: 'gtWing',
        aeroKitStyle: 'track',
      },
    });
    await waitFor(() => observedCustomization);

    // Host cannot start until both players are ready
    r1.send(CLIENT_MESSAGES.READY, { ready: true });
    r1.send(CLIENT_MESSAGES.START_RACE, {});
    await new Promise((r) => setTimeout(r, 80));
    expect(r1.state.phase).toBe('lobby');

    r2.send(CLIENT_MESSAGES.READY, { ready: true });
    await waitFor(() => r1.state.players.get(r2.sessionId)?.ready === true);

    r1.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => r1.state.phase === 'countdown');

    // Lookup during active race returns 409 RACE_IN_PROGRESS
    const lookupInProgress = await fetch(`${httpBase}/api/rooms/lookup/${roomCode}`);
    expect(lookupInProgress.status).toBe(409);
    expect((await lookupInProgress.json()) as RoomLookupError).toEqual({
      error: 'RACE_IN_PROGRESS',
    });

    await waitFor(() => r1.state.phase === 'racing', 3000);
    await waitFor(() => r2.state.phase === 'racing', 3000);

    const track = RACE_TRACKS.apex_circuit;
    let seq1 = 0;
    const sendPose = (room: Room, seq: number, x: number, y: number, z: number) => {
      room.send(CLIENT_MESSAGES.POSE, {
        seq,
        x,
        y,
        z,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 30,
        vy: 0,
        vz: 0,
        steerAngle: 0,
        wheelSpin: seq * 0.5,
        speedKmh: 108,
        rpmNormalized: 0.75,
        braking: false,
        reversing: false,
        headlights: false,
        nitroActive: false,
        indicator: 0,
        driftScore: 0,
      });
    };

    // Track cutting attempt: jumping straight from spawn to CP 3 must NOT advance nextCheckpoint
    const cp3 = track.checkpoints[3];
    sendPose(r1, ++seq1, cp3.x, cp3.y, cp3.z);
    await new Promise((r) => setTimeout(r, 80));
    expect(r1.state.players.get(r1.sessionId)?.finished).toBe(false);
    expect(r1.state.players.get(r1.sessionId)?.nextCheckpoint).toBe(0);

    // Cross start/finish (CP 0) to enter Lap 1
    sendPose(r1, ++seq1, track.checkpoints[0].x, track.checkpoints[0].y, track.checkpoints[0].z);
    await waitFor(() => r1.state.players.get(r1.sessionId)?.lap === 1);
    expect(r1.state.players.get(r1.sessionId)?.nextCheckpoint).toBe(1);

    // P1 drives 3 full laps sequentially
    for (let lap = 1; lap <= track.totalLaps; lap++) {
      for (let i = 1; i < track.checkpoints.length; i++) {
        const cp = track.checkpoints[i];
        sendPose(r1, ++seq1, cp.x, cp.y, cp.z);
        await new Promise((r) => setTimeout(r, 15));
      }
      // Cross CP 0 to finish lap
      sendPose(r1, ++seq1, track.checkpoints[0].x, track.checkpoints[0].y, track.checkpoints[0].z);
      await new Promise((r) => setTimeout(r, 20));
    }

    // P1 finishes -> becomes winner, bestLapMs recorded, grace timer transitions room to finished
    await waitFor(() => r1.state.players.get(r1.sessionId)?.finished === true);
    expect(r1.state.players.get(r1.sessionId)?.lap).toBe(3);
    expect(r1.state.players.get(r1.sessionId)?.bestLapMs).toBeGreaterThan(0);
    expect(r1.state.players.get(r1.sessionId)?.finishTimeMs).toBeGreaterThan(0);
    expect(r1.state.winnerSessionId).toBe(r1.sessionId);

    await waitFor(() => r1.state.phase === 'finished' && r2.state.phase === 'finished', 3000);
    expect(r2.state.winnerSessionId).toBe(r1.sessionId);

    // Rematch resets room cleanly back to lobby
    r1.send(CLIENT_MESSAGES.REMATCH, {});
    await waitFor(() => r1.state.phase === 'lobby' && r2.state.phase === 'lobby');
    expect(r1.state.winnerSessionId).toBe('');
    expect(r1.state.countdownSec).toBe(3);
    expect(r1.state.players.get(r1.sessionId)?.ready).toBe(false);
    expect(r1.state.players.get(r1.sessionId)?.finished).toBe(false);
    expect(r1.state.players.get(r1.sessionId)?.nextCheckpoint).toBe(0);
    expect(r1.state.players.get(r2.sessionId)?.ready).toBe(false);
  });

  it('supports disconnect and client.reconnect recovery, and awards win on reconnect timeout', async () => {
    const { wsBase } = await bootTestServer();

    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'Alpha',
      countdownStepMs: 30,
      reconnectGraceSec: 0.6,
    });
    roomsToLeave.push(r1);
    await waitFor(() => Boolean(r1.state?.roomCode));

    const r2 = await c2.joinById<RaceState>(r1.roomId, {
      playerName: 'Bravo',
    });
    roomsToLeave.push(r2);
    await waitFor(() => r1.state.players.size === 2);

    const statusEvents: PlayerStatusMessage[] = [];
    r1.onMessage<PlayerStatusMessage>(SERVER_MESSAGES.PLAYER_STATUS, (msg) => {
      statusEvents.push(msg);
    });

    const savedToken = r2.reconnectionToken;
    const savedSessionId = r2.sessionId;

    // Start race so disconnect happens mid-race
    r1.send(CLIENT_MESSAGES.READY, { ready: true });
    r2.send(CLIENT_MESSAGES.READY, { ready: true });
    await waitFor(
      () =>
        r1.state.players.get(r1.sessionId)?.ready === true &&
        r1.state.players.get(r2.sessionId)?.ready === true,
    );
    r1.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => r1.state.phase === 'racing', 3000);

    // Simulate abrupt drop without auto-retry so we test manual client.reconnect(token)
    r2.reconnection.maxRetries = 0;
    await r2.leave(false);

    await waitFor(() => r1.state.players.get(savedSessionId)?.connected === false);
    expect(statusEvents.some((e) => e.status === 'disconnected')).toBe(true);

    // Reconnect using saved reconnectionToken before 600ms grace expires
    const c2Reloaded = new Client(wsBase);
    const r2Reconnected = await c2Reloaded.reconnect<RaceState>(savedToken);
    roomsToLeave.push(r2Reconnected);

    expect(r2Reconnected.sessionId).toBe(savedSessionId);
    await waitFor(() => r1.state.players.get(savedSessionId)?.connected === true);
    expect(statusEvents.some((e) => e.status === 'reconnected')).toBe(true);
    expect(r1.state.phase).toBe('racing');

    // Now drop again and let the 600ms grace window expire -> Alpha wins
    r2Reconnected.reconnection.maxRetries = 0;
    await r2Reconnected.leave(false);

    await waitFor(() => r1.state.phase === 'finished', 3000);
    expect(r1.state.winnerSessionId).toBe(r1.sessionId);
  });

  it('resolves Online Drift Mode winner by highest driftScore on timer expiry', async () => {
    const { wsBase } = await bootTestServer();

    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'Drifter1',
      countdownStepMs: 30,
      driftDurationSec: 1,
    });
    roomsToLeave.push(r1);
    await waitFor(() => Boolean(r1.state?.roomCode));

    const r2 = await c2.joinById<RaceState>(r1.roomId, {
      playerName: 'Drifter2',
    });
    roomsToLeave.push(r2);
    await waitFor(() => r1.state.players.size === 2);

    r1.send(CLIENT_MESSAGES.SELECT_TRACK, {
      trackId: 'dockside_drift',
      mode: 'drift',
    });
    r1.send(CLIENT_MESSAGES.READY, { ready: true });
    r2.send(CLIENT_MESSAGES.READY, { ready: true });
    await waitFor(
      () =>
        r1.state.mode === 'drift' &&
        r1.state.players.get(r1.sessionId)?.ready === true &&
        r1.state.players.get(r2.sessionId)?.ready === true,
    );

    r1.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => r1.state.phase === 'racing', 3000);

    const driftSpawn = RACE_TRACKS.dockside_drift.spawnSlots;
    r1.send(CLIENT_MESSAGES.POSE, {
      seq: 1,
      x: driftSpawn[0].x,
      y: driftSpawn[0].y,
      z: driftSpawn[0].z,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 15,
      vy: 0,
      vz: 15,
      steerAngle: 0.3,
      wheelSpin: 4,
      speedKmh: 80,
      rpmNormalized: 0.8,
      braking: false,
      reversing: false,
      headlights: false,
      nitroActive: false,
      indicator: 0,
      driftScore: 9500,
    });
    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 1,
      x: driftSpawn[1].x,
      y: driftSpawn[1].y,
      z: driftSpawn[1].z,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 18,
      vy: 0,
      vz: 18,
      steerAngle: 0.35,
      wheelSpin: 5,
      speedKmh: 92,
      rpmNormalized: 0.85,
      braking: false,
      reversing: false,
      headlights: false,
      nitroActive: true,
      indicator: 0,
      driftScore: 18400,
    });

    await waitFor(() => r1.state.phase === 'finished', 3500);
    expect(r1.state.winnerSessionId).toBe(r2.sessionId);
  });
});
