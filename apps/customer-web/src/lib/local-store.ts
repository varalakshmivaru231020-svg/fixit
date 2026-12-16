import * as React from 'react';

/** Tiny persisted store for guest carts (array of items in localStorage). */
export function createLocalListStore<T>(key: string) {
  let state: T[] = (() => { try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T[]) : []; } catch { return []; } })();
  const listeners = new Set<() => void>();
  const set = (next: T[]) => { state = next; try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ } listeners.forEach((l) => l()); };
  return {
    get: () => state,
    set,
    clear: () => set([]),
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    use: () => React.useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state),
  };
}
