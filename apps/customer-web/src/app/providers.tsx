import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { HttpError } from '@fixit/api-client';
import { ToastProvider } from '@fixit/ui';
import { LocationProvider } from '@/lib/location-store';
import { AuthModalProvider } from '@/features/auth/AuthModal';
import { useGuestCartSync } from '@/features/cart/useServiceCart';
import { useGuestShopCartSync } from '@/features/shop/useShopCart';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (count, err) => !(err instanceof HttpError && err.status >= 400 && err.status < 500) && count < 2,
        refetchOnWindowFocus: false,
      },
    },
  });
}

function CartSync() { useGuestCartSync(); useGuestShopCartSync(); return null; }

export function Providers({ children, client }: { children: React.ReactNode; client?: QueryClient }) {
  const [qc] = React.useState(() => client ?? makeQueryClient());
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <BrowserRouter>
          <LocationProvider>
            <AuthModalProvider>
              <CartSync />
              {children}
            </AuthModalProvider>
          </LocationProvider>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
