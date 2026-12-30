import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { MediaItem } from '../types';
import { isSortOption, mergeCustomOrder, moveInOrder, type SortOption } from '../library/sort';

export const MAX_RECENT_FOLDERS = 5;

export interface RecentFolder {
  key: string;
  name: string;
  lastOpenedAt: number;
}

export interface ScanProgress {
  done: number;
  total: number;
}

interface LibraryPersisted {
  folderKey: string | null;
  folderName: string | null;
  favorites: string[];
  excludedIds: string[];
  customOrder: string[];
  sortOption: SortOption;
  favoritesOnly: boolean;
  recentFolders: RecentFolder[];
}

interface LibraryRuntime {
  items: MediaItem[];
  /** True while the file objects of the current folder are available in this session. */
  filesAvailable: boolean;
  /**
   * True from store creation until the startup cache preview settles (R28W).
   * While set, the library shows a loading state instead of the misleading
   * "폴더에 재생 가능한 파일이 없습니다" empty message.
   */
  hydrating: boolean;
  scanning: boolean;
  scanProgress: ScanProgress | null;
  scanError: string | null;
  /** R19: custom-order edit mode (drag handles visible). */
  editingOrder: boolean;
  draftOrder: string[] | null;
  /** Transient, non-blocking notice shown above the list. */
  notice: string | null;
}

interface LibraryActions {
  setCachedPreview: (items: MediaItem[], folderKey: string, folderName: string) => void;
  applyScanResult: (items: MediaItem[], folderKey: string, folderName: string) => void;
  setFilesAvailable: (available: boolean) => void;
  setScanning: (scanning: boolean, progress?: ScanProgress | null) => void;
  setScanError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
  toggleFavorite: (id: string) => void;
  setFavoritesOnly: (value: boolean) => void;
  addExcluded: (id: string) => void;
  clearExcluded: () => void;
  setSortOption: (option: SortOption) => void;
  setCustomOrder: (order: string[]) => void;
  recordRecentFolder: (key: string, name: string) => void;
  startOrderEdit: () => void;
  updateDraftOrder: (order: string[]) => void;
  moveDraftItem: (id: string, toIndex: number) => void;
  commitOrderEdit: () => void;
  cancelOrderEdit: () => void;
  /** Removes an item from the visible list (used when excluding from the library). */
  removeItem: (id: string) => void;
}

export type LibraryState = LibraryPersisted & LibraryRuntime & LibraryActions;

export function makeInitialLibraryData(): LibraryPersisted {
  return {
    folderKey: null,
    folderName: null,
    favorites: [],
    excludedIds: [],
    customOrder: [],
    sortOption: 'name',
    favoritesOnly: false,
    recentFolders: [],
  };
}

function uniqueStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of raw) {
    if (typeof value === 'string' && value.length > 0 && !seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }
  return result;
}

function sanitizeRecentFolders(raw: unknown): RecentFolder[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: RecentFolder[] = [];
  for (const value of raw) {
    if (typeof value !== 'object' || value === null) continue;
    const v = value as Record<string, unknown>;
    if (typeof v.key !== 'string' || v.key.length === 0 || seen.has(v.key)) continue;
    seen.add(v.key);
    result.push({
      key: v.key,
      name: typeof v.name === 'string' && v.name.length > 0 ? v.name : v.key,
      lastOpenedAt: typeof v.lastOpenedAt === 'number' && Number.isFinite(v.lastOpenedAt) ? v.lastOpenedAt : 0,
    });
    if (result.length >= MAX_RECENT_FOLDERS) break;
  }
  return result;
}

export function sanitizeLibraryPersisted(raw: unknown): LibraryPersisted {
  const defaults = makeInitialLibraryData();
  if (typeof raw !== 'object' || raw === null) return defaults;
  const r = raw as Record<string, unknown>;
  return {
    folderKey: typeof r.folderKey === 'string' && r.folderKey.length > 0 ? r.folderKey : null,
    folderName: typeof r.folderName === 'string' && r.folderName.length > 0 ? r.folderName : null,
    favorites: uniqueStrings(r.favorites),
    excludedIds: uniqueStrings(r.excludedIds),
    customOrder: uniqueStrings(r.customOrder),
    sortOption: isSortOption(r.sortOption) ? r.sortOption : 'name',
    favoritesOnly: r.favoritesOnly === true,
    recentFolders: sanitizeRecentFolders(r.recentFolders),
  };
}

/** Recent folders: newest first, duplicates move to the front, oldest dropped beyond 5. */
export function addRecentFolder(recent: RecentFolder[], key: string, name: string, now: number): RecentFolder[] {
  const next = [{ key, name, lastOpenedAt: now }, ...recent.filter((entry) => entry.key !== key)];
  return next.slice(0, MAX_RECENT_FOLDERS);
}

const initialRuntime: LibraryRuntime = {
  items: [],
  filesAvailable: false,
  hydrating: true,
  scanning: false,
  scanProgress: null,
  scanError: null,
  editingOrder: false,
  draftOrder: null,
  notice: null,
};

function persistedOf(state: LibraryState): LibraryPersisted {
  return {
    folderKey: state.folderKey,
    folderName: state.folderName,
    favorites: state.favorites,
    excludedIds: state.excludedIds,
    customOrder: state.customOrder,
    sortOption: state.sortOption,
    favoritesOnly: state.favoritesOnly,
    recentFolders: state.recentFolders,
  };
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set) => ({
      ...makeInitialLibraryData(),
      ...initialRuntime,

      setCachedPreview: (items, folderKey, folderName) =>
        set({
          items,
          folderKey,
          folderName,
          filesAvailable: false,
          editingOrder: false,
          draftOrder: null,
        }),

      applyScanResult: (items, folderKey, folderName) =>
        set((state) => ({
          items,
          folderKey,
          folderName,
          filesAvailable: true,
          hydrating: false,
          scanning: false,
          scanProgress: null,
          scanError: null,
          editingOrder: false,
          draftOrder: null,
          customOrder: mergeCustomOrder(state.customOrder, items),
        })),

      setFilesAvailable: (available) => set({ filesAvailable: available }),
      setScanning: (scanning, progress = null) => set({ scanning, scanProgress: scanning ? progress : null }),
      setScanError: (message) => set({ scanError: message }),
      setNotice: (message) => set({ notice: message }),

      toggleFavorite: (id) =>
        set((state) => ({
          favorites: state.favorites.includes(id)
            ? state.favorites.filter((value) => value !== id)
            : [...state.favorites, id],
        })),

      setFavoritesOnly: (value) =>
        set((state) => ({
          favoritesOnly: value,
          // Editing the custom order is not allowed while filtered to favorites.
          editingOrder: value ? false : state.editingOrder,
          draftOrder: value ? null : state.draftOrder,
        })),

      addExcluded: (id) =>
        set((state) => ({
          excludedIds: state.excludedIds.includes(id) ? state.excludedIds : [...state.excludedIds, id],
          favorites: state.favorites.filter((value) => value !== id),
          customOrder: state.customOrder.filter((value) => value !== id),
        })),

      clearExcluded: () => set({ excludedIds: [] }),

      setSortOption: (option) =>
        set((state) => ({
          sortOption: option,
          editingOrder: option === 'custom' ? state.editingOrder : false,
          draftOrder: option === 'custom' ? state.draftOrder : null,
        })),

      setCustomOrder: (order) => set({ customOrder: order }),

      recordRecentFolder: (key, name) =>
        set((state) => ({
          recentFolders: addRecentFolder(state.recentFolders, key, name, Date.now()),
        })),

      startOrderEdit: () =>
        set((state) => {
          if (state.items.length === 0 || state.favoritesOnly) return state;
          return {
            editingOrder: true,
            draftOrder: mergeCustomOrder(state.customOrder, state.items),
          };
        }),

      updateDraftOrder: (order) => set({ draftOrder: order }),

      moveDraftItem: (id, toIndex) =>
        set((state) => {
          const base = state.draftOrder ?? mergeCustomOrder(state.customOrder, state.items);
          return { draftOrder: moveInOrder(base, id, toIndex) };
        }),

      commitOrderEdit: () =>
        set((state) => {
          if (!state.editingOrder) return state;
          const ids = new Set(state.items.map((item) => item.id));
          const draft = state.draftOrder ?? mergeCustomOrder(state.customOrder, state.items);
          return {
            customOrder: draft.filter((id) => ids.has(id)),
            editingOrder: false,
            draftOrder: null,
          };
        }),

      cancelOrderEdit: () => set({ editingOrder: false, draftOrder: null }),

      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
          favorites: state.favorites.filter((value) => value !== id),
          customOrder: state.customOrder.filter((value) => value !== id),
          draftOrder: state.draftOrder ? state.draftOrder.filter((value) => value !== id) : null,
        })),
    }),
    {
      name: 'webplayer.library.v1',
      partialize: (state) => persistedOf(state),
      merge: (persisted, current) => ({ ...current, ...sanitizeLibraryPersisted(persisted) }),
    },
  ),
);
