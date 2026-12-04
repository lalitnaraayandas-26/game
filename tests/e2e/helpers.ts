import { expect, type Page } from '@playwright/test';

export interface ApexMetricsSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  loadedChunks: number;
  geometries: number;
  textures: number;
  rendererBackend: string;
  updatedAt: number;
}

export interface ProfileSummary {
  avgFps: number;
  avgFrameMs: number;
  avgDrawCalls: number;
  loadedChunks: number;
  geometries: number;
  textures: number;
  backend: string;
  samples: number;
}

export function attachErrorListeners(
  page: Page,
  options: { allowNetworkErrors?: boolean } = {},
) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        options.allowNetworkErrors &&
        (text.includes('WebSocket') ||
          text.includes('ERR_CONNECTION') ||
          text.includes('Failed to fetch') ||
          text.includes('reconnection'))
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    assertNoCriticalErrors: () => {
      expect(pageErrors, `Uncaught pageerrors: ${pageErrors.join(' | ')}`).toEqual(
        [],
      );
      expect(
        consoleErrors,
        `Console errors: ${consoleErrors.join(' | ')}`,
      ).toEqual([]);
    },
  };
}

export async function waitForHudFromLoading(page: Page): Promise<void> {
  const hud = page.getByTestId('gameplay-hud');
  await expect(hud).toBeVisible({ timeout: 30_000 });
}

export async function waitForCountdownThenHud(page: Page): Promise<void> {
  // Loading screen transitions into countdown, then after 3s into gameplay-hud
  const hud = page.getByTestId('gameplay-hud');
  await expect(hud).toBeVisible({ timeout: 35_000 });
}

export async function readSpeedKmh(
  page: Page,
  player: 1 | 2 = 1,
): Promise<number> {
  const txt = await page.getByTestId(`hud-speed-p${player}`).innerText();
  const val = Number.parseInt(txt.trim(), 10);
  return Number.isFinite(val) ? val : 0;
}

export async function readMetrics(page: Page): Promise<ApexMetricsSnapshot> {
  return page.evaluate(() => {
    const m = (window as unknown as { __APEX_METRICS__?: ApexMetricsSnapshot })
      .__APEX_METRICS__;
    return (
      m ?? {
        fps: 0,
        frameMs: 0,
        drawCalls: 0,
        triangles: 0,
        loadedChunks: 0,
        geometries: 0,
        textures: 0,
        rendererBackend: 'unknown',
        updatedAt: 0,
      }
    );
  });
}

export async function waitForActiveMetrics(page: Page): Promise<ApexMetricsSnapshot> {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __APEX_METRICS__?: ApexMetricsSnapshot })
      .__APEX_METRICS__;
    return Boolean(m && m.updatedAt > 0 && m.loadedChunks > 0);
  }, { timeout: 25_000 });
  return readMetrics(page);
}

export async function sampleProfileMetrics(
  page: Page,
  durationMs = 2400,
  intervalMs = 200,
): Promise<ProfileSummary> {
  const samples: ApexMetricsSnapshot[] = [];
  const iterations = Math.max(3, Math.floor(durationMs / intervalMs));
  for (let i = 0; i < iterations; i++) {
    await page.waitForTimeout(intervalMs);
    const snap = await readMetrics(page);
    if (snap.updatedAt > 0) {
      samples.push(snap);
    }
  }
  const n = Math.max(1, samples.length);
  const sum = samples.reduce(
    (acc, s) => ({
      fps: acc.fps + s.fps,
      frameMs: acc.frameMs + s.frameMs,
      drawCalls: acc.drawCalls + s.drawCalls,
    }),
    { fps: 0, frameMs: 0, drawCalls: 0 },
  );
  const last = samples[samples.length - 1] ?? (await readMetrics(page));
  return {
    avgFps: Math.round((sum.fps / n) * 10) / 10,
    avgFrameMs: Math.round((sum.frameMs / n) * 10) / 10,
    avgDrawCalls: Math.round(sum.drawCalls / n),
    loadedChunks: last.loadedChunks,
    geometries: last.geometries,
    textures: last.textures,
    backend: last.rendererBackend,
    samples: samples.length,
  };
}
