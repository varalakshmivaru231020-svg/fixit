import * as React from 'react';
import { useSearchParams } from 'react-router';
import { HttpError } from '@fixit/api-client';

export const DEFAULT_PAGE_SIZE = 20;

export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (e instanceof HttpError) {
    if (e.body?.message) return e.body.message;
    if (e.isNetwork) return 'Network error. Check your connection and try again.';
    if (e.isForbidden) return 'You do not have permission to do that.';
    if (e.isNotFound) return 'That record was not found.';
    return e.message;
  }
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function fieldErrors(e: unknown): Record<string, string> {
  if (e instanceof HttpError && e.body?.details) {
    return Object.fromEntries(Object.entries(e.body.details).map(([k, v]) => [k, v.join(' ')]));
  }
  return {};
}

/** Filters synced to the URL query string. Changing any non-page key resets page to 1. */
export function useListParams<K extends string>(keys: readonly K[], defaults: Partial<Record<K, string>> = {}) {
  const [sp, setSp] = useSearchParams();
  const params = React.useMemo(() => {
    const out = {} as Record<K | 'page' | 'sort', string>;
    for (const k of keys) out[k] = sp.get(k) ?? defaults[k] ?? '';
    out.page = sp.get('page') ?? '1';
    out.sort = sp.get('sort') ?? '';
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);
  const set = React.useCallback((patch: Partial<Record<K | 'page' | 'sort', string | number | undefined>>) => {
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      let resetPage = false;
      for (const [k, v] of Object.entries(patch)) {
        if (k !== 'page') resetPage = true;
        if (v === undefined || v === '' || v === null) next.delete(k); else next.set(k, String(v));
      }
      if (resetPage && !('page' in patch)) next.delete('page');
      return next;
    }, { replace: true });
  }, [setSp]);
  const page = Math.max(1, Number(params.page) || 1);
  return { params, set, page, sort: params.sort };
}

export function sortToState(sort: string): { key: string; dir: 'asc' | 'desc' } | undefined {
  if (!sort) return undefined;
  const [key, dir] = sort.split(':');
  if (!key) return undefined;
  return { key, dir: dir === 'desc' ? 'desc' : 'asc' };
}
export function stateToSort(s: { key: string; dir: 'asc' | 'desc' }) { return `${s.key}:${s.dir}`; }

export function useDebounced<T>(value: T, delay = 350): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

export function openUrl(url: string) { window.open(url, '_blank', 'noopener,noreferrer'); }

export function toDateInput(d: Date | string = new Date()): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
export function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function defaultRange(days = 30) { return { from: toDateInput(addDays(new Date(), -days)), to: toDateInput(new Date()) }; }

export const rupeesToPaise = (r: number) => Math.round(r * 100);
export const paiseToRupees = (p: number) => p / 100;

export function titleCase(s: string) { return s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()); }

export function mapsLink(a: { lat?: number | null; lng?: number | null; line1: string; area: string; city: string; pincode: string }) {
  if (a.lat != null && a.lng != null) return `https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.line1}, ${a.area}, ${a.city} ${a.pincode}`)}`;
}

/** Non-cryptographic stable string compare for sorting labels. */
export const byLabel = <T extends { label: string }>(a: T, b: T) => a.label.localeCompare(b.label);
