import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { Banner } from '@fixit/api-client';
import { Badge, Button, ConfirmDialog, DataTable, Drawer, IconButton, StatusBadge, Switch, formatDate, useToast, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { errorMessage, toDateInput, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { TextField, TextareaField, SelectField, FormRow } from '@/components/Fields';
import { bannerSchema, type BannerValues } from './schemas';

const KEY = ['admin', 'banners'] as const;

export default function BannersPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.banners.list() });
  const [editing, setEditing] = React.useState<Banner | 'new' | null>(null);
  const [deleting, setDeleting] = React.useState<Banner | null>(null);
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.banners.update(v.id, { active: v.active }), success: (b) => `${b.title} ${b.active ? 'activated' : 'deactivated'}`, invalidate: [KEY] });
  const del = useAppMutation({ fn: (id: string) => api.admin.banners.delete(id), success: 'Banner deleted', invalidate: [KEY], onSuccess: () => setDeleting(null) });
  const edit = can('banners:edit');
  const now = Date.now();
  const columns: Column<Banner>[] = [
    { key: 'banner', header: 'Banner', cell: (b) => <div className="flex items-center gap-3"><div className="aspect-[2/1] w-24 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-sunken"><img src={b.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /></div><div className="min-w-0"><p className="truncate font-medium">{b.title}</p>{b.description && <p className="truncate text-xs text-muted">{b.description}</p>}</div></div> },
    { key: 'action', header: 'Action', hideBelow: 'md', cell: (b) => b.actionType === 'NONE' ? <span className="text-muted">None</span> : <><Badge size="sm">{titleCase(b.actionType)}</Badge><span className="ml-1 text-xs text-muted">{b.actionValue}</span></> },
    { key: 'window', header: 'Schedule', hideBelow: 'md', cell: (b) => { const live = b.active && +new Date(b.startsAt) <= now && +new Date(b.endsAt) >= now; return <><span className="whitespace-nowrap">{formatDate(b.startsAt)} – {formatDate(b.endsAt)}</span>{live && <Badge size="sm" tone="success" className="ml-2">Live</Badge>}</>; } },
    { key: 'order', header: 'Order', align: 'right', hideBelow: 'lg', cell: (b) => b.displayOrder },
    { key: 'active', header: 'Active', cell: (b) => edit ? <Switch aria-label={`${b.title} active`} checked={b.active} onCheckedChange={(v) => toggle.mutate({ id: b.id, active: v })} /> : <StatusBadge status={b.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (b) => <span className="flex justify-end gap-1">{edit && <IconButton label={`Edit ${b.title}`} size="sm" onClick={() => setEditing(b)}><Pencil className="h-4 w-4" /></IconButton>}{can('banners:delete') && <IconButton label={`Delete ${b.title}`} size="sm" onClick={() => setDeleting(b)}><Trash2 className="h-4 w-4 text-danger" /></IconButton>}</span> },
  ];
  return (
    <>
      <PageHeader title="Banners" description="Promotional cards on the customer home screen." crumbs={[{ label: 'Banners' }]} actions={can('banners:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New banner</Button>} />
      <DataTable columns={columns} rows={q.data?.slice().sort((a, b) => a.displayOrder - b.displayOrder)} rowKey={(b) => b.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Banners" empty={{ title: 'No banners yet', description: 'Add a banner to promote a service or coupon.', action: can('banners:create') ? <Button onClick={() => setEditing('new')}>New banner</Button> : undefined }} />
      {editing && <BannerDrawer banner={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete “${deleting?.title}”?`} description="It disappears from the app immediately." confirmLabel="Delete" destructive loading={del.isPending} onConfirm={() => { if (deleting) del.mutate(deleting.id); }} />
    </>
  );
}

function BannerDrawer({ banner, onClose }: { banner?: Banner; onClose: () => void }) {
  const toast = useToast();
  const [uploading, setUploading] = React.useState(false);
  const form = useForm<BannerValues>({ resolver: zodResolver(bannerSchema), defaultValues: { title: banner?.title ?? '', description: banner?.description ?? '', imageUrl: banner?.imageUrl ?? '', actionType: banner?.actionType ?? 'NONE', actionValue: banner?.actionValue ?? '', startsAt: toDateInput(banner?.startsAt ?? new Date()), endsAt: toDateInput(banner?.endsAt ?? new Date(Date.now() + 30 * 864e5)), displayOrder: banner?.displayOrder ?? 0, active: banner?.active ?? true }, mode: 'onBlur' });
  const e = form.formState.errors;
  const actionType = form.watch('actionType');
  const imageUrl = form.watch('imageUrl');
  const cats = useQuery({ queryKey: ['admin', 'catalogue', 'categories'], queryFn: () => api.admin.catalogue.categories(), enabled: actionType === 'CATEGORY' });
  const services = useQuery({ queryKey: ['admin', 'catalogue', 'services', 'options'], queryFn: async () => (await api.admin.catalogue.services({ pageSize: 200 })).items.map((s) => ({ value: s.id, label: s.name })), enabled: actionType === 'SERVICE' });
  const coupons = useQuery({ queryKey: ['admin', 'coupons', 'options'], queryFn: async () => (await api.admin.coupons.list({ pageSize: 200, active: true })).items.map((c) => ({ value: c.code, label: c.code })), enabled: actionType === 'COUPON' });
  const save = useAppMutation({
    fn: (v: BannerValues) => { const d = { title: v.title, description: v.description || undefined, imageUrl: v.imageUrl, actionType: v.actionType, actionValue: v.actionType === 'NONE' ? undefined : v.actionValue, startsAt: new Date(v.startsAt).toISOString(), endsAt: new Date(v.endsAt + 'T23:59:59').toISOString(), displayOrder: v.displayOrder, active: v.active }; return banner ? api.admin.banners.update(banner.id, d) : api.admin.banners.create(d); },
    success: (b) => `${b.title} saved`, invalidate: [KEY], onSuccess: onClose,
  });
  const upload = async (f: File | undefined) => {
    if (!f) return; setUploading(true);
    try { const { url } = await api.admin.catalogue.uploadImage(f); form.setValue('imageUrl', url, { shouldValidate: true }); } catch (err) { toast.error('Upload failed', errorMessage(err)); } finally { setUploading(false); }
  };
  const targetOptions = actionType === 'CATEGORY' ? cats.data?.map((c) => ({ value: c.id, label: c.name })) : actionType === 'SERVICE' ? services.data : actionType === 'COUPON' ? coupons.data : undefined;
  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} title={banner ? 'Edit banner' : 'New banner'} locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="banner-form" type="submit" loading={save.isPending}>{banner ? 'Save' : 'Create'}</Button></>}>
      <form id="banner-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <TextField label="Title" required error={e.title?.message} {...form.register('title')} />
        <TextareaField label="Description (optional)" rows={2} {...form.register('description')} />
        <div>
          <p className="mb-1.5 text-sm font-medium">Image <span aria-hidden className="text-danger">*</span></p>
          <div className="aspect-[2/1] w-full overflow-hidden rounded-[var(--radius-md)] border border-dashed border-border-strong bg-surface-sunken">{imageUrl ? <img src={imageUrl} alt="Banner preview" className="h-full w-full object-cover" /> : <p className="flex h-full items-center justify-center text-sm text-muted">Recommended 1200 × 600</p>}</div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-border-strong px-4 text-sm font-medium hover:bg-surface-sunken focus-within:shadow-[var(--shadow-focus)]"><Upload className="h-4 w-4" />{uploading ? 'Uploading…' : 'Upload image'}<input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(ev) => void upload(ev.target.files?.[0])} /></label>
            <TextField label="or paste URL" aria-label="Image URL" className="flex-1" error={e.imageUrl?.message} {...form.register('imageUrl')} />
          </div>
        </div>
        <FormRow>
          <SelectField label="Tap action" required options={[{ value: 'NONE', label: 'None' }, { value: 'SERVICE', label: 'Open a service' }, { value: 'CATEGORY', label: 'Open a category' }, { value: 'COUPON', label: 'Apply a coupon' }, { value: 'URL', label: 'Open a URL' }]} {...form.register('actionType', { onChange: () => form.setValue('actionValue', '') })} />
          {actionType === 'URL' ? <TextField label="URL" required type="url" error={e.actionValue?.message} {...form.register('actionValue')} />
            : actionType !== 'NONE' ? <SelectField label="Target" required placeholder="Pick one" options={targetOptions ?? []} error={e.actionValue?.message} {...form.register('actionValue')} /> : <div />}
        </FormRow>
        <FormRow cols={3}>
          <TextField label="Starts" required type="date" error={e.startsAt?.message} {...form.register('startsAt')} />
          <TextField label="Ends" required type="date" error={e.endsAt?.message} {...form.register('endsAt')} />
          <TextField label="Display order" type="number" min={0} error={e.displayOrder?.message} {...form.register('displayOrder')} />
        </FormRow>
        <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
      </form>
    </Drawer>
  );
}
