import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_UPGRADES,
  VEHICLE_IDS,
  type VehicleClassId,
  type VehiclePerformanceUpgrades,
} from '@apex-horizon/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface ProfileRecord {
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

export interface LeaderboardEntryRecord {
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

export interface TelemetrySessionRecord {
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

export function buildInitialUpgradesMap(): Record<
  VehicleClassId,
  VehiclePerformanceUpgrades
> {
  const out = {} as Record<VehicleClassId, VehiclePerformanceUpgrades>;
  for (const id of VEHICLE_IDS) {
    out[id] = { ...DEFAULT_UPGRADES };
  }
  return out;
}

export class ApexDatabase {
  readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath ??
      process.env.APEX_DB_PATH ??
      path.resolve(__dirname, '../../data/apex-horizon.db');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA busy_timeout = 5000;');
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        credits INTEGER NOT NULL DEFAULT 2500,
        xp INTEGER NOT NULL DEFAULT 0,
        level INTEGER NOT NULL DEFAULT 1,
        unlocked_vehicles_json TEXT NOT NULL,
        upgrades_json TEXT NOT NULL,
        total_races INTEGER NOT NULL DEFAULT 0,
        total_wins INTEGER NOT NULL DEFAULT 0,
        total_drift_points INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS leaderboard_entries (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        username TEXT NOT NULL,
        track_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        vehicle_class TEXT NOT NULL,
        lap_time_ms INTEGER NOT NULL,
        total_time_ms INTEGER NOT NULL,
        drift_score INTEGER NOT NULL DEFAULT 0,
        max_speed_kmh REAL NOT NULL DEFAULT 0,
        avg_speed_kmh REAL NOT NULL DEFAULT 0,
        validated INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_leaderboard_track_time
        ON leaderboard_entries (track_id, lap_time_ms ASC);
      CREATE INDEX IF NOT EXISTS idx_leaderboard_track_drift
        ON leaderboard_entries (track_id, drift_score DESC);

      CREATE TABLE IF NOT EXISTS telemetry_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        username TEXT NOT NULL,
        mode TEXT NOT NULL,
        track_id TEXT NOT NULL,
        vehicle_class TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        top_speed_kmh REAL NOT NULL,
        avg_speed_kmh REAL NOT NULL,
        total_drift_score INTEGER NOT NULL,
        distance_meters REAL NOT NULL,
        lap_splits_json TEXT NOT NULL,
        surface_breakdown_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_telemetry_user_created
        ON telemetry_sessions (user_id, created_at DESC);
    `);
  }

  createUserWithProfile(user: UserRecord): ProfileRecord {
    const now = user.createdAt;
    const initialUnlocked: VehicleClassId[] = ['sports', 'sedan', 'muscle'];
    const initialUpgrades = buildInitialUpgradesMap();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO users (id, username, email, password_hash, password_salt, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          user.username,
          user.email,
          user.passwordHash,
          user.passwordSalt,
          now,
        );

      this.db
        .prepare(
          `INSERT INTO profiles (
            user_id, credits, xp, level, unlocked_vehicles_json, upgrades_json,
            total_races, total_wins, total_drift_points, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          2500,
          0,
          1,
          JSON.stringify(initialUnlocked),
          JSON.stringify(initialUpgrades),
          0,
          0,
          0,
          now,
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      userId: user.id,
      credits: 2500,
      xp: 0,
      level: 1,
      unlockedVehicles: initialUnlocked,
      upgrades: initialUpgrades,
      totalRaces: 0,
      totalWins: 0,
      totalDriftPoints: 0,
      updatedAt: now,
    };
  }

  findUserByLogin(identifier: string): UserRecord | null {
    const trimmed = identifier.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT id, username, email, password_hash, password_salt, created_at
         FROM users
         WHERE lower(email) = ? OR lower(username) = ?
         LIMIT 1`,
      )
      .get(trimmed, trimmed) as Record<string, unknown> | undefined;

    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      passwordSalt: String(row.password_salt),
      createdAt: String(row.created_at),
    };
  }

  findUserById(userId: string): UserRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, username, email, password_hash, password_salt, created_at
         FROM users WHERE id = ? LIMIT 1`,
      )
      .get(userId) as Record<string, unknown> | undefined;

    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      passwordSalt: String(row.password_salt),
      createdAt: String(row.created_at),
    };
  }

  getProfile(userId: string): ProfileRecord | null {
    const row = this.db
      .prepare(
        `SELECT user_id, credits, xp, level, unlocked_vehicles_json, upgrades_json,
                total_races, total_wins, total_drift_points, updated_at
         FROM profiles WHERE user_id = ? LIMIT 1`,
      )
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;

    let unlockedVehicles: VehicleClassId[] = ['sports', 'sedan', 'muscle'];
    try {
      const parsed = JSON.parse(String(row.unlocked_vehicles_json));
      if (Array.isArray(parsed)) {
        unlockedVehicles = parsed as VehicleClassId[];
      }
    } catch {
      // keep default
    }

    let upgrades = buildInitialUpgradesMap();
    try {
      const parsed = JSON.parse(String(row.upgrades_json));
      if (parsed && typeof parsed === 'object') {
        upgrades = { ...upgrades, ...parsed };
      }
    } catch {
      // keep default
    }

    return {
      userId: String(row.user_id),
      credits: Number(row.credits),
      xp: Number(row.xp),
      level: Number(row.level),
      unlockedVehicles,
      upgrades,
      totalRaces: Number(row.total_races),
      totalWins: Number(row.total_wins),
      totalDriftPoints: Number(row.total_drift_points),
      updatedAt: String(row.updated_at),
    };
  }

  saveProfile(profile: ProfileRecord): ProfileRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE profiles
         SET credits = ?, xp = ?, level = ?, unlocked_vehicles_json = ?, upgrades_json = ?,
             total_races = ?, total_wins = ?, total_drift_points = ?, updated_at = ?
         WHERE user_id = ?`,
      )
      .run(
        profile.credits,
        profile.xp,
        profile.level,
        JSON.stringify(profile.unlockedVehicles),
        JSON.stringify(profile.upgrades),
        profile.totalRaces,
        profile.totalWins,
        profile.totalDriftPoints,
        now,
        profile.userId,
      );
    return { ...profile, updatedAt: now };
  }

  insertLeaderboardEntry(entry: LeaderboardEntryRecord): void {
    this.db
      .prepare(
        `INSERT INTO leaderboard_entries (
          id, user_id, username, track_id, mode, vehicle_class,
          lap_time_ms, total_time_ms, drift_score, max_speed_kmh,
          avg_speed_kmh, validated, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id,
        entry.userId,
        entry.username,
        entry.trackId,
        entry.mode,
        entry.vehicleClass,
        entry.lapTimeMs,
        entry.totalTimeMs,
        entry.driftScore,
        entry.maxSpeedKmh,
        entry.avgSpeedKmh,
        entry.validated ? 1 : 0,
        entry.createdAt,
      );
  }

  getLeaderboard(
    trackId: string,
    isDriftMode: boolean,
    limit = 25,
  ): LeaderboardEntryRecord[] {
    const orderClause = isDriftMode
      ? 'ORDER BY drift_score DESC, created_at ASC'
      : 'ORDER BY lap_time_ms ASC, created_at ASC';
    const rows = this.db
      .prepare(
        `SELECT id, user_id, username, track_id, mode, vehicle_class,
                lap_time_ms, total_time_ms, drift_score, max_speed_kmh,
                avg_speed_kmh, validated, created_at
         FROM leaderboard_entries
         WHERE track_id = ? AND validated = 1
         ${orderClause}
         LIMIT ?`,
      )
      .all(trackId, limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : null,
      username: String(r.username),
      trackId: String(r.track_id),
      mode: String(r.mode),
      vehicleClass: String(r.vehicle_class) as VehicleClassId,
      lapTimeMs: Number(r.lap_time_ms),
      totalTimeMs: Number(r.total_time_ms),
      driftScore: Number(r.drift_score),
      maxSpeedKmh: Number(r.max_speed_kmh),
      avgSpeedKmh: Number(r.avg_speed_kmh),
      validated: Boolean(r.validated),
      createdAt: String(r.created_at),
    }));
  }

  insertTelemetrySession(session: TelemetrySessionRecord): void {
    this.db
      .prepare(
        `INSERT INTO telemetry_sessions (
          id, user_id, username, mode, track_id, vehicle_class,
          duration_ms, top_speed_kmh, avg_speed_kmh, total_drift_score,
          distance_meters, lap_splits_json, surface_breakdown_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.id,
        session.userId,
        session.username,
        session.mode,
        session.trackId,
        session.vehicleClass,
        session.durationMs,
        session.topSpeedKmh,
        session.avgSpeedKmh,
        session.totalDriftScore,
        session.distanceMeters,
        JSON.stringify(session.lapSplitsMs),
        JSON.stringify(session.surfaceBreakdown),
        session.createdAt,
      );
  }

  getRecentTelemetrySessions(
    userId: string | null,
    limit = 20,
  ): TelemetrySessionRecord[] {
    const rows = (
      userId
        ? this.db
            .prepare(
              `SELECT * FROM telemetry_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
            )
            .all(userId, limit)
        : this.db
            .prepare(
              `SELECT * FROM telemetry_sessions ORDER BY created_at DESC LIMIT ?`,
            )
            .all(limit)
    ) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : null,
      username: String(r.username),
      mode: String(r.mode),
      trackId: String(r.track_id),
      vehicleClass: String(r.vehicle_class) as VehicleClassId,
      durationMs: Number(r.duration_ms),
      topSpeedKmh: Number(r.top_speed_kmh),
      avgSpeedKmh: Number(r.avg_speed_kmh),
      totalDriftScore: Number(r.total_drift_score),
      distanceMeters: Number(r.distance_meters),
      lapSplitsMs: JSON.parse(String(r.lap_splits_json || '[]')) as number[],
      surfaceBreakdown: JSON.parse(
        String(r.surface_breakdown_json || '{}'),
      ) as Record<string, number>,
      createdAt: String(r.created_at),
    }));
  }

  close(): void {
    this.db.close();
  }
}
