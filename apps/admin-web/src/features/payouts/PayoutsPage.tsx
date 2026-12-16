import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Payout, PayoutStatus } from '@fixit/api-client';
import { Button, ConfirmDialog, DataTable, Drawer, KeyValue, Modal, Skeleton, Stat, StatusBadge, Tabs, ErrorState, PAYOUT_STATUSES, statusMeta, formatDateTime, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, toDateInput } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterSearch, FilterBar, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';
import { ReasonDialog } from '@/components/ReasonDialog';
import { TextField } from '@/components/Fields';
import { LedgerTable } from '@/features/technicians/TechnicianDetailPage';

const KEY = ['admin', 'payouts'] as const;
const paidSchema = z.object({ reference: z.string().min(3, 'Enter the bank/UTR reference'), paidAt: z.string().min(1, 'Pick the payment date') });
type PaidValues = z.infer<typeof paidSchema>;

export default function PayoutsPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set, page } = useListParams(['q', 'status', 'technicianId', 'open'] as const);
  const status = (params.status || undefined) as PayoutStatus | undefined;
  const filters = { q: params.q || undefined, technicianId: params.technicianId || undefined };
  const summary = useQuery({ queryKey: [...KEY, 'summary'], queryFn: () => api.admin.payouts.summary() });
  const q = useQuery({ queryKey: [...KEY, 'list', { ...filters, status, page }], queryFn: () => api.admin.payouts.list({ ...filters, status, page, pageSize: DEFAULT_PAGE_SIZE }), placeholderData: (p) => p });
  const counts = useQueries({ queries: ['', ...PAYOUT_STATUSES].map((s) => ({ queryKey: [...KEY, 'counts', s, filters], queryFn: async () => (await api.admin.payouts.list({ ...filters, status: (s || undefined) as PayoutStatus | undefined, page: 1, pageSize: 1 })).total, staleTime: 60_000 })) });
  const s = summary.data;
  const columns: Column<Payout>[] = [
    { key: 'tech', header: 'Technician', cell: (p) => <PersonCell name={p.technician.name} sub={p.technician.phone} avatarUrl={p.technician.avatarUrl} to={can('technicians:view') ? `/technicians/${p.technician.id}` : undefined} /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (p) => <span className="font-medium">{formatMoney(p.amount)}</span> },
    { key: 'bank', header: 'Bank', hideBelow: 'md', cell: (p) => <span className="font-mono text-xs">{p.bankMasked}</span> },
    { key: 'requested', header: 'Requested', cell: (p) => <span className="whitespace-nowrap">{formatDateTime(p.requestedAt)}</span> },
    { key: 'processed', header: 'Processed', hideBelow: 'lg', cell: (p) => p.processedAt ? formatDateTime(p.processedAt) : '—' },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} size="sm" /> },
    { key: 'ref', header: 'Reference', hideBelow: 'lg', cell: (p) => p.reference ?? (p.reason ? <span className="text-danger-text">{p.reason}</span> : '—') },
  ];
  return (
    <>
      <PageHeader title="Payouts" description="Technician withdrawal requests and the money owed to them." crumbs={[{ label: 'Payments', to: '/payments' }, { label: 'Payouts' }]} />
      {summary.isError ? <ErrorState compact onRetry={() => void summary.refetch()} /> : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Pending requests" value={formatMoney(s?.pendingAmount ?? 0)} hint={`${s?.pendingCount ?? 0} requests`} loading={summary.isPending} onClick={() => set({ status: 'PENDING' })} />
          <Stat label="Paid this month" value={formatMoney(s?.paidThisMonth ?? 0)} loading={summary.isPending} />
          <Stat label="Total technician earnings" value={formatMoney(s?.totalEarnings ?? 0)} loading={summary.isPending} />
          <Stat label="Total deductions" value={formatMoney(s?.totalDeductions ?? 0)} hint="Commission and adjustments" loading={summary.isPending} />
        </div>
      )}
      <Tabs aria-label="Payout status" value={params.status} onValueChange={(v) => set({ status: v })} className="mb-4" items={['', ...PAYOUT_STATUSES].map((st, i) => ({ value: st, label: st ? statusMeta[st]?.label ?? st : 'All', count: counts[i]?.data }))} />
      <FilterBar hasFilters={!!(params.q || params.technicianId)} onClear={() => set({ q: undefined, technicianId: undefined })}><FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search technician" /></FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(p) => p.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={(p) => set({ open: p.id, page })} caption="Payout requests" empty={{ title: status ? `No ${statusMeta[status]?.label.toLowerCase() ?? ''} payouts` : 'No payout requests yet', description: 'Technicians request withdrawals from their app.' }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      <PayoutDrawer id={params.open || null} onClose={() => set({ open: undefined, page })} onLedger={(tid) => nav(`/payouts/ledger/${tid}`)} />
    </>
  );
}

export function PayoutDrawer({ id, onClose, onLedger }: { id: string | null; onClose: () => void; onLedger?: (technicianId: string) => void }) {
  const { can } = useAuth();
  const q = useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => api.admin.payouts.get(id!), enabled: !!id });
  const [dialog, setDialog] = React.useState<'approve' | 'reject' | 'paid' | null>(null);
  const inv = [KEY, ['admin', 'technicians'], ['admin', 'dashboard']];
  const approve = useAppMutation({ fn: () => api.admin.payouts.approve(id!), success: 'Payout approved', invalidate: inv, onSuccess: () => setDialog(null) });
  const reject = useAppMutation({ fn: (reason: string) => api.admin.payouts.reject(id!, reason), success: 'Payout rejected', invalidate: inv, onSuccess: () => setDialog(null) });
  const paid = useAppMutation({ fn: (v: PaidValues) => api.admin.payouts.markPaid(id!, v.reference, new Date(v.paidAt).toISOString()), success: 'Payout marked as paid', invalidate: inv, onSuccess: () => setDialog(null) });
  const form = useForm<PaidValues>({ resolver: zodResolver(paidSchema), defaultValues: { reference: '', paidAt: toDateInput() } });
  const p = q.data;
  const canApprove = can('payouts:approve');
  return (
    <>
      <Drawer open={!!id} onOpenChange={(o) => !o && onClose()} title={p ? `Payout · ${p.technician.name}` : 'Payout'} description={p ? `Requested ${formatDateTime(p.requestedAt)}` : undefined} width="max-w-2xl"
        footer={p && <>
          {onLedger && can('payouts:view') && <Button variant="ghost" onClick={() => onLedger(p.technician.id)}>Full ledger</Button>}
          {canApprove && p.status === 'PENDING' && <><Button variant="danger" onClick={() => setDialog('reject')}>Reject</Button><Button onClick={() => setDialog('approve')} data-testid="approve-payout">Approve</Button></>}
          {canApprove && (p.status === 'APPROVED' || p.status === 'PROCESSING') && <Button onClick={() => setDialog('paid')}>Mark as paid</Button>}
        </>}>
        {q.isPending ? <div className="flex flex-col gap-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-48 w-full" /></div> : q.isError || !p ? <ErrorState compact onRetry={() => void q.refetch()} /> : (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between"><span className="font-display text-2xl font-bold tabular-nums">{formatMoney(p.amount)}</span><StatusBadge status={p.status} /></div>
            <KeyValue columns={2} items={[{ label: 'Bank account', value: <span className="font-mono text-xs">{p.bankMasked}</span> }, { label: 'Phone', value: p.technician.phone }, { label: 'Processed', value: p.processedAt ? formatDateTime(p.processedAt) : '—' }, { label: 'Reference', value: p.reference ?? '—' }, ...(p.reason ? [{ label: 'Reason', value: p.reason }] : [])]} />
            <div><h4 className="mb-2 text-sm font-semibold">Ledger (recent)</h4><LedgerTable rows={p.ledger} loading={false} error={false} onRetry={() => void q.refetch()} /></div>
          </div>
        )}
      </Drawer>
      <ConfirmDialog open={dialog === 'approve'} onOpenChange={(o) => !o && setDialog(null)} title={`Approve payout of ${p ? formatMoney(p.amount) : ''}?`} description="The amount is reserved from the technician's balance and queued for bank transfer." confirmLabel="Approve payout" loading={approve.isPending} onConfirm={() => approve.mutate()} />
      <ReasonDialog open={dialog === 'reject'} onOpenChange={(o) => !o && setDialog(null)} title="Reject payout request?" description="The technician sees this reason in their app." confirmLabel="Reject" loading={reject.isPending} onConfirm={(r) => reject.mutate(r)} />
      <Modal open={dialog === 'paid'} onOpenChange={(o) => !o && setDialog(null)} title="Mark as paid" description="Record the bank transfer so the ledger balances." size="sm" locked={paid.isPending}
        footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button form="paid-form" type="submit" loading={paid.isPending}>Mark paid</Button></>}>
        <form id="paid-form" noValidate onSubmit={form.handleSubmit((v) => paid.mutate(v))} className="flex flex-col gap-4">
          <TextField label="Bank / UTR reference" required error={form.formState.errors.reference?.message} {...form.register('reference')} />
          <TextField label="Paid on" required type="date" max={toDateInput()} error={form.formState.errors.paidAt?.message} {...form.register('paidAt')} />
        </form>
      </Modal>
    </>
  );
}
