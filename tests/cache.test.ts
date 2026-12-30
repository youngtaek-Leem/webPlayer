import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearFolderCache,
  getFolderCache,
  resetCacheConnectionForTests,
  saveFolderCache,
  type FolderCacheRecord,
} from '../src/library/cache';

function record(overrides: Partial<FolderCacheRecord> = {}): FolderCacheRecord {
  return {
    folderKey: 'Music',
    folderName: 'Music',
    updatedAt: 1_700_000_000_000,
    items: [
      {
        id: 'Music/a.mp3',
        relativePath: 'Music/a.mp3',
        folderKey: 'Music',
        fileName: 'a.mp3',
        mediaKind: 'audio',
        title: 'Track A',
        artist: 'Artist',
        duration: 123.4,
        sampleRate: 44100,
        channelCount: 2,
        bitDepth: 16,
        bitrateKbps: 320,
        fileSizeBytes: 1024,
        modifiedAt: 1_699_000_000_000,
        fingerprint: '1024:1699000000000',
        artwork: { mime: 'image/png', data: new Uint8Array([1, 2, 3, 4]).buffer },
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
    writable: true,
  });
  resetCacheConnectionForTests();
});

afterEach(() => {
  resetCacheConnectionForTests();
  vi.restoreAllMocks();
});

describe('IndexedDB folder cache (R28)', () => {
  it('returns undefined for a folder that has never been cached', async () => {
    await expect(getFolderCache('Unknown')).resolves.toBeUndefined();
  });

  it('saves and reads back a folder record including artwork bytes', async () => {
    const input = record();
    await saveFolderCache(input);
    const result = await getFolderCache('Music');
    expect(result).toBeDefined();
    expect(result?.folderKey).toBe('Music');
    expect(result?.folderName).toBe('Music');
    expect(result?.updatedAt).toBe(input.updatedAt);
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]).toMatchObject({
      id: 'Music/a.mp3',
      title: 'Track A',
      artist: 'Artist',
      mediaKind: 'audio',
    });
    expect(result?.items[0].artwork?.mime).toBe('image/png');
    expect(Array.from(new Uint8Array(result!.items[0].artwork!.data))).toEqual([1, 2, 3, 4]);
  });

  it('keeps separate caches per folder and overwrites on save', async () => {
    await saveFolderCache(record());
    await saveFolderCache(record({ folderKey: 'Jazz', folderName: 'Jazz', items: [] }));
    await saveFolderCache(record({ updatedAt: 42, items: [] }));
    expect((await getFolderCache('Music'))?.updatedAt).toBe(42);
    expect((await getFolderCache('Music'))?.items).toEqual([]);
    expect((await getFolderCache('Jazz'))?.folderName).toBe('Jazz');
  });

  it('deletes only the requested folder', async () => {
    await saveFolderCache(record());
    await saveFolderCache(record({ folderKey: 'Jazz', folderName: 'Jazz' }));
    await clearFolderCache('Music');
    await expect(getFolderCache('Music')).resolves.toBeUndefined();
    expect((await getFolderCache('Jazz'))?.folderName).toBe('Jazz');
  });

  it('normalizes malformed cached records instead of throwing', async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('webplayer', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('folder-cache')) {
          request.result.createObjectStore('folder-cache', { keyPath: 'folderKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('folder-cache', 'readwrite');
      tx.objectStore('folder-cache').put({ folderKey: 'Broken', items: 'nope' });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    resetCacheConnectionForTests();
    const result = await getFolderCache('Broken');
    expect(result).toEqual({ folderKey: 'Broken', folderName: 'Broken', updatedAt: 0, items: [] });
  });
});
