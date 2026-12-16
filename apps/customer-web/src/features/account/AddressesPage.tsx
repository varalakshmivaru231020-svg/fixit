import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import type { Address } from '@fixit/api-client';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, IconButton, Modal, SkeletonCard, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { AddressFormFields } from '@/components/AddressFormFields';

const key = ['customer', 'addresses'];
export default function AddressesPage() {
  useDocumentTitle('Addresses');
  const q = useQuery({ queryKey: key, queryFn: () => api.customer.addresses() });
  const qc = useQueryClient(); const toast = useToast();
  const [editing, setEditing] = React.useState<Address | null | 'new'>(null);
  const [deleting, setDeleting] = React.useState<Address | null>(null);
  const invalidate = () => qc.invalidateQueries({ queryKey: key });
  const del = useMutation({ mutationFn: (id: string) => api.customer.deleteAddress(id), onSuccess: () => { void invalidate(); toast.success('Address deleted'); setDeleting(null); }, onError: (e) => toast.error('Could not delete', errorMessage(e)) });
  const setDefault = useMutation({ mutationFn: (id: string) => api.customer.updateAddress(id, { isDefault: true }), onSuccess: () => { void invalidate(); toast.success('Default address updated'); }, onError: (e) => toast.error('Could not update', errorMessage(e)) });
  const save = async (data: Omit<Address, 'id'>) => { if (editing === 'new' || !editing) await api.customer.createAddress(data); else await api.customer.updateAddress(editing.id, data); await invalidate(); setEditing(null); toast.success('Address saved'); };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">Saved addresses</h2><Button leftIcon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditing('new')}>Add address</Button></div>
      {q.isPending ? <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <SkeletonCard key={i} />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : q.data.length === 0 ? <EmptyState icon={<MapPin className="h-7 w-7" aria-hidden />} title="No addresses saved" description="Add your home or office so checkout is one tap." action={<Button onClick={() => setEditing('new')}>Add address</Button>} />
        : <ul className="grid gap-4 md:grid-cols-2">{q.data.map((a) => (
          <li key={a.id}><Card className="flex h-full flex-col gap-3">
            <div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2"><span className="font-semibold">{a.label}</span>{a.isDefault && <Badge tone="info">Default</Badge>}</div><div className="flex"><IconButton label={`Edit ${a.label} address`} size="sm" onClick={() => setEditing(a)}><Pencil className="h-4 w-4" /></IconButton><IconButton label={`Delete ${a.label} address`} size="sm" onClick={() => setDeleting(a)}><Trash2 className="h-4 w-4" /></IconButton></div></div>
            <p className="text-sm">{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.area}, {a.city} {a.pincode}</p>
            <p className="text-xs text-muted">{a.contactName} · {a.contactPhone}{a.lat != null && a.lng != null ? ' · pinned' : ''}</p>
            {!a.isDefault && <Button variant="link" size="sm" className="self-start" leftIcon={<Star className="h-3.5 w-3.5" aria-hidden />} loading={setDefault.isPending && setDefault.variables === a.id} onClick={() => setDefault.mutate(a.id)}>Make default</Button>}
          </Card></li>))}</ul>}
      <Modal open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }} title={editing === 'new' ? 'Add address' : 'Edit address'} size="lg"><AddressFormFields initial={editing === 'new' ? null : editing} onSubmit={save} onCancel={() => setEditing(null)} /></Modal>
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title="Delete this address?" description={deleting ? `${deleting.line1}, ${deleting.area} will be removed from your account.` : undefined} confirmLabel="Delete" destructive loading={del.isPending} onConfirm={() => { if (deleting) del.mutate(deleting.id); }} />
    </div>
  );
}
