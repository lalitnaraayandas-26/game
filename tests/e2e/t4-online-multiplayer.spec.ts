import { expect, test } from '@playwright/test';
import {
  attachErrorListeners,
  readSpeedKmh,
  waitForCountdownThenHud,
} from './helpers';

test.describe('T4 — Genuine Two-Session Online Colyseus Multiplayer & Reconnect', () => {
  test('connects two real browser sessions by 6-char code, syncs race start & driving, and recovers from disconnect/reload', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const errA = attachErrorListeners(pageA, { allowNetworkErrors: true });
    const errB = attachErrorListeners(pageB, { allowNetworkErrors: true });

    let wsFramesA = 0;
    let wsFramesB = 0;
    pageA.on('websocket', (ws) => {
      ws.on('framesent', () => {
        wsFramesA += 1;
      });
      ws.on('framereceived', () => {
        wsFramesA += 1;
      });
    });
    pageB.on('websocket', (ws) => {
      ws.on('framesent', () => {
        wsFramesB += 1;
      });
      ws.on('framereceived', () => {
        wsFramesB += 1;
      });
    });

    try {
      // 1. Session A creates a private room
      await pageA.goto('/');
      await pageA.getByTestId('btn-multiplayer').click();
      await expect(pageA.getByTestId('screen-multiplayer-lobby')).toBeVisible();

      await pageA.getByTestId('input-player-name').fill('PilotAlpha');
      await pageA.getByTestId('select-mp-vehicle').selectOption('supercar');
      await pageA.getByTestId('btn-create-room').click();

      const roomCodeElA = pageA.getByTestId('room-code-display');
      await expect(roomCodeElA).toHaveText(/^[A-Z0-9]{6}$/);
      const roomCode = (await roomCodeElA.innerText()).trim();
      expect(roomCode).toHaveLength(6);

      // Verify slot 2 waits for real opponent (no fake bots)
      await expect(pageA.getByTestId('lobby-player-0')).toContainText('PilotAlpha');
      await expect(pageA.getByTestId('lobby-player-1')).toContainText(
        'Waiting for opponent',
      );
      await expect(pageA.getByTestId('btn-start-race')).toBeDisabled();

      // Host chooses Coastal Sprint and readies up
      await pageA.getByTestId('select-mp-track').selectOption('coastal_sprint');
      await pageA.getByTestId('btn-ready').click();
      await expect(pageA.getByTestId('lobby-ready-badge-0')).toHaveText('READY');

      // 2. Session B joins the exact room via 6-char room code
      await pageB.goto('/');
      await pageB.getByTestId('btn-multiplayer').click();
      await expect(pageB.getByTestId('screen-multiplayer-lobby')).toBeVisible();

      await pageB.getByTestId('input-player-name').fill('PilotBravo');
      await pageB.getByTestId('select-mp-vehicle').selectOption('sports');
      await pageB.getByTestId('input-room-code').fill(roomCode);
      await pageB.getByTestId('btn-join-room').click();

      await expect(pageB.getByTestId('room-code-display')).toHaveText(roomCode);
      await expect(pageB.getByTestId('connection-status-badge')).toContainText(
        /connected/i,
      );

      // Verify both players see each other in lobby
      await expect(pageA.getByTestId('lobby-player-1')).toContainText('PilotBravo');
      await expect(pageB.getByTestId('lobby-player-0')).toContainText('PilotAlpha');
      await expect(pageB.getByTestId('lobby-player-1')).toContainText('PilotBravo');

      await pageB.getByTestId('btn-ready').click();
      await expect(pageA.getByTestId('lobby-ready-badge-1')).toHaveText('READY');
      await expect(pageA.getByTestId('btn-start-race')).toBeEnabled();

      // 3. Host starts race -> both sessions enter countdown -> gameplay HUD
      await pageA.getByTestId('btn-start-race').click();

      await Promise.all([
        waitForCountdownThenHud(pageA),
        waitForCountdownThenHud(pageB),
      ]);

      await expect(pageA.getByTestId('online-room-code')).toHaveText(
        `ROOM ${roomCode}`,
      );
      await expect(pageB.getByTestId('online-room-code')).toHaveText(
        `ROOM ${roomCode}`,
      );

      // Ensure room uptime exceeds Colyseus 5000ms reconnection minimum while driving concurrently
      await pageA.keyboard.down('KeyW');
      await pageA.keyboard.down('ShiftLeft');
      await pageB.keyboard.down('KeyW');
      await pageA.waitForTimeout(3500);

      const speedA = await readSpeedKmh(pageA, 1);
      const speedB = await readSpeedKmh(pageB, 1);
      expect(speedA).toBeGreaterThan(20);
      expect(speedB).toBeGreaterThan(20);
      expect(wsFramesA).toBeGreaterThan(10);
      expect(wsFramesB).toBeGreaterThan(10);

      // Verify checkpoint progression updates across server-authoritative sync
      await expect(pageA.getByTestId('hud-p1')).toContainText(/CP [2-6]\/6/);

      await pageA.keyboard.up('ShiftLeft');
      await pageA.keyboard.up('KeyW');
      await pageB.keyboard.up('KeyW');

      // 4. Simulate disconnect/reload on pageB and verify reconnect recovery
      await pageB.reload();
      await expect(pageB.getByTestId('screen-main-menu')).toBeVisible();

      // Page A should see opponent disconnect banner
      await expect(pageA.getByTestId('reconnect-banner')).toBeVisible({
        timeout: 15_000,
      });

      // Page B opens Multiplayer Lobby and uses saved sessionStorage reconnectionToken
      await pageB.getByTestId('btn-multiplayer').click();
      await expect(pageB.getByTestId('btn-reconnect')).toBeVisible();
      await pageB.getByTestId('btn-reconnect').click();

      // Page B returns into the active race HUD & Page A's disconnect banner clears
      await expect(pageB.getByTestId('gameplay-hud')).toBeVisible({
        timeout: 25_000,
      });
      await expect(pageB.getByTestId('online-room-code')).toHaveText(
        `ROOM ${roomCode}`,
      );
      await expect(pageA.getByTestId('reconnect-banner')).toBeHidden({
        timeout: 15_000,
      });

      // Verify post-reconnect driving & pose packet flow on Page B
      const wsFramesBeforePostReconnectDriveB = wsFramesB;
      await pageB.keyboard.down('KeyW');
      await pageB.waitForTimeout(1800);
      const speedAfterReconnectB = await readSpeedKmh(pageB, 1);
      await pageB.keyboard.up('KeyW');
      expect(speedAfterReconnectB).toBeGreaterThan(15);
      expect(wsFramesB).toBeGreaterThan(wsFramesBeforePostReconnectDriveB);

      // 5. Clean exit from both rooms back to Main Menu
      await pageA.getByTestId('btn-hud-pause').click();
      await pageA.getByTestId('btn-exit-menu').click();
      await expect(pageA.getByTestId('screen-main-menu')).toBeVisible();

      await pageB.getByTestId('btn-hud-pause').click();
      await pageB.getByTestId('btn-exit-menu').click();
      await expect(pageB.getByTestId('screen-main-menu')).toBeVisible();

      errA.assertNoCriticalErrors();
      errB.assertNoCriticalErrors();
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
