import type { ApiError } from './types';

export class HttpError extends Error {
  constructor(public status: number, public body: ApiError | null, message?: string) {
    super(message ?? body?.message ?? `Request failed with ${status}`);
    this.name = 'HttpError';
  }
  get isUnauthorized() { return this.status === 401; }
  get isForbidden() { return this.status === 403; }
  get isNotFound() { return this.status === 404; }
  get isValidation() { return this.status === 422; }
  get isNetwork() { return this.status === 0; }
}

export interface HttpConfig {
  /** Base URL, or a function read on every request (lets tests and runtime config change it after start-up). */
  baseUrl: string | (() => string);
  getAccessToken: () => string | null;
  /** Called on 401; return a new access token or null to sign out. */
  refresh?: () => Promise<string | null>;
  onUnauthorized?: () => void;
  /** Stable client identifier for idempotent POSTs (booking/payment/payout). */
  idempotencyKey?: () => string;
}

export interface RequestOptions { query?: Record<string, string | number | boolean | undefined | null>; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; idempotent?: boolean; formData?: FormData }

export function createHttp(cfg: HttpConfig) {
  let refreshing: Promise<string | null> | null = null;

  async function request<T>(method: string, path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
    const base = typeof cfg.baseUrl === 'function' ? cfg.baseUrl() : cfg.baseUrl;
    const url = new URL(path.replace(/^\//, ''), base.endsWith('/') ? base : base + '/');
    if (opts.query) for (const [k, v] of Object.entries(opts.query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    const token = cfg.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.idempotent && cfg.idempotencyKey) headers['Idempotency-Key'] = cfg.idempotencyKey();
    let body: BodyInit | undefined;
    if (opts.formData) body = opts.formData;
    else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }

    let res: Response;
    try { res = await fetch(url, { method, headers, body, signal: opts.signal, credentials: 'include' }); }
    catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new HttpError(0, null, 'Network error'); }

    if (res.status === 401 && cfg.refresh && !retried) {
      refreshing ??= cfg.refresh().finally(() => { refreshing = null; });
      const next = await refreshing;
      if (next) return request<T>(method, path, opts, true);
      cfg.onUnauthorized?.();
    }
    if (!res.ok) {
      let parsed: ApiError | null = null;
      try { parsed = (await res.json()) as ApiError; } catch { /* non-json error */ }
      if (res.status === 401) cfg.onUnauthorized?.();
      throw new HttpError(res.status, parsed);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  return {
    get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
    post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
    put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
    patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
    delete: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
    upload: <T>(path: string, formData: FormData, opts?: RequestOptions) => request<T>('POST', path, { ...opts, formData }),
  };
}
export type Http = ReturnType<typeof createHttp>;
