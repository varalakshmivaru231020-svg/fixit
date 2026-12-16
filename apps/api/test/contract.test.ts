/**
 * Contract coverage: every call the typed client can make must reach a registered route.
 * The client is driven with a recording HTTP layer, so this stays correct as endpoints.ts changes.
 */
import { describe, expect, it } from 'vitest';
import { createApi, type Http } from '@fixit/api-client';
import { routes } from '../src/modules';

type Call = { method: string; path: string };

function recordCalls(): Call[] {
  const calls: Call[] = [];
  const rec = (method: string) => (path: string) => { calls.push({ method, path: path.split('?')[0]! }); return Promise.resolve(undefined as never); };
  const http = { get: rec('get'), post: rec('post'), put: rec('put'), patch: rec('patch'), delete: rec('delete'), upload: rec('post') } as unknown as Http;
  const api = createApi(http) as unknown as Record<string, unknown>;
  const blob = new Blob(['x']);
  const walk = (node: unknown) => {
    if (typeof node === 'function') {
      // Arguments are placeholders: path parameters become the literal ":p".
      try { (node as (...a: unknown[]) => unknown)(':p', ':p', blob, ':p', ':p'); } catch { /* argument shape did not matter for the path */ }
      return;
    }
    if (node && typeof node === 'object') for (const v of Object.values(node)) walk(v);
  };
  walk(api);
  return calls;
}

const toPattern = (path: string) => new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z]+/g, '[^/]+')}$`);

describe('contract coverage', () => {
  const calls = recordCalls();

  it('discovers the endpoints from the client', () => {
    expect(calls.length).toBeGreaterThan(150);
  });

  it('has a route for every endpoint in endpoints.ts', () => {
    const missing = calls.filter((c) => !routes.some((r) => r.method === c.method && toPattern(r.path).test(c.path)));
    expect(missing.map((c) => `${c.method.toUpperCase()} ${c.path}`)).toEqual([]);
  });

  it('registers no duplicate routes', () => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const r of routes) { const k = `${r.method} ${r.path}`; if (seen.has(k)) dupes.push(k); seen.add(k); }
    expect(dupes).toEqual([]);
  });
});
