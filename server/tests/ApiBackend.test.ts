import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, type RunningGameServer } from '../src/index.js';

describe('SQLite Backend: Auth, Progression, Leaderboards, Lap Validation & Telemetry', () => {
  let server: RunningGameServer;
  let baseUrl = '';
  let authToken = '';

  beforeAll(async () => {
    server = await createGameServer({
      port: 0,
      host: '127.0.0.1',
      greet: false,
      gracefullyShutdown: false,
      dbPath: ':memory:',
    });
    baseUrl = `http://127.0.0.1:${server.port}`;
  });

  afterAll(async () => {
    await server.close();
  });

  it('registers a pilot account, hashes credentials, logs in, and resolves /api/auth/me', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ApexTester',
        email: 'tester@apexhorizon.dev',
        password: 'super-secret-password',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      token: string;
      user: { username: string; email: string };
      profile: { credits: number; unlockedVehicles: string[] };
    };
    expect(regJson.token).toBeTruthy();
    expect(regJson.user.username).toBe('ApexTester');
    expect(regJson.profile.credits).toBe(2500);
    expect(regJson.profile.unlockedVehicles).toContain('sports');

    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ApexTester',
        email: 'other@apexhorizon.dev',
        password: 'password123',
      }),
    });
    expect(dupRes.status).toBe(409);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'tester@apexhorizon.dev',
        password: 'super-secret-password',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { token: string };
    authToken = loginJson.token;

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { user: { username: string } };
    expect(meJson.user.username).toBe('ApexTester');
  });

  it('persists race awards, upgrades, and vehicle unlocks in SQLite', async () => {
    const awardRes = await fetch(`${baseUrl}/api/profile/award`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        won: true,
        driftScore: 4200,
        creditsEarned: 2000,
        xpEarned: 1200,
      }),
    });
    expect(awardRes.status).toBe(200);
    const awardJson = (await awardRes.json()) as {
      profile: { credits: number; level: number; totalWins: number; totalRaces: number };
    };
    expect(awardJson.profile.credits).toBe(4500);
    expect(awardJson.profile.level).toBe(2);
    expect(awardJson.profile.totalWins).toBe(1);

    const upgRes = await fetch(`${baseUrl}/api/profile/upgrade-vehicle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        vehicleClass: 'sports',
        part: 'engineLevel',
      }),
    });
    expect(upgRes.status).toBe(200);
    const upgJson = (await upgRes.json()) as {
      profile: {
        credits: number;
        upgrades: Record<string, { engineLevel: number }>;
      };
    };
    expect(upgJson.profile.credits).toBe(3300); // 4500 - 1200
    expect(upgJson.profile.upgrades.sports.engineLevel).toBe(1);

    // Attempting to unlock supercar (7500 CR) with 3300 CR fails cleanly
    const lockFailRes = await fetch(`${baseUrl}/api/profile/unlock-vehicle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ vehicleClass: 'supercar' }),
    });
    expect(lockFailRes.status).toBe(400);
  });

  it('rejects cheated/implausible lap times and ranks valid leaderboard entries', async () => {
    // 5-second lap on 2.35km Apex Circuit is physically impossible
    const cheatRes = await fetch(`${baseUrl}/api/leaderboards/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        trackId: 'apex_circuit',
        mode: 'circuit',
        vehicleClass: 'sports',
        lapTimeMs: 5000,
        totalTimeMs: 15000,
        driftScore: 0,
        maxSpeedKmh: 240,
        avgSpeedKmh: 190,
      }),
    });
    expect(cheatRes.status).toBe(422);
    const cheatJson = (await cheatRes.json()) as { error: string };
    expect(cheatJson.error).toBe('LAP_TIME_IMPLAUSIBLE');

    // Valid realistic lap time on Apex Circuit (~58 seconds)
    const validRes = await fetch(`${baseUrl}/api/leaderboards/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        trackId: 'apex_circuit',
        mode: 'circuit',
        vehicleClass: 'sports',
        lapTimeMs: 58400,
        totalTimeMs: 176200,
        driftScore: 1200,
        maxSpeedKmh: 242,
        avgSpeedKmh: 145,
      }),
    });
    expect(validRes.status).toBe(201);
    const validJson = (await validRes.json()) as { rank: number; entry: { username: string } };
    expect(validJson.rank).toBe(1);
    expect(validJson.entry.username).toBe('ApexTester');

    const boardRes = await fetch(`${baseUrl}/api/leaderboards/apex_circuit`);
    expect(boardRes.status).toBe(200);
    const boardJson = (await boardRes.json()) as { entries: Array<{ lapTimeMs: number }> };
    expect(boardJson.entries).toHaveLength(1);
    expect(boardJson.entries[0].lapTimeMs).toBe(58400);
  });

  it('records and retrieves race telemetry sessions', async () => {
    const postRes = await fetch(`${baseUrl}/api/telemetry/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        mode: 'time_trial',
        trackId: 'apex_time_trial',
        vehicleClass: 'supercar',
        durationMs: 165000,
        topSpeedKmh: 318,
        avgSpeedKmh: 196,
        totalDriftScore: 2400,
        distanceMeters: 7050,
        lapSplitsMs: [55200, 54800, 55000],
        surfaceBreakdown: { asphalt: 0.94, gravel: 0.06 },
      }),
    });
    expect(postRes.status).toBe(201);

    const listRes = await fetch(`${baseUrl}/api/telemetry/sessions`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      sessions: Array<{ topSpeedKmh: number; lapSplitsMs: number[] }>;
    };
    expect(listJson.sessions).toHaveLength(1);
    expect(listJson.sessions[0].topSpeedKmh).toBe(318);
    expect(listJson.sessions[0].lapSplitsMs).toEqual([55200, 54800, 55000]);
  });
});
