import { expect, test } from '@playwright/test';
import { attachErrorListeners } from './helpers';

const REAL_TRADEMARKS = [
  'ferrari',
  'porsche',
  'lamborghini',
  'ford',
  'chevrolet',
  'toyota',
  'nissan',
  'honda',
  'bmw',
  'mercedes',
  'audi',
  'mclaren',
  'bugatti',
];

const VEHICLE_CLASSES = [
  { id: 'sports', name: 'K-77 Apex', brand: 'Kurogane Motors' },
  { id: 'supercar', name: 'V12 Stratos', brand: 'Valken Dynamics' },
  { id: 'muscle', name: 'Thunderbolt 440', brand: 'Ironforge Auto' },
  { id: 'sedan', name: 'Solis GT', brand: 'Aurelia Automotive' },
  { id: 'suv', name: 'Ridgeback X8', brand: 'TerraPeak Works' },
  { id: 'racing', name: 'R-Zero Prototype', brand: 'Scuderia Nova' },
] as const;

const MODE_IDS = [
  'free_roam',
  'circuit',
  'sprint',
  'drift',
  'time_trial',
  'local_multiplayer',
  'online_multiplayer',
] as const;

const BIOME_IDS = [
  'city',
  'showroom',
  'highway',
  'circuit',
  'drift_zone',
  'coastal',
  'mountain',
  'countryside',
] as const;

test.describe('T1 — Screens, Garage (6 classes), Map Selection (8 biomes) & Settings Fidelity', () => {
  test('navigates all menus, customizes all 6 classes, verifies 8 biomes & preserves settings presets without silent downgrade', async ({
    page,
  }) => {
    const errTracker = attachErrorListeners(page);

    await page.goto('/');
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();
    await expect(page.getByText('APEX HORIZON')).toBeVisible();

    // Ensure zero real-world automotive trademarks appear (word-boundary match so "audio" does not trigger "audi")
    const mainBodyText = (await page.locator('body').innerText()).toLowerCase();
    for (const tm of REAL_TRADEMARKS) {
      expect(mainBodyText).not.toMatch(new RegExp(`\\b${tm}\\b`, 'i'));
    }

    // Verify Global Leaderboards and Profile Career modals open cleanly
    await page.getByTestId('btn-leaderboards').click();
    await expect(page.getByTestId('modal-leaderboard')).toBeVisible();
    await page.getByTestId('btn-leaderboard-close').click();
    await expect(page.getByTestId('modal-leaderboard')).toBeHidden();

    await page.getByTestId('btn-profile').click();
    await expect(page.getByTestId('modal-profile')).toBeVisible();
    await page.getByTestId('btn-profile-close').click();
    await expect(page.getByTestId('modal-profile')).toBeHidden();

    // 1. Main Menu -> Play Mode (all 7 modes)
    await page.getByTestId('btn-play').click();
    await expect(page.getByTestId('screen-play-mode')).toBeVisible();
    for (const modeId of MODE_IDS) {
      await expect(page.getByTestId(`mode-card-${modeId}`)).toBeVisible();
    }
    await page.getByRole('button', { name: /Main Menu/i }).click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    // 2. Garage: verify all 6 classes and customization controls
    await page.getByTestId('btn-garage').click();
    await expect(page.getByTestId('screen-garage')).toBeVisible();

    for (const vc of VEHICLE_CLASSES) {
      await page.getByTestId(`garage-car-tab-${vc.id}`).click();
      await expect(page.getByTestId('screen-garage')).toContainText(vc.name);
      await expect(page.getByTestId('screen-garage')).toContainText(vc.brand);
    }

    // Exercise paint, finish, wheel color, rim style, spoiler, aero kit, headlights, reset
    await page.getByTestId('garage-car-tab-sports').click();
    await page.getByTestId('garage-color-cobalt').click();
    await page.getByTestId('garage-finish-pearl').click();
    await page.getByTestId('garage-wheel-color-gold').click();
    await page.getByTestId('garage-rim-mesh').click();
    await page.getByTestId('garage-spoiler-gtWing').click();
    await page.getByTestId('garage-aero-track').click();

    const headlightsBtn = page.getByTestId('btn-garage-headlights');
    const beforeLightText = await headlightsBtn.innerText();
    await headlightsBtn.click();
    await expect(headlightsBtn).not.toHaveText(beforeLightText);

    await page.getByTestId('btn-garage-reset').click();
    await page.getByTestId('garage-color-emerald').click();
    await page.getByTestId('btn-upgrade-engineLevel').click();
    await page.getByTestId('btn-garage-save').click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    // 3. Car Select (6 classes) -> Map Select (8 biomes + Time/Weather)
    await page.getByTestId('btn-car-select').click();
    await expect(page.getByTestId('screen-car-select')).toBeVisible();

    for (const vc of VEHICLE_CLASSES) {
      await page.getByTestId(`car-card-${vc.id}`).click();
      await expect(page.getByTestId('screen-car-select')).toContainText(vc.brand);
      await expect(page.getByTestId('screen-car-select')).toContainText(vc.name);
    }

    // Select supercar and continue to Map Select (defaults to free_roam -> 8 biomes)
    await page.getByTestId('car-card-supercar').click();
    await page.getByTestId('btn-car-continue').click();
    await expect(page.getByTestId('screen-map-select')).toBeVisible();

    for (const biomeId of BIOME_IDS) {
      await expect(page.getByTestId(`map-card-${biomeId}`)).toBeVisible();
    }
    await page.getByTestId('map-card-coastal').click();
    await page.getByTestId('tod-btn-night').click();
    await page.getByTestId('weather-btn-rain').click();
    await page.getByTestId('tod-btn-noon').click();
    await page.getByTestId('weather-btn-clear').click();

    await page.getByRole('button', { name: /Cars/i }).click();
    await expect(page.getByTestId('screen-car-select')).toBeVisible();
    await page.getByRole('button', { name: /Modes/i }).click();
    await expect(page.getByTestId('screen-play-mode')).toBeVisible();
    await page.getByRole('button', { name: /Main Menu/i }).click();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();

    // 4. Settings: Presets (Low/Medium/High/Ultra), localStorage persistence & no silent downgrade, audio & keybindings
    await page.getByTestId('btn-settings').click();
    await expect(page.getByTestId('screen-settings')).toBeVisible();

    const expectedPresets = [
      {
        id: 'low',
        resolutionScale: 0.75,
        shadowQuality: 'off',
        postProcessing: false,
        drawDistance: 'low',
      },
      {
        id: 'medium',
        resolutionScale: 0.9,
        shadowQuality: 'low',
        postProcessing: true,
        drawDistance: 'medium',
      },
      {
        id: 'high',
        resolutionScale: 1.0,
        shadowQuality: 'medium',
        postProcessing: true,
        drawDistance: 'high',
      },
      {
        id: 'ultra',
        resolutionScale: 1.0,
        shadowQuality: 'high',
        postProcessing: true,
        drawDistance: 'ultra',
      },
    ] as const;

    for (const preset of expectedPresets) {
      await page.getByTestId(`preset-btn-${preset.id}`).click();
      await expect(page.getByTestId('active-preset-badge')).toHaveText(
        new RegExp(`^${preset.id}$`, 'i'),
      );

      const storedRaw = await page.evaluate(() =>
        window.localStorage.getItem('apex-horizon-settings-v1'),
      );
      expect(storedRaw).toBeTruthy();
      const stored = JSON.parse(storedRaw!);
      expect(stored.state.preset).toBe(preset.id);
      expect(stored.state.resolutionScale).toBe(preset.resolutionScale);
      expect(stored.state.shadowQuality).toBe(preset.shadowQuality);
      expect(stored.state.postProcessing).toBe(preset.postProcessing);
      expect(stored.state.drawDistance).toBe(preset.drawDistance);
    }

    // Audio sliders
    await page.getByTestId('slider-master-vol').fill('0.65');
    await page.getByTestId('slider-engine-vol').fill('0.55');
    await page.getByTestId('slider-sfx-vol').fill('0.7');
    await page.getByTestId('slider-music-vol').fill('0.3');

    const audioStored = JSON.parse(
      (await page.evaluate(() =>
        window.localStorage.getItem('apex-horizon-settings-v1'),
      ))!,
    );
    expect(audioStored.state.audio.masterVolume).toBeCloseTo(0.65, 2);
    expect(audioStored.state.audio.engineVolume).toBeCloseTo(0.55, 2);
    expect(audioStored.state.audio.sfxVolume).toBeCloseTo(0.7, 2);
    expect(audioStored.state.audio.musicVolume).toBeCloseTo(0.3, 2);

    // Keybinding remapper + reset
    const p1ThrottleBtn = page
      .getByTestId('screen-settings')
      .getByRole('button', { name: 'W', exact: true });
    await p1ThrottleBtn.click();
    await expect(
      page.getByTestId('screen-settings').getByRole('button', { name: 'Press Key...' }),
    ).toBeVisible();
    await page.keyboard.press('KeyI');
    await expect(
      page.getByTestId('screen-settings').getByRole('button', { name: 'I', exact: true }),
    ).toBeVisible();

    await page.getByTestId('btn-reset-bindings').click();
    await expect(
      page.getByTestId('screen-settings').getByRole('button', { name: 'W', exact: true }),
    ).toBeVisible();

    // Reload page and confirm Ultra preset persisted without silent downgrade
    await page.getByTestId('btn-settings-back').click();
    await page.reload();
    await expect(page.getByTestId('screen-main-menu')).toBeVisible();
    await page.getByTestId('btn-settings').click();
    await expect(page.getByTestId('active-preset-badge')).toHaveText(/ultra/i);
    await expect(page.getByTestId('select-shadow')).toHaveValue('high');
    await expect(page.getByTestId('select-draw-distance')).toHaveValue('ultra');

    // Reset preset back to high cleanly
    await page.getByTestId('preset-btn-high').click();
    await page.getByTestId('btn-settings-back').click();

    errTracker.assertNoCriticalErrors();
  });
});
