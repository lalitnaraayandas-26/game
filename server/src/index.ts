import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  ROOM_NAME,
  normalizeRoomCode,
  type RoomLookupError,
  type RoomLookupSuccess,
} from '@apex-horizon/shared';
import { RaceRoom } from './rooms/RaceRoom.js';
import { roomCodeRegistry } from './rooms/roomCodeRegistry.js';
import { ApexDatabase } from './db/database.js';
import { createApiRouter } from './routes/api.js';

export interface CreateGameServerOptions {
  port?: number;
  host?: string;
  clientOrigin?: string;
  greet?: boolean;
  gracefullyShutdown?: boolean;
  dbPath?: string;
}

export interface RunningGameServer {
  app: Express;
  httpServer: http.Server;
  gameServer: Server;
  db: ApexDatabase;
  port: number;
  host: string;
  close: () => Promise<void>;
}

export async function createGameServer(
  portOrOptions: number | CreateGameServerOptions = Number(process.env.PORT ?? 2567),
): Promise<RunningGameServer> {
  const opts: CreateGameServerOptions =
    typeof portOrOptions === 'number' ? { port: portOrOptions } : portOrOptions;

  const port = opts.port ?? Number(process.env.PORT ?? 2567);
  const host = opts.host ?? process.env.HOST ?? '0.0.0.0';
  const clientOrigin = opts.clientOrigin ?? process.env.CLIENT_ORIGIN ?? '*';

  const app = express();
  app.use(
    cors({
      origin: clientOrigin === '*' ? true : clientOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json());

  const db = new ApexDatabase(
    opts.dbPath ?? (process.env.VITEST ? ':memory:' : undefined),
  );

  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'apex-horizon-server' });
  });

  app.use('/api', createApiRouter(db));

  app.get('/api/rooms/lookup/:code', (req, res) => {
    const normalized = normalizeRoomCode(req.params.code ?? '');
    const entry = roomCodeRegistry.lookup(normalized);

    if (!entry) {
      const err: RoomLookupError = { error: 'ROOM_NOT_FOUND' };
      res.status(404).json(err);
      return;
    }

    if (entry.phase !== 'lobby') {
      const err: RoomLookupError = { error: 'RACE_IN_PROGRESS' };
      res.status(409).json(err);
      return;
    }

    if (entry.playerCount >= entry.maxPlayers) {
      const err: RoomLookupError = { error: 'ROOM_FULL' };
      res.status(409).json(err);
      return;
    }

    const body: RoomLookupSuccess = {
      roomId: entry.roomId,
      roomCode: entry.roomCode,
      phase: entry.phase,
      playerCount: entry.playerCount,
      maxPlayers: entry.maxPlayers,
    };
    res.status(200).json(body);
  });

  const httpServer = http.createServer(app);
  const transport = new WebSocketTransport({
    server: httpServer,
    pingInterval: 3000,
    pingMaxRetries: 3,
  });

  const gameServer = new Server({
    transport,
    greet: opts.greet ?? false,
    gracefullyShutdown: opts.gracefullyShutdown ?? false,
  });

  gameServer.define(ROOM_NAME, RaceRoom);

  await gameServer.listen(port, host);

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr !== null ? addr.port : port;

  return {
    app,
    httpServer,
    gameServer,
    db,
    port: actualPort,
    host,
    close: async () => {
      await gameServer.gracefullyShutdown(false);
      roomCodeRegistry.clear();
      db.close();
    },
  };
}

const isMainModule = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(entry);
})();

if (isMainModule) {
  const port = Number(process.env.PORT ?? 2567);
  const host = process.env.HOST ?? '0.0.0.0';
  createGameServer({
    port,
    host,
    greet: true,
    gracefullyShutdown: true,
  })
    .then((running) => {
      console.log(
        `[apex-horizon-server] Colyseus + Express listening on http://${running.host}:${running.port}`,
      );
    })
    .catch((err) => {
      console.error('[apex-horizon-server] Failed to start:', err);
      process.exit(1);
    });
}
