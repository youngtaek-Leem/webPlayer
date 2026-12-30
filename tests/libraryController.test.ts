import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../src/types';

vi.mock('../src/platform/folderPicker', () => ({
  pickFolderFiles: vi.fn(),
  pickIndividualFiles: vi.fn(),
}));

vi.mock('../src/library/scanner', () => ({
  scanFolder: vi.fn(),
}));

import { pickFolderFiles, pickIndividualFiles } from '../src/platform/folderPicker';
import { scanFolder, type ScanOptions, type ScanOutcome } from '../src/library/scanner';
import { baseItemFromDescriptor, describeFiles, planScan } from '../src/library/scanPlan';
import {
  clearFolderAccess,
  excludeItem,
  FOLDER_KEY_FOR_INDIVIDUAL_FILES,
  initializeLibrary,
  openFolderPicker,
  openIndividualFilesPicker,
  playItemFromLibrary,
  resetLibraryControllerForTests,
  rescanCurrent,
  restoreExcluded,
} from '../src/library/libraryController';
import {
  clearFolderCache,
  getFolderCache,
  resetCacheConnectionForTests,
  saveFolderCache,
} from '../src/library/cache';
import { getRegisteredFile, hasRegisteredFile } from '../src/platform/fileRegistry';
import { playbackEngine } from '../src/playback/engine';
import {
  makeInitialLibraryData,
  useLibraryStore,
  type LibraryState,
} from '../src/stores/libraryStore';
import { usePositionsStore } from '../src/stores/positionsStore';
import { useUiStore } from '../src/stores/uiStore';
import { makeMediaFile } from './helpers/media';

const pickFolderMock = vi.mocked(pickFolderFiles);
const pickFilesMock = vi.mocked(pickIndividualFiles);
const scanFolderMock = vi.mocked(scanFolder);

/** Fake scanner: uses the real descriptor/plan helpers but skips metadata extraction. */
async function fakeScan(options: ScanOptions): Promise<ScanOutcome> {
  const descriptors = describeFiles(options.files, options.excludedIds);
  const plan = planScan(descriptors, options.previousItems, options.useFingerprintCache);
  const reused = new Map(plan.reuse.map((item) => [item.id, item]));
  const items: MediaItem[] = descriptors.map(
    (descriptor) => reused.get(descriptor.id) ?? baseItemFromDescriptor(descriptor),
  );
  options.onProgress?.(items.length, descriptors.length);
  return { items, reusedCount: plan.reuse.length, extractedCount: plan.pending.length };
}

function mediaFile(name: string, path: string, lastModified = 1000, bytes = 3): File {
  return makeMediaFile(name, new Uint8Array(bytes).fill(1), path, { lastModified });
}

const musicA = (lastModified = 1000, bytes = 3) => mediaFile('a.mp3', 'Music/a.mp3', lastModified, bytes);
const musicB = (lastModified = 2000, bytes = 4) => mediaFile('b.mp3', 'Music/b.mp3', lastModified, bytes);
const musicC = (lastModified = 3000, bytes = 5) => mediaFile('c.mp3', 'Music/c.mp3', lastModified, bytes);
const jazzA = () => mediaFile('jazz.mp3', 'Jazz/jazz.mp3', 4000, 6);

function resetRuntimeState() {
  useLibraryStore.setState({
    ...makeInitialLibraryData(),
    items: [],
    filesAvailable: false,
    hydrating: false,
    scanning: false,
    scanProgress: null,
    scanError: null,
    editingOrder: false,
    draftOrder: null,
    notice: null,
  });
  usePositionsStore.setState({ positions: {}, lastPlayedId: null });
  useUiStore.setState({ nowPlayingOpen: false, equalizerOpen: false, fullscreenOpen: false, folderHint: null });
}

let playQueueSpy: ReturnType<typeof vi.spyOn>;
let syncLibrarySpy: ReturnType<typeof vi.spyOn>;
let stopSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
    writable: true,
  });
  resetCacheConnectionForTests();
  resetLibraryControllerForTests();
  resetRuntimeState();
  pickFolderMock.mockReset();
  pickFilesMock.mockReset();
  scanFolderMock.mockReset();
  scanFolderMock.mockImplementation(fakeScan);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  playQueueSpy = vi.spyOn(playbackEngine, 'playQueue').mockResolvedValue(undefined);
  syncLibrarySpy = vi.spyOn(playbackEngine, 'syncLibrary').mockImplementation(() => {});
  stopSpy = vi.spyOn(playbackEngine, 'stop').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  resetLibraryControllerForTests();
  resetCacheConnectionForTests();
});

async function pickAndScan(files: File[]) {
  pickFolderMock.mockResolvedValueOnce(files);
  await openFolderPicker('auto');
}

async function libraryState(): Promise<LibraryState> {
  return useLibraryStore.getState();
}

describe('folder picking & scanning (R1/R28)', () => {
  it('imports the picked folder, lists items, records a recent folder and caches metadata', async () => {
    await pickAndScan([musicA(), musicB()]);

    const state = await libraryState();
    expect(state.folderKey).toBe('Music');
    expect(state.folderName).toBe('Music');
    expect(state.filesAvailable).toBe(true);
    expect(state.scanning).toBe(false);
    expect(state.scanError).toBeNull();
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3']);
    expect(state.recentFolders).toMatchObject([{ key: 'Music', name: 'Music' }]);
    expect(hasRegisteredFile('Music/a.mp3')).toBe(true);
    expect(getRegisteredFile('Music/b.mp3')?.size).toBe(4);
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    expect(scanFolderMock.mock.calls[0][0].useFingerprintCache).toBe(false);
    expect(scanFolderMock.mock.calls[0][0].previousItems).toEqual([]);
    expect(syncLibrarySpy).toHaveBeenCalledWith(new Set(['Music/a.mp3', 'Music/b.mp3']));
    expect(playQueueSpy).not.toHaveBeenCalled();
    expect(useUiStore.getState().folderHint).toBeNull();

    const cached = await getFolderCache('Music');
    expect(cached?.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3']);
    expect('artworkUrl' in (cached?.items[0] ?? {})).toBe(false);
  });

  it('reuses cached items when the same folder is picked again (fingerprint cache path)', async () => {
    await pickAndScan([musicA(), musicB()]);
    const firstItems = (await libraryState()).items;

    await pickAndScan([musicA(), musicB()]);
    expect(scanFolderMock).toHaveBeenCalledTimes(2);
    const second = scanFolderMock.mock.calls[1][0];
    expect(second.useFingerprintCache).toBe(true);
    expect(second.previousItems).toHaveLength(2);

    const state = await libraryState();
    expect(state.items).toEqual(firstItems);
    expect(state.items[0].fingerprint).toBe(firstItems[0].fingerprint);
    expect(state.recentFolders.filter((entry) => entry.key === 'Music')).toHaveLength(1);
  });

  it('clears the previous list and rescans fully when switching to a different folder', async () => {
    await pickAndScan([musicA(), musicB()]);
    await pickAndScan([jazzA()]);
    const state = await libraryState();
    expect(state.folderKey).toBe('Jazz');
    expect(state.folderName).toBe('Jazz');
    expect(state.items.map((item) => item.id)).toEqual(['Jazz/jazz.mp3']);
    expect(state.recentFolders.map((entry) => entry.key)).toEqual(['Jazz', 'Music']);
    const second = scanFolderMock.mock.calls[1][0];
    expect(second.useFingerprintCache).toBe(false);
    expect(second.previousItems).toEqual([]);
    expect((await getFolderCache('Jazz'))?.items).toHaveLength(1);
  });

  it('starts a brand-new full scan without comparing fingerprints when switching folders after a failed scan', async () => {
    await pickAndScan([musicA()]);
    scanFolderMock.mockRejectedValueOnce(new Error('boom'));
    await pickAndScan([jazzA()]);

    let state = await libraryState();
    expect(state.scanError).toBe('목록을 불러오는 중 오류가 발생했습니다.');
    expect(state.scanning).toBe(false);
    expect(state.folderKey).toBe('Jazz'); // the new folder is shown, not the stale one
    expect(state.folderName).toBe('Jazz');
    expect(state.items).toEqual([]);
    expect(state.filesAvailable).toBe(false);
    expect(await getFolderCache('Jazz')).toBeUndefined();

    await pickAndScan([jazzA()]);
    state = await libraryState();
    expect(state.scanError).toBeNull();
    expect(state.items.map((item) => item.id)).toEqual(['Jazz/jazz.mp3']);
    expect(state.filesAvailable).toBe(true);
    expect(scanFolderMock.mock.calls[2][0].useFingerprintCache).toBe(false);
  });

  it('reports an error and does not scan when the pick has no supported media', async () => {
    await pickAndScan([makeMediaFile('notes.txt', new Uint8Array([1]), 'Music/notes.txt')]);
    const state = await libraryState();
    expect(scanFolderMock).not.toHaveBeenCalled();
    expect(state.scanError).toContain('지원하는 미디어 파일이 없습니다');
    expect(state.items).toEqual([]);
    expect(state.recentFolders).toEqual([]);
    expect(state.scanning).toBe(false);
  });

  it('handles the individual-files fallback with the __files__ bucket', async () => {
    const loose = [makeMediaFile('one.mp3', new Uint8Array([1])), makeMediaFile('two.mp3', new Uint8Array([2]))];
    pickFilesMock.mockResolvedValueOnce(loose);
    await openIndividualFilesPicker();
    const state = await libraryState();
    expect(state.folderKey).toBe(FOLDER_KEY_FOR_INDIVIDUAL_FILES);
    expect(state.folderName).toBe('선택한 파일');
    expect(state.items.map((item) => item.id)).toEqual(['one.mp3', 'two.mp3']);
    expect(state.recentFolders[0]).toMatchObject({ key: '__files__', name: '선택한 파일' });
  });

  it('keeps an explanatory hint when the picker is cancelled, and clears hints on success', async () => {
    pickFolderMock.mockResolvedValueOnce([]);
    await openFolderPicker('auto');
    expect(useUiStore.getState().folderHint).toBeNull();
    expect((await libraryState()).scanError).toBeNull();

    pickFolderMock.mockResolvedValueOnce([]);
    await openFolderPicker('auto', '폴더를 다시 선택해 주세요.');
    expect(useUiStore.getState().folderHint).toBe('폴더를 다시 선택해 주세요.');

    pickFolderMock.mockResolvedValueOnce([musicA()]);
    await openFolderPicker('auto', '다른 안내');
    expect(useUiStore.getState().folderHint).toBeNull();
  });
});

describe('cached preview & pending resume (R15/R28)', () => {
  async function seedCachedFolder() {
    await pickAndScan([musicA(), musicB(), musicC()]);
    // Simulate a cold start: only persisted metadata/cache survives.
    useLibraryStore.setState({
      items: [],
      filesAvailable: false,
      scanning: false,
      editingOrder: false,
      draftOrder: null,
    });
    resetLibraryControllerForTests();
    playQueueSpy.mockClear();
    scanFolderMock.mockClear();
    usePositionsStore.setState({ positions: { 'Music/b.mp3': 42 }, lastPlayedId: 'Music/b.mp3' });
  }

  it('shows the cached list immediately without scanning and resumes the last played item after re-pick', async () => {
    await seedCachedFolder();
    useLibraryStore.setState({ hydrating: true });
    await initializeLibrary();
    let state = await libraryState();
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']);
    expect(state.filesAvailable).toBe(false);
    expect(state.folderKey).toBe('Music');
    expect(state.hydrating).toBe(false);
    expect(scanFolderMock).not.toHaveBeenCalled();

    await pickAndScan([musicA(), musicB(), musicC()]);
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    expect(scanFolderMock.mock.calls[0][0].useFingerprintCache).toBe(true);
    expect(playQueueSpy).toHaveBeenCalledTimes(1);
    const [queue, startId, options] = playQueueSpy.mock.calls[0] as unknown as [
      MediaItem[],
      string,
      { resumeFromSaved?: boolean },
    ];
    expect(queue.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']);
    expect(startId).toBe('Music/b.mp3');
    expect(options.resumeFromSaved).toBe(true);
    state = await libraryState();
    expect(state.filesAvailable).toBe(true);

    // The pending action only runs once.
    playQueueSpy.mockClear();
    await pickAndScan([musicA(), musicB(), musicC()]);
    expect(playQueueSpy).not.toHaveBeenCalled();
  });

  it('only initializes once per app session and clears the folder when no cache exists', async () => {
    useLibraryStore.setState({ folderKey: 'Missing', folderName: 'Missing', hydrating: true });
    await initializeLibrary();
    let state = await libraryState();
    expect(state.folderKey).toBeNull();
    expect(state.folderName).toBeNull();
    expect(state.items).toEqual([]);
    expect(state.hydrating).toBe(false);

    // A second call does nothing even if the persisted folder changes.
    useLibraryStore.setState({ folderKey: 'Music', folderName: 'Music', items: [] });
    await initializeLibrary();
    state = await libraryState();
    expect(state.folderKey).toBe('Music');
    expect(state.items).toEqual([]);
  });

  it('tapping a cached row asks for the folder again and plays it after a successful re-pick', async () => {
    await seedCachedFolder();
    await initializeLibrary();
    const target = (await libraryState()).items[1];

    // First attempt cancelled: hint stays visible, nothing plays.
    pickFolderMock.mockResolvedValueOnce([]);
    await playItemFromLibrary(target);
    expect(playQueueSpy).not.toHaveBeenCalled();
    expect(useUiStore.getState().folderHint).toBe('재생하려면 "Music" 폴더를 다시 선택해 주세요.');

    // Second attempt succeeds: pending play runs.
    pickFolderMock.mockResolvedValueOnce([musicA(), musicB(), musicC()]);
    await playItemFromLibrary(target);
    expect(useUiStore.getState().folderHint).toBeNull();
    expect(playQueueSpy).toHaveBeenCalledTimes(1);
    const [queue, startId, options] = playQueueSpy.mock.calls[0] as unknown as [
      MediaItem[],
      string,
      { resumeFromSaved?: boolean },
    ];
    expect(queue.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']);
    expect(startId).toBe('Music/b.mp3');
    expect(options.resumeFromSaved).toBe(true);
  });
});

describe('playing from the displayed list (R3/R19)', () => {
  beforeEach(async () => {
    await pickAndScan([musicA(), musicB(), musicC()]);
    playQueueSpy.mockClear();
    pickFolderMock.mockClear();
  });

  it('plays with the displayed list as the queue', async () => {
    const state = await libraryState();
    const target = state.items[1];
    await playItemFromLibrary(target);
    expect(playQueueSpy).toHaveBeenCalledTimes(1);
    const [queue, startId] = playQueueSpy.mock.calls[0] as unknown as [MediaItem[], string];
    expect(queue.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3']);
    expect(startId).toBe('Music/b.mp3');
  });

  it('follows the custom order in the queue', async () => {
    useLibraryStore.getState().setCustomOrder(['Music/c.mp3', 'Music/a.mp3', 'Music/b.mp3']);
    useLibraryStore.getState().setSortOption('custom');
    const target = useLibraryStore.getState().items[2]; // c
    await playItemFromLibrary(target);
    const [queue] = playQueueSpy.mock.calls[0] as unknown as [MediaItem[], string];
    expect(queue.map((item) => item.id)).toEqual(['Music/c.mp3', 'Music/a.mp3', 'Music/b.mp3']);
  });

  it('uses only favorites while the favorites filter is active', async () => {
    useLibraryStore.getState().toggleFavorite('Music/b.mp3');
    useLibraryStore.getState().setFavoritesOnly(true);
    await playItemFromLibrary(useLibraryStore.getState().items[1]);
    const [queue, startId] = playQueueSpy.mock.calls[0] as unknown as [MediaItem[], string];
    expect(queue.map((item) => item.id)).toEqual(['Music/b.mp3']);
    expect(startId).toBe('Music/b.mp3');
  });

  it('falls back to the unfiltered displayed list when the tapped item is not a favorite', async () => {
    useLibraryStore.getState().toggleFavorite('Music/c.mp3');
    useLibraryStore.getState().setFavoritesOnly(true);
    useLibraryStore.getState().setSortOption('fileSize'); // sizes: c(5) > b(4) > a(3)
    await playItemFromLibrary(useLibraryStore.getState().items[0]); // a, not a favorite
    const [queue, startId] = playQueueSpy.mock.calls[0] as unknown as [MediaItem[], string];
    expect(queue.map((item) => item.id)).toEqual(['Music/c.mp3', 'Music/b.mp3', 'Music/a.mp3']);
    expect(startId).toBe('Music/a.mp3');
  });

  it('re-picks the folder when the File objects are no longer registered', async () => {
    const state = await libraryState();
    const target = state.items[0];
    // Drop the in-memory file registry while filesAvailable still claims true.
    const { clearRegistry } = await import('../src/platform/fileRegistry');
    clearRegistry();
    pickFolderMock.mockResolvedValueOnce([musicA(), musicB(), musicC()]);
    await playItemFromLibrary(target);
    expect(pickFolderMock).toHaveBeenCalledTimes(1);
    expect(playQueueSpy).toHaveBeenCalledTimes(1);
    expect((playQueueSpy.mock.calls[0] as unknown as [MediaItem[], string])[1]).toBe('Music/a.mp3');
  });
});

describe('rescan & excluded items (R10 web/R28)', () => {
  it('rescanCurrent rescans the held files without the fingerprint cache and clears the folder cache first', async () => {
    await pickAndScan([musicA(), musicB()]);
    scanFolderMock.mockClear();
    playQueueSpy.mockClear();
    await rescanCurrent();
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    const options = scanFolderMock.mock.calls[0][0];
    expect(options.useFingerprintCache).toBe(false);
    expect(options.previousItems).toEqual([]);
    expect((await libraryState()).items).toHaveLength(2);
    // The cache is written again after the scan.
    expect((await getFolderCache('Music'))?.items).toHaveLength(2);
  });

  it('rescanCurrent clears the list on a forced rescan and leaves an empty folder if the cache was deleted and the scan fails', async () => {
    await pickAndScan([musicA()]);
    scanFolderMock.mockRejectedValueOnce(new Error('fail'));
    await rescanCurrent();
    const state = await libraryState();
    expect(state.items).toEqual([]);
    expect(state.filesAvailable).toBe(false);
    expect(state.scanError).not.toBeNull();
    expect(await getFolderCache('Music')).toBeUndefined();
  });

  it('rescanCurrent with cached-only files asks for the folder again and forces a full rescan', async () => {
    await pickAndScan([musicA(), musicB()]);
    useLibraryStore.setState({ filesAvailable: false });
    resetLibraryControllerForTests();
    scanFolderMock.mockClear();
    pickFolderMock.mockResolvedValueOnce([musicA(), musicB()]);
    await rescanCurrent();
    const options = scanFolderMock.mock.calls[0][0];
    expect(options.useFingerprintCache).toBe(false);
    const state = await libraryState();
    expect(state.filesAvailable).toBe(true);
    expect(state.items).toHaveLength(2);
  });

  it('excludeItem removes the item from the list, favorites, custom order, positions and cache, and keeps it excluded on later scans', async () => {
    await pickAndScan([musicA(), musicB(), musicC()]);
    useLibraryStore.getState().toggleFavorite('Music/b.mp3');
    useLibraryStore.setState({ customOrder: ['Music/a.mp3', 'Music/b.mp3', 'Music/c.mp3'] });
    usePositionsStore.getState().setPosition('Music/b.mp3', 25);
    usePositionsStore.getState().setLastPlayed('Music/b.mp3');
    syncLibrarySpy.mockClear();

    await excludeItem('Music/b.mp3');
    let state = await libraryState();
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/c.mp3']);
    expect(state.excludedIds).toEqual(['Music/b.mp3']);
    expect(state.favorites).toEqual([]);
    expect(state.customOrder).toEqual(['Music/a.mp3', 'Music/c.mp3']);
    expect(usePositionsStore.getState().positions).toEqual({});
    expect(usePositionsStore.getState().lastPlayedId).toBeNull();
    expect(syncLibrarySpy).toHaveBeenCalledWith(new Set(['Music/a.mp3', 'Music/c.mp3']));
    expect((await getFolderCache('Music'))?.items.map((item) => item.id)).toEqual([
      'Music/a.mp3',
      'Music/c.mp3',
    ]);
    // The session keeps every picked File; exclusion only hides the id from lists/cache.

    // Re-scan with the file present: the excluded id is filtered out before scanning.
    scanFolderMock.mockClear();
    await rescanCurrent();
    expect(scanFolderMock.mock.calls[0][0].excludedIds.has('Music/b.mp3')).toBe(true);
    state = await libraryState();
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/c.mp3']);

    // Unknown ids are ignored.
    await excludeItem('Music/does-not-exist.mp3');
    expect((await libraryState()).excludedIds).toEqual(['Music/b.mp3']);
  });

  it('restoreExcluded clears exclusions and immediately rescans when files are available', async () => {
    await pickAndScan([musicA(), musicB()]);
    await excludeItem('Music/b.mp3');
    expect((await libraryState()).excludedIds).toEqual(['Music/b.mp3']);

    scanFolderMock.mockClear();
    await restoreExcluded();
    const state = await libraryState();
    expect(state.excludedIds).toEqual([]);
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    expect(scanFolderMock.mock.calls[0][0].excludedIds.size).toBe(0);
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3', 'Music/b.mp3']);
  });

  it('restoreExcluded only informs the user when the folder must be re-picked', async () => {
    await pickAndScan([musicA(), musicB()]);
    await excludeItem('Music/b.mp3');
    useLibraryStore.setState({ filesAvailable: false });
    resetLibraryControllerForTests();
    scanFolderMock.mockClear();

    await restoreExcluded();
    const state = await libraryState();
    expect(state.excludedIds).toEqual([]);
    expect(state.items.map((item) => item.id)).toEqual(['Music/a.mp3']); // preview unchanged
    expect(state.notice).toContain('폴더를 다시 선택하면');
    expect(scanFolderMock).not.toHaveBeenCalled();
    await restoreExcluded(); // nothing left to restore
  });
});

describe('clearFolderAccess (R2 "폴더 접근 초기화")', () => {
  it('stops playback, empties the library and keeps recents + cache', async () => {
    await pickAndScan([musicA(), musicB()]);
    useUiStore.getState().setFolderHint('hint');

    clearFolderAccess();
    const state = await libraryState();
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(state.folderKey).toBeNull();
    expect(state.folderName).toBeNull();
    expect(state.items).toEqual([]);
    expect(state.filesAvailable).toBe(false);
    expect(state.scanning).toBe(false);
    expect(state.recentFolders.map((entry) => entry.key)).toEqual(['Music']);
    expect(state.notice).toContain('폴더 연결을 초기화했습니다.');
    expect(useUiStore.getState().folderHint).toBeNull();
    expect(hasRegisteredFile('Music/a.mp3')).toBe(false);
    expect((await getFolderCache('Music'))?.items).toHaveLength(2);
  });

  it('allows picking the folder again as a fresh full scan after clearing', async () => {
    await pickAndScan([musicA()]);
    clearFolderAccess();
    scanFolderMock.mockClear();
    await pickAndScan([musicA()]);
    expect(scanFolderMock.mock.calls[0][0].useFingerprintCache).toBe(false);
    expect((await libraryState()).items).toHaveLength(1);
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
  });

  it('discards an in-flight scan when access is cleared before it finishes', async () => {
    let resolveScan: ((outcome: ScanOutcome) => void) | null = null;
    scanFolderMock.mockImplementationOnce(
      () =>
        new Promise<ScanOutcome>((resolve) => {
          resolveScan = resolve;
        }),
    );
    pickFolderMock.mockResolvedValueOnce([musicA()]);
    const scanPromise = openFolderPicker('auto');
    await vi.waitFor(() => expect(resolveScan).not.toBeNull());
    expect((await libraryState()).scanning).toBe(true);

    clearFolderAccess();
    expect((await libraryState()).scanning).toBe(false);

    const descriptor = describeFiles([musicA()], new Set())[0];
    resolveScan!({ items: [baseItemFromDescriptor(descriptor)], reusedCount: 0, extractedCount: 1 });
    await scanPromise;

    const state = await libraryState();
    expect(state.folderKey).toBeNull();
    expect(state.items).toEqual([]);
    expect(state.filesAvailable).toBe(false);
    expect(state.recentFolders).toEqual([]);
    expect(state.scanning).toBe(false);
    expect(await getFolderCache('Music')).toBeUndefined();
    expect(syncLibrarySpy).not.toHaveBeenCalled();
  });

  it('ignores a second import while a scan is already running', async () => {
    let resolveScan: ((outcome: ScanOutcome) => void) | null = null;
    scanFolderMock.mockImplementationOnce(
      () =>
        new Promise<ScanOutcome>((resolve) => {
          resolveScan = resolve;
        }),
    );
    pickFolderMock.mockResolvedValueOnce([musicA()]);
    const first = openFolderPicker('auto');
    await vi.waitFor(() => expect(resolveScan).not.toBeNull());

    pickFilesMock.mockResolvedValueOnce([makeMediaFile('loose.mp3', new Uint8Array([1]))]);
    await openIndividualFilesPicker();
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    // The dropped pick is explained instead of failing silently.
    expect((await libraryState()).notice).toBe('이미 목록을 스캔하고 있습니다. 잠시 후 다시 시도해 주세요.');

    await rescanCurrent();
    expect(scanFolderMock).toHaveBeenCalledTimes(1);
    expect((await libraryState()).notice).toBe('이미 목록을 스캔하고 있습니다. 잠시 후 다시 시도해 주세요.');

    const descriptor = describeFiles([musicA()], new Set())[0];
    resolveScan!({ items: [baseItemFromDescriptor(descriptor)], reusedCount: 0, extractedCount: 1 });
    await first;
    expect((await libraryState()).items.map((item) => item.id)).toEqual(['Music/a.mp3']);
  });
});

describe('controller + real IndexedDB cache', () => {
  it('persists a record that initializeLibrary can reload in the next session', async () => {
    await pickAndScan([musicA(), musicB()]);
    const cached = await getFolderCache('Music');
    expect(cached).toBeDefined();

    // Manual save other than the controller path still round-trips.
    await saveFolderCache({ ...cached!, updatedAt: 12345 });
    const updated = await getFolderCache('Music');
    expect(updated?.updatedAt).toBe(12345);
    expect(updated?.items).toHaveLength(2);

    await clearFolderCache('Music');
    expect(await getFolderCache('Music')).toBeUndefined();
  });
});
