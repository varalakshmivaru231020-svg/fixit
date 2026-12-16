import * as React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@fixit/ui';
import { LocationProvider } from '@/lib/location-store';
import { AuthModalProvider } from '@/features/auth/AuthModal';
import { authStore } from '@/lib/auth-store';
import { customer, session } from './mocks';

export function loginTestUser() { authStore.getState().signIn(session, customer); }

export function renderWithProviders(ui: React.ReactNode, { route = '/', path = '*' }: { route?: string; path?: string } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>
          <LocationProvider>
            <AuthModalProvider>
              <Routes><Route path={path} element={ui} /></Routes>
            </AuthModalProvider>
          </LocationProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}
