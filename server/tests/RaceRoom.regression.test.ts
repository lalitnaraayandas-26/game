import { afterEach, describe, expect, it } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import {
  CLIENT_MESSAGES,
  MULTIPLAYER_TRACK_IDS,
  RACE_TRACKS,
  ROOM_NAME,
  SERVER_MESSAGES,
  type RaceState,
} from '@apex-horizon/shared';
import { createGameServer, type RunningGameServer } from '../src/index.js';
import { roomCodeRegistry } from '../src/rooms/roomCodeRegistry.js';

function waitFor(pred: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (pred()) return resolve();
      if (Date.now() - start >= timeoutMs) return reject(new Error('Timed out waiting for condition'));
      setTimeout(check, 15);
    };
    check();
  });
}

describe('Colyseus RaceRoom Edge-Case & Validation Regressions', () => {
  const servers: RunningGameServer[] = [];
  const rooms: Room[] = [];

  afterEach(async () => {
    for (const r of rooms.splice(0)) {
      try {
        r.reconnection.maxRetries = 0;
        await r.leave(true);
      } catch {
        // ignore
      }
    }
    for (const s of servers.splice(0)) {
      await s.close();
    }
    roomCodeRegistry.clear();
  });

  async function boot() {
    const srv = await createGameServer({
      port: 0,
      host: '127.0.0.1',
      greet: false,
      gracefullyShutdown: false,
    });
    servers.push(srv);
    return {
      httpBase: `http://127.0.0.1:${srv.port}`,
      wsBase: `ws://127.0.0.1:${srv.port}`,
    };
  }

  it('migrates host on lobby drop, normalizes lookup codes, and guards NaN/out-of-bounds pose packets', async () => {
    const { httpBase, wsBase } = await boot();
    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'Host',
      countdownStepMs: 40,
      reconnectGraceSec: 2,
    });
    rooms.push(r1);
    r1.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r1.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => Boolean(r1.state?.roomCode));

    // Lowercase + whitespace room code lookup succeeds
    const normRes = await fetch(`${httpBase}/api/rooms/lookup/%20${r1.state.roomCode.toLowerCase()}%20`);
    expect(normRes.status).toBe(200);

    const r2 = await c2.joinById<RaceState>(r1.roomId, { playerName: 'Guest' });
    rooms.push(r2);
    const errors2: string[] = [];
    r2.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r2.onMessage<{ message: string }>(SERVER_MESSAGES.ERROR, (m) => errors2.push(m.message));
    await waitFor(() => r1.state.players.size === 2);

    // Non-host cannot select_track or start_race
    r2.send(CLIENT_MESSAGES.SELECT_TRACK, { trackId: 'coastal_sprint', mode: 'sprint' });
    r2.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => errors2.length >= 2);
    expect(r1.state.trackId).toBe('apex_circuit');

    // Host drops in lobby -> host migrates to Guest
    const r1Token = r1.reconnectionToken;
    const r1Sess = r1.sessionId;
    r1.reconnection.maxRetries = 0;
    await r1.leave(false);
    await waitFor(() => r2.state.hostSessionId === r2.sessionId);

    // Original host reconnects -> host remains migrated to Guest
    const c1Re = new Client(wsBase);
    const r1Re = await c1Re.reconnect<RaceState>(r1Token);
    rooms.push(r1Re);
    r1Re.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r1Re.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => r2.state.players.get(r1Sess)?.connected === true);
    expect(r2.state.hostSessionId).toBe(r2.sessionId);

    // Start race as new host
    r1Re.send(CLIENT_MESSAGES.READY, { ready: true });
    r2.send(CLIENT_MESSAGES.READY, { ready: true });
    await waitFor(() => Boolean(r2.state.players.get(r1Sess)?.ready && r2.state.players.get(r2.sessionId)?.ready));
    r2.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => r2.state.phase === 'racing', 2000);

    // NaN & out-of-bounds poses ignored; extreme velocities/steer/rpm/zero-quat sanitized
    const spawnX = RACE_TRACKS.apex_circuit.spawnSlots[1].x;
    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 1, x: NaN, y: 2, z: 0, qx: 0, qy: 0, qz: 0, qw: 1,
      vx: 0, vy: 0, vz: 0, steerAngle: 0, wheelSpin: 0, speedKmh: 50, rpmNormalized: 0.5,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 0, driftScore: 0,
    });
    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 2, x: 5000, y: 2, z: 0, qx: 0, qy: 0, qz: 0, qw: 1,
      vx: 0, vy: 0, vz: 0, steerAngle: 0, wheelSpin: 0, speedKmh: 50, rpmNormalized: 0.5,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 0, driftScore: 0,
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(r2.state.players.get(r2.sessionId)?.x).toBeCloseTo(spawnX, 1);

    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 3, x: 560, y: 2, z: 120, qx: 0, qy: 0, qz: 0, qw: 0,
      vx: 500, vy: -500, vz: 500, steerAngle: 5, wheelSpin: 10, speedKmh: 100, rpmNormalized: 5,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 9 as any, driftScore: -100,
    });
    await waitFor(() => r2.state.players.get(r2.sessionId)?.lastSeq === 3);
    const p2 = r2.state.players.get(r2.sessionId)!;
    expect(p2.vx).toBe(150);
    expect(p2.vy).toBe(-150);
    expect(p2.steerAngle).toBe(1);
    expect(p2.qw).toBe(1);
    expect(p2.indicator).toBe(0);
    expect(p2.driftScore).toBe(0);
  });

  it('sanitizes invalid customization fields, restricts tracks to MULTIPLAYER_TRACK_IDS, and ignores pose updates outside racing', async () => {
    const { wsBase } = await boot();
    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, { playerName: 'Host' });
    rooms.push(r1);
    r1.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r1.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => Boolean(r1.state?.roomCode));

    const r2 = await c2.joinById<RaceState>(r1.roomId, { playerName: 'Guest' });
    rooms.push(r2);
    r2.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r2.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => r1.state.players.size === 2);

    // 1. Invalid customization types must fall back to defaults cleanly without throwing or setting undefined
    r2.send(CLIENT_MESSAGES.SELECT_LOADOUT, {
      vehicleClass: 'nonexistent' as any,
      customization: {
        bodyColor: 12345 as any,
        paintFinish: null as any,
        wheelColor: undefined as any,
        rimStyle: 999 as any,
        spoilerStyle: 'bad' as any,
        aeroKitStyle: {} as any,
      },
    });
    await new Promise((r) => setTimeout(r, 120));
    const p2 = r1.state.players.get(r2.sessionId)!;
    expect(p2.vehicleClass).toBe('sports');
    expect(p2.paintFinish).toBe('metallic');
    expect(p2.rimStyle).toBe('sport5');
    expect(p2.spoilerStyle).toBe('lip');
    expect(p2.aeroKitStyle).toBe('street');

    // 2. SELECT_TRACK must reject single-player-only tracks & invalid/mismatched mode
    r1.send(CLIENT_MESSAGES.SELECT_TRACK, {
      trackId: 'apex_time_trial',
      mode: 'bogus_mode' as any,
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(MULTIPLAYER_TRACK_IDS).toContain(r1.state.trackId);
    expect(['circuit', 'sprint', 'drift']).toContain(r1.state.mode);
    expect(r1.state.trackId).toBe('apex_circuit');
    expect(r1.state.mode).toBe('circuit');

    // Valid track with mismatched mode must derive mode from track.mode
    r1.send(CLIENT_MESSAGES.SELECT_TRACK, {
      trackId: 'coastal_sprint',
      mode: 'drift',
    });
    await waitFor(() => r1.state.trackId === 'coastal_sprint');
    expect(r1.state.mode).toBe('sprint');
    r1.send(CLIENT_MESSAGES.SELECT_TRACK, {
      trackId: 'apex_circuit',
      mode: 'circuit',
    });
    await waitFor(() => r1.state.trackId === 'apex_circuit');

    // 3. POSE sent during lobby must not move player off spawn slot
    const spawnX = RACE_TRACKS.apex_circuit.spawnSlots[1].x;
    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 1, x: 560, y: 2, z: 120, qx: 0, qy: 0, qz: 0, qw: 1,
      vx: 0, vy: 0, vz: 0, steerAngle: 0, wheelSpin: 0, speedKmh: 120, rpmNormalized: 0.7,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 0, driftScore: 0,
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(r1.state.players.get(r2.sessionId)?.x).toBeCloseTo(spawnX, 1);
    expect(r1.state.players.get(r2.sessionId)?.lastSeq).toBe(0);
  });

  it('resets lastSeq on reconnect so reloaded client pose packets starting at seq=1 are accepted', async () => {
    const { wsBase } = await boot();
    const c1 = new Client(wsBase);
    const c2 = new Client(wsBase);

    const r1 = await c1.create<RaceState>(ROOM_NAME, {
      playerName: 'Host',
      countdownStepMs: 30,
      reconnectGraceSec: 2,
    });
    rooms.push(r1);
    r1.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r1.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => Boolean(r1.state?.roomCode));

    const r2 = await c2.joinById<RaceState>(r1.roomId, { playerName: 'ReloadingClient' });
    rooms.push(r2);
    r2.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r2.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => r1.state.players.size === 2);

    r1.send(CLIENT_MESSAGES.READY, { ready: true });
    r2.send(CLIENT_MESSAGES.READY, { ready: true });
    await waitFor(() => Boolean(r1.state.players.get(r1.sessionId)?.ready && r1.state.players.get(r2.sessionId)?.ready));

    r1.send(CLIENT_MESSAGES.START_RACE, {});
    await waitFor(() => r1.state.phase === 'racing', 2000);

    // Send high-seq pose before disconnect
    r2.send(CLIENT_MESSAGES.POSE, {
      seq: 25, x: 560, y: 2, z: 150, qx: 0, qy: 0, qz: 0, qw: 1,
      vx: 0, vy: 0, vz: -20, steerAngle: 0, wheelSpin: 1, speedKmh: 72, rpmNormalized: 0.6,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 0, driftScore: 0,
    });
    await waitFor(() => r1.state.players.get(r2.sessionId)?.lastSeq === 25);

    const r2Token = r2.reconnectionToken;
    const r2SessionId = r2.sessionId;
    r2.reconnection.maxRetries = 0;
    await r2.leave(false);
    await waitFor(() => r1.state.players.get(r2SessionId)?.connected === false);

    // Simulate browser reload: new Client instance reconnects and starts pose seq at 1
    const c2Reloaded = new Client(wsBase);
    const r2Re = await c2Reloaded.reconnect<RaceState>(r2Token);
    rooms.push(r2Re);
    r2Re.onMessage(SERVER_MESSAGES.PLAYER_STATUS, () => {});
    r2Re.onMessage(SERVER_MESSAGES.ERROR, () => {});
    await waitFor(() => r1.state.players.get(r2SessionId)?.connected === true);
    await waitFor(() => r1.state.players.get(r2SessionId)?.lastSeq === 0);

    r2Re.send(CLIENT_MESSAGES.POSE, {
      seq: 1, x: 562, y: 2, z: 110, qx: 0, qy: 0, qz: 0, qw: 1,
      vx: 0, vy: 0, vz: -25, steerAngle: 0, wheelSpin: 2, speedKmh: 90, rpmNormalized: 0.7,
      braking: false, reversing: false, headlights: false, nitroActive: false, indicator: 0, driftScore: 0,
    });

    await waitFor(() => r1.state.players.get(r2SessionId)?.lastSeq === 1);
    const reloadedPlayer = r1.state.players.get(r2SessionId)!;
    expect(reloadedPlayer.x).toBeCloseTo(562, 1);
    expect(reloadedPlayer.z).toBeCloseTo(110, 1);
    expect(reloadedPlayer.lastSeq).toBe(1);
  });
});
