import { expect, test } from '@playwright/test';
import {
  attachErrorListeners,
  readSpeedKmh,
  sampleProfileMetrics,
  waitForActiveMetrics,
  waitForCountdownThenHud,
} from './helpers';

test.describe('T3 — Local 2P Split-Screen Simultaneous Dual Input', () => {
  test('supports simultaneous P1 & P2 controls, independent HUDs/cameras/handbrakes, and winner results', async ({
    page,
  }) => {
    const errTracker = attachErrorListeners(page);
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.goto('/');
    await page.getByTestId('btn-play').click();
    await page.getByTestId('mode-card-local_multiplayer').click();

    // Select distinct P1 & P2 vehicles
    await expect(page.getByTestId('screen-car-select')).toBeVisible();
    await page.getByTestId('car-slot-tab-p1').click();
    await page.getByTestId('car-card-supercar').click();
    await page.getByTestId('car-slot-tab-p2').click();
    await page.getByTestId('car-card-muscle').click();
    await page.getByTestId('btn-car-continue').click();

    // Select Coastal Sprint so both players can race straight to the finish
    await expect(page.getByTestId('screen-map-select')).toBeVisible();
    await page.getByTestId('track-card-coastal_sprint').click();
    await page.getByTestId('btn-start-session').click();

    await waitForCountdownThenHud(page);
    await expect(page.getByTestId('hud-p1')).toBeVisible();
    await expect(page.getByTestId('hud-p2')).toBeVisible();
    await waitForActiveMetrics(page);

    // Verify camera toggle independently: KeyC (P1) and Period (P2)
    await expect(page.getByTestId('hud-p1')).toContainText(/CHASE NEAR/i);
    await expect(page.getByTestId('hud-p2')).toContainText(/CHASE NEAR/i);
    await page.keyboard.press('KeyC');
    await expect(page.getByTestId('hud-p1')).toContainText(/CHASE FAR/i);
    await expect(page.getByTestId('hud-p2')).toContainText(/CHASE NEAR/i);
    await page.keyboard.press('Period');
    await expect(page.getByTestId('hud-p2')).toContainText(/CHASE FAR/i);

    // Simultaneous dual input: hold P1 (W + ShiftLeft + D) and P2 (ArrowUp + NumpadEnter + ArrowLeft)
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyD');
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('NumpadEnter');
    await page.keyboard.down('ArrowLeft');

    await page.waitForTimeout(1800);

    const p1Speed = await readSpeedKmh(page, 1);
    const p2Speed = await readSpeedKmh(page, 2);
    expect(p1Speed).toBeGreaterThan(15);
    expect(p2Speed).toBeGreaterThan(15);

    // Release steering and check simultaneous handbrake (Space & Numpad0)
    await page.keyboard.up('KeyD');
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('Space');
    await page.keyboard.down('Numpad0');
    await expect(page.getByTestId('hud-p1')).toContainText('BRK');
    await expect(page.getByTestId('hud-p2')).toContainText('BRK');
    await page.keyboard.up('Space');
    await page.keyboard.up('Numpad0');

    // Profile 2P split-screen briefly
    const splitProfile = await sampleProfileMetrics(page, 1500, 250);
    console.log('[APEX_2P_SPLITSCREEN_PROFILE]', JSON.stringify(splitProfile));

    // Continue driving straight to finish Coastal Sprint and trigger Results Screen
    await expect(page.getByTestId('results-screen')).toBeVisible({
      timeout: 75_000,
    });

    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('ArrowUp');
    await page.keyboard.up('NumpadEnter');

    await expect(page.getByTestId('results-winner')).toContainText(/Player [12] Wins!/i);
    await expect(page.getByTestId('results-standings')).toContainText('Player 1');
    await expect(page.getByTestId('results-standings')).toContainText('Player 2');

    await page.getByTestId('btn-results-menu').click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    errTracker.assertNoCriticalErrors();
  });
});
