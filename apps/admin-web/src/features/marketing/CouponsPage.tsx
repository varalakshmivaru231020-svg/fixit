import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Coupon } from '@fixit/api-client';
import { Badge, Button, ConfirmDialog, DataTable, Drawer, FormField, IconButton, StatusBadge, Switch, Tabs, formatDate, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, rupeesToPaise, toDateInput } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, TablePagination } from '@/components/Filters';
import { TextField, TextareaField, SelectField, MoneyField, FormRow, MultiCheck } from '@/components/Fields';
import { couponSchema, type CouponValues } from './schemas';

const KEY = ['admin', 'coupons'] as const;

export default function CouponsPage() {
  const { can } = useAuth();
  const { params, set, page } = useListParams(['q', 'active'] as const);
  const active = params.active === 'true' ? true : params.active === 'false' ? false : undefined;
  const q = useQuery({ queryKey: [...KEY, 'list', { q: params.q, active, page }], queryFn: () => api.admin.coupons.list({ q: params.q || undefined, active, page, pageSize: DEFAULT_PAGE_SIZE }), placeholderData: (p) => p });
  const [editing, setEditing] = React.useState<Coupon | 'new' | null>(null);
  const [deleting, setDeleting] = React.useState<Coupon | null>(null);
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.coupons.update(v.id, { active: v.active }), success: (c) => `${c.code} ${c.active ? 'activated' : 'deactivated'}`, invalidate: [KEY] });
  const del = useAppMutation({ fn: (id: string) => api.admin.coupons.delete(id), success: 'Coupon deleted', invalidate: [KEY], onSuccess: () => setDeleting(null) });
  const edit = can('coupons:edit');
  const columns: Column<Coupon>[] = [
    { key: 'code', header: 'Code', cell: (c) => <><span className="font-mono font-semibold">{c.code}</span>{c.description && <span className="block text-xs text-muted">{c.description}</span>}</> },
    { key: 'value', header: 'Discount', cell: (c) => <>{c.type === 'PERCENT' ? `${c.value}%` : formatMoney(c.value)}{c.maxDiscount ? <span className="block text-xs text-muted">max {formatMoney(c.maxDiscount)}</span> : null}</> },
    { key: 'min', header: 'Min order', align: 'right', hideBelow: 'md', cell: (c) => formatMoney(c.minAmount) },
    { key: 'validity', header: 'Valid', hideBelow: 'md', cell: (c) => <span className="whitespace-nowrap">{formatDate(c.validFrom)} – {formatDate(c.validTo)}</span> },
    { key: 'usage', header: 'Used', align: 'right', hideBelow: 'lg', cell: (c) => <>{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ''}</> },
    { key: 'flags', header: 'Rules', hideBelow: 'lg', cell: (c) => <span className="flex gap-1">{c.firstBookingOnly && <Badge size="sm" tone="info">First booking</Badge>}{c.eligibleServiceIds.length > 0 && <Badge size="sm">{c.eligibleServiceIds.length} services</Badge>}</span> },
    { key: 'active', header: 'Active', cell: (c) => edit ? <Switch aria-label={`${c.code} active`} checked={c.active} onCheckedChange={(v) => toggle.mutate({ id: c.id, active: v })} /> : <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (c) => <span className="flex justify-end gap-1">{edit && <IconButton label={`Edit ${c.code}`} size="sm" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></IconButton>}{can('coupons:delete') && <IconButton label={`Delete ${c.code}`} size="sm" onClick={() => setDeleting(c)}><Trash2 className="h-4 w-4 text-danger" /></IconButton>}</span> },
  ];
  return (
    <>
      <PageHeader title="Coupons" description="Discount codes customers apply at checkout." crumbs={[{ label: 'Coupons' }]} actions={can('coupons:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New coupon</Button>} />
      <Tabs aria-label="Coupon status" value={params.active} onValueChange={(v) => set({ active: v })} className="mb-4" items={[{ value: '', label: 'All' }, { value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
      <FilterBar hasFilters={!!params.q} onClear={() => set({ q: undefined })}><FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search code" /></FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(c) => c.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Coupons" empty={{ title: 'No coupons yet', description: 'Create a code to run your first promotion.', action: can('coupons:create') ? <Button onClick={() => setEditing('new')}>New coupon</Button> : undefined }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      {editing && <CouponDrawer coupon={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete ${deleting?.code}?`} description="Customers will no longer be able to apply it. Past bookings keep their discount." confirmLabel="Delete" destructive loading={del.isPending} onConfirm={() => { if (deleting) del.mutate(deleting.id); }} />
    </>
  );
}

function CouponDrawer({ coupon, onClose }: { coupon?: Coupon; onClose: () => void }) {
  const form = useForm<CouponValues>({ resolver: zodResolver(couponSchema), defaultValues: { code: coupon?.code ?? '', description: coupon?.description ?? '', type: coupon?.type ?? 'PERCENT', value: coupon?.value ?? 10, maxDiscountRupees: (coupon?.maxDiscount ?? 0) / 100, minAmountRupees: (coupon?.minAmount ?? 0) / 100, validFrom: toDateInput(coupon?.validFrom ?? new Date()), validTo: toDateInput(coupon?.validTo ?? new Date(Date.now() + 30 * 864e5)), usageLimit: coupon?.usageLimit ?? 0, perUserLimit: coupon?.perUserLimit ?? 1, eligibleServiceIds: coupon?.eligibleServiceIds ?? [], firstBookingOnly: coupon?.firstBookingOnly ?? false, active: coupon?.active ?? true }, mode: 'onBlur' });
  const e = form.formState.errors;
  const type = form.watch('type');
  const services = useQuery({ queryKey: ['admin', 'catalogue', 'services', 'options'], queryFn: async () => (await api.admin.catalogue.services({ pageSize: 200 })).items.map((s) => ({ value: s.id, label: s.name })), staleTime: 300_000 });
  const save = useAppMutation({
    fn: (v: CouponValues) => { const d = { code: v.code, description: v.description || undefined, type: v.type, value: v.type === 'FLAT' ? rupeesToPaise(v.value) : v.value, maxDiscount: v.type === 'PERCENT' && v.maxDiscountRupees ? rupeesToPaise(v.maxDiscountRupees) : null, minAmount: rupeesToPaise(v.minAmountRupees), validFrom: new Date(v.validFrom).toISOString(), validTo: new Date(v.validTo + 'T23:59:59').toISOString(), usageLimit: v.usageLimit || null, perUserLimit: v.perUserLimit || null, eligibleServiceIds: v.eligibleServiceIds, firstBookingOnly: v.firstBookingOnly, active: v.active }; return coupon ? api.admin.coupons.update(coupon.id, d) : api.admin.coupons.create(d); },
    success: (c) => `${c.code} saved`, invalidate: [KEY], onSuccess: onClose,
  });
  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} title={coupon ? `Edit ${coupon.code}` : 'New coupon'} locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="coupon-form" type="submit" loading={save.isPending}>{coupon ? 'Save' : 'Create'}</Button></>}>
      <form id="coupon-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <FormRow>
          <TextField label="Code" required className="uppercase" error={e.code?.message} {...form.register('code', { setValueAs: (v: string) => v.toUpperCase().trim() })} disabled={!!coupon} />
          <SelectField label="Type" required options={[{ value: 'PERCENT', label: 'Percent off' }, { value: 'FLAT', label: 'Flat amount off' }]} {...form.register('type')} />
        </FormRow>
        <TextareaField label="Description (optional)" rows={2} hint="Shown to customers under the code" {...form.register('description')} />
        <FormRow>
          {type === 'PERCENT' ? <TextField label="Percent off" required type="number" step="1" min={1} max={100} error={e.value?.message} {...form.register('value')} /> : <MoneyField label="Amount off" required error={e.value?.message} {...form.register('value')} />}
          {type === 'PERCENT' && <MoneyField label="Max discount (0 = none)" error={e.maxDiscountRupees?.message} {...form.register('maxDiscountRupees')} />}
          <MoneyField label="Minimum order" required error={e.minAmountRupees?.message} {...form.register('minAmountRupees')} />
        </FormRow>
        <FormRow>
          <TextField label="Valid from" required type="date" error={e.validFrom?.message} {...form.register('validFrom')} />
          <TextField label="Valid to" required type="date" error={e.validTo?.message} {...form.register('validTo')} />
        </FormRow>
        <FormRow>
          <TextField label="Total usage limit (0 = unlimited)" type="number" min={0} error={e.usageLimit?.message} {...form.register('usageLimit')} />
          <TextField label="Per-customer limit (0 = unlimited)" type="number" min={0} error={e.perUserLimit?.message} {...form.register('perUserLimit')} />
        </FormRow>
        <Controller control={form.control} name="eligibleServiceIds" render={({ field }) => <FormField label="Eligible services" htmlFor="eligible" hint="Leave empty for all services"><MultiCheck columns={2} options={services.data ?? []} value={field.value} onChange={field.onChange} /></FormField>} />
        <div className="flex flex-wrap gap-6">
          <Controller control={form.control} name="firstBookingOnly" render={({ field }) => <Switch label="First booking only" checked={field.value} onCheckedChange={field.onChange} />} />
          <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
        </div>
      </form>
    </Drawer>
  );
}
