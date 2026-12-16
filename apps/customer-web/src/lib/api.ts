import { createApi, createHttp } from '@fixit/api-client';
import { authStore } from './auth-store';

/** Read per request so tests can point the app at a live server after this module has loaded. */
const apiBase = () => import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
export const API_BASE = apiBase();
export const USE_MOCK = import.meta.env.VITE_USE_MOCK_API === 'true';

const http = createHttp({
  baseUrl: apiBase,
  getAccessToken: () => authStore.getState().session?.accessToken ?? null,
  refresh: async () => {
    const rt = authStore.getState().session?.refreshToken;
    if (!rt) return null;
    try {
      const s = await createApi(createHttp({ baseUrl: apiBase, getAccessToken: () => null })).auth.refresh(rt);
      authStore.getState().setSession(s);
      return s.accessToken;
    } catch { return null; }
  },
  onUnauthorized: () => authStore.getState().signOut(),
  idempotencyKey: () => crypto.randomUUID(),
});

export const api = createApi(http);
