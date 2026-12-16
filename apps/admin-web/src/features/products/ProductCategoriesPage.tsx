import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus } from 'lucide-react';
import type { ProductCategory } from '@fixit/api-client';
import { Button, DataTable, IconButton, Modal, StatusBadge, Switch, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { PageHeader } from '@/components/PageHeader';
import { TextField } from '@/components/Fields';

const KEY = ['admin', 'shop', 'categories'] as const;
const schema = z.object({ name: z.string().min(2, 'Enter a name'), active: z.boolean() });
type Values = z.infer<typeof schema>;

export default function ProductCategoriesPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.shop.categories() });
  const [editing, setEditing] = React.useState<ProductCategory | 'new' | null>(null);
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.shop.updateCategory(v.id, { active: v.active }), success: 'Category updated', invalidate: [KEY] });
  const edit = can('products:edit');
  const columns: Column<ProductCategory>[] = [
    { key: 'name', header: 'Category', cell: (c) => <><p className="font-medium">{c.name}</p><p className="text-xs text-muted">/{c.slug}</p></> },
    { key: 'count', header: 'Products', align: 'right', cell: (c) => c.productsCount },
    { key: 'active', header: 'Active', cell: (c) => edit ? <Switch aria-label={`${c.name} active`} checked={c.active} onCheckedChange={(v) => toggle.mutate({ id: c.id, active: v })} /> : <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (c) => edit && <IconButton label={`Edit ${c.name}`} size="sm" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></IconButton> },
  ];
  return (
    <>
      <PageHeader title="Product categories" crumbs={[{ label: 'Products', to: '/products' }, { label: 'Categories' }]} actions={can('products:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New category</Button>} />
      <DataTable columns={columns} rows={q.data} rowKey={(c) => c.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Product categories" empty={{ title: 'No product categories yet', action: can('products:create') ? <Button onClick={() => setEditing('new')}>New category</Button> : undefined }} />
      {editing && <CatModal category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CatModal({ category, onClose }: { category?: ProductCategory; onClose: () => void }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: category?.name ?? '', active: category?.active ?? true } });
  const save = useAppMutation({ fn: (v: Values) => category ? api.admin.shop.updateCategory(category.id, v) : api.admin.shop.createCategory(v), success: (c) => `${c.name} saved`, invalidate: [KEY], onSuccess: onClose });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={category ? `Edit ${category.name}` : 'New product category'} size="sm" locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="pcat-form" type="submit" loading={save.isPending}>{category ? 'Save' : 'Create'}</Button></>}>
      <form id="pcat-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <TextField label="Name" required autoFocus error={form.formState.errors.name?.message} {...form.register('name')} />
        <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
      </form>
    </Modal>
  );
}
