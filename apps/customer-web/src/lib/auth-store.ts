import * as React from 'react';
import type { Customer, Session } from '@fixit/api-client';

interface AuthState { session: Session | null; user: Customer | null }
type Listener = () => void;
const KEY = 'fixit.customer.session';

function load(): AuthState {
  try { const raw = localStorage.getItem(KEY); return raw ? (JSON.parse(raw) as AuthState) : { session: null, user: null }; }
  catch { return { session: null, user: null }; }
}
let state: AuthState = load();
const listeners = new Set<Listener>();
function emit() { listeners.forEach((l) => l()); }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }

export const authStore = {
  getState: () => ({
    ...state,
    setSession(session: Session) { state = { ...state, session }; persist(); emit(); },
    signIn(session: Session, user: Customer) { state = { session, user }; persist(); emit(); },
    setUser(user: Customer) { state = { ...state, user }; persist(); emit(); },
    signOut() { state = { session: null, user: null }; localStorage.removeItem(KEY); emit(); },
  }),
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useAuth() {
  const snap = React.useSyncExternalStore(authStore.subscribe, () => state, () => state);
  return { ...snap, isAuthenticated: !!snap.session && !!snap.user, ...authStore.getState() };
}
