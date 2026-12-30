import type { CachedMedia } from '../types';

/** Per-folder metadata cache persisted in IndexedDB (R28 web replacement for Caches JSON). */

const DB_NAME = 'webplayer';
const DB_VERSION = 1;
const STORE = 'folder-cache';

export interface FolderCacheRecord {
  folderKey: string;
  folderName: string;
  updatedAt: number;
  items: CachedMedia[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available'));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'folderKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
      request.onblocked = () => reject(new Error('IndexedDB open blocked'));
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export async function getFolderCache(folderKey: string): Promise<FolderCacheRecord | undefined> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    const result = (await requestToPromise(tx.objectStore(STORE).get(folderKey))) as unknown;
    if (!result || typeof result !== 'object') return undefined;
    const record = result as FolderCacheRecord;
    return {
      folderKey: typeof record.folderKey === 'string' ? record.folderKey : folderKey,
      folderName: typeof record.folderName === 'string' ? record.folderName : folderKey,
      updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
      items: Array.isArray(record.items) ? record.items : [],
    };
  } catch {
    return undefined;
  }
}

export async function saveFolderCache(record: FolderCacheRecord): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  } catch (error) {
    console.warn('[cache] failed to save folder cache', error);
  }
}

export async function clearFolderCache(folderKey: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(folderKey);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    });
  } catch (error) {
    console.warn('[cache] failed to clear folder cache', error);
  }
}

/** Test helper: forget the cached DB connection (fake-indexeddb swaps globals between runs). */
export function resetCacheConnectionForTests(): void {
  dbPromise = null;
}
