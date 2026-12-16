import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { act, render } from '@testing-library/react';
import type { AdminRole, AdminUser, Permission } from '@fixit/api-client';
import { ToastProvider } from '@fixit/ui';
import { authStore } from '@/lib/auth-store';

/** Renders a page inside the same providers as the app (data router, query client, toasts). */
export function renderPage(ui: React.ReactElement, route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const path = route.split('?')[0] || '/';
  const router = createMemoryRouter([{ path, element: ui }, { path: '*', element: <p>Other page</p> }], { initialEntries: [route] });
  return { router, client, ...render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>) };
}

export function signInAs(role: AdminRole, permissions: Permission[] = []): AdminUser {
  const user: AdminUser = { id: `adm_${role.toLowerCase()}`, name: 'Test Admin', email: 'test@fixit.in', role, permissions, status: 'ACTIVE', mfaEnabled: true };
  authStore.getState().signIn({ accessToken: 'test-access', refreshToken: 'test-refresh', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }, user);
  return user;
}

/** Wrapped in act because pages still mounted at teardown subscribe to the auth store. */
export function signOut() { act(() => authStore.getState().signOut()); }
