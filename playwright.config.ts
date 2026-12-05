import { execFileSync } from 'node:child_process';
import { defineConfig, devices } from '@playwright/test';

function resolveFreePort(
  envVar: string,
  preferredPort: number,
  fallbackPort: number,
): number {
  const fromEnv = Number.parseInt(process.env[envVar] ?? '', 10);
  if (Number.isInteger(fromEnv) && fromEnv > 0 && fromEnv <= 65535) {
    return fromEnv;
  }

  const probeScript = `
    const net = require('node:net');
    const preferred = Number(process.argv[1]);
    const fallback = Number(process.argv[2]);
    function canBind(port, host) {
      return new Promise((resolve) => {
        const srv = net.createServer();
        srv.unref();
        srv.once('error', () => resolve(false));
        srv.listen({ port, host, exclusive: true }, () => {
          srv.close(() => resolve(true));
        });
      });
    }
    async function isFree(port) {
      return (await canBind(port, '0.0.0.0')) && (await canBind(port, '127.0.0.1'));
    }
    function getEphemeral() {
      return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.once('error', reject);
        srv.listen({ port: 0, host: '127.0.0.1', exclusive: true }, () => {
          const addr = srv.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          srv.close(() => resolve(port));
        });
      });
    }
    (async () => {
      if (await isFree(preferred)) {
        process.stdout.write(String(preferred));
        return;
      }
      if (await isFree(fallback)) {
        process.stdout.write(String(fallback));
        return;
      }
      process.stdout.write(String(await getEphemeral()));
    })().catch(() => {
      process.stdout.write(String(preferred));
    });
  `;

  try {
    const out = execFileSync(
      process.execPath,
      ['-e', probeScript, String(preferredPort), String(fallbackPort)],
      { encoding: 'utf8', timeout: 5000 },
    ).trim();
    const parsed = Number.parseInt(out, 10);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
  } catch {
    // Fall back to preferredPort if probe subprocess fails
  }
  return preferredPort;
}

const serverPort = resolveFreePort('E2E_SERVER_PORT', 2567, 2597);
const clientPort = resolveFreePort('E2E_CLIENT_PORT', 5173, 5193);
process.env.E2E_SERVER_PORT = String(serverPort);
process.env.E2E_CLIENT_PORT = String(clientPort);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 150_000,
  expect: {
    timeout: 20_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${clientPort}`,
    viewport: { width: 1280, height: 720 },
    headless: true,
    launchOptions: {
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: [
    {
      command:
        'npm --workspace=@apex-horizon/server exec -- tsx --conditions=development src/index.ts',
      url: `http://127.0.0.1:${serverPort}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        PORT: String(serverPort),
        HOST: '127.0.0.1',
        CLIENT_ORIGIN: `http://localhost:${clientPort}`,
      },
    },
    {
      command: `npm --workspace=@apex-horizon/client run dev -- --port ${clientPort} --strictPort`,
      url: `http://localhost:${clientPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        VITE_COLYSEUS_WS_URL: `ws://localhost:${serverPort}`,
        VITE_SERVER_HTTP_URL: `http://localhost:${serverPort}`,
      },
    },
  ],
});
