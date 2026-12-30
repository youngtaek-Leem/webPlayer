import type { CachedMedia, MediaItem } from '../types';
import { useLibraryStore } from '../stores/libraryStore';
import { usePositionsStore } from '../stores/positionsStore';
import { useUiStore } from '../stores/uiStore';
import { getFolderCache, saveFolderCache, clearFolderCache } from './cache';
import { scanFolder } from './scanner';
import { FILES_FOLDER_KEY, folderKeyFor, folderNameFor, isSupportedMedia, relativePathOf } from './media';
import { cachedToItem, revokeArtworkUrls, toCachedMedia } from './artwork';
import { replaceRegistry, getRegisteredFile, clearRegistry } from '../platform/fileRegistry';
import { pickFolderFiles, pickIndividualFiles } from '../platform/folderPicker';
import { playbackEngine } from '../playback/engine';
import { computeDisplayedItems } from './view';
import { mergeCustomOrder } from './sort';

type PendingAction = { kind: 'play' | 'resumeLast'; id: string };

/** File objects of the current pick (in-memory only; used for forced rescans). */
let folderFiles: File[] = [];
let scanToken = 0;
let pendingAction: PendingAction | null = null;
let libraryInitialized = false;

function currentDisplayQueue(items: MediaItem[], includeId?: string): MediaItem[] {
  const state = useLibraryStore.getState();
  const base = {
    sortOption: state.sortOption,
    customOrder: state.customOrder,
    favoritesOnly: state.favoritesOnly,
    favorites: state.favorites,
  };
  const displayed = computeDisplayedItems(items, base);
  if (includeId && !displayed.some((item) => item.id === includeId)) {
    // The tapped/pending item is filtered out by the favorites filter: fall
    // back to the unfiltered sorted list so it can still be played.
    return computeDisplayedItems(items, { ...base, favoritesOnly: false });
  }
  return displayed;
}

/**
 * R28 + R15 startup: show the cached list of the last folder immediately and
 * remember to resume the last played item once the user re-picks the folder.
 * `hydrating` stays true while the cache record is being read so the library
 * shows a loading state instead of the "no playable files" message.
 */
export async function initializeLibrary(): Promise<void> {
  if (libraryInitialized) return;
  libraryInitialized = true;
  try {
    const store = useLibraryStore.getState();
    const folderKey = store.folderKey;
    if (!folderKey) return;
    const record = await getFolderCache(folderKey);
    const latest = useLibraryStore.getState();
    // A pick/scan that started or finished while the cache was loading wins over the preview.
    if (latest.folderKey !== folderKey || latest.filesAvailable || latest.scanning) return;
    if (!record || record.items.length === 0) {
      useLibraryStore.setState({ folderKey: null, folderName: null, items: [] });
      return;
    }
    const excluded = new Set(latest.excludedIds);
    const items = record.items.filter((item) => !excluded.has(item.id)).map(cachedToItem);
    revokeArtworkUrls(latest.items, items);
    latest.setCachedPreview(items, record.folderKey, record.folderName);
    latest.setCustomOrder(mergeCustomOrder(latest.customOrder, items));
    const last = usePositionsStore.getState().lastPlayedId;
    if (last && items.some((item) => item.id === last)) {
      pendingAction = { kind: 'resumeLast', id: last };
    }
  } finally {
    useLibraryStore.setState({ hydrating: false });
  }
}

/** Triggers the folder picker and imports the picked folder. */
export async function openFolderPicker(mode: 'auto' | 'rescan' = 'auto', hint?: string): Promise<void> {
  const ui = useUiStore.getState();
  if (hint) ui.setFolderHint(hint);
  else ui.setFolderHint(null);
  const files = await pickFolderFiles();
  if (files.length === 0) {
    // Cancelled: keep an explanatory hint visible (e.g. "재생하려면 … 폴더를 다시 선택해 주세요").
    if (!hint) useUiStore.getState().setFolderHint(null);
    return;
  }
  useUiStore.getState().setFolderHint(null);
  await processPickedFiles(files, { forced: mode === 'rescan' });
}

/** Fallback for older iOS versions without folder picking: pick individual files. */
export async function openIndividualFilesPicker(): Promise<void> {
  const ui = useUiStore.getState();
  ui.setFolderHint(null);
  const files = await pickIndividualFiles();
  if (files.length === 0) return;
  await processPickedFiles(files, { forced: false });
}

async function processPickedFiles(files: File[], options: { forced: boolean }): Promise<void> {
  const store = useLibraryStore.getState();
  if (store.scanning) {
    // Feedback instead of silently dropping the pick the user just made.
    store.setNotice('이미 목록을 스캔하고 있습니다. 잠시 후 다시 시도해 주세요.');
    return;
  }

  const supported = files.filter((file) => isSupportedMedia(file.name));
  if (supported.length === 0) {
    store.setScanError('지원하는 미디어 파일이 없습니다. (mp3, m4a, wav, flac, aac, mp4, m4v, mov)');
    return;
  }

  const folderKey = folderKeyFor(relativePathOf(supported[0]));
  const folderName = folderNameFor(folderKey);
  // Re-picking the folder that is already loaded is the web equivalent of the
  // iOS app accessing its bookmarked folder again: cache + fingerprint compare.
  // A different folder or an explicit rescan clears the folder's cache and
  // rescans everything without comparing fingerprints.
  const sameFolder = store.folderKey === folderKey && store.items.length > 0 && !options.forced;
  const useFingerprintCache = sameFolder;

  const registry = new Map<string, File>();
  for (const file of supported) {
    const id = relativePathOf(file);
    if (!registry.has(id)) registry.set(id, file);
  }
  replaceRegistry(registry);
  folderFiles = supported;

  const token = ++scanToken;
  store.setScanError(null);
  store.setNotice(null);

  if (!useFingerprintCache) {
    // R28: clear the current list and this folder's cache before a full rescan.
    // The folder identity switches right away so the scanning UI (and a failed
    // scan) shows the newly picked folder, not the previous one.
    useLibraryStore.setState({
      folderKey,
      folderName,
      items: [],
      filesAvailable: false,
      editingOrder: false,
      draftOrder: null,
    });
    await clearFolderCache(folderKey);
  }

  useLibraryStore.getState().setScanning(true, { done: 0, total: 0 });
  const previousItems = useFingerprintCache ? useLibraryStore.getState().items : [];
  let outcome;
  try {
    outcome = await scanFolder({
      files: supported,
      previousItems,
      useFingerprintCache,
      excludedIds: new Set(useLibraryStore.getState().excludedIds),
      onProgress: (done, total) => {
        if (token !== scanToken) return;
        useLibraryStore.setState({ scanProgress: { done, total } });
      },
    });
  } catch (error) {
    console.warn('[library] scan failed', error);
    if (token === scanToken) {
      const current = useLibraryStore.getState();
      current.setScanning(false);
      current.setScanError('목록을 불러오는 중 오류가 발생했습니다.');
    }
    return;
  }
  if (token !== scanToken) return;

  const excluded = new Set(useLibraryStore.getState().excludedIds);
  const items = outcome.items.filter((item) => !excluded.has(item.id));

  const current = useLibraryStore.getState();
  const oldStoreItems = current.items;
  current.applyScanResult(items, folderKey, folderName);
  current.recordRecentFolder(folderKey, folderName);
  // Old artwork object URLs are released once the new list owns the store
  // (reused items keep their URLs; removed/excluded ones are revoked).
  revokeArtworkUrls(oldStoreItems, items);

  void saveFolderCache({
    folderKey,
    folderName,
    updatedAt: Date.now(),
    items: items.map(toCachedMedia),
  });

  playbackEngine.syncLibrary(new Set(items.map((item) => item.id)));
  await runPendingAction(items);
}

async function runPendingAction(items: MediaItem[]): Promise<void> {
  const action = pendingAction;
  pendingAction = null;
  if (!action) return;
  const item = items.find((entry) => entry.id === action.id);
  if (!item) return;
  const queue = currentDisplayQueue(items, item.id);
  await playbackEngine.playQueue(queue, item.id, { resumeFromSaved: true });
}

/**
 * Tapping a row (R3/R14/R19): plays from the displayed list, or asks for the
 * folder again when only cached metadata is available (new session on Safari).
 */
export async function playItemFromLibrary(item: MediaItem): Promise<void> {
  const state = useLibraryStore.getState();
  if (state.filesAvailable && getRegisteredFile(item.id)) {
    const queue = currentDisplayQueue(state.items, item.id);
    await playbackEngine.playQueue(queue, item.id, { resumeFromSaved: true });
    return;
  }
  pendingAction = { kind: 'play', id: item.id };
  const folderName = state.folderName;
  await openFolderPicker(
    'auto',
    folderName ? `재생하려면 "${folderName}" 폴더를 다시 선택해 주세요.` : '재생하려면 폴더를 선택해 주세요.',
  );
}

/** R28 "다시 스캔": clears cache + list and rescans everything without comparison. */
export async function rescanCurrent(): Promise<void> {
  const state = useLibraryStore.getState();
  if (state.scanning) {
    state.setNotice('이미 목록을 스캔하고 있습니다. 잠시 후 다시 시도해 주세요.');
    return;
  }
  if (state.filesAvailable && folderFiles.length > 0) {
    await processPickedFiles(folderFiles, { forced: true });
    return;
  }
  const hint = state.folderName
    ? `"${state.folderName}" 폴더를 다시 선택하면 전체를 다시 스캔합니다.`
    : '폴더를 선택하면 전체를 다시 스캔합니다.';
  await openFolderPicker('rescan', hint);
}

/** R10 (web): removes the item from the library and remembers the exclusion. */
export async function excludeItem(id: string): Promise<void> {
  const store = useLibraryStore.getState();
  const item = store.items.find((entry) => entry.id === id);
  if (!item) return;
  store.addExcluded(id);
  store.removeItem(id);
  usePositionsStore.getState().removeItem(id);
  if (pendingAction?.id === id) pendingAction = null;
  const next = useLibraryStore.getState();
  // Stop playback first so the store no longer shows the excluded item, then
  // release its artwork object URL.
  playbackEngine.syncLibrary(new Set(next.items.map((entry) => entry.id)));
  if (next.folderKey) {
    void saveFolderCache({
      folderKey: next.folderKey,
      folderName: next.folderName ?? next.folderKey,
      updatedAt: Date.now(),
      items: next.items.map(toCachedMedia),
    });
  }
  revokeArtworkUrls([item], next.items);
}

/** Restores previously excluded items (brings them back on the next scan). */
export async function restoreExcluded(): Promise<void> {
  const store = useLibraryStore.getState();
  if (store.excludedIds.length === 0) return;
  store.clearExcluded();
  if (store.filesAvailable && folderFiles.length > 0) {
    await rescanCurrent();
  } else {
    store.setNotice('제외 항목을 되돌렸습니다. 폴더를 다시 선택하면 목록에 나타납니다.');
  }
}

/**
 * "폴더 접근 초기화": drops the in-memory folder/list like the iOS app's
 * clearFolder(), but keeps recent folders and the IndexedDB cache so the same
 * folder can be picked again from "최근 폴더".
 */
export function clearFolderAccess(): void {
  scanToken += 1;
  pendingAction = null;
  folderFiles = [];
  clearRegistry();
  useUiStore.getState().setFolderHint(null);
  playbackEngine.stop();
  const oldItems = useLibraryStore.getState().items;
  useLibraryStore.setState({
    folderKey: null,
    folderName: null,
    items: [],
    filesAvailable: false,
    scanning: false,
    scanProgress: null,
    scanError: null,
    editingOrder: false,
    draftOrder: null,
    notice: '폴더 연결을 초기화했습니다. 최근 폴더에서 다시 선택할 수 있습니다.',
  });
  revokeArtworkUrls(oldItems, []);
}

/** Exposed for tests / debugging: forget in-memory session state. */
export function resetLibraryControllerForTests(): void {
  folderFiles = [];
  pendingAction = null;
  libraryInitialized = false;
  scanToken += 1;
  clearRegistry();
}

export const FOLDER_KEY_FOR_INDIVIDUAL_FILES = FILES_FOLDER_KEY;
export type { CachedMedia };
