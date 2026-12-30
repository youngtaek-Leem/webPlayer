import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_COMPRESSION,
  findActiveSavedSlot,
  PRESET_GAINS,
  SAVED_PRESET_SLOTS,
  sanitizeEffectsData,
  type BuiltInPresetId,
  type CompressionSettings,
  type EffectsData,
  clampEqGain,
  clampMasterGain,
  clampCompressionValue,
} from '../audio/effectsMath';

interface EffectsActions {
  selectBuiltInPreset: (id: BuiltInPresetId) => void;
  setBandGain: (index: number, value: number) => void;
  resetToFlat: () => void;
  toggleCompression: () => void;
  setCompressionEnabled: (enabled: boolean) => void;
  setCompressionField: (key: keyof CompressionSettings, value: number) => void;
  resetCompression: () => void;
  setMasterGain: (db: number) => void;
  saveCurrentToSlot: (slot: number, name: string) => void;
  loadSlot: (slot: number) => void;
  deleteSlot: (slot: number) => void;
}

export type EffectsState = EffectsData & EffectsActions;

function dataOf(state: EffectsState): EffectsData {
  return {
    gains: state.gains,
    presetId: state.presetId,
    compressionEnabled: state.compressionEnabled,
    compression: state.compression,
    masterGain: state.masterGain,
    savedPresets: state.savedPresets,
  };
}

export const useEffectsStore = create<EffectsState>()(
  persist(
    (set, get) => ({
      ...sanitizeEffectsData(undefined),

      // R17/R20: "음성 강조" turns compression on by default, other built-ins turn it off.
      selectBuiltInPreset: (id) =>
        set({
          gains: [...PRESET_GAINS[id]],
          presetId: id,
          compressionEnabled: id === 'voiceBoost',
        }),

      setBandGain: (index, value) =>
        set((state) => {
          if (index < 0 || index >= state.gains.length) return state;
          const gains = [...state.gains];
          gains[index] = clampEqGain(value);
          return { gains, presetId: 'custom' };
        }),

      // R29: resetting to Flat also resets the master gain to 0 dB; compression goes off.
      resetToFlat: () =>
        set({
          gains: [...PRESET_GAINS.flat],
          presetId: 'flat',
          compressionEnabled: false,
          masterGain: 0,
        }),

      toggleCompression: () => set((state) => ({ compressionEnabled: !state.compressionEnabled })),

      setCompressionEnabled: (enabled) => set({ compressionEnabled: enabled }),

      setCompressionField: (key, value) =>
        set((state) => ({
          compression: {
            ...state.compression,
            [key]: clampCompressionValue(key, value),
          },
        })),

      resetCompression: () => set({ compression: { ...DEFAULT_COMPRESSION } }),

      setMasterGain: (db) => set({ masterGain: clampMasterGain(db) }),

      saveCurrentToSlot: (slot, name) => {
        if (slot < 0 || slot >= SAVED_PRESET_SLOTS) return;
        const state = get();
        const savedPresets = [...state.savedPresets];
        while (savedPresets.length < SAVED_PRESET_SLOTS) savedPresets.push(null);
        const trimmed = name.trim().slice(0, 40) || `프리셋 ${slot + 1}`;
        savedPresets[slot] = {
          name: trimmed,
          gains: [...state.gains],
          masterGain: state.masterGain,
          compressionEnabled: state.compressionEnabled,
          compressionSettings: { ...state.compression },
        };
        // Saving does not change the live settings; if the live custom settings
        // now match the slot, the slot checkmark appears automatically.
        set({ savedPresets });
      },

      loadSlot: (slot) => {
        const saved = get().savedPresets[slot];
        if (!saved) return;
        const data = sanitizeEffectsData({
          gains: saved.gains,
          presetId: 'custom',
          masterGain: saved.masterGain,
          compressionEnabled: saved.compressionEnabled,
          compression: saved.compressionSettings,
        });
        set({
          gains: data.gains,
          // Loaded saved presets are always treated as custom so the slot
          // checkmark can show and built-in chips are not highlighted at once.
          presetId: 'custom',
          masterGain: data.masterGain,
          compressionEnabled: data.compressionEnabled,
          compression: data.compression,
        });
      },

      deleteSlot: (slot) => {
        if (slot < 0 || slot >= SAVED_PRESET_SLOTS) return;
        const savedPresets = [...get().savedPresets];
        savedPresets[slot] = null;
        set({ savedPresets });
      },
    }),
    {
      name: 'webplayer.effects.v1',
      partialize: (state) => dataOf(state),
      merge: (persisted, current) => ({ ...current, ...sanitizeEffectsData(persisted) }),
    },
  ),
);

/** Convenience selector used by UI. */
export function isSlotActive(state: EffectsState, slot: number): boolean {
  return findActiveSavedSlot(state) === slot;
}
