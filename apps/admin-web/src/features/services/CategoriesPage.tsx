import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react';
import type { ServiceCategory } from '@fixit/api-client';
import { Button, Card, DataTable, IconButton, Modal, Switch, StatusBadge, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { PageHeader } from '@/components/PageHeader';
import { TextField, TextareaField, SelectField } from '@/components/Fields';
import { categorySchema, type CategoryValues } from './schemas';

const ICONS = ['wind', 'zap', 'droplets', 'paintbrush', 'hammer', 'sparkles', 'bug', 'tv', 'refrigerator', 'washing-machine', 'wrench', 'home'];
const KEY = ['admin', 'catalogue', 'categories'] as const;

export default function CategoriesPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.catalogue.categories() });
  const [editing, setEditing] = React.useState<ServiceCategory | 'new' | null>(null);
  const sorted = React.useMemo(() => q.data?.slice().sort((a, b) => a.displayOrder - b.displayOrder) ?? [], [q.data]);
  const reorder = useAppMutation({ fn: (ids: string[]) => api.admin.catalogue.reorderCategories(ids), success: 'Order saved', invalidate: [KEY] });
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.catalogue.updateCategory(v.id, { active: v.active }), success: (c) => `${c.name} ${c.active ? 'activated' : 'deactivated'}`, invalidate: [KEY] });
  const move = (i: number, dir: -1 | 1) => { const ids = sorted.map((c) => c.id); const j = i + dir; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j]!, ids[i]!]; reorder.mutate(ids); };
  const edit = can('services:edit');
  const columns: Column<ServiceCategory>[] = [
    { key: 'order', header: 'Order', width: '110px', cell: (c) => { const i = sorted.indexOf(c); return edit ? <span className="flex items-center gap-0.5"><IconButton label={`Move ${c.name} up`} size="sm" disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></IconButton><IconButton label={`Move ${c.name} down`} size="sm" disabled={i === sorted.length - 1 || reorder.isPending} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></IconButton></span> : <span className="tabular-nums">{i + 1}</span>; } },
    { key: 'name', header: 'Category', cell: (c) => <div className="flex items-center gap-3"><div className="h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-sunken">{c.imageUrl && <img src={c.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}</div><div><p className="font-medium">{c.name}</p><p className="text-xs text-muted">/{c.slug} · icon {c.iconKey}</p></div></div> },
    { key: 'description', header: 'Description', hideBelow: 'lg', cell: (c) => <span className="block max-w-sm truncate text-muted">{c.description || '—'}</span> },
    { key: 'servicesCount', header: 'Services', align: 'right', cell: (c) => c.servicesCount },
    { key: 'active', header: 'Active', cell: (c) => edit ? <Switch aria-label={`${c.name} active`} checked={c.active} onCheckedChange={(v) => toggle.mutate({ id: c.id, active: v })} /> : <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (c) => edit && <IconButton label={`Edit ${c.name}`} size="sm" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></IconButton> },
  ];
  return (
    <>
      <PageHeader title="Service categories" description="Order here is the order customers see on the home screen." crumbs={[{ label: 'Services', to: '/services' }, { label: 'Categories' }]}
        actions={can('services:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New category</Button>} />
      <DataTable columns={columns} rows={sorted} rowKey={(c) => c.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Categories" empty={{ title: 'No categories yet', description: 'Create a category before adding services.', action: can('services:create') ? <Button onClick={() => setEditing('new')}>New category</Button> : undefined }} />
      {editing && <CategoryModal category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryModal({ category, onClose }: { category?: ServiceCategory; onClose: () => void }) {
  const form = useForm<CategoryValues>({ resolver: zodResolver(categorySchema), defaultValues: { name: category?.name ?? '', iconKey: category?.iconKey ?? 'wrench', description: category?.description ?? '', imageUrl: category?.imageUrl ?? '', active: category?.active ?? true } });
  const e = form.formState.errors;
  const save = useAppMutation({
    fn: (v: CategoryValues) => category ? api.admin.catalogue.updateCategory(category.id, { ...v, imageUrl: v.imageUrl || null }) : api.admin.catalogue.createCategory({ ...v, imageUrl: v.imageUrl || null, displayOrder: 999 }),
    success: (c) => `${c.name} saved`, invalidate: [KEY], onSuccess: onClose,
  });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={category ? `Edit ${category.name}` : 'New category'} locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="cat-form" type="submit" loading={save.isPending}>{category ? 'Save' : 'Create'}</Button></>}>
      <form id="cat-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <TextField label="Name" required error={e.name?.message} {...form.register('name')} />
        <SelectField label="Icon" required options={ICONS.map((i) => ({ value: i, label: i }))} error={e.iconKey?.message} {...form.register('iconKey')} />
        <TextField label="Image URL (optional)" type="url" error={e.imageUrl?.message} {...form.register('imageUrl')} />
        <TextareaField label="Description (optional)" rows={2} error={e.description?.message} {...form.register('description')} />
        <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
      </form>
    </Modal>
  );
}

// Card is imported for potential layout wrappers in future revisions.
void Card;
