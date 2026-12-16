import * as React from 'react';
import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { SlidersHorizontal, X } from 'lucide-react';
import { Button, EmptyState, ErrorState, NativeSelect, Pagination, SearchInput, SkeletonCard, cn } from '@fixit/ui';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useDebouncedValue } from '@/lib/utils';
import { Page } from '@/components/Container';
import { ServiceCard } from '@/components/ServiceCard';

type Sort = 'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest';
const PRICE_RANGES = [{ label: 'Any price', min: undefined, max: undefined }, { label: 'Under ₹500', min: undefined, max: 50000 }, { label: '₹500 – ₹1,500', min: 50000, max: 150000 }, { label: '₹1,500 – ₹3,000', min: 150000, max: 300000 }, { label: 'Over ₹3,000', min: 300000, max: undefined }];

export default function ServicesPage() {
  useDocumentTitle('Services');
  const [sp, setSp] = useSearchParams();
  const { area } = useLocation();
  const categoryId = sp.get('categoryId') ?? undefined;
  const sort = (sp.get('sort') as Sort | null) ?? 'popular';
  const price = Number(sp.get('price') ?? 0);
  const page = Number(sp.get('page') ?? 1);
  const [q, setQ] = React.useState(sp.get('q') ?? '');
  const dq = useDebouncedValue(q.trim(), 300);
  React.useEffect(() => { const n = new URLSearchParams(sp); if (dq) n.set('q', dq); else n.delete('q'); if ((sp.get('q') ?? '') !== dq) { n.delete('page'); setSp(n, { replace: true }); } }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v?: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setSp(n); };
  const range = PRICE_RANGES[price] ?? PRICE_RANGES[0]!;

  const cats = useQuery({ queryKey: ['catalogue', 'categories'], queryFn: () => api.catalogue.categories(), staleTime: 600_000 });
  const params = { q: dq || undefined, categoryId, areaId: area?.areaId, sort, minPrice: range.min, maxPrice: range.max, page, pageSize: 12 };
  const services = useQuery({ queryKey: ['catalogue', 'services', params], queryFn: () => api.catalogue.services(params), placeholderData: keepPreviousData });
  const activeFilters = [categoryId, dq, price ? 'p' : ''].filter(Boolean).length;
  const catName = cats.data?.find((c) => c.id === categoryId)?.name;

  return (
    <Page title={catName ?? 'All services'} description={area ? `Available in ${area.name}, ${area.city}` : undefined}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex-1"><SearchInput value={q} onChange={setQ} placeholder="Search services" aria-label="Search services" /></div>
          <div className="grid grid-cols-2 gap-2 md:flex">
            <label className="sr-only" htmlFor="sort">Sort by</label>
            <NativeSelect id="sort" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort by">
              <option value="popular">Most popular</option><option value="rating">Highest rated</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="newest">Newest</option>
            </NativeSelect>
            <label className="sr-only" htmlFor="price">Price range</label>
            <NativeSelect id="price" value={String(price)} onChange={(e) => set('price', e.target.value === '0' ? undefined : e.target.value)} aria-label="Price range">
              {PRICE_RANGES.map((r, i) => <option key={r.label} value={i}>{r.label}</option>)}
            </NativeSelect>
          </div>
        </div>
        <div role="group" aria-label="Filter by category" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 sm:flex-wrap">
          <Chip active={!categoryId} onClick={() => set('categoryId')}>All</Chip>
          {cats.data?.filter((c) => c.active).map((c) => <Chip key={c.id} active={categoryId === c.id} onClick={() => set('categoryId', c.id)}>{c.name}</Chip>)}
        </div>
        {activeFilters > 0 && (
          <div className="flex items-center gap-2 text-sm text-muted"><SlidersHorizontal className="h-4 w-4" aria-hidden />{services.data?.total ?? 0} results<Button variant="link" size="sm" leftIcon={<X className="h-3.5 w-3.5" aria-hidden />} onClick={() => { setQ(''); setSp(new URLSearchParams()); }}>Clear filters</Button></div>
        )}

        {services.isPending ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} className="h-80" />)}</div>
          : services.isError ? <ErrorState onRetry={() => void services.refetch()} />
          : services.data.items.length === 0 ? <EmptyState title="No services match" description={dq ? `Nothing found for "${dq}". Try a different word or clear the filters.` : 'Try another category or price range.'} action={<Button variant="outline" onClick={() => { setQ(''); setSp(new URLSearchParams()); }}>Show all services</Button>} />
          : (
            <>
              <ul className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-3', services.isPlaceholderData && 'opacity-60')} aria-busy={services.isPlaceholderData}>
                {services.data.items.map((s) => <li key={s.id}><ServiceCard service={s} /></li>)}
              </ul>
              <Pagination page={services.data.page} pageSize={services.data.pageSize} total={services.data.total} onPageChange={(p) => set('page', String(p))} className="mt-4" />
            </>
          )}
      </div>
    </Page>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn('inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors outline-none focus-visible:shadow-[var(--shadow-focus)]', active ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-text hover:bg-surface-sunken')}>{children}</button>;
}
