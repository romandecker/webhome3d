/**
 * Caches the raw bytes of the last-opened Drive file(s) so a recent plan opens
 * at once (see docs/adr/0015), also with no network — the "last-opened file" half of the PWA shell
 * (app-shell/asset caching is handled separately by the service worker
 * config in vite.config.ts). See docs/adr/0009-google-drive-oauth-and-search.md
 * for why Recent is Drive-only (no equivalent local-file cache is needed).
 *
 * Retention mirrors recentFiles.ts: whatever's cached is pruned down to
 * exactly the ids still in the Recent list, so the two never drift apart.
 */
export interface CachedFile {
  blob: Blob;
  name: string;
  /**
   * The Drive `modifiedTime` of exactly these bytes (see docs/adr/0015).
   * Missing in entries from older builds: download those again.
   */
  modifiedTime?: string;
}

export interface FileCacheStore {
  get(id: string): Promise<CachedFile | null>;
  set(id: string, file: CachedFile): Promise<void>;
  delete(id: string): Promise<void>;
  keys(): Promise<string[]>;
}

const DB_NAME = "webhome3d-file-cache";
const STORE_NAME = "files";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error("Failed to open file cache database"));
    });
  }
  return dbPromise;
}

/** Real, browser-backed store — the default everywhere except tests. */
export const indexedDbFileCacheStore: FileCacheStore = {
  async get(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve((request.result as CachedFile | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("Failed to read cached file"));
    });
  },
  async set(id, file) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to write cached file"));
    });
  },
  async delete(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete cached file"));
    });
  },
  async keys() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAllKeys();
      request.onsuccess = () => resolve(request.result as string[]);
      request.onerror = () => reject(request.error ?? new Error("Failed to list cached files"));
    });
  },
};

/**
 * Failures here (quota exceeded, IndexedDB unavailable in a locked-down
 * context, ...) must never block opening a file that just downloaded fine —
 * offline support is a bonus, not a requirement for the online path to work.
 */
export async function cacheOpenedFile(
  id: string,
  file: CachedFile,
  store: FileCacheStore = indexedDbFileCacheStore,
): Promise<void> {
  try {
    await store.set(id, file);
  } catch (error) {
    console.error("Failed to cache file for offline use", error);
  }
}

export async function getCachedFile(
  id: string,
  store: FileCacheStore = indexedDbFileCacheStore,
): Promise<CachedFile | null> {
  try {
    return await store.get(id);
  } catch (error) {
    console.error("Failed to read cached file", error);
    return null;
  }
}

/** Drops any cached entry whose id is no longer in the Recent list. */
export async function pruneFileCache(
  keepIds: readonly string[],
  store: FileCacheStore = indexedDbFileCacheStore,
): Promise<void> {
  try {
    const keep = new Set(keepIds);
    const staleIds = (await store.keys()).filter((id) => !keep.has(id));
    await Promise.all(staleIds.map((id) => store.delete(id)));
  } catch (error) {
    console.error("Failed to prune file cache", error);
  }
}
