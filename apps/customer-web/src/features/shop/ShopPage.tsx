import * as React from 'react';
import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Divider, EmptyState, ErrorState, NativeSelect, Pagination, SearchInput, SkeletonCard, cn, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useDebouncedValue } from '@/lib/utils';
import { Page } from '@/components/Container';
import { ProductCard } from '@/components/ProductCard';
import { useAuthModal } from '@/features/auth/AuthModal';
import { useShopCart } from './useShopCart';
import { useNavigate } from 'react-router';

export default function ShopPage() {
  useDocumentTitle('Shop');
  const [sp, setSp] = useSearchParams();
  const categoryId = sp.get('categoryId') ?? undefined;
  const sort = sp.get('sort') ?? 'popular';
  const page = Number(sp.get('page') ?? 1);
  const inStock = sp.get('inStock') === 'true';
  const [q, setQ] = React.useState(sp.get('q') ?? '');
  const dq = useDebouncedValue(q.trim(), 300);
  React.useEffect(() => { const n = new URLSearchParams(sp); if (dq) n.set('q', dq); else n.delete('q'); if ((sp.get('q') ?? '') !== dq) { n.delete('page'); setSp(n, { replace: true }); } }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v?: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setSp(n); };
  const cats = useQuery({ queryKey: ['shop', 'categories'], queryFn: () => api.shop.categories(), staleTime: 600_000 });
  const params = { q: dq || undefined, categoryId, sort: sort === 'popular' ? undefined : sort, inStock: inStock || undefined, page, pageSize: 12 };
  const products = useQuery({ queryKey: ['shop', 'products', params], queryFn: () => api.shop.products(params), placeholderData: keepPreviousData });

  return (
    <Page title="Shop" description="Genuine spares, filters and supplies. Delivered to your door.">
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="flex-1"><SearchInput value={q} onChange={setQ} placeholder="Search products" aria-label="Search products" /></div>
            <label className="sr-only" htmlFor="shop-sort">Sort by</label>
            <NativeSelect id="shop-sort" value={sort} onChange={(e) => set('sort', e.target.value === 'popular' ? undefined : e.target.value)} className="md:w-52" aria-label="Sort by"><option value="popular">Most popular</option><option value="price:asc">Price: low to high</option><option value="price:desc">Price: high to low</option><option value="rating:desc">Highest rated</option></NativeSelect>
          </div>
          <div role="group" aria-label="Filter by category" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 sm:flex-wrap">
            <Chip active={!categoryId} onClick={() => set('categoryId')}>All</Chip>
            {cats.data?.filter((c) => c.active).map((c) => <Chip key={c.id} active={categoryId === c.id} onClick={() => set('categoryId', c.id)}>{c.name}</Chip>)}
            <Chip active={inStock} onClick={() => set('inStock', inStock ? undefined : 'true')}>In stock only</Chip>
          </div>
          {products.isPending ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} className="h-80" />)}</div>
            : products.isError ? <ErrorState onRetry={() => void products.refetch()} />
            : products.data.items.length === 0 ? <EmptyState title="No products found" description={dq ? `Nothing matches "${dq}".` : 'Try another category.'} action={<Button variant="outline" onClick={() => { setQ(''); setSp(new URLSearchParams()); }}>Show everything</Button>} />
            : (<>
              <ul className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', products.isPlaceholderData && 'opacity-60')}>{products.data.items.map((p) => <li key={p.id}><ProductCard product={p} /></li>)}</ul>
              <Pagination page={products.data.page} pageSize={products.data.pageSize} total={products.data.total} onPageChange={(p) => set('page', String(p))} />
            </>)}
        </div>
        <CartSummary />
      </div>
    </Page>
  );
}

function CartSummary() {
  const cart = useShopCart();
  const { isAuthenticated } = useAuth();
  const { openAuth } = useAuthModal();
  const navigate = useNavigate();
  const checkout = () => (isAuthenticated ? navigate('/shop/checkout') : openAuth({ next: '/shop/checkout' }));
  return (
    <aside aria-label="Cart summary" className="lg:sticky lg:top-24 lg:self-start">
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
        <h2 className="font-display text-base font-semibold">Cart summary</h2>
        {cart.items.length === 0 ? <p className="mt-2 text-sm text-muted">No items yet. Add products to see your total here.</p> : (
          <>
            <ul className="mt-3 flex flex-col gap-1 text-sm">{cart.items.map((i) => <li key={i.productId} className="flex justify-between gap-2"><span className="truncate">{i.name} × {i.quantity}</span><span>{formatMoney(i.unitPrice * i.quantity)}</span></li>)}</ul>
            <Divider className="my-3" />
            {cart.cart ? (
              <dl className="text-sm">
                <div className="flex justify-between py-0.5"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(cart.cart.subtotal)}</dd></div>
                <div className="flex justify-between py-0.5"><dt className="text-muted">Delivery</dt><dd>{cart.cart.delivery === 0 ? <span className="text-success-text">Free</span> : formatMoney(cart.cart.delivery)}</dd></div>
                <div className="flex justify-between py-1 text-base font-semibold"><dt>Total</dt><dd>{formatMoney(cart.cart.total)}</dd></div>
              </dl>
            ) : <p className="text-sm text-muted">Delivery and total appear after login.</p>}
            <Button variant="accent" fullWidth className="mt-4" onClick={checkout}>Checkout</Button>
          </>
        )}
      </div>
    </aside>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn('inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors outline-none focus-visible:shadow-[var(--shadow-focus)]', active ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-text hover:bg-surface-sunken')}>{children}</button>;
}
