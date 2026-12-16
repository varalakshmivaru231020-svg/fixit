import * as React from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, XCircle } from 'lucide-react';
import type { Order } from '@fixit/api-client';
import { Badge, Button, Card, CardHeader, ConfirmDialog, Divider, ErrorState, FormField, InlineAlert, KeyValue, Skeleton, StatusBadge, Textarea, Timeline, formatDateTime, formatMoney, statusMeta, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { Page } from '@/components/Container';
import { Img } from '@/components/Img';

const CANCELLABLE: Order['status'][] = ['PLACED', 'CONFIRMED', 'PACKED'];

export default function OrderDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['shop', 'orders', id], queryFn: () => api.shop.order(id) });
  useDocumentTitle(q.data ? `Order ${q.data.reference}` : 'Order');
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [cancelError, setCancelError] = React.useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const cancel = useMutation({ mutationFn: () => api.shop.cancelOrder(id, reason.trim()), onSuccess: (o) => { qc.setQueryData(['shop', 'orders', id], o); void qc.invalidateQueries({ queryKey: ['shop', 'orders'] }); toast.success('Order cancelled'); setCancelOpen(false); }, onError: (e) => setCancelError(errorMessage(e)) });
  if (q.isPending) return <Page><Skeleton className="h-96" /></Page>;
  if (q.isError) return <Page><ErrorState onRetry={() => void q.refetch()} /></Page>;
  const o = q.data;
  return (
    <Page title={<span className="flex flex-wrap items-center gap-3">Order <span className="font-mono text-xl text-muted">{o.reference}</span><StatusBadge status={o.status} /></span>} description={`Placed ${formatDateTime(o.createdAt)}`}
      action={<>{CANCELLABLE.includes(o.status) && <Button variant="outline" className="text-danger-text" leftIcon={<XCircle className="h-4 w-4" aria-hidden />} onClick={() => setCancelOpen(true)}>Cancel order</Button>}{o.invoiceUrl && <a href={o.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-[var(--radius-md)] border border-border-strong px-4 text-sm font-medium hover:bg-surface-sunken"><Download className="h-4 w-4" aria-hidden />Invoice</a>}</>}>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          {o.trackingRef && <InlineAlert tone="info" title="Tracking reference">{o.trackingRef}</InlineAlert>}
          <Card><CardHeader title="Items" /><ul className="flex flex-col divide-y divide-border">{o.items.map((i) => <li key={i.productId} className="flex items-center gap-3 py-3"><Img src={i.imageUrl} alt={i.name} ratio="1/1" className="h-14 w-14 shrink-0 rounded-[var(--radius-md)]" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{i.name}</p><p className="text-xs text-muted">Qty {i.quantity} × {formatMoney(i.unitPrice)}</p></div><span className="text-sm font-semibold">{formatMoney(i.unitPrice * i.quantity)}</span></li>)}</ul></Card>
          <Card><CardHeader title="Delivery address" /><KeyValue items={[{ label: o.address.label, value: `${o.address.line1}${o.address.line2 ? `, ${o.address.line2}` : ''}, ${o.address.area}, ${o.address.city} ${o.address.pincode}` }, { label: 'Contact', value: `${o.address.contactName} · ${o.address.contactPhone}` }]} /></Card>
          <Card><CardHeader title="Timeline" /><Timeline events={[...o.timeline].sort((a, b) => +new Date(b.at) - +new Date(a.at)).map((t) => ({ title: statusMeta[t.status]?.label ?? t.status, at: formatDateTime(t.at), note: t.note, tone: t.status === 'CANCELLED' ? 'danger' : t.status === 'DELIVERED' ? 'success' : 'info' }))} /></Card>
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start"><Card>
          <CardHeader title="Payment" action={<Badge tone={statusMeta[o.paymentStatus]?.tone}>{statusMeta[o.paymentStatus]?.label ?? o.paymentStatus}</Badge>} />
          <dl className="text-sm"><div className="flex justify-between py-1"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(o.subtotal)}</dd></div><div className="flex justify-between py-1"><dt className="text-muted">Delivery</dt><dd>{o.delivery === 0 ? 'Free' : formatMoney(o.delivery)}</dd></div>{o.discount > 0 && <div className="flex justify-between py-1"><dt className="text-muted">Discount</dt><dd className="text-success-text">- {formatMoney(o.discount)}</dd></div>}<Divider className="my-2" /><div className="flex justify-between py-1 text-base font-semibold"><dt>Total</dt><dd>{formatMoney(o.total)}</dd></div></dl>
          <p className="mt-2 text-sm text-muted">Method: {o.paymentMethod.replace(/_/g, ' ').toLowerCase()}</p>
        </Card></aside>
      </div>
      <ConfirmDialog open={cancelOpen} onOpenChange={(v) => { if (!cancel.isPending) { setCancelOpen(v); setCancelError(null); } }} title="Cancel this order?" description="Any payment made will be refunded to the original method." confirmLabel="Cancel order" cancelLabel="Keep order" destructive loading={cancel.isPending} onConfirm={() => { if (reason.trim().length < 3) { setCancelError('Tell us why (at least 3 characters)'); return; } cancel.mutate(); }}>
        <FormField label="Reason" htmlFor="order-cancel-reason" required error={cancelError ?? undefined}><Textarea id="order-cancel-reason" rows={2} value={reason} onChange={(e) => { setReason(e.target.value); setCancelError(null); }} aria-invalid={!!cancelError} /></FormField>
      </ConfirmDialog>
    </Page>
  );
}
