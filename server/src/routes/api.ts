import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_UPGRADES,
  RACE_TRACKS,
  UPGRADE_PART_COSTS,
  VEHICLE_CATALOG,
  VEHICLE_UNLOCK_PRICES,
  type TrackId,
  type VehicleClassId,
  type VehiclePerformanceUpgrades,
} from '@apex-horizon/shared';
import type { ApexDatabase } from '../db/database.js';
import {
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from '../auth/authService.js';
import { validateLeaderboardSubmission } from '../validation/lapValidator.js';

interface AuthedRequest extends Request {
  authUser?: {
    userId: string;
    username: string;
  };
}

function extractBearer(req: Request): string | null {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== 'string') return null;
  if (!raw.toLowerCase().startsWith('bearer ')) return null;
  return raw.slice(7).trim() || null;
}

function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(xp / 1000) + 1);
}

export function createApiRouter(db: ApexDatabase): Router {
  const router = Router();

  const optionalAuth = (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const token = extractBearer(req);
    if (token) {
      const payload = verifyAuthToken(token);
      if (payload) {
        req.authUser = { userId: payload.sub, username: payload.username };
      }
    }
    next();
  };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'AUTH_REQUIRED' });
      return;
    }
    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
      return;
    }
    req.authUser = { userId: payload.sub, username: payload.username };
    next();
  };

  // --- Auth Endpoints ---

  router.post('/auth/register', (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (username.length < 3 || username.length > 24) {
      res.status(400).json({ error: 'INVALID_USERNAME' });
      return;
    }
    if (!email.includes('@') || email.length < 5) {
      res.status(400).json({ error: 'INVALID_EMAIL' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'PASSWORD_TOO_SHORT' });
      return;
    }

    if (db.findUserByLogin(email) || db.findUserByLogin(username)) {
      res.status(409).json({ error: 'ACCOUNT_ALREADY_EXISTS' });
      return;
    }

    const userId = crypto.randomUUID();
    const { hash, salt } = hashPassword(password);
    const createdAt = new Date().toISOString();
    const profile = db.createUserWithProfile({
      id: userId,
      username,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt,
    });

    const token = signAuthToken(userId, username);
    res.status(201).json({
      token,
      user: { id: userId, username, email, createdAt },
      profile,
    });
  });

  router.post('/auth/login', (req, res) => {
    const login = String(req.body?.login ?? req.body?.email ?? req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');

    if (!login || !password) {
      res.status(400).json({ error: 'MISSING_CREDENTIALS' });
      return;
    }

    const user = db.findUserByLogin(login);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }

    const profile = db.getProfile(user.id);
    const token = signAuthToken(user.id, user.username);
    res.status(200).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      profile,
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db.findUserById(req.authUser!.userId);
    const profile = db.getProfile(req.authUser!.userId);
    if (!user || !profile) {
      res.status(404).json({ error: 'USER_NOT_FOUND' });
      return;
    }
    res.status(200).json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      profile,
    });
  });

  // --- Profile & Progression Endpoints ---

  router.get('/profile', requireAuth, (req: AuthedRequest, res) => {
    const profile = db.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      return;
    }
    res.status(200).json({ profile });
  });

  router.post('/profile/unlock-vehicle', requireAuth, (req: AuthedRequest, res) => {
    const vehicleClass = String(req.body?.vehicleClass ?? '') as VehicleClassId;
    if (!VEHICLE_CATALOG[vehicleClass]) {
      res.status(400).json({ error: 'UNKNOWN_VEHICLE_CLASS' });
      return;
    }
    const profile = db.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      return;
    }
    if (profile.unlockedVehicles.includes(vehicleClass)) {
      res.status(200).json({ profile });
      return;
    }
    const price = VEHICLE_UNLOCK_PRICES[vehicleClass] ?? 0;
    if (profile.credits < price) {
      res.status(400).json({ error: 'INSUFFICIENT_CREDITS', required: price, credits: profile.credits });
      return;
    }
    profile.credits -= price;
    profile.unlockedVehicles = [...profile.unlockedVehicles, vehicleClass];
    const saved = db.saveProfile(profile);
    res.status(200).json({ profile: saved });
  });

  router.post('/profile/upgrade-vehicle', requireAuth, (req: AuthedRequest, res) => {
    const vehicleClass = String(req.body?.vehicleClass ?? '') as VehicleClassId;
    const part = String(req.body?.part ?? '') as keyof VehiclePerformanceUpgrades;
    const validParts: Array<keyof VehiclePerformanceUpgrades> = [
      'engineLevel',
      'turboLevel',
      'tiresLevel',
      'brakesLevel',
      'suspensionLevel',
    ];
    if (!VEHICLE_CATALOG[vehicleClass] || !validParts.includes(part)) {
      res.status(400).json({ error: 'INVALID_UPGRADE_REQUEST' });
      return;
    }

    const profile = db.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      return;
    }

    const cur = profile.upgrades[vehicleClass] ?? { ...DEFAULT_UPGRADES };
    const currentLevel = cur[part] ?? 0;
    if (currentLevel >= 3) {
      res.status(400).json({ error: 'ALREADY_MAX_LEVEL' });
      return;
    }
    const nextLevel = currentLevel + 1;
    const cost = UPGRADE_PART_COSTS[nextLevel] ?? 1200;
    if (profile.credits < cost) {
      res.status(400).json({ error: 'INSUFFICIENT_CREDITS', required: cost, credits: profile.credits });
      return;
    }

    profile.credits -= cost;
    profile.upgrades = {
      ...profile.upgrades,
      [vehicleClass]: {
        ...cur,
        [part]: nextLevel,
      },
    };
    const saved = db.saveProfile(profile);
    res.status(200).json({ profile: saved });
  });

  router.post('/profile/award', requireAuth, (req: AuthedRequest, res) => {
    const won = Boolean(req.body?.won);
    const driftScore = Math.max(0, Math.min(200_000, Math.round(Number(req.body?.driftScore ?? 0) || 0)));
    const rawCredits = Number(req.body?.creditsEarned ?? 0);
    const rawXp = Number(req.body?.xpEarned ?? 0);

    // Server-clamped reward ceiling per race completion
    const creditsEarned = Math.max(100, Math.min(10_000, Math.round(Number.isFinite(rawCredits) ? rawCredits : 500)));
    const xpEarned = Math.max(50, Math.min(3_000, Math.round(Number.isFinite(rawXp) ? rawXp : 250)));

    const profile = db.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
      return;
    }

    profile.credits += creditsEarned;
    profile.xp += xpEarned;
    profile.level = computeLevelFromXp(profile.xp);
    profile.totalRaces += 1;
    if (won) profile.totalWins += 1;
    profile.totalDriftPoints += driftScore;

    const saved = db.saveProfile(profile);
    res.status(200).json({ profile: saved, creditsEarned, xpEarned });
  });

  // --- Global Leaderboards & Lap-Time Validation ---

  router.get('/leaderboards/:trackId', (req, res) => {
    const trackId = String(req.params.trackId ?? '') as TrackId;
    const track = RACE_TRACKS[trackId];
    if (!track) {
      res.status(404).json({ error: 'UNKNOWN_TRACK' });
      return;
    }
    const entries = db.getLeaderboard(trackId, track.mode === 'drift', 25);
    res.status(200).json({
      trackId,
      mode: track.mode,
      entries,
    });
  });

  router.post('/leaderboards/submit', optionalAuth, (req: AuthedRequest, res) => {
    const trackId = String(req.body?.trackId ?? '');
    const mode = String(req.body?.mode ?? 'circuit');
    const vehicleClass = String(req.body?.vehicleClass ?? 'sports') as VehicleClassId;
    const lapTimeMs = Math.round(Number(req.body?.lapTimeMs ?? 0));
    const totalTimeMs = Math.round(Number(req.body?.totalTimeMs ?? lapTimeMs));
    const driftScore = Math.round(Number(req.body?.driftScore ?? 0));
    const maxSpeedKmh = Number(req.body?.maxSpeedKmh ?? 0);
    const avgSpeedKmh = Number(req.body?.avgSpeedKmh ?? 0);
    const guestName = String(req.body?.username ?? 'GuestDriver').trim().slice(0, 24) || 'GuestDriver';

    const validation = validateLeaderboardSubmission({
      trackId,
      mode,
      vehicleClass,
      lapTimeMs,
      totalTimeMs,
      driftScore,
      maxSpeedKmh,
      avgSpeedKmh,
    });

    if (!validation.valid) {
      res.status(422).json({
        error: validation.reason ?? 'VALIDATION_FAILED',
        minPlausibleLapMs: validation.minPlausibleLapMs,
      });
      return;
    }

    const entry = {
      id: crypto.randomUUID(),
      userId: req.authUser?.userId ?? null,
      username: req.authUser?.username ?? guestName,
      trackId,
      mode,
      vehicleClass,
      lapTimeMs,
      totalTimeMs,
      driftScore,
      maxSpeedKmh,
      avgSpeedKmh,
      validated: true,
      createdAt: new Date().toISOString(),
    };

    db.insertLeaderboardEntry(entry);
    const track = RACE_TRACKS[trackId as TrackId];
    const board = db.getLeaderboard(trackId, track.mode === 'drift', 100);
    const rank = board.findIndex((e) => e.id === entry.id) + 1;

    res.status(201).json({
      entry,
      rank: rank > 0 ? rank : null,
    });
  });

  // --- Race Telemetry & Session APIs ---

  router.post('/telemetry/sessions', optionalAuth, (req: AuthedRequest, res) => {
    const trackId = String(req.body?.trackId ?? 'apex_circuit');
    const mode = String(req.body?.mode ?? 'free_roam');
    const vehicleClass = String(req.body?.vehicleClass ?? 'sports') as VehicleClassId;
    const durationMs = Math.max(0, Math.round(Number(req.body?.durationMs ?? 0) || 0));
    const topSpeedKmh = Math.max(0, Number(req.body?.topSpeedKmh ?? 0) || 0);
    const avgSpeedKmh = Math.max(0, Number(req.body?.avgSpeedKmh ?? 0) || 0);
    const totalDriftScore = Math.max(0, Math.round(Number(req.body?.totalDriftScore ?? 0) || 0));
    const distanceMeters = Math.max(0, Number(req.body?.distanceMeters ?? 0) || 0);
    const lapSplitsMs = Array.isArray(req.body?.lapSplitsMs)
      ? req.body.lapSplitsMs.map((n: unknown) => Math.max(0, Math.round(Number(n) || 0))).slice(0, 20)
      : [];
    const surfaceBreakdown =
      req.body?.surfaceBreakdown && typeof req.body.surfaceBreakdown === 'object'
        ? (req.body.surfaceBreakdown as Record<string, number>)
        : {};
    const guestName = String(req.body?.username ?? 'GuestDriver').trim().slice(0, 24) || 'GuestDriver';

    if (!VEHICLE_CATALOG[vehicleClass]) {
      res.status(400).json({ error: 'UNKNOWN_VEHICLE_CLASS' });
      return;
    }

    const session = {
      id: crypto.randomUUID(),
      userId: req.authUser?.userId ?? null,
      username: req.authUser?.username ?? guestName,
      mode,
      trackId,
      vehicleClass,
      durationMs,
      topSpeedKmh,
      avgSpeedKmh,
      totalDriftScore,
      distanceMeters,
      lapSplitsMs,
      surfaceBreakdown,
      createdAt: new Date().toISOString(),
    };

    db.insertTelemetrySession(session);
    res.status(201).json({ session });
  });

  router.get('/telemetry/sessions', optionalAuth, (req: AuthedRequest, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit ?? 20) || 20));
    const sessions = db.getRecentTelemetrySessions(
      req.authUser?.userId ?? null,
      limit,
    );
    res.status(200).json({ sessions });
  });

  return router;
}
