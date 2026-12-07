/**
 * Which spaces someone has folded away on the lists home.
 *
 * A view preference for this device only, like the theme: kept in
 * localStorage, never sent to the server, and invisible to anyone else in the
 * space. Ids of spaces that have since gone are left where they are — they
 * match nothing, and pruning them would need the space list to be loaded first.
 */

const STORAGE_KEY = 'tally.collapsedSpaces';

export interface CollapsedStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readCollapsed(storage: CollapsedStorage): Set<string> {
  try {
    const stored = storage.getItem(STORAGE_KEY);
    if (stored === null) return new Set();
    const parsed: unknown = JSON.parse(stored);
    // Anything but a list of ids is an older build or a hand-edited key. Every
    // space open is the safe reading: a list hidden by mistake looks missing.
    if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === 'string')) {
      return new Set();
    }
    return new Set(parsed);
  } catch {
    return new Set();
  }
}

export function storeCollapsed(storage: CollapsedStorage, collapsed: ReadonlySet<string>): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify([...collapsed]));
  } catch {
    // Private browsing, or storage full. The fold still holds for this visit;
    // only remembering it is lost.
  }
}

export function toggleCollapsed(collapsed: ReadonlySet<string>, spaceId: string): Set<string> {
  const next = new Set(collapsed);
  if (next.has(spaceId)) next.delete(spaceId);
  else next.add(spaceId);
  return next;
}
