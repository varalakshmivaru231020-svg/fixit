import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Boxes, Plus } from 'lucide-react';
import type { Product } from '@fixit/api-client';
import { Badge, Button, DataTable, Modal, Rating, Skeleton, StatusBadge, Switch, Tabs, EmptyState, ErrorState, formatDateTime, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, TablePagination } from '@/components/Filters';
import { TextField, TextareaField, SelectField } from '@/components/Fields';

const KEY = ['admin', 'shop', 'products'] as const;
const stockSchema = z.object({ direction: z.enum(['IN', 'OUT']), qty: z.coerce.number({ invalid_type_error: 'Enter a quantity' }).int().positive('Quantity must be at least 1'), reason: z.string().min(3, 'Give a reason') });
type StockValues = z.infer<typeof stockSchema>;

export default function ProductsListPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(['q', 'categoryId', 'lowStock', 'active'] as const);
  const lowStock = params.lowStock === 'true' ? true : undefined;
  const active = params.active === 'true' ? true : params.active === 'false' ? false : undefined;
  const q = useQuery({ queryKey: [...KEY, 'list', { q: params.q, categoryId: params.categoryId, lowStock, active, page, sort }], queryFn: () => api.admin.shop.products({ q: params.q || undefined, categoryId: params.categoryId || undefined, lowStock, active, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const cats = useQuery({ queryKey: ['admin', 'shop', 'categories'], queryFn: () => api.admin.shop.categories(), staleTime: 300_000 });
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.shop.updateProduct(v.id, { active: v.active }), success: (p) => `${p.name} ${p.active ? 'activated' : 'deactivated'}`, invalidate: [KEY] });
  const [stockFor, setStockFor] = React.useState<Product | null>(null);
  const edit = can('products:edit');
  const columns: Column<Product>[] = [
    { key: 'name', header: 'Product', sortable: true, cell: (p) => <div className="flex items-center gap-3"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-sunken">{p.images[0] && <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />}</div><div className="min-w-0"><p className="truncate font-medium">{p.name}</p><p className="truncate text-xs text-muted">{p.categoryName}{p.unit && ` · ${p.unit}`}</p></div></div> },
    { key: 'price', header: 'Price', align: 'right', sortable: true, cell: (p) => <>{formatMoney(p.price)}{p.mrp && p.mrp > p.price && <span className="block text-xs text-muted line-through">{formatMoney(p.mrp)}</span>}</> },
    { key: 'stock', header: 'Stock', align: 'right', sortable: true, cell: (p) => <span className="inline-flex items-center gap-2"><span className="tabular-nums">{p.stock}</span>{p.stock === 0 ? <Badge tone="danger" size="sm">Out of stock</Badge> : p.stock <= p.lowStockThreshold ? <Badge tone="warning" size="sm">Low stock</Badge> : null}</span> },
    { key: 'rating', header: 'Rating', hideBelow: 'lg', cell: (p) => <Rating value={p.rating} count={p.ratingCount} /> },
    { key: 'active', header: 'Active', cell: (p) => edit ? <span onClick={(e) => e.stopPropagation()}><Switch aria-label={`${p.name} active`} checked={p.active} onCheckedChange={(v) => toggle.mutate({ id: p.id, active: v })} /></span> : <StatusBadge status={p.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (p) => edit && <Button size="sm" variant="outline" leftIcon={<Boxes className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); setStockFor(p); }}>Stock</Button> },
  ];
  const hasFilters = !!(params.q || params.categoryId || params.lowStock || params.active);
  return (
    <>
      <PageHeader title="Products" description="Spare parts and consumables sold through the app." crumbs={[{ label: 'Products' }]}
        actions={<><Button variant="outline" onClick={() => nav('/products/categories')}>Categories</Button>{can('products:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => nav('/products/new')}>New product</Button>}</>} />
      <Tabs aria-label="Product filter" value={params.lowStock ? 'low' : params.active} onValueChange={(v) => set(v === 'low' ? { lowStock: 'true', active: undefined } : { lowStock: undefined, active: v })} className="mb-4" items={[{ value: '', label: 'All' }, { value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }, { value: 'low', label: 'Low stock' }]} />
      <FilterBar hasFilters={hasFilters} onClear={() => set({ q: undefined, categoryId: undefined, lowStock: undefined, active: undefined })}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search products" />
        <FilterSelect label="Category" value={params.categoryId} onChange={(v) => set({ categoryId: v })} options={cats.data?.map((c) => ({ value: c.id, label: c.name })) ?? []} />
      </FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(p) => p.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={edit ? (p) => nav(`/products/${p.id}/edit`) : undefined} caption="Products"
        empty={{ title: hasFilters ? 'No products match' : 'No products yet', description: hasFilters ? 'Try another filter.' : 'Add a product to start selling in the app.', action: !hasFilters && can('products:create') ? <Button onClick={() => nav('/products/new')}>New product</Button> : undefined }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      {stockFor && <StockModal product={stockFor} onClose={() => setStockFor(null)} />}
    </>
  );
}

export function StockModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const form = useForm<StockValues>({ resolver: zodResolver(stockSchema), defaultValues: { direction: 'IN', qty: 1, reason: '' } });
  const history = useQuery({ queryKey: [...KEY, product.id, 'stock-history'], queryFn: () => api.admin.shop.stockHistory(product.id) });
  const adjust = useAppMutation({ fn: (v: StockValues) => api.admin.shop.adjustStock(product.id, (v.direction === 'OUT' ? -1 : 1) * v.qty, v.reason), success: (p) => `${p.name} stock is now ${p.stock}`, invalidate: [KEY, ['admin', 'dashboard']], onSuccess: () => { form.reset(); void history.refetch(); } });
  const dir = form.watch('direction'); const qty = Number(form.watch('qty')) || 0;
  const after = product.stock + (dir === 'OUT' ? -qty : qty);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Adjust stock · ${product.name}`} description={`Current stock ${product.stock}${product.unit ? ` ${product.unit}` : ''} · low-stock threshold ${product.lowStockThreshold}`} size="lg" locked={adjust.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button form="stock-form" type="submit" loading={adjust.isPending} disabled={after < 0}>Apply</Button></>}>
      <div className="grid gap-6 md:grid-cols-2">
        <form id="stock-form" noValidate onSubmit={form.handleSubmit((v) => adjust.mutate(v))} className="flex flex-col gap-4">
          <SelectField label="Movement" required options={[{ value: 'IN', label: 'Stock in (received)' }, { value: 'OUT', label: 'Stock out (damaged, lost, correction)' }]} {...form.register('direction')} />
          <TextField label="Quantity" required type="number" min={1} error={form.formState.errors.qty?.message} {...form.register('qty')} />
          <TextareaField label="Reason" required rows={2} placeholder="PO #1234 received / damaged in transit" error={form.formState.errors.reason?.message} {...form.register('reason')} />
          <p className={`text-sm ${after < 0 ? 'text-danger-text' : 'text-muted'}`}>Stock after: <span className="font-semibold tabular-nums">{after}</span>{after < 0 && ' — cannot go below zero'}</p>
        </form>
        <div>
          <h4 className="mb-2 text-sm font-semibold">Stock history</h4>
          {history.isPending ? <Skeleton className="h-40 w-full" /> : history.isError ? <ErrorState compact onRetry={() => void history.refetch()} /> : !history.data.length ? <EmptyState compact title="No movements yet" /> : (
            <ol className="max-h-72 divide-y divide-border overflow-y-auto rounded-[var(--radius-md)] border border-border text-sm">
              {history.data.map((h, i) => <li key={i} className="flex items-start justify-between gap-3 px-3 py-2"><span><span className={h.delta < 0 ? 'font-medium text-danger-text' : 'font-medium text-success-text'}>{h.delta > 0 ? '+' : ''}{h.delta}</span> <span className="text-muted">→ {h.balance}</span><span className="block text-xs text-muted">{h.reason} · {h.by}</span></span><span className="shrink-0 text-xs text-muted">{formatDateTime(h.at)}</span></li>)}
            </ol>
          )}
        </div>
      </div>
    </Modal>
  );
}
