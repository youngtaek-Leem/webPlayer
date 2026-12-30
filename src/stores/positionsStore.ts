import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface PositionsState {
  positions: Record<string, number>;
  lastPlayedId: string | null;
  /** Stores the playback position for an item (cleared below 1 second). */
  setPosition: (id: string, seconds: number) => void;
  clearPosition: (id: string) => void;
  setLastPlayed: (id: string) => void;
  /** Drops the position (and last-played pointer) of a removed item. */
  removeItem: (id: string) => void;
}

export const usePositionsStore = create<PositionsState>()(
  persist(
    (set) => ({
      positions: {},
      lastPlayedId: null,
      setPosition: (id, seconds) => {
        if (!Number.isFinite(seconds) || seconds < 0) return;
        set((state) => {
          const positions = { ...state.positions };
          if (seconds < 1) {
            delete positions[id];
          } else {
            positions[id] = Math.round(seconds * 10) / 10;
          }
          return { positions };
        });
      },
      clearPosition: (id) =>
        set((state) => {
          if (!(id in state.positions)) return state;
          const positions = { ...state.positions };
          delete positions[id];
          return { positions };
        }),
      setLastPlayed: (id) => set({ lastPlayedId: id }),
      removeItem: (id) =>
        set((state) => {
          const positions = { ...state.positions };
          delete positions[id];
          return {
            positions,
            lastPlayedId: state.lastPlayedId === id ? null : state.lastPlayedId,
          };
        }),
    }),
    {
      name: 'webplayer.positions.v1',
      partialize: (state) => ({ positions: state.positions, lastPlayedId: state.lastPlayedId }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as { positions?: unknown; lastPlayedId?: unknown };
        const positions: Record<string, number> = {};
        if (p.positions && typeof p.positions === 'object') {
          for (const [id, value] of Object.entries(p.positions as Record<string, unknown>)) {
            if (typeof value === 'number' && Number.isFinite(value) && value >= 0) positions[id] = value;
          }
        }
        return {
          ...current,
          positions,
          lastPlayedId: typeof p.lastPlayedId === 'string' ? p.lastPlayedId : null,
        };
      },
    },
  ),
);
