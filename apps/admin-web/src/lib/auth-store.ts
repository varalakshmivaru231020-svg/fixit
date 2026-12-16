import * as React from 'react';
import type { AdminUser, Permission, Session } from '@fixit/api-client';

/** Tiny external store (no extra dependency). Session persisted to sessionStorage only; never localStorage for admin. */
interface AuthState { session: Session | null; user: AdminUser | null }
type Listener = () => void;
const KEY = 'fixit.admin.session';

function load(): AuthState {
  try { const raw = sessionStorage.getItem(KEY); return raw ? (JSON.parse(raw) as AuthState) : { session: null, user: null }; }
  catch { return { session: null, user: null }; }
}
let state: AuthState = load();
const listeners = new Set<Listener>();
function emit() { listeners.forEach((l) => l()); }
function persist() { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }

export const authStore = {
  getState: () => ({
    ...state,
    setSession(session: Session) { state = { ...state, session }; persist(); emit(); },
    signIn(session: Session, user: AdminUser) { state = { session, user }; persist(); emit(); },
    setUser(user: AdminUser) { state = { ...state, user }; persist(); emit(); },
    signOut() { state = { session: null, user: null }; sessionStorage.removeItem(KEY); emit(); },
  }),
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useAuth() {
  const snap = React.useSyncExternalStore(authStore.subscribe, () => state, () => state);
  const can = React.useCallback((p: Permission | Permission[]) => {
    const u = snap.user; if (!u) return false;
    if (u.role === 'SUPER_ADMIN') return true;
    return (Array.isArray(p) ? p : [p]).every((x) => u.permissions.includes(x));
  }, [snap.user]);
  return { ...snap, isAuthenticated: !!snap.session && !!snap.user, can, ...authStore.getState() };
}
