import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/input/InputManager';
import { useGameStore } from '../src/state/gameStore';
import { useSettingsStore } from '../src/state/settingsStore';

describe('InputManager & Conflict-Free 2P Controls', () => {
  let manager: InputManager;

  beforeEach(() => {
    manager = new InputManager();
    useSettingsStore.getState().resetBindings();
    useGameStore.getState().setMode('free_roam');
    useGameStore.getState().setScreen('hud');
    useGameStore.getState().setPaused(false);
  });

  it('handles simultaneous conflict-free P1 and P2 controls in local_multiplayer', () => {
    useGameStore.getState().setMode('local_multiplayer');

    // Both players accelerate, steer in opposite directions, handbrake, and nitro at the same time
    manager.handleKeyDown({ code: 'KeyW' });
    manager.handleKeyDown({ code: 'KeyA' });
    manager.handleKeyDown({ code: 'Space' });
    manager.handleKeyDown({ code: 'ShiftLeft' });

    manager.handleKeyDown({ code: 'ArrowUp' });
    manager.handleKeyDown({ code: 'ArrowRight' });
    manager.handleKeyDown({ code: 'Numpad0' });
    manager.handleKeyDown({ code: 'NumpadEnter' });

    const p1 = manager.getPlayerControls(0, 'local_multiplayer');
    const p2 = manager.getPlayerControls(1, 'local_multiplayer');

    expect(p1).toEqual({
      throttle: 1,
      brake: 0,
      steer: 1,
      handbrake: true,
      nitro: true,
    });
    expect(p2).toEqual({
      throttle: 1,
      brake: 0,
      steer: -1,
      handbrake: true,
      nitro: true,
    });

    // Releasing P1 keys leaves P2 completely unaffected
    manager.handleKeyUp({ code: 'KeyW' });
    manager.handleKeyUp({ code: 'Space' });
    const p1After = manager.getPlayerControls(0, 'local_multiplayer');
    const p2After = manager.getPlayerControls(1, 'local_multiplayer');
    expect(p1After.throttle).toBe(0);
    expect(p1After.handbrake).toBe(false);
    expect(p2After.throttle).toBe(1);
    expect(p2After.handbrake).toBe(true);
  });

  it('supports laptop secondary fallback keys (Slash/ShiftRight) for P2', () => {
    useGameStore.getState().setMode('local_multiplayer');
    manager.handleKeyDown({ code: 'Slash' });
    manager.handleKeyDown({ code: 'ShiftRight' });

    const p2 = manager.getPlayerControls(1, 'local_multiplayer');
    expect(p2.handbrake).toBe(true);
    expect(p2.nitro).toBe(true);

    const p1 = manager.getPlayerControls(0, 'local_multiplayer');
    expect(p1.handbrake).toBe(false);
    expect(p1.nitro).toBe(false);
  });

  it('aliases Arrow keys to P1 ONLY when not in local_multiplayer', () => {
    useGameStore.getState().setMode('circuit');
    manager.handleKeyDown({ code: 'ArrowUp' });
    manager.handleKeyDown({ code: 'ArrowLeft' });

    const singleP1 = manager.getPlayerControls(0, 'circuit');
    expect(singleP1.throttle).toBe(1);
    expect(singleP1.steer).toBe(1);

    // Switch to local_multiplayer -> Arrow keys must NOT control P1
    useGameStore.getState().setMode('local_multiplayer');
    const splitP1 = manager.getPlayerControls(0, 'local_multiplayer');
    const splitP2 = manager.getPlayerControls(1, 'local_multiplayer');
    expect(splitP1.throttle).toBe(0);
    expect(splitP1.steer).toBe(0);
    expect(splitP2.throttle).toBe(1);
    expect(splitP2.steer).toBe(1);
  });

  it('prevents default on game keys only while gameplay is active and not typing in an input', () => {
    const preventGameplay = vi.fn();
    manager.handleKeyDown({
      code: 'Space',
      preventDefault: preventGameplay,
      target: { tagName: 'CANVAS' } as unknown as EventTarget,
    });
    expect(preventGameplay).toHaveBeenCalledTimes(1);

    // Typing in a text input (e.g. room code) must NOT call preventDefault
    const preventInput = vi.fn();
    manager.handleKeyDown({
      code: 'Space',
      preventDefault: preventInput,
      target: { tagName: 'INPUT' } as unknown as EventTarget,
    });
    expect(preventInput).not.toHaveBeenCalled();

    // When on menu or paused, must NOT call preventDefault
    useGameStore.getState().setScreen('multiplayer_lobby');
    const preventMenu = vi.fn();
    manager.handleKeyDown({
      code: 'ArrowUp',
      preventDefault: preventMenu,
    });
    expect(preventMenu).not.toHaveBeenCalled();

    useGameStore.getState().setScreen('hud');
    useGameStore.getState().setPaused(true);
    const preventPaused = vi.fn();
    manager.handleKeyDown({
      code: 'ArrowDown',
      preventDefault: preventPaused,
    });
    expect(preventPaused).not.toHaveBeenCalled();
  });

  it('supports edge-triggered action consumption and custom remapping', () => {
    useSettingsStore.getState().setKeyBinding(0, 'camera', 'KeyV');

    manager.handleKeyDown({ code: 'KeyV' });
    expect(manager.consumeActionJustPressed(0, 'camera', 'free_roam')).toBe(true);
    // Consumed once per press
    expect(manager.consumeActionJustPressed(0, 'camera', 'free_roam')).toBe(false);

    // Key repeat does not re-trigger
    manager.handleKeyDown({ code: 'KeyV', repeat: true });
    expect(manager.consumeActionJustPressed(0, 'camera', 'free_roam')).toBe(false);

    // Releasing and pressing again triggers
    manager.handleKeyUp({ code: 'KeyV' });
    manager.handleKeyDown({ code: 'KeyV' });
    expect(manager.consumeActionJustPressed(0, 'camera', 'free_roam')).toBe(true);
  });
});
