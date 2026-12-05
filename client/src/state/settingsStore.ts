import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type GraphicsPresetId = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type DrawDistanceLevel = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherMode = 'clear' | 'rain';
export type SplitOrientation = 'vertical' | 'horizontal';
export type TransmissionMode = 'auto' | 'manual';

export type ControlAction =
  | 'throttle'
  | 'brake'
  | 'steerLeft'
  | 'steerRight'
  | 'handbrake'
  | 'nitro'
  | 'shiftUp'
  | 'shiftDown'
  | 'camera'
  | 'headlights'
  | 'reset'
  | 'indicatorLeft'
  | 'indicatorRight';

export type PlayerKeyBindings = Record<ControlAction, string>;

export interface AudioSettings {
  masterVolume: number;
  engineVolume: number;
  sfxVolume: number;
  musicVolume: number;
  musicMuted: boolean;
}

export interface GraphicsSettingsSlice {
  resolutionScale: number;
  shadowQuality: ShadowQuality;
  postProcessing: boolean;
  motionBlur: boolean;
  drawDistance: DrawDistanceLevel;
  envReflectionDetail: number;
  rainParticles: number;
}

export interface SettingsState extends GraphicsSettingsSlice {
  preset: GraphicsPresetId;
  dayNightCycle: boolean;
  dayNightSpeed: number;
  timeOfDay: number;
  weather: WeatherMode;
  splitOrientation: SplitOrientation;
  transmissionMode: TransmissionMode;
  preferWebGPU: boolean;
  audio: AudioSettings;
  bindings: {
    p1: PlayerKeyBindings;
    p2: PlayerKeyBindings;
  };

  applyPreset: (preset: Exclude<GraphicsPresetId, 'custom'>) => void;
  setSetting: <K extends SettingsDataKey>(key: K, value: SettingsState[K]) => void;
  setTimeOfDay: (hour: number) => void;
  advanceTimeOfDay: (deltaHours: number) => void;
  setWeather: (weather: WeatherMode) => void;
  setAudio: (partial: Partial<AudioSettings>) => void;
  setKeyBinding: (slot: 0 | 1, action: ControlAction, code: string) => void;
  resetBindings: () => void;
  getDrawRadiusChunks: () => number;
}

type SettingsDataKey =
  | 'resolutionScale'
  | 'shadowQuality'
  | 'postProcessing'
  | 'motionBlur'
  | 'drawDistance'
  | 'envReflectionDetail'
  | 'rainParticles'
  | 'dayNightCycle'
  | 'dayNightSpeed'
  | 'timeOfDay'
  | 'weather'
  | 'splitOrientation'
  | 'transmissionMode'
  | 'preferWebGPU';

const GRAPHICS_KEYS = new Set<string>([
  'resolutionScale',
  'shadowQuality',
  'postProcessing',
  'motionBlur',
  'drawDistance',
  'envReflectionDetail',
  'rainParticles',
]);

export const GRAPHICS_PRESETS: Record<
  Exclude<GraphicsPresetId, 'custom'>,
  GraphicsSettingsSlice
> = {
  low: {
    resolutionScale: 0.75,
    shadowQuality: 'off',
    postProcessing: false,
    motionBlur: false,
    drawDistance: 'low',
    envReflectionDetail: 64,
    rainParticles: 400,
  },
  medium: {
    resolutionScale: 0.9,
    shadowQuality: 'low',
    postProcessing: true,
    motionBlur: false,
    drawDistance: 'medium',
    envReflectionDetail: 128,
    rainParticles: 1000,
  },
  high: {
    resolutionScale: 1.0,
    shadowQuality: 'medium',
    postProcessing: true,
    motionBlur: true,
    drawDistance: 'high',
    envReflectionDetail: 256,
    rainParticles: 1800,
  },
  ultra: {
    resolutionScale: 1.0,
    shadowQuality: 'high',
    postProcessing: true,
    motionBlur: true,
    drawDistance: 'ultra',
    envReflectionDetail: 512,
    rainParticles: 2600,
  },
};

export const DRAW_DISTANCE_CHUNKS: Record<DrawDistanceLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  ultra: 4,
};

export const SHADOW_MAP_SIZES: Record<ShadowQuality, number> = {
  off: 0,
  low: 1024,
  medium: 2048,
  high: 4096,
};

export const DEFAULT_P1_BINDINGS: PlayerKeyBindings = {
  throttle: 'KeyW',
  brake: 'KeyS',
  steerLeft: 'KeyA',
  steerRight: 'KeyD',
  handbrake: 'Space',
  nitro: 'ShiftLeft',
  shiftUp: 'KeyF',
  shiftDown: 'KeyV',
  camera: 'KeyC',
  headlights: 'KeyL',
  reset: 'KeyR',
  indicatorLeft: 'KeyQ',
  indicatorRight: 'KeyE',
};

export const DEFAULT_P2_BINDINGS: PlayerKeyBindings = {
  throttle: 'ArrowUp',
  brake: 'ArrowDown',
  steerLeft: 'ArrowLeft',
  steerRight: 'ArrowRight',
  handbrake: 'Numpad0',
  nitro: 'NumpadEnter',
  shiftUp: 'NumpadAdd',
  shiftDown: 'NumpadSubtract',
  camera: 'Period',
  headlights: 'Semicolon',
  reset: 'Backspace',
  indicatorLeft: 'BracketLeft',
  indicatorRight: 'BracketRight',
};

function createSafeStorage(): StateStorage {
  const memoryFallback = new Map<string, string>();
  const getBrowserStorage = (): Storage | null => {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        return window.localStorage;
      }
    } catch {
      // ignore sandboxed storage errors
    }
    return null;
  };
  return {
    getItem: (name: string) => {
      const ls = getBrowserStorage();
      if (ls) {
        try {
          return ls.getItem(name);
        } catch {
          // ignore
        }
      }
      return memoryFallback.get(name) ?? null;
    },
    setItem: (name: string, value: string) => {
      const ls = getBrowserStorage();
      if (ls) {
        try {
          ls.setItem(name, value);
          return;
        } catch {
          // ignore
        }
      }
      memoryFallback.set(name, value);
    },
    removeItem: (name: string) => {
      const ls = getBrowserStorage();
      if (ls) {
        try {
          ls.removeItem(name);
          return;
        } catch {
          // ignore
        }
      }
      memoryFallback.delete(name);
    },
  };
}

function normalizeHour(hour: number): number {
  const wrapped = hour % 24;
  return wrapped < 0 ? wrapped + 24 : wrapped;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      preset: 'high',
      ...GRAPHICS_PRESETS.high,
      dayNightCycle: true,
      dayNightSpeed: 1.0,
      timeOfDay: 10.5,
      weather: 'clear',
      splitOrientation: 'vertical',
      transmissionMode: 'auto',
      preferWebGPU: false,
      audio: {
        masterVolume: 0.8,
        engineVolume: 0.75,
        sfxVolume: 0.85,
        musicVolume: 0.45,
        musicMuted: false,
      },
      bindings: {
        p1: { ...DEFAULT_P1_BINDINGS },
        p2: { ...DEFAULT_P2_BINDINGS },
      },

      applyPreset: (preset) => {
        const cfg = GRAPHICS_PRESETS[preset];
        if (!cfg) return;
        set({
          preset,
          ...cfg,
        });
      },

      setSetting: (key, value) => {
        set((state) => ({
          ...state,
          [key]:
            key === 'timeOfDay'
              ? normalizeHour(value as number)
              : key === 'resolutionScale'
                ? Math.min(1, Math.max(0.5, value as number))
                : value,
          preset: GRAPHICS_KEYS.has(key) ? 'custom' : state.preset,
        }));
      },

      setTimeOfDay: (hour) => {
        set({ timeOfDay: normalizeHour(hour) });
      },

      advanceTimeOfDay: (deltaHours) => {
        set((state) => ({
          timeOfDay: normalizeHour(state.timeOfDay + deltaHours),
        }));
      },

      setWeather: (weather) => {
        set({ weather });
      },

      setAudio: (partial) => {
        set((state) => ({
          audio: {
            ...state.audio,
            ...partial,
          },
        }));
      },

      setKeyBinding: (slot, action, code) => {
        set((state) => ({
          bindings: {
            ...state.bindings,
            [slot === 0 ? 'p1' : 'p2']: {
              ...state.bindings[slot === 0 ? 'p1' : 'p2'],
              [action]: code,
            },
          },
        }));
      },

      resetBindings: () => {
        set({
          bindings: {
            p1: { ...DEFAULT_P1_BINDINGS },
            p2: { ...DEFAULT_P2_BINDINGS },
          },
        });
      },

      getDrawRadiusChunks: () => {
        return DRAW_DISTANCE_CHUNKS[get().drawDistance] ?? 3;
      },
    }),
    {
      name: 'apex-horizon-settings-v1',
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => ({
        preset: state.preset,
        resolutionScale: state.resolutionScale,
        shadowQuality: state.shadowQuality,
        postProcessing: state.postProcessing,
        motionBlur: state.motionBlur,
        drawDistance: state.drawDistance,
        envReflectionDetail: state.envReflectionDetail,
        rainParticles: state.rainParticles,
        dayNightCycle: state.dayNightCycle,
        dayNightSpeed: state.dayNightSpeed,
        timeOfDay: state.timeOfDay,
        weather: state.weather,
        splitOrientation: state.splitOrientation,
        transmissionMode: state.transmissionMode,
        preferWebGPU: state.preferWebGPU,
        audio: state.audio,
        bindings: state.bindings,
      }),
    },
  ),
);
