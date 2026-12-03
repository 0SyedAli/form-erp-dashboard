import { clearAuthCookies } from './authCookies';
import { closeOfflineDBConnection } from '@/lib/offline/posOfflineDb';

const KNOWN_IDB_DATABASES = ['foam_shop_pos_offline_db'];

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | void> {
  return Promise.race([
    promise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function deleteIndexedDbByName(dbName: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve();
      return;
    }
    try {
      const req = window.indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Synchronously clears localStorage, sessionStorage, and all accessible cookies.
 */
export function clearSyncBrowserStorage(): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage?.clear();
  } catch {}

  try {
    window.sessionStorage?.clear();
  } catch {}

  clearAuthCookies();
}

/**
 * Deletes all IndexedDB databases (including POS offline DB), Cache API buckets,
 * and unregisters active Service Workers within a bounded timeout so logout stays fast.
 */
export async function clearAsyncSiteData(timeoutMs = 180): Promise<void> {
  if (typeof window === 'undefined') return;

  const tasks: Promise<unknown>[] = [];

  // 1. Clear all IndexedDB databases (close cached connections first to avoid blocked deletions)
  if ('indexedDB' in window) {
    tasks.push(
      (async () => {
        await closeOfflineDBConnection();
        const dbNames = new Set<string>(KNOWN_IDB_DATABASES);
        const idbWithDatabases = window.indexedDB as IDBFactory & {
          databases?: () => Promise<Array<{ name?: string }>>;
        };
        if (typeof idbWithDatabases.databases === 'function') {
          try {
            const list = await idbWithDatabases.databases();
            for (const entry of list) {
              if (entry?.name) dbNames.add(entry.name);
            }
          } catch {}
        }
        await Promise.all(Array.from(dbNames).map(deleteIndexedDbByName));
      })()
    );
  }

  // 2. Clear all Cache Storage entries (Service Worker precache & runtime caches)
  if ('caches' in window) {
    tasks.push(
      (async () => {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((key) => window.caches.delete(key)));
        } catch {}
      })()
    );
  }

  // 3. Unregister Service Workers so no stale cached shell persists
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    tasks.push(
      (async () => {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((reg) => reg.unregister()));
        } catch {}
      })()
    );
  }

  if (tasks.length > 0) {
    await withTimeout(Promise.allSettled(tasks), timeoutMs);
  }
}

/**
 * Clears all browser site data (storage, cookies, IndexedDB, Cache API, SW).
 */
export async function clearAllSiteData(timeoutMs = 180): Promise<void> {
  clearSyncBrowserStorage();
  await clearAsyncSiteData(timeoutMs);
}
