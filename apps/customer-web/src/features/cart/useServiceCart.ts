import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Cart, CartItem, Service } from '@fixit/api-client';
import { useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { createLocalListStore } from '@/lib/local-store';
import { errorMessage } from '@/lib/utils';

export const guestCart = createLocalListStore<CartItem>('fixit.customer.guest-cart');
export const cartKey = ['customer', 'cart'] as const;

function guestItemFor(service: Service, optionIds: string[], quantity: number): CartItem {
  const options = service.options.filter((o) => optionIds.includes(o.id));
  return { serviceId: service.id, serviceName: service.name, optionIds, quantity, unitPrice: service.price + options.reduce((s, o) => s + o.price, 0), durationMinutes: service.durationMinutes, imageUrl: service.images[0] ?? null };
}

/** Unified service cart: server cart when logged in, local cart for guests (totals only come from the server). */
export function useServiceCart() {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const guest = guestCart.use();
  const q = useQuery({ queryKey: cartKey, queryFn: () => api.cart.get(), enabled: isAuthenticated, staleTime: 30_000 });
  const setCart = (c: Cart) => qc.setQueryData(cartKey, c);
  const onError = (e: unknown) => toast.error('Cart not updated', errorMessage(e));

  const add = useMutation({
    mutationFn: async ({ service, optionIds = [], quantity = 1 }: { service: Service; optionIds?: string[]; quantity?: number }) => {
      if (!isAuthenticated) {
        const items = guestCart.get(); const i = items.findIndex((x) => x.serviceId === service.id);
        const next = i >= 0 ? items.map((x, k) => (k === i ? { ...guestItemFor(service, optionIds, x.quantity + quantity) } : x)) : [...items, guestItemFor(service, optionIds, quantity)];
        guestCart.set(next); return null;
      }
      return api.cart.addItem(service.id, optionIds, quantity);
    },
    onSuccess: (c, v) => { if (c) setCart(c); toast.success(`${v.service.name} added to cart`); },
    onError,
  });
  const update = useMutation({
    mutationFn: async ({ serviceId, quantity, optionIds }: { serviceId: string; quantity: number; optionIds?: string[] }) => {
      if (!isAuthenticated) { guestCart.set(guestCart.get().map((x) => (x.serviceId === serviceId ? { ...x, quantity, optionIds: optionIds ?? x.optionIds } : x)).filter((x) => x.quantity > 0)); return null; }
      return api.cart.updateItem(serviceId, quantity, optionIds);
    },
    onSuccess: (c) => { if (c) setCart(c); }, onError,
  });
  const remove = useMutation({
    mutationFn: async (serviceId: string) => { if (!isAuthenticated) { guestCart.set(guestCart.get().filter((x) => x.serviceId !== serviceId)); return null; } return api.cart.removeItem(serviceId); },
    onSuccess: (c) => { if (c) setCart(c); toast.success('Removed from cart'); }, onError,
  });
  const applyCoupon = useMutation({ mutationFn: (code: string) => api.cart.applyCoupon(code), onSuccess: (c) => { setCart(c); if (c.breakdown.couponMessage) toast.success('Coupon applied', c.breakdown.couponMessage); else toast.success('Coupon applied'); } });
  const removeCoupon = useMutation({ mutationFn: () => api.cart.removeCoupon(), onSuccess: (c) => { setCart(c); toast.info('Coupon removed'); }, onError });

  const items: CartItem[] = isAuthenticated ? (q.data?.items ?? []) : guest;
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const has = React.useCallback((serviceId: string) => items.some((i) => i.serviceId === serviceId), [items]);
  return { items, count, has, cart: isAuthenticated ? q.data : undefined, isGuest: !isAuthenticated, isLoading: isAuthenticated && q.isPending, isError: q.isError, refetch: q.refetch, add, update, remove, applyCoupon, removeCoupon };
}

/** On login, push guest items to the server cart once, then clear local storage. */
export function useGuestCartSync() {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const syncing = React.useRef(false);
  React.useEffect(() => {
    if (!isAuthenticated || syncing.current) return;
    const items = guestCart.get();
    if (!items.length) return;
    syncing.current = true;
    (async () => {
      try { for (const it of items) await api.cart.addItem(it.serviceId, it.optionIds, it.quantity); }
      catch { /* keep local copy on failure */ return; }
      guestCart.clear();
      await qc.invalidateQueries({ queryKey: cartKey });
    })().finally(() => { syncing.current = false; });
  }, [isAuthenticated, qc]);
}
