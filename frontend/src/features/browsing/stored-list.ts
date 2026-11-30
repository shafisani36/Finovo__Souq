import { useSyncExternalStore } from 'react';

// Ids only ever go back to the API, which checks them; this just keeps junk out of storage
const ID_PATTERN = /^[\w-]{1,64}$/;

/**
 * A short list of ad ids kept in this browser (localStorage), shared by every component that uses it
 * and kept in step across tabs. Storage can be full or blocked (private mode), so failures are ignored
 * and the list then lives only for this visit.
 */
export function createStoredList(storageKey: string, maxItems: number) {
  let items: string[] = read();
  const listeners = new Set<() => void>();

  function read(): string[] {
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && ID_PATTERN.test(id)).slice(0, maxItems) : [];
    } catch {
      return [];
    }
  }

  function set(next: string[]) {
    items = next.slice(0, maxItems);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Not saved for next time, but the list still works now
    }
    listeners.forEach((listener) => listener());
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== storageKey) return;
      items = read();
      listeners.forEach((listener) => listener());
    });
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return {
    get: () => items,
    /** Puts the id first; an id already in the list moves to the front */
    addFirst: (id: string) => ID_PATTERN.test(id) && set([id, ...items.filter((x) => x !== id)]),
    /** Adds at the end; returns false when the list is full */
    append: (id: string) => {
      if (items.includes(id)) return true;
      if (!ID_PATTERN.test(id) || items.length >= maxItems) return false;
      set([...items, id]);
      return true;
    },
    remove: (id: string) => set(items.filter((x) => x !== id)),
    clear: () => set([]),
    useItems: () =>
      useSyncExternalStore(
        subscribe,
        () => items,
        () => items,
      ),
  };
}

/** Ads picked to compare side by side */
export const MAX_COMPARE = 3;
export const compareList = createStoredList('finovo.compare', MAX_COMPARE);

/** Ads opened lately, newest first */
export const recentlyViewed = createStoredList('finovo.recentlyViewed', 12);
