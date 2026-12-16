import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Product, ProductCart, ProductCartItem } from '@fixit/api-client';
import { useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { createLocalListStore } from '@/lib/local-store';
import { errorMessage } from '@/lib/utils';

export const guestShopCart = createLocalListStore<ProductCartItem>('fixit.customer.guest-shop-cart');
export const shopCartKey = ['shop', 'cart'] as const;

export function useShopCart() {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const guest = guestShopCart.use();
  const q = useQuery({ queryKey: shopCartKey, queryFn: () => api.shop.cart(), enabled: isAuthenticated, staleTime: 30_000 });
  const setCart = (c: ProductCart) => qc.setQueryData(shopCartKey, c);
  const onError = (e: unknown) => toast.error('Cart not updated', errorMessage(e));

  const add = useMutation({
    mutationFn: async ({ product, quantity = 1 }: { product: Product; quantity?: number }) => {
      if (!isAuthenticated) {
        const items = guestShopCart.get(); const ex = items.find((x) => x.productId === product.id);
        const qty = Math.min(product.stock, (ex?.quantity ?? 0) + quantity);
        const item: ProductCartItem = { productId: product.id, name: product.name, imageUrl: product.images[0] ?? null, unitPrice: product.price, quantity: qty, stock: product.stock };
        guestShopCart.set(ex ? items.map((x) => (x.productId === product.id ? item : x)) : [...items, item]); return null;
      }
      return api.shop.addToCart(product.id, quantity);
    },
    onSuccess: (c, v) => { if (c) setCart(c); toast.success(`${v.product.name} added`); }, onError,
  });
  const update = useMutation({
    mutationFn: async ({ productId, quantity }: { productId: string; quantity: number }) => {
      if (!isAuthenticated) { guestShopCart.set(guestShopCart.get().map((x) => (x.productId === productId ? { ...x, quantity: Math.min(x.stock, quantity) } : x)).filter((x) => x.quantity > 0)); return null; }
      return quantity <= 0 ? api.shop.removeFromCart(productId) : api.shop.updateCart(productId, quantity);
    },
    onSuccess: (c) => { if (c) setCart(c); }, onError,
  });
  const remove = useMutation({
    mutationFn: async (productId: string) => { if (!isAuthenticated) { guestShopCart.set(guestShopCart.get().filter((x) => x.productId !== productId)); return null; } return api.shop.removeFromCart(productId); },
    onSuccess: (c) => { if (c) setCart(c); toast.success('Removed from cart'); }, onError,
  });
  const items: ProductCartItem[] = isAuthenticated ? (q.data?.items ?? []) : guest;
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const has = React.useCallback((id: string) => items.some((i) => i.productId === id), [items]);
  const qtyOf = React.useCallback((id: string) => items.find((i) => i.productId === id)?.quantity ?? 0, [items]);
  return { items, count, has, qtyOf, cart: isAuthenticated ? q.data : undefined, isGuest: !isAuthenticated, isLoading: isAuthenticated && q.isPending, isError: q.isError, refetch: q.refetch, add, update, remove };
}

export function useGuestShopCartSync() {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const syncing = React.useRef(false);
  React.useEffect(() => {
    if (!isAuthenticated || syncing.current) return;
    const items = guestShopCart.get();
    if (!items.length) return;
    syncing.current = true;
    (async () => {
      try { for (const it of items) await api.shop.addToCart(it.productId, it.quantity); } catch { return; }
      guestShopCart.clear();
      await qc.invalidateQueries({ queryKey: shopCartKey });
    })().finally(() => { syncing.current = false; });
  }, [isAuthenticated, qc]);
}
