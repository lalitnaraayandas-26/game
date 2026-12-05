import type {
  VehicleClassId,
  VehiclePerformanceUpgrades,
} from '@apex-horizon/shared';
import { resolveServerEndpoints } from './ColyseusClient';

export interface ApiUser {
  id: string;
  username: string;
  email: string;
  createdAt: string;
}

export interface ApiProfile {
  userId: string;
  credits: number;
  xp: number;
  level: number;
  unlockedVehicles: VehicleClassId[];
  upgrades: Record<VehicleClassId, VehiclePerformanceUpgrades>;
  totalRaces: number;
  totalWins: number;
  totalDriftPoints: number;
  updatedAt: string;
}

export interface ApiAuthResponse {
  token: string;
  user: ApiUser;
  profile: ApiProfile;
}

export interface ApiLeaderboardEntry {
  id: string;
  userId: string | null;
  username: string;
  trackId: string;
  mode: string;
  vehicleClass: VehicleClassId;
  lapTimeMs: number;
  totalTimeMs: number;
  driftScore: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  validated: boolean;
  createdAt: string;
}

export interface ApiTelemetrySession {
  id: string;
  userId: string | null;
  username: string;
  mode: string;
  trackId: string;
  vehicleClass: VehicleClassId;
  durationMs: number;
  topSpeedKmh: number;
  avgSpeedKmh: number;
  totalDriftScore: number;
  distanceMeters: number;
  lapSplitsMs: number[];
  surfaceBreakdown: Record<string, number>;
  createdAt: string;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const { httpUrl } = resolveServerEndpoints();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const resp = await fetch(`${httpUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const errCode = typeof data.error === 'string' ? data.error : `HTTP_${resp.status}`;
    throw new Error(errCode);
  }
  return data as T;
}

export const apiClient = {
  register: (username: string, email: string, password: string) =>
    requestJson<ApiAuthResponse>('/api/auth/register', {
      method: 'POST',
      body: { username, email, password },
    }),

  login: (login: string, password: string) =>
    requestJson<ApiAuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { login, password },
    }),

  me: (token: string) =>
    requestJson<{ user: ApiUser; profile: ApiProfile }>('/api/auth/me', {
      token,
    }),

  unlockVehicle: (token: string, vehicleClass: VehicleClassId) =>
    requestJson<{ profile: ApiProfile }>('/api/profile/unlock-vehicle', {
      method: 'POST',
      token,
      body: { vehicleClass },
    }),

  upgradeVehicle: (
    token: string,
    vehicleClass: VehicleClassId,
    part: keyof VehiclePerformanceUpgrades,
  ) =>
    requestJson<{ profile: ApiProfile }>('/api/profile/upgrade-vehicle', {
      method: 'POST',
      token,
      body: { vehicleClass, part },
    }),

  awardRace: (
    token: string,
    payload: {
      won: boolean;
      driftScore: number;
      creditsEarned: number;
      xpEarned: number;
    },
  ) =>
    requestJson<{ profile: ApiProfile; creditsEarned: number; xpEarned: number }>(
      '/api/profile/award',
      {
        method: 'POST',
        token,
        body: payload,
      },
    ),

  getLeaderboard: (trackId: string) =>
    requestJson<{ trackId: string; mode: string; entries: ApiLeaderboardEntry[] }>(
      `/api/leaderboards/${encodeURIComponent(trackId)}`,
    ),

  submitLeaderboard: (
    token: string | null,
    payload: {
      trackId: string;
      mode: string;
      vehicleClass: VehicleClassId;
      lapTimeMs: number;
      totalTimeMs: number;
      driftScore: number;
      maxSpeedKmh: number;
      avgSpeedKmh: number;
      username?: string;
    },
  ) =>
    requestJson<{ entry: ApiLeaderboardEntry; rank: number | null }>(
      '/api/leaderboards/submit',
      {
        method: 'POST',
        token,
        body: payload,
      },
    ),

  submitTelemetrySession: (
    token: string | null,
    payload: {
      mode: string;
      trackId: string;
      vehicleClass: VehicleClassId;
      durationMs: number;
      topSpeedKmh: number;
      avgSpeedKmh: number;
      totalDriftScore: number;
      distanceMeters: number;
      lapSplitsMs: number[];
      surfaceBreakdown: Record<string, number>;
      username?: string;
    },
  ) =>
    requestJson<{ session: ApiTelemetrySession }>('/api/telemetry/sessions', {
      method: 'POST',
      token,
      body: payload,
    }),

  getTelemetrySessions: (token: string | null, limit = 15) =>
    requestJson<{ sessions: ApiTelemetrySession[] }>(
      `/api/telemetry/sessions?limit=${limit}`,
      { token },
    ),
};
