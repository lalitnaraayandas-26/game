import { expect, test } from '@playwright/test';
import {
  attachErrorListeners,
  readSpeedKmh,
  sampleProfileMetrics,
  waitForActiveMetrics,
  waitForCountdownThenHud,
  waitForHudFromLoading,
} from './helpers';

test.describe('T2 — All Modes, Chunk Streaming, Quick Warp & FPS/Memory Profiling', () => {
  test('Free Roam streams chunks dynamically across Quick Warp biomes and profiles presets at 1080p', async ({
    page,
  }) => {
    const errTracker = attachErrorListeners(page);
    await page.setViewportSize({ width: 1920, height: 1080 });

    await page.goto('/');
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-free_roam').click();
    await page.getByTestId('car-card-supercar').click();
    await page.getByTestId('btn-car-continue').click();
    await page.getByTestId('map-card-city').click();
    await page.getByTestId('btn-start-session').click();

    await waitForHudFromLoading(page);
    const initialMetrics = await waitForActiveMetrics(page);

    // Must NOT load all 144 world chunks at once (high preset r=3 => max 49 chunks)
    expect(initialMetrics.loadedChunks).toBeGreaterThan(0);
    expect(initialMetrics.loadedChunks).toBeLessThanOrEqual(81);

    // Drive forward in City
    await page.keyboard.down('KeyW');
    await expect
      .poll(() => readSpeedKmh(page, 1), { timeout: 12_000 })
      .toBeGreaterThan(10);
    await page.keyboard.up('KeyW');

    // Quick Warp across distant biomes and verify bounded geometries/textures
    const biomeSnapshots: Array<{
      biome: string;
      loadedChunks: number;
      geometries: number;
      textures: number;
    }> = [
      {
        biome: 'city',
        loadedChunks: initialMetrics.loadedChunks,
        geometries: initialMetrics.geometries,
        textures: initialMetrics.textures,
      },
    ];

    for (const biome of ['mountain', 'coastal', 'drift_zone'] as const) {
      await page.getByTestId('btn-hud-pause').click();
      await expect(page.getByTestId('pause-modal')).toBeVisible();
      await page.getByTestId(`btn-quick-warp-${biome}`).click();
      await expect(page.getByTestId('gameplay-hud')).toBeVisible();
      await page.waitForTimeout(1400);
      const snap = await waitForActiveMetrics(page);
      expect(snap.loadedChunks).toBeGreaterThan(0);
      expect(snap.loadedChunks).toBeLessThanOrEqual(81);
      biomeSnapshots.push({
        biome,
        loadedChunks: snap.loadedChunks,
        geometries: snap.geometries,
        textures: snap.textures,
      });
    }

    // Geometries & textures should stay bounded after warping across 4 distant biomes (no unbounded leak)
    const cityGeo = biomeSnapshots[0].geometries;
    const lastGeo = biomeSnapshots[biomeSnapshots.length - 1].geometries;
    expect(lastGeo).toBeLessThan(Math.max(cityGeo * 3, 600));
    console.log('[APEX_CHUNK_SWEEP]', JSON.stringify(biomeSnapshots));

    // Profile Low, Medium, High, Ultra presets at 1080p
    const presetProfiles: Record<string, unknown> = {};
    for (const preset of ['low', 'medium', 'high', 'ultra'] as const) {
      await page.getByTestId('btn-hud-pause').click();
      await page.getByTestId('btn-pause-settings').click();
      await expect(page.getByTestId('screen-settings')).toBeVisible();
      await page.getByTestId(`preset-btn-${preset}`).click();
      await expect(page.getByTestId('active-preset-badge')).toHaveText(
        new RegExp(`^${preset}$`, 'i'),
      );
      await page.getByTestId('btn-settings-back').click();
      await page.getByTestId('btn-resume').click();
      await expect(page.getByTestId('gameplay-hud')).toBeVisible();

      const summary = await sampleProfileMetrics(page, 900, 180);
      presetProfiles[preset] = summary;

      // Verify preset did NOT silently downgrade
      const stored = JSON.parse(
        (await page.evaluate(() =>
          window.localStorage.getItem('apex-horizon-settings-v1'),
        ))!,
      );
      expect(stored.state.preset).toBe(preset);
    }
    console.log('[APEX_PRESET_PROFILE_1080P]', JSON.stringify(presetProfiles));

    // Reset preset to high & exit cleanly
    await page.getByTestId('btn-hud-pause').click();
    await page.getByTestId('btn-pause-settings').click();
    await page.getByTestId('preset-btn-high').click();
    await page.getByTestId('btn-settings-back').click();
    await page.getByTestId('btn-exit-menu').click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    errTracker.assertNoCriticalErrors();
  });

  test('Circuit, Sprint (with finish & results), Drift, and Time Trial modes operate end-to-end', async ({
    page,
  }) => {
    const errTracker = attachErrorListeners(page);
    await page.goto('/');

    // 1. Circuit Racing (enter countdown -> HUD -> pause/resume -> exit)
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-circuit').click();
    await page.getByTestId('car-card-racing').click();
    await page.getByTestId('btn-car-continue').click();
    await expect(page.getByTestId('track-card-apex_circuit')).toBeVisible();
    await page.getByTestId('btn-start-session').click();

    await waitForCountdownThenHud(page);
    await expect(page.getByTestId('hud-p1')).toContainText('LAP 1/3');
    await expect(page.getByTestId('hud-p1')).toContainText('CP 1/9');

    await page.keyboard.down('KeyW');
    await expect
      .poll(() => readSpeedKmh(page, 1), { timeout: 12_000 })
      .toBeGreaterThan(10);
    await page.keyboard.up('KeyW');

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    await page.getByTestId('btn-resume').click();
    await expect(page.getByTestId('gameplay-hud')).toBeVisible();

    await page.getByTestId('btn-hud-pause').click();
    await page.getByTestId('btn-exit-menu').click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    // 2. Drift Mode (verify 120s timer, SCORE HUD, drift input)
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-drift').click();
    await page.getByTestId('car-card-muscle').click();
    await page.getByTestId('btn-car-continue').click();
    await expect(page.getByTestId('track-card-dockside_drift')).toBeVisible();
    await page.getByTestId('btn-start-session').click();

    await waitForCountdownThenHud(page);
    await expect(page.getByTestId('hud-p1')).toContainText('SCORE:');

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1400);
    await page.keyboard.down('KeyD');
    await page.keyboard.down('Space');
    await page.waitForTimeout(800);
    await page.keyboard.up('Space');
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyW');

    await page.getByTestId('btn-hud-pause').click();
    await page.getByTestId('btn-exit-menu').click();

    // 3. Time Trial (verify 3-lap hotlap HUD)
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-time_trial').click();
    await page.getByTestId('car-card-sports').click();
    await page.getByTestId('btn-car-continue').click();
    await expect(page.getByTestId('track-card-apex_time_trial')).toBeVisible();
    await page.getByTestId('btn-start-session').click();

    await waitForCountdownThenHud(page);
    await expect(page.getByTestId('hud-p1')).toContainText('LAP 1/3');
    await page.getByTestId('btn-hud-pause').click();
    await page.getByTestId('btn-exit-menu').click();

    // 4. Sprint Racing — Azure Coastline Sprint straight to finish & Results Screen
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-sprint').click();
    await page.getByTestId('car-card-supercar').click();
    await page.getByTestId('btn-car-continue').click();
    await expect(page.getByTestId('track-card-coastal_sprint')).toBeVisible();
    await page.getByTestId('track-card-coastal_sprint').click();
    await page.getByTestId('btn-start-session').click();

    await waitForCountdownThenHud(page);
    await expect(page.getByTestId('hud-p1')).toContainText('CP 1/6');

    // Hold full throttle + nitro straight along the Azure Coastline Sprint
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');

    await expect(page.getByTestId('results-screen')).toBeVisible({
      timeout: 70_000,
    });
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');

    await expect(page.getByTestId('results-winner')).toContainText(/Wins!/i);
    await expect(page.getByTestId('results-standings')).toBeVisible();
    await page.getByTestId('btn-results-menu').click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    errTracker.assertNoCriticalErrors();
  });
});
