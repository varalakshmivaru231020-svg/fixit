import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus } from 'lucide-react';
import type { ServiceArea } from '@fixit/api-client';
import { Badge, Button, DataTable, FormField, IconButton, Modal, StatusBadge, Switch, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { PageHeader } from '@/components/PageHeader';
import { TextField, FormRow, ChipsInput } from '@/components/Fields';
import { areaSchema, type AreaValues } from './schemas';

const KEY = ['admin', 'catalogue', 'areas'] as const;

export default function AreasPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.catalogue.areas() });
  const [editing, setEditing] = React.useState<ServiceArea | 'new' | null>(null);
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.catalogue.updateArea(v.id, { active: v.active }), success: (a) => `${a.name} ${a.active ? 'activated' : 'deactivated'}`, invalidate: [KEY] });
  const edit = can('services:edit');
  const columns: Column<ServiceArea>[] = [
    { key: 'name', header: 'Area', cell: (a) => <><p className="font-medium">{a.name}</p><p className="text-xs text-muted">{a.city}</p></> },
    { key: 'pincodes', header: 'Pincodes', cell: (a) => <span className="flex flex-wrap gap-1">{a.pincodes.slice(0, 6).map((p) => <Badge key={p} size="sm">{p}</Badge>)}{a.pincodes.length > 6 && <Badge size="sm" tone="info">+{a.pincodes.length - 6} more</Badge>}</span> },
    { key: 'active', header: 'Active', cell: (a) => edit ? <Switch aria-label={`${a.name} active`} checked={a.active} onCheckedChange={(v) => toggle.mutate({ id: a.id, active: v })} /> : <StatusBadge status={a.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (a) => edit && <IconButton label={`Edit ${a.name}`} size="sm" onClick={() => setEditing(a)}><Pencil className="h-4 w-4" /></IconButton> },
  ];
  return (
    <>
      <PageHeader title="Service areas" description="Pincodes we serve. Customers outside these see 'not serviceable'." crumbs={[{ label: 'Services', to: '/services' }, { label: 'Areas' }]}
        actions={can('services:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New area</Button>} />
      <DataTable columns={columns} rows={q.data} rowKey={(a) => a.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Service areas" empty={{ title: 'No service areas yet', description: 'Add the first area with its pincodes.', action: can('services:create') ? <Button onClick={() => setEditing('new')}>New area</Button> : undefined }} />
      {editing && <AreaModal area={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function AreaModal({ area, onClose }: { area?: ServiceArea; onClose: () => void }) {
  const form = useForm<AreaValues>({ resolver: zodResolver(areaSchema), defaultValues: { name: area?.name ?? '', city: area?.city ?? 'Bengaluru', pincodes: area?.pincodes ?? [], active: area?.active ?? true } });
  const e = form.formState.errors;
  const save = useAppMutation({ fn: (v: AreaValues) => area ? api.admin.catalogue.updateArea(area.id, v) : api.admin.catalogue.createArea(v), success: (a) => `${a.name} saved`, invalidate: [KEY], onSuccess: onClose });
  const pinErr = e.pincodes?.message ?? (Array.isArray(e.pincodes) ? e.pincodes.find(Boolean)?.message : undefined);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={area ? `Edit ${area.name}` : 'New service area'} locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="area-form" type="submit" loading={save.isPending}>{area ? 'Save' : 'Create'}</Button></>}>
      <form id="area-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <FormRow><TextField label="Area name" required error={e.name?.message} {...form.register('name')} /><TextField label="City" required error={e.city?.message} {...form.register('city')} /></FormRow>
        <Controller control={form.control} name="pincodes" render={({ field }) => (
          <FormField label="Pincodes" htmlFor="pincodes" required hint="6 digits each; press Enter or comma between" error={pinErr}>
            <ChipsInput id="pincodes" value={field.value} onChange={field.onChange} placeholder="560001, 560002" invalid={!!pinErr} validate={(s) => /^\d{6}$/.test(s)} />
          </FormField>
        )} />
        <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
      </form>
    </Modal>
  );
}
