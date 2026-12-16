import * as React from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Complaint } from '@fixit/api-client';
import { Button, DataTable, Drawer, KeyValue, Tabs, formatDateTime, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, TablePagination } from '@/components/Filters';
import { SelectField, TextareaField } from '@/components/Fields';
import { PersonCell, Mono } from '@/components/Entity';
import { SupportStatusBadge } from './SupportStatusBadge';
import { COMPLAINT_STATUSES, complaintSchema, type ComplaintValues } from './schemas';

const KEY = ['admin', 'complaints'] as const;

export default function ComplaintsPage() {
  const { can } = useAuth();
  const { params, set, page } = useListParams(['q', 'status'] as const);
  const status = (params.status || undefined) as Complaint['status'] | undefined;
  const q = useQuery({ queryKey: [...KEY, 'list', { q: params.q, status, page }], queryFn: () => api.admin.reviews.complaints({ q: params.q || undefined, status, page, pageSize: DEFAULT_PAGE_SIZE, sort: 'createdAt:desc' }), placeholderData: (p) => p });
  const [open, setOpen] = React.useState<Complaint | null>(null);
  const columns: Column<Complaint>[] = [
    { key: 'booking', header: 'Booking', cell: (c) => can('bookings:view') ? <Link to={`/bookings/${c.bookingId}`} onClick={(e) => e.stopPropagation()} className="text-link hover:underline"><Mono className="text-link">{c.bookingId}</Mono></Link> : <Mono>{c.bookingId}</Mono> },
    { key: 'customer', header: 'Customer', cell: (c) => <PersonCell name={c.customer.name} to={can('customers:view') ? `/customers/${c.customer.id}` : undefined} /> },
    { key: 'technician', header: 'Technician', hideBelow: 'md', cell: (c) => c.technician ? <PersonCell name={c.technician.name} to={can('technicians:view') ? `/technicians/${c.technician.id}` : undefined} /> : <span className="text-muted">Not assigned</span> },
    { key: 'reason', header: 'Reason', cell: (c) => <span className="block max-w-[260px] truncate">{c.reason}</span> },
    { key: 'createdAt', header: 'Raised', hideBelow: 'lg', cell: (c) => <span className="whitespace-nowrap">{formatDateTime(c.createdAt)}</span> },
    { key: 'status', header: 'Status', cell: (c) => <SupportStatusBadge status={c.status} /> },
  ];
  const hasFilters = !!params.q || !!params.status;
  return (
    <>
      <PageHeader title="Complaints" description="Issues customers raised about a booking. Investigate, then resolve or dismiss with a note." crumbs={[{ label: 'Complaints' }]} />
      <Tabs aria-label="Complaint status" value={params.status} onValueChange={(v) => set({ status: v })} className="mb-4" items={[{ value: '', label: 'All' }, ...COMPLAINT_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))]} />
      <FilterBar hasFilters={!!params.q} onClear={() => set({ q: undefined })}><FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search reason, customer, technician" /></FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(c) => c.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={setOpen} caption="Complaints"
        empty={{ title: hasFilters ? 'No complaints match' : 'No complaints yet', description: hasFilters ? 'Try another status or search term.' : 'Complaints raised by customers will queue up here.' }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      {open && <ComplaintDrawer complaint={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ComplaintDrawer({ complaint, onClose }: { complaint: Complaint; onClose: () => void }) {
  const { can } = useAuth();
  const edit = can('reviews:edit');
  const form = useForm<ComplaintValues>({ resolver: zodResolver(complaintSchema), defaultValues: { status: complaint.status, resolution: complaint.resolution ?? '' }, mode: 'onBlur' });
  const status = form.watch('status');
  const closing = status === 'RESOLVED' || status === 'DISMISSED';
  const save = useAppMutation({ fn: (v: ComplaintValues) => api.admin.reviews.updateComplaint(complaint.id, v.status, v.resolution || undefined), success: (c) => `Complaint marked ${titleCase(c.status).toLowerCase()}`, invalidate: [KEY], onSuccess: onClose });
  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} title={complaint.reason} description={`Raised ${formatDateTime(complaint.createdAt)}`} locked={save.isPending}
      footer={edit ? <><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="complaint-form" type="submit" loading={save.isPending}>Update complaint</Button></> : <Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="flex flex-col gap-5">
        <KeyValue columns={2} items={[
          { label: 'Status', value: <SupportStatusBadge status={complaint.status} /> },
          { label: 'Booking', value: can('bookings:view') ? <Link to={`/bookings/${complaint.bookingId}`} className="text-link hover:underline">Open booking</Link> : <Mono>{complaint.bookingId}</Mono> },
          { label: 'Customer', value: complaint.customer.name },
          { label: 'Technician', value: complaint.technician?.name ?? 'Not assigned' },
        ]} />
        <div>
          <h4 className="mb-1 text-sm font-semibold">What the customer said</h4>
          <p className="whitespace-pre-wrap rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-sm">{complaint.description}</p>
        </div>
        {edit ? (
          <form id="complaint-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
            <SelectField label="Status" required options={COMPLAINT_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))} error={form.formState.errors.status?.message} {...form.register('status')} />
            <TextareaField label={closing ? 'Resolution note' : 'Resolution note (optional)'} required={closing} rows={4} maxLength={500} hint={closing ? 'Required to resolve or dismiss. At least 10 characters.' : 'Add progress notes for your team.'} error={form.formState.errors.resolution?.message} {...form.register('resolution')} />
          </form>
        ) : complaint.resolution ? (
          <div>
            <h4 className="mb-1 text-sm font-semibold">Resolution</h4>
            <p className="whitespace-pre-wrap text-sm">{complaint.resolution}</p>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
