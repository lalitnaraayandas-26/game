import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  DEFAULT_UPGRADES,
  UPGRADE_PART_COSTS,
  VEHICLE_UNLOCK_PRICES,
  type VehicleClassId,
  type VehiclePerformanceUpgrades,
} from '@apex-horizon/shared';
import { apiClient, type ApiProfile, type ApiUser } from '../network/ApiClient';
import { useGarageStore } from './garageStore';

function createSafeStorage(): StateStorage {
  const memoryFallback = new Map<string, string>();
  const getLs = (): Storage | null => {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        return window.localStorage;
      }
    } catch {
      // ignore
    }
    return null;
  };
  return {
    getItem: (name) => {
      const ls = getLs();
      if (ls) {
        try {
          return ls.getItem(name);
        } catch {
          // ignore
        }
      }
      return memoryFallback.get(name) ?? null;
    },
    setItem: (name, value) => {
      const ls = getLs();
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
    removeItem: (name) => {
      const ls = getLs();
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

export interface AuthState {
  token: string | null;
  user: ApiUser | null;
  profile: ApiProfile | null;
  guestCredits: number;
  guestXp: number;
  guestUnlocked: VehicleClassId[];
  authError: string | null;
  busy: boolean;

  hydrateSession: () => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<boolean>;
  login: (login: string, password: string) => Promise<boolean>;
  logout: () => void;
  clearError: () => void;
  getEffectiveCredits: () => number;
  isVehicleUnlockedInCareer: (id: VehicleClassId) => boolean;
  unlockVehicle: (id: VehicleClassId) => Promise<{ ok: boolean; error?: string }>;
  upgradePart: (
    id: VehicleClassId,
    part: keyof VehiclePerformanceUpgrades,
  ) => Promise<{ ok: boolean; error?: string }>;
  awardRaceResult: (payload: {
    won: boolean;
    driftScore: number;
    creditsEarned: number;
    xpEarned: number;
  }) => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      profile: null,
      guestCredits: 4000,
      guestXp: 0,
      guestUnlocked: ['sports', 'sedan', 'muscle', 'suv', 'supercar', 'racing'],
      authError: null,
      busy: false,

      hydrateSession: async () => {
        const token = get().token;
        if (!token) return;
        try {
          const res = await apiClient.me(token);
          set({ user: res.user, profile: res.profile, authError: null });
          useGarageStore.getState().setAllUpgrades(res.profile.upgrades);
        } catch {
          // Token expired or server unavailable; keep guest fallback gracefully
          set({ token: null, user: null, profile: null });
        }
      },

      register: async (username, email, password) => {
        set({ busy: true, authError: null });
        try {
          const res = await apiClient.register(username, email, password);
          set({
            token: res.token,
            user: res.user,
            profile: res.profile,
            busy: false,
            authError: null,
          });
          useGarageStore.getState().setAllUpgrades(res.profile.upgrades);
          return true;
        } catch (err) {
          set({
            busy: false,
            authError: err instanceof Error ? err.message : 'REGISTER_FAILED',
          });
          return false;
        }
      },

      login: async (login, password) => {
        set({ busy: true, authError: null });
        try {
          const res = await apiClient.login(login, password);
          set({
            token: res.token,
            user: res.user,
            profile: res.profile,
            busy: false,
            authError: null,
          });
          useGarageStore.getState().setAllUpgrades(res.profile.upgrades);
          return true;
        } catch (err) {
          set({
            busy: false,
            authError: err instanceof Error ? err.message : 'LOGIN_FAILED',
          });
          return false;
        }
      },

      logout: () => {
        set({ token: null, user: null, profile: null, authError: null });
      },

      clearError: () => set({ authError: null }),

      getEffectiveCredits: () => {
        const st = get();
        return st.profile ? st.profile.credits : st.guestCredits;
      },

      isVehicleUnlockedInCareer: (id) => {
        const st = get();
        if (st.profile) {
          return st.profile.unlockedVehicles.includes(id);
        }
        return st.guestUnlocked.includes(id);
      },

      unlockVehicle: async (id) => {
        const st = get();
        if (st.token && st.profile) {
          try {
            const res = await apiClient.unlockVehicle(st.token, id);
            set({ profile: res.profile });
            return { ok: true };
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : 'UNLOCK_FAILED' };
          }
        }
        const price = VEHICLE_UNLOCK_PRICES[id] ?? 0;
        if (st.guestUnlocked.includes(id)) return { ok: true };
        if (st.guestCredits < price) {
          return { ok: false, error: 'INSUFFICIENT_CREDITS' };
        }
        set({
          guestCredits: st.guestCredits - price,
          guestUnlocked: [...st.guestUnlocked, id],
        });
        return { ok: true };
      },

      upgradePart: async (id, part) => {
        const st = get();
        if (st.token && st.profile) {
          try {
            const res = await apiClient.upgradeVehicle(st.token, id, part);
            set({ profile: res.profile });
            useGarageStore.getState().setAllUpgrades(res.profile.upgrades);
            return { ok: true };
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : 'UPGRADE_FAILED' };
          }
        }
        const currentUpgrades = useGarageStore.getState().upgrades[id] ?? { ...DEFAULT_UPGRADES };
        const lvl = currentUpgrades[part] ?? 0;
        if (lvl >= 3) return { ok: false, error: 'ALREADY_MAX_LEVEL' };
        const cost = UPGRADE_PART_COSTS[lvl + 1] ?? 1200;
        if (st.guestCredits < cost) {
          return { ok: false, error: 'INSUFFICIENT_CREDITS' };
        }
        set({ guestCredits: st.guestCredits - cost });
        useGarageStore.getState().setVehicleUpgrades(id, { [part]: lvl + 1 });
        return { ok: true };
      },

      awardRaceResult: async (payload) => {
        const st = get();
        if (st.token) {
          try {
            const res = await apiClient.awardRace(st.token, payload);
            set({ profile: res.profile });
            return;
          } catch {
            // fallback to guest credit award if server unreachable
          }
        }
        set({
          guestCredits: st.guestCredits + payload.creditsEarned,
          guestXp: st.guestXp + payload.xpEarned,
        });
      },
    }),
    {
      name: 'apex-horizon-auth-v1',
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        profile: state.profile,
        guestCredits: state.guestCredits,
        guestXp: state.guestXp,
        guestUnlocked: state.guestUnlocked,
      }),
    },
  ),
);
