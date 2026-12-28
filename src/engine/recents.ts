/**
 * Persistent Recent Projects list for Threelender (stored in localStorage).
 */

export type RecentEntryKind = 'tlndr' | 'import' | 'preset' | 'local';

export interface RecentProjectEntry {
  id: string;
  name: string;
  fileName?: string;
  kind: RecentEntryKind;
  objectCount: number;
  sizeBytes?: number;
  openedAt: number;
}

const RECENTS_STORAGE_KEY = 'threelender.recents.v1';
const MAX_RECENTS = 10;

export function loadRecents(): RecentProjectEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentProjectEntry =>
          x &&
          typeof x.id === 'string' &&
          typeof x.name === 'string' &&
          typeof x.openedAt === 'number'
      )
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function saveRecents(entries: RecentProjectEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      RECENTS_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENTS))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordRecent(
  entry: Omit<RecentProjectEntry, 'id' | 'openedAt'>
): { updated: RecentProjectEntry[]; activeId: string } {
  const key = (entry.fileName || entry.name).trim().toLowerCase();
  const existing = loadRecents().filter(
    (item) => (item.fileName || item.name).trim().toLowerCase() !== key
  );
  const activeId = `${key}-${Date.now()}`;
  const next: RecentProjectEntry = {
    ...entry,
    id: activeId,
    openedAt: Date.now(),
  };
  const updated = [next, ...existing].slice(0, MAX_RECENTS);
  saveRecents(updated);
  return { updated, activeId };
}

export function clearRecents(): RecentProjectEntry[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existing = loadRecents();
      for (const item of existing) {
        window.localStorage.removeItem(`${BLOB_LS_PREFIX}${item.id}`);
      }
      window.localStorage.removeItem(RECENTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  void deleteAllRecentTlndrBlobs();
  return [];
}

// IndexedDB + localStorage fallback storage for full `.tlndr` binary snapshots
const IDB_NAME = 'threelender-recents-db';
const IDB_STORE = 'tlndr-blobs';
const BLOB_LS_PREFIX = 'threelender.recent.blob.';
const MAX_LS_BLOB_BYTES = 2 * 1024 * 1024; // 2 MB cap for localStorage fallback

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return btoa(bin);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function openRecentsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveRecentTlndrBlob(id: string, buffer: ArrayBuffer): Promise<void> {
  // 1. Save to localStorage synchronously when compact (<= 2 MB) for instant offline access
  if (typeof window !== 'undefined' && window.localStorage && buffer.byteLength <= MAX_LS_BLOB_BYTES) {
    try {
      window.localStorage.setItem(`${BLOB_LS_PREFIX}${id}`, arrayBufferToBase64(buffer));
    } catch {
      // Ignore quota errors gracefully; IndexedDB still stores it
    }
  }
  // 2. Always persist to IndexedDB as well (supports large scenes)
  const db = await openRecentsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(buffer.slice(0), id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadRecentTlndrBlob(id: string): Promise<ArrayBuffer | null> {
  // 1. Check localStorage first (instant synchronous read)
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const b64 = window.localStorage.getItem(`${BLOB_LS_PREFIX}${id}`);
      if (b64) return base64ToArrayBuffer(b64);
    } catch {
      // Fall back to IndexedDB
    }
  }
  // 2. Fall back to IndexedDB
  const db = await openRecentsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof ArrayBuffer ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteAllRecentTlndrBlobs(): Promise<void> {
  const db = await openRecentsDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function formatRelativeTime(timestamp: number, isAz: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return isAz ? 'indicə' : 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isAz ? `${diffMin} dəq əvvəl` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isAz ? `${diffHr} saat əvvəl` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return isAz ? `${diffDay} gün əvvəl` : `${diffDay}d ago`;
}
