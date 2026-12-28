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
): RecentProjectEntry[] {
  const key = (entry.fileName || entry.name).trim().toLowerCase();
  const existing = loadRecents().filter(
    (item) => (item.fileName || item.name).trim().toLowerCase() !== key
  );
  const next: RecentProjectEntry = {
    ...entry,
    id: `${key}-${Date.now()}`,
    openedAt: Date.now(),
  };
  const updated = [next, ...existing].slice(0, MAX_RECENTS);
  saveRecents(updated);
  return updated;
}

export function clearRecents(): RecentProjectEntry[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(RECENTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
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
