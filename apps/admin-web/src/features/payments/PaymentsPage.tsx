import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Scale } from 'lucide-react';
import type { PaymentMethod, Transaction } from '@fixit/api-client';
import { Badge, Button, DataTable, Drawer, KeyValue, Modal, Skeleton, StatusBadge, ErrorState, EmptyState, InlineAlert, formatDateTime, formatMoney, useToast, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, sortToState, stateToSort, DEFAULT_PAGE_SIZE, openUrl, errorMessage, titleCase, defaultRange } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, DateRange, TablePagination } from '@/components/Filters';
import { PersonCell } from '@/components/Entity';

const KEYS = ['q', 'status', 'method', 'type', 'from', 'to', 'open'] as const;
const METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];

export default function PaymentsPage() {
  const nav = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const { params, set, page, sort } = useListParams(KEYS);
  const filters = { q: params.q || undefined, status: (params.status || undefined) as Transaction['status'] | undefined, method: (params.method || undefined) as PaymentMethod | undefined, type: (params.type || undefined) as Transaction['type'] | undefined, from: params.from || undefined, to: params.to || undefined };
  const q = useQuery({ queryKey: ['admin', 'payments', 'list', { ...filters, page, sort }], queryFn: () => api.admin.payments.list({ ...filters, page, pageSize: DEFAULT_PAGE_SIZE, sort: sort || undefined }), placeholderData: (p) => p });
  const [reconcile, setReconcile] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const doExport = async () => { setExporting(true); try { const { url } = await api.admin.payments.export(filters); openUrl(url); } catch (e) { toast.error('Export failed', errorMessage(e)); } finally { setExporting(false); } };
  const columns: Column<Transaction>[] = [
    { key: 'reference', header: 'Reference', sortable: true, cell: (t) => <><span className="font-medium">{t.reference}</span>{t.gatewayRef && <span className="block font-mono text-xs text-muted">{t.gatewayRef}</span>}</> },
    { key: 'customer', header: 'Customer', cell: (t) => <PersonCell name={t.customer.name} to={can('customers:view') ? `/customers/${t.customer.id}` : undefined} /> },
    { key: 'type', header: 'Type', hideBelow: 'md', cell: (t) => <Badge size="sm" tone={t.type === 'REFUND' ? 'warning' : 'neutral'}>{titleCase(t.type)}</Badge> },
    { key: 'method', header: 'Method', hideBelow: 'lg', cell: (t) => titleCase(t.method) },
    { key: 'for', header: 'For', hideBelow: 'lg', cell: (t) => t.bookingId ? <Button variant="link" size="sm" onClick={(e) => { e.stopPropagation(); nav(`/bookings/${t.bookingId}`); }}>Booking</Button> : t.orderId ? <Button variant="link" size="sm" onClick={(e) => { e.stopPropagation(); nav(`/orders/${t.orderId}`); }}>Order</Button> : '—' },
    { key: 'createdAt', header: 'Date', sortable: true, cell: (t) => <span className="whitespace-nowrap">{formatDateTime(t.createdAt)}</span> },
    { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} size="sm" /> },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, cell: (t) => <span className={t.type === 'REFUND' ? 'text-danger-text' : ''}>{t.type === 'REFUND' ? '−' : ''}{formatMoney(t.amount)}</span> },
  ];
  const hasFilters = KEYS.filter((k) => k !== 'open').some((k) => !!params[k]);
  return (
    <>
      <PageHeader title="Payments" description="Every gateway payment and refund." crumbs={[{ label: 'Payments' }]}
        actions={<>
          {can('payments:edit') && <Button variant="outline" leftIcon={<Scale className="h-4 w-4" />} onClick={() => setReconcile(true)}>Reconcile</Button>}
          {can('payments:export') && <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} loading={exporting} onClick={() => void doExport()}>Export</Button>}
        </>} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.filter((k) => k !== 'open').map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search reference, gateway id, customer" />
        <FilterSelect label="Status" value={params.status} onChange={(v) => set({ status: v })} options={['SUCCESS', 'PENDING', 'FAILED', 'REFUNDED'].map((s) => ({ value: s, label: titleCase(s) }))} />
        <FilterSelect label="Type" value={params.type} onChange={(v) => set({ type: v })} options={[{ value: 'PAYMENT', label: 'Payment' }, { value: 'REFUND', label: 'Refund' }]} />
        <FilterSelect label="Method" value={params.method} onChange={(v) => set({ method: v })} options={METHODS.map((m) => ({ value: m, label: titleCase(m) }))} />
        <DateRange from={params.from} to={params.to} onChange={(r) => set(r)} />
      </FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(t) => t.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} sort={sortToState(sort)} onSortChange={(s) => set({ sort: stateToSort(s) })} onRowClick={(t) => set({ open: t.id, page })} caption="Transactions"
        empty={{ title: hasFilters ? 'No transactions match' : 'No transactions yet', description: hasFilters ? 'Try a wider date range.' : 'Payments appear as customers pay for bookings and orders.' }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      <TransactionDrawer id={params.open || null} onClose={() => set({ open: undefined, page })} />
      {reconcile && <ReconcileModal onClose={() => setReconcile(false)} />}
    </>
  );
}

function TransactionDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['admin', 'payments', 'detail', id], queryFn: () => api.admin.payments.get(id!), enabled: !!id });
  const t = q.data;
  return (
    <Drawer open={!!id} onOpenChange={(o) => !o && onClose()} title={t?.reference ?? 'Transaction'} description={t ? `${titleCase(t.type)} · ${formatDateTime(t.createdAt)}` : undefined}
      footer={t && (t.bookingId || t.orderId) ? <Button onClick={() => nav(t.bookingId ? `/bookings/${t.bookingId}` : `/orders/${t.orderId}`)}>Open {t.bookingId ? 'booking' : 'order'}</Button> : undefined}>
      {q.isPending ? <div className="flex flex-col gap-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div> : q.isError || !t ? <ErrorState compact onRetry={() => void q.refetch()} /> : (
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between"><span className="font-display text-2xl font-bold tabular-nums">{t.type === 'REFUND' ? '−' : ''}{formatMoney(t.amount)}</span><StatusBadge status={t.status} /></div>
          <KeyValue columns={2} items={[{ label: 'Customer', value: t.customer.name }, { label: 'Method', value: titleCase(t.method) }, { label: 'Gateway reference', value: <span className="font-mono text-xs">{t.gatewayRef ?? '—'}</span> }, { label: 'Linked to', value: t.bookingId ? 'Booking' : t.orderId ? 'Order' : '—' }]} />
          <div>
            <h4 className="mb-2 text-sm font-semibold">Webhook events</h4>
            {t.webhookEvents.length === 0 ? <EmptyState compact title="No webhook events received" /> : (
              <ol className="divide-y divide-border rounded-[var(--radius-md)] border border-border text-sm">
                {t.webhookEvents.map((w) => <li key={w.id} className="flex items-center justify-between gap-3 px-3 py-2"><span><span className="font-mono text-xs">{w.event}</span><span className="block text-xs text-muted">{formatDateTime(w.at)}</span></span><Badge size="sm" tone={w.verified ? 'success' : 'danger'}>{w.verified ? 'Signature verified' : 'Unverified'}</Badge></li>)}
              </ol>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function ReconcileModal({ onClose }: { onClose: () => void }) {
  const [range, setRange] = React.useState(defaultRange(7));
  const m = useAppMutation({ fn: (r: { from: string; to: string }) => api.admin.payments.reconcile(r.from, r.to), success: (r) => `${r.matched} transactions matched`, invalidate: [['admin', 'payments']] });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Reconcile with gateway" description="Compares our records with the gateway settlement for the period." locked={m.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button loading={m.isPending} onClick={() => m.mutate(range)}>{m.data ? 'Run again' : 'Run reconciliation'}</Button></>}>
      <div className="flex flex-wrap gap-3"><DateRange from={range.from} to={range.to} onChange={setRange} /></div>
      {m.data && (
        <div className="mt-4 flex flex-col gap-3">
          <InlineAlert tone={m.data.mismatched.length ? 'warning' : 'success'} title={`${m.data.matched} matched, ${m.data.mismatched.length} mismatched`}>{m.data.mismatched.length ? 'Review the mismatches below.' : 'Everything lines up with the gateway.'}</InlineAlert>
          {m.data.mismatched.length > 0 && <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-[var(--radius-md)] border border-border text-sm">{m.data.mismatched.map((x) => <li key={x.transactionId} className="px-3 py-2"><span className="font-mono text-xs">{x.transactionId}</span><span className="block text-muted">{x.reason}</span></li>)}</ul>}
        </div>
      )}
      {m.isError && <InlineAlert tone="danger" className="mt-4">{errorMessage(m.error)}</InlineAlert>}
    </Modal>
  );
}
