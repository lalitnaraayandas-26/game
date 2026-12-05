import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  DEFAULT_UPGRADES,
  VEHICLE_CATALOG,
  VEHICLE_IDS,
  type VehicleClassId,
  type VehicleCustomization,
  type VehiclePerformanceUpgrades,
} from '@apex-horizon/shared';

function buildDefaultCustomizations(
  variant: 'p1' | 'p2',
): Record<VehicleClassId, VehicleCustomization> {
  const result = {} as Record<VehicleClassId, VehicleCustomization>;
  for (const id of VEHICLE_IDS) {
    const def = VEHICLE_CATALOG[id].defaultCustomization;
    if (variant === 'p2') {
      // Give P2 a distinct contrasting accent color by default while keeping same class defaults
      result[id] = {
        ...def,
        bodyColor: id === 'supercar' ? '#f97316' : '#0284c7',
      };
    } else {
      result[id] = { ...def };
    }
  }
  return result;
}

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

function buildDefaultUpgrades(): Record<VehicleClassId, VehiclePerformanceUpgrades> {
  const result = {} as Record<VehicleClassId, VehiclePerformanceUpgrades>;
  for (const id of VEHICLE_IDS) {
    result[id] = { ...DEFAULT_UPGRADES };
  }
  return result;
}

export interface GarageState {
  p1Vehicle: VehicleClassId;
  p2Vehicle: VehicleClassId;
  customizations: Record<VehicleClassId, VehicleCustomization>;
  p2Customizations: Record<VehicleClassId, VehicleCustomization>;
  upgrades: Record<VehicleClassId, VehiclePerformanceUpgrades>;

  setPlayerVehicle: (slot: 0 | 1, id: VehicleClassId) => void;
  updateCustomization: (
    slot: 0 | 1,
    id: VehicleClassId,
    partial: Partial<VehicleCustomization>,
  ) => void;
  setVehicleUpgrades: (
    id: VehicleClassId,
    partial: Partial<VehiclePerformanceUpgrades>,
  ) => void;
  setAllUpgrades: (next: Record<VehicleClassId, VehiclePerformanceUpgrades>) => void;
  resetCustomization: (slot: 0 | 1, id: VehicleClassId) => void;
  getCustomization: (slot: 0 | 1, id?: VehicleClassId) => VehicleCustomization;
}

export const useGarageStore = create<GarageState>()(
  persist(
    (set, get) => ({
      p1Vehicle: 'sports',
      p2Vehicle: 'muscle',
      customizations: buildDefaultCustomizations('p1'),
      p2Customizations: buildDefaultCustomizations('p2'),
      upgrades: buildDefaultUpgrades(),

      setPlayerVehicle: (slot, id) => {
        if (!VEHICLE_CATALOG[id]) return;
        set(slot === 0 ? { p1Vehicle: id } : { p2Vehicle: id });
      },

      updateCustomization: (slot, id, partial) => {
        set((state) => {
          const mapKey = slot === 0 ? 'customizations' : 'p2Customizations';
          const currentMap = state[mapKey];
          const existing =
            currentMap[id] ?? { ...VEHICLE_CATALOG[id].defaultCustomization };
          return {
            [mapKey]: {
              ...currentMap,
              [id]: {
                ...existing,
                ...partial,
              },
            },
          };
        });
      },

      setVehicleUpgrades: (id, partial) => {
        set((state) => ({
          upgrades: {
            ...state.upgrades,
            [id]: {
              ...(state.upgrades[id] ?? DEFAULT_UPGRADES),
              ...partial,
            },
          },
        }));
      },

      setAllUpgrades: (next) => {
        set({ upgrades: { ...buildDefaultUpgrades(), ...next } });
      },

      resetCustomization: (slot, id) => {
        set((state) => {
          const mapKey = slot === 0 ? 'customizations' : 'p2Customizations';
          const defaults = buildDefaultCustomizations(slot === 0 ? 'p1' : 'p2');
          return {
            [mapKey]: {
              ...state[mapKey],
              [id]: { ...defaults[id] },
            },
          };
        });
      },

      getCustomization: (slot, id) => {
        const state = get();
        const vehicleId = id ?? (slot === 0 ? state.p1Vehicle : state.p2Vehicle);
        const map = slot === 0 ? state.customizations : state.p2Customizations;
        return map[vehicleId] ?? VEHICLE_CATALOG[vehicleId].defaultCustomization;
      },
    }),
    {
      name: 'apex-horizon-garage-v1',
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => ({
        p1Vehicle: state.p1Vehicle,
        p2Vehicle: state.p2Vehicle,
        customizations: state.customizations,
        p2Customizations: state.p2Customizations,
        upgrades: state.upgrades,
      }),
    },
  ),
);
