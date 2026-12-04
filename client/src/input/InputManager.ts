import type { GameModeId } from '@apex-horizon/shared';
import {
  useSettingsStore,
  type ControlAction,
  type PlayerKeyBindings,
} from '../state/settingsStore';
import { useGameStore } from '../state/gameStore';

export interface PlayerControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  nitro: boolean;
}

const PREVENT_DEFAULT_ALWAYS_GAME_CODES = new Set<string>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Numpad0',
  'NumpadEnter',
]);

const P2_SECONDARY_FALLBACKS: Partial<Record<ControlAction, string>> = {
  handbrake: 'Slash',
  nitro: 'ShiftRight',
};

const P1_SINGLE_PLAYER_ARROW_ALIASES: Partial<Record<ControlAction, string>> = {
  throttle: 'ArrowUp',
  brake: 'ArrowDown',
  steerLeft: 'ArrowLeft',
  steerRight: 'ArrowRight',
};

export interface KeyboardEventLike {
  code: string;
  repeat?: boolean;
  target?: EventTarget | null;
  preventDefault?: () => void;
}

function isEditableElement(target: EventTarget | null | undefined): boolean {
  if (typeof document !== 'undefined' && document.activeElement) {
    const tag = document.activeElement.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    if ((document.activeElement as HTMLElement).isContentEditable) {
      return true;
    }
  }
  if (target && typeof target === 'object' && 'tagName' in target) {
    const tag = String((target as { tagName?: string }).tagName ?? '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
    if ((target as { isContentEditable?: boolean }).isContentEditable) {
      return true;
    }
  }
  return false;
}

export class InputManager {
  readonly pressedCodes = new Set<string>();
  readonly justPressedCodes = new Set<string>();
  private attachedTarget: {
    addEventListener: (type: string, listener: EventListener) => void;
    removeEventListener: (type: string, listener: EventListener) => void;
  } | null = null;
  private escapeListeners = new Set<() => void>();

  private readonly onKeyDownBound = (evt: Event) => {
    this.handleKeyDown(evt as unknown as KeyboardEventLike);
  };

  private readonly onKeyUpBound = (evt: Event) => {
    this.handleKeyUp(evt as unknown as KeyboardEventLike);
  };

  private readonly onBlurBound = () => {
    this.clear();
  };

  attach(
    target:
      | (Window & {
          addEventListener: (type: string, listener: EventListener) => void;
          removeEventListener: (type: string, listener: EventListener) => void;
        })
      | undefined = typeof window !== 'undefined' ? window : undefined,
  ): void {
    if (!target || this.attachedTarget === target) return;
    this.detach();
    this.attachedTarget = target;
    target.addEventListener('keydown', this.onKeyDownBound);
    target.addEventListener('keyup', this.onKeyUpBound);
    target.addEventListener('blur', this.onBlurBound);
  }

  detach(): void {
    if (!this.attachedTarget) return;
    this.attachedTarget.removeEventListener('keydown', this.onKeyDownBound);
    this.attachedTarget.removeEventListener('keyup', this.onKeyUpBound);
    this.attachedTarget.removeEventListener('blur', this.onBlurBound);
    this.attachedTarget = null;
  }

  onEscape(cb: () => void): () => void {
    this.escapeListeners.add(cb);
    return () => {
      this.escapeListeners.delete(cb);
    };
  }

  isGameplayActive(): boolean {
    const { screen, isPaused } = useGameStore.getState();
    return (screen === 'hud' || screen === 'countdown') && !isPaused;
  }

  shouldPreventDefault(code: string, target?: EventTarget | null): boolean {
    if (isEditableElement(target)) return false;
    if (!this.isGameplayActive()) return false;
    if (PREVENT_DEFAULT_ALWAYS_GAME_CODES.has(code)) return true;

    const { bindings } = useSettingsStore.getState();
    for (const c of Object.values(bindings.p1)) {
      if (c === code) return true;
    }
    for (const c of Object.values(bindings.p2)) {
      if (c === code) return true;
    }
    return false;
  }

  handleKeyDown(e: KeyboardEventLike): void {
    const code = e.code;
    if (!code) return;

    if (this.shouldPreventDefault(code, e.target)) {
      e.preventDefault?.();
    }

    if (code === 'Escape' && !e.repeat && !isEditableElement(e.target)) {
      for (const listener of this.escapeListeners) {
        listener();
      }
    }

    if (!this.pressedCodes.has(code)) {
      this.justPressedCodes.add(code);
    }
    this.pressedCodes.add(code);
  }

  handleKeyUp(e: KeyboardEventLike): void {
    const code = e.code;
    if (!code) return;
    this.pressedCodes.delete(code);
    this.justPressedCodes.delete(code);
  }

  clear(): void {
    this.pressedCodes.clear();
    this.justPressedCodes.clear();
  }

  isCodeDown(code: string): boolean {
    return this.pressedCodes.has(code);
  }

  private getCodesForAction(
    slot: 0 | 1,
    action: ControlAction,
    mode: GameModeId,
    bindingsOverride?: { p1: PlayerKeyBindings; p2: PlayerKeyBindings },
  ): string[] {
    const bindings = bindingsOverride ?? useSettingsStore.getState().bindings;
    const playerBindings = slot === 0 ? bindings.p1 : bindings.p2;
    const primary = playerBindings[action];
    const codes: string[] = [primary];

    if (slot === 0 && mode !== 'local_multiplayer') {
      const alias = P1_SINGLE_PLAYER_ARROW_ALIASES[action];
      if (alias && alias !== primary) {
        codes.push(alias);
      }
    }

    if (slot === 1) {
      const fallback = P2_SECONDARY_FALLBACKS[action];
      if (
        fallback &&
        ((action === 'handbrake' && primary === 'Numpad0') ||
          (action === 'nitro' && primary === 'NumpadEnter'))
      ) {
        codes.push(fallback);
      }
    }

    return codes;
  }

  isActionPressed(
    slot: 0 | 1,
    action: ControlAction,
    mode: GameModeId = useGameStore.getState().mode,
    bindingsOverride?: { p1: PlayerKeyBindings; p2: PlayerKeyBindings },
  ): boolean {
    const codes = this.getCodesForAction(slot, action, mode, bindingsOverride);
    for (const code of codes) {
      if (this.pressedCodes.has(code)) return true;
    }
    return false;
  }

  consumeActionJustPressed(
    slot: 0 | 1,
    action: ControlAction,
    mode: GameModeId = useGameStore.getState().mode,
    bindingsOverride?: { p1: PlayerKeyBindings; p2: PlayerKeyBindings },
  ): boolean {
    const codes = this.getCodesForAction(slot, action, mode, bindingsOverride);
    for (const code of codes) {
      if (this.justPressedCodes.has(code)) {
        this.justPressedCodes.delete(code);
        return true;
      }
    }
    return false;
  }

  getPlayerControls(
    slot: 0 | 1,
    mode: GameModeId = useGameStore.getState().mode,
    bindingsOverride?: { p1: PlayerKeyBindings; p2: PlayerKeyBindings },
  ): PlayerControlInput {
    const throttle = this.isActionPressed(slot, 'throttle', mode, bindingsOverride)
      ? 1
      : 0;
    const brake = this.isActionPressed(slot, 'brake', mode, bindingsOverride) ? 1 : 0;
    const left = this.isActionPressed(slot, 'steerLeft', mode, bindingsOverride)
      ? 1
      : 0;
    const right = this.isActionPressed(slot, 'steerRight', mode, bindingsOverride)
      ? 1
      : 0;
    const steer = left - right; // +1 = left, -1 = right
    const handbrake = this.isActionPressed(
      slot,
      'handbrake',
      mode,
      bindingsOverride,
    );
    const nitro = this.isActionPressed(slot, 'nitro', mode, bindingsOverride);

    return {
      throttle,
      brake,
      steer,
      handbrake,
      nitro,
    };
  }
}

export const inputManager = new InputManager();
