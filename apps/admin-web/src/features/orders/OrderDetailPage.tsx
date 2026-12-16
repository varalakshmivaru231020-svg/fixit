import * as React from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FileText, MapPin, Truck, XCircle } from 'lucide-react';
import type { Order, OrderStatus } from '@fixit/api-client';
import { Button, Card, CardHeader, KeyValue, Modal, StatusBadge, Switch, Timeline, InlineAlert, SkeletonCard, formatDateTime, formatMoney, statusMeta, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { errorMessage, mapsLink, openUrl, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { TextField, TextareaField, SelectField } from '@/components/Fields';

/** UI hint for the fulfilment flow; the server remains the authority and rejects invalid moves. */
const NEXT: Record<OrderStatus, OrderStatus[]> = { PLACED: ['CONFIRMED'], CONFIRMED: ['PACKED'], PACKED: ['SHIPPED'], SHIPPED: ['OUT_FOR_DELIVERY'], OUT_FOR_DELIVERY: ['DELIVERED'], DELIVERED: ['RETURNED'], RETURNED: ['REFUNDED'], CANCELLED: [], REFUNDED: [] };
const statusSchema = z.object({ status: z.string().min(1, 'Pick the next status'), note: z.string().max(300).optional(), trackingRef: z.string().optional() })
  .refine((v) => v.status !== 'SHIPPED' || (v.trackingRef && v.trackingRef.trim().length >= 3), { path: ['trackingRef'], message: 'Tracking reference is required when shipping' });
type StatusValues = z.infer<typeof statusSchema>;
const cancelSchema = z.object({ reason: z.string().min(5, 'Give a reason of at least 5 characters'), refund: z.boolean() });
type CancelValues = z.infer<typeof cancelSchema>;
const KEY = ['admin', 'shop', 'orders'] as const;

export default function OrderDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => api.admin.shop.order(id) });
  return <QueryState query={q} skeleton={<div className="grid gap-4 lg:grid-cols-3"><SkeletonCard className="lg:col-span-2" /><SkeletonCard /></div>}>{(o) => <Detail o={o} />}</QueryState>;
}

function Detail({ o }: { o: Order }) {
  const { can } = useAuth();
  const toast = useToast();
  const [dialog, setDialog] = React.useState<'status' | 'cancel' | null>(null);
  const [busy, setBusy] = React.useState(false);
  const next = NEXT[o.status];
  const closed = ['CANCELLED', 'REFUNDED', 'DELIVERED'].includes(o.status);
  const edit = can('orders:edit');
  const inv = [KEY, ['admin', 'dashboard'], ['admin', 'shop', 'products']];
  const status = useAppMutation({ fn: (v: StatusValues) => api.admin.shop.updateOrderStatus(o.id, v.status as OrderStatus, v.note || undefined, v.trackingRef || undefined), success: (x) => `Order ${statusMeta[x.status]?.label.toLowerCase() ?? x.status}`, invalidate: inv, onSuccess: () => setDialog(null) });
  const cancel = useAppMutation({ fn: (v: CancelValues) => api.admin.shop.cancelOrder(o.id, v.reason, v.refund), success: 'Order cancelled', invalidate: inv, onSuccess: () => setDialog(null) });
  const sForm = useForm<StatusValues>({ resolver: zodResolver(statusSchema), defaultValues: { status: next[0] ?? '', note: '', trackingRef: o.trackingRef ?? '' } });
  const cForm = useForm<CancelValues>({ resolver: zodResolver(cancelSchema), defaultValues: { reason: '', refund: o.paymentStatus === 'PAID' } });
  const chosen = sForm.watch('status');
  const invoice = async () => { setBusy(true); try { const { url } = await api.admin.shop.orderInvoice(o.id); openUrl(url); } catch (e) { toast.error('Could not open invoice', errorMessage(e)); } finally { setBusy(false); } };
  return (
    <>
      <PageHeader crumbs={[{ label: 'Orders', to: '/orders' }, { label: o.reference }]} title={<span className="flex flex-wrap items-center gap-3">{o.reference}<StatusBadge status={o.status} /><StatusBadge status={o.paymentStatus} size="sm" /></span>} description={`Placed ${formatDateTime(o.createdAt)} · ${titleCase(o.paymentMethod)}`}
        actions={<>
          <Button variant="outline" leftIcon={<FileText className="h-4 w-4" />} loading={busy} onClick={() => void invoice()}>Invoice</Button>
          {edit && !closed && <Button variant="outline" leftIcon={<XCircle className="h-4 w-4" />} onClick={() => setDialog('cancel')}>Cancel order</Button>}
          {edit && next.length > 0 && <Button leftIcon={<Truck className="h-4 w-4" />} onClick={() => setDialog('status')}>Mark {statusMeta[next[0]!]?.label.toLowerCase()}</Button>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card><CardHeader title="Items" description={`${o.items.length} line${o.items.length === 1 ? '' : 's'}`} />
            <ul className="divide-y divide-border">{o.items.map((it) => <li key={it.productId} className="flex items-center gap-3 py-3 text-sm"><div className="h-12 w-12 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-surface-sunken">{it.imageUrl && <img src={it.imageUrl} alt="" className="h-full w-full object-cover" />}</div><div className="min-w-0 flex-1"><p className="font-medium">{it.name}</p><p className="text-muted">{formatMoney(it.unitPrice)} × {it.quantity}</p></div><span className="tabular-nums">{formatMoney(it.unitPrice * it.quantity)}</span></li>)}</ul>
            <dl className="mt-3 border-t border-border pt-3 text-sm">
              <div className="flex justify-between py-1"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{formatMoney(o.subtotal)}</dd></div>
              <div className="flex justify-between py-1"><dt className="text-muted">Delivery</dt><dd className="tabular-nums">{o.delivery ? formatMoney(o.delivery) : 'Free'}</dd></div>
              {o.discount > 0 && <div className="flex justify-between py-1 text-success-text"><dt>Discount</dt><dd className="tabular-nums">−{formatMoney(o.discount)}</dd></div>}
              <div className="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(o.total)}</dd></div>
            </dl>
          </Card>
          <Card><CardHeader title="Timeline" />
            <Timeline events={o.timeline.slice().reverse().map((t) => ({ title: statusMeta[t.status]?.label ?? t.status, at: formatDateTime(t.at), note: t.note, tone: t.status === 'CANCELLED' ? 'danger' : t.status === 'DELIVERED' ? 'success' : 'info' }))} />
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card><CardHeader title="Customer" /><p className="font-medium">{can('customers:view') ? <Link to={`/customers/${o.customer.id}`} className="hover:underline">{o.customer.name}</Link> : o.customer.name}</p><a href={`tel:${o.customer.phone}`} className="text-sm text-link hover:underline">{o.customer.phone}</a></Card>
          <Card><CardHeader title="Delivery address" action={<a href={mapsLink(o.address)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-md)] px-2 text-sm text-link hover:bg-surface-sunken"><MapPin className="h-4 w-4" />Map</a>} />
            <address className="text-sm not-italic"><p className="font-medium">{o.address.contactName} · {o.address.contactPhone}</p><p>{o.address.line1}{o.address.line2 && `, ${o.address.line2}`}</p><p>{o.address.area}, {o.address.city} {o.address.pincode}</p></address>
          </Card>
          <Card><CardHeader title="Fulfilment" /><KeyValue columns={1} items={[{ label: 'Tracking reference', value: o.trackingRef ? <span className="font-mono">{o.trackingRef}</span> : '—' }, { label: 'Next step', value: next.length ? next.map((n) => statusMeta[n]?.label ?? n).join(' / ') : 'None (closed)' }]} /></Card>
        </div>
      </div>

      <Modal open={dialog === 'status'} onOpenChange={(x) => !x && setDialog(null)} title="Update order status" size="sm" locked={status.isPending}
        footer={<><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button form="order-status-form" type="submit" loading={status.isPending}>Update</Button></>}>
        <form id="order-status-form" noValidate onSubmit={sForm.handleSubmit((v) => status.mutate(v))} className="flex flex-col gap-4">
          <SelectField label="New status" required options={next.map((n) => ({ value: n, label: statusMeta[n]?.label ?? n }))} error={sForm.formState.errors.status?.message} {...sForm.register('status')} />
          {(chosen === 'SHIPPED' || chosen === 'OUT_FOR_DELIVERY') && <TextField label="Tracking reference" required={chosen === 'SHIPPED'} placeholder="Courier AWB / tracking id" error={sForm.formState.errors.trackingRef?.message} {...sForm.register('trackingRef')} />}
          <TextareaField label="Note (optional)" rows={2} {...sForm.register('note')} />
          <InlineAlert tone="info">Only the next valid step is offered. The server rejects out-of-order transitions.</InlineAlert>
        </form>
      </Modal>
      <Modal open={dialog === 'cancel'} onOpenChange={(x) => !x && setDialog(null)} title={`Cancel ${o.reference}?`} description="Stock is returned to inventory." size="sm" locked={cancel.isPending}
        footer={<><Button variant="outline" onClick={() => setDialog(null)}>Keep order</Button><Button variant="danger" form="order-cancel-form" type="submit" loading={cancel.isPending}>Cancel order</Button></>}>
        <form id="order-cancel-form" noValidate onSubmit={cForm.handleSubmit((v) => cancel.mutate(v))} className="flex flex-col gap-4">
          <TextareaField label="Reason" required rows={3} error={cForm.formState.errors.reason?.message} {...cForm.register('reason')} />
          <Controller control={cForm.control} name="refund" render={({ field }) => <Switch label={`Refund ${formatMoney(o.total)}`} checked={field.value} onCheckedChange={field.onChange} disabled={o.paymentStatus !== 'PAID'} />} />
        </form>
      </Modal>
    </>
  );
}
