import type { SyncMeta } from '../types/sync';

const DB_NAME = 'lerni-sync';
const STORE_NAME = 'meta';
const FALLBACK_PREFIX = 'lerni_sync_meta_v1:';
const CACHE_OWNER_KEY = 'lerni_cache_owner_v1';

function emptyMeta(): SyncMeta {
  return { lastSynced: {}, cursor: null, lastSyncedAt: null };
}

function normalizeMeta(raw: unknown): SyncMeta {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyMeta();
  const value = raw as Partial<SyncMeta>;
  return {
    lastSynced:
      value.lastSynced && typeof value.lastSynced === 'object' ? value.lastSynced : {},
    cursor: typeof value.cursor === 'string' ? value.cursor : null,
    lastSyncedAt: typeof value.lastSyncedAt === 'string' ? value.lastSyncedAt : null,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

async function idbGet(userId: string): Promise<unknown> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(userId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function idbPut(userId: string, meta: SyncMeta): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(meta, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(userId: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted'));
    });
  } finally {
    db.close();
  }
}

/** User id whose data currently sits in the single local cache; null = anonymous / never signed in. */
export function getCacheOwner(): string | null {
  try {
    return localStorage.getItem(CACHE_OWNER_KEY) || null;
  } catch {
    return null;
  }
}

export function setCacheOwner(userId: string): void {
  try {
    localStorage.setItem(CACHE_OWNER_KEY, userId);
  } catch {
    // Without a marker the next sign-in treats the cache as anonymous; uploads stay idempotent.
  }
}

export async function clearSyncMeta(userId: string): Promise<void> {
  try {
    await idbDelete(userId);
  } catch {
    // Fall through to localStorage.
  }
  try {
    localStorage.removeItem(FALLBACK_PREFIX + userId);
  } catch {
    // ignore
  }
}

export async function loadSyncMeta(userId: string): Promise<SyncMeta> {
  try {
    const value = await idbGet(userId);
    if (value) return normalizeMeta(value);
  } catch {
    // Fall through to localStorage.
  }
  try {
    const raw = localStorage.getItem(FALLBACK_PREFIX + userId);
    if (raw) return normalizeMeta(JSON.parse(raw));
  } catch {
    // Ignore corrupt metadata and start fresh.
  }
  return emptyMeta();
}

export async function saveSyncMeta(userId: string, meta: SyncMeta): Promise<void> {
  try {
    await idbPut(userId, meta);
    try {
      localStorage.removeItem(FALLBACK_PREFIX + userId);
    } catch {
      // ignore
    }
    return;
  } catch {
    // Fall through to localStorage.
  }
  try {
    localStorage.setItem(FALLBACK_PREFIX + userId, JSON.stringify(meta));
  } catch {
    // If both stores fail, next sync will simply re-diff and re-push idempotently.
  }
}
