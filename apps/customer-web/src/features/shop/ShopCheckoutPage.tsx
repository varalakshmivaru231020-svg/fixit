import * as React from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MapPin, Plus } from 'lucide-react';
import type { Address, PaymentMethod } from '@fixit/api-client';
import { Button, Card, Checkbox, Divider, EmptyState, ErrorState, InlineAlert, Modal, RadioGroup, Skeleton, Stepper, cn, formatMoney, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { Page } from '@/components/Container';
import { AddressFormFields } from '@/components/AddressFormFields';
import { MockGatewaySheet, type GatewayPayment } from '@/components/MockGatewaySheet';
import { PAYMENT_METHOD_LABELS } from '@/features/cart/schemas';
import { shopCartKey, useShopCart } from './useShopCart';

const STEPS = ['Address', 'Payment', 'Review'];
const METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET'];

export default function ShopCheckoutPage() {
  useDocumentTitle('Shop checkout');
  const cart = useShopCart();
  const navigate = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const [step, setStep] = React.useState(0);
  const [addressId, setAddressId] = React.useState<string | null>(null);
  const [method, setMethod] = React.useState<PaymentMethod>('UPI');
  const [terms, setTerms] = React.useState(false);
  const [termsError, setTermsError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Address | null | 'new'>(null);
  const [gateway, setGateway] = React.useState<{ payment: GatewayPayment; orderId: string } | null>(null);
  const [payError, setPayError] = React.useState<string | null>(null);
  const addresses = useQuery({ queryKey: ['customer', 'addresses'], queryFn: () => api.customer.addresses() });
  React.useEffect(() => { if (!addressId && addresses.data?.length) setAddressId((addresses.data.find((a) => a.isDefault) ?? addresses.data[0])!.id); }, [addresses.data, addressId]);
  const place = useMutation({
    mutationFn: () => api.shop.checkout({ addressId: addressId!, paymentMethod: method, couponCode: cart.cart?.couponCode ?? null }),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: shopCartKey }); void qc.invalidateQueries({ queryKey: ['shop', 'orders'] }); if (r.payment) setGateway({ payment: r.payment, orderId: r.order.id }); else { toast.success('Order placed', r.order.reference); navigate(`/orders/${r.order.id}`, { replace: true }); } },
    onError: (e) => toast.error('Could not place order', errorMessage(e)),
  });
  const saveAddress = async (data: Omit<Address, 'id'>) => { const s = editing === 'new' || !editing ? await api.customer.createAddress(data) : await api.customer.updateAddress(editing.id, data); await qc.invalidateQueries({ queryKey: ['customer', 'addresses'] }); setAddressId(s.id); setEditing(null); toast.success('Address saved'); };
  const canNext = step === 0 ? !!addressId : true;
  if (cart.isLoading) return <Page title="Checkout"><Skeleton className="h-96" /></Page>;
  if (cart.items.length === 0 && !place.isSuccess) return <Page title="Checkout"><EmptyState title="Your shop cart is empty" description="Add a product first." action={<Button onClick={() => navigate('/shop')}>Browse the shop</Button>} /></Page>;
  const selected = addresses.data?.find((a) => a.id === addressId);
  return (
    <Page title="Shop checkout">
      <div className="mb-6"><Stepper steps={STEPS} current={step} /></div>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="flex flex-col gap-5">
          {step === 0 && (<>
            <div className="flex items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Deliver to</h2><Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditing('new')}>Add address</Button></div>
            {addresses.isPending ? <Skeleton className="h-28" /> : addresses.isError ? <ErrorState compact onRetry={() => void addresses.refetch()} />
              : !addresses.data.length ? <EmptyState compact icon={<MapPin className="h-7 w-7" aria-hidden />} title="No saved addresses" action={<Button onClick={() => setEditing('new')}>Add address</Button>} />
              : <div role="radiogroup" aria-label="Saved addresses" className="grid gap-3 sm:grid-cols-2">{addresses.data.map((a) => { const sel = a.id === addressId; return (
                <button key={a.id} type="button" role="radio" aria-checked={sel} onClick={() => setAddressId(a.id)} className={cn('rounded-[var(--radius-lg)] border p-4 text-left outline-none focus-visible:shadow-[var(--shadow-focus)]', sel ? 'border-secondary bg-secondary-soft' : 'border-border')}>
                  <span className="flex items-center gap-2 text-sm font-semibold">{sel && <Check className="h-4 w-4 text-secondary" aria-hidden />}{a.label}</span>
                  <span className="mt-1 block text-sm">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</span><span className="block text-sm text-muted">{a.area}, {a.city} {a.pincode}</span>
                </button>); })}</div>}
          </>)}
          {step === 1 && (<><h2 className="font-display text-lg font-semibold">Payment method</h2><RadioGroup name="shop-method" variant="cards" value={method} onValueChange={(v) => setMethod(v as PaymentMethod)} options={METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m]!.label, description: PAYMENT_METHOD_LABELS[m]!.description }))} /></>)}
          {step === 2 && (<>
            <h2 className="font-display text-lg font-semibold">Review order</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted">Deliver to</dt><dd className="font-medium">{selected ? `${selected.line1}, ${selected.area}, ${selected.city} ${selected.pincode}` : '—'}</dd><Button variant="link" size="sm" onClick={() => setStep(0)}>Change</Button></div>
              <div><dt className="text-muted">Payment</dt><dd className="font-medium">{PAYMENT_METHOD_LABELS[method]?.label}</dd><Button variant="link" size="sm" onClick={() => setStep(1)}>Change</Button></div>
            </dl>
            <div><Checkbox id="shop-terms" checked={terms} onCheckedChange={(v) => { setTerms(v === true); setTermsError(null); }} label={<>I agree to the <a href="/terms" target="_blank" rel="noreferrer" className="text-link underline">terms</a> and return policy</>} />{termsError && <p role="alert" className="mt-1.5 text-sm text-danger-text">{termsError}</p>}</div>
            {payError && <InlineAlert tone="danger" title="Payment not completed">{payError} You can retry from the order page.</InlineAlert>}
          </>)}
          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
            <Button variant="outline" disabled={step === 0 || place.isPending} onClick={() => setStep((s) => s - 1)}>Back</Button>
            {step < 2 ? <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>Continue</Button>
              : <Button variant="accent" size="lg" loading={place.isPending} disabled={!!payError} onClick={() => { if (!terms) { setTermsError('Please accept the terms to continue'); return; } place.mutate(); }}>Place order{cart.cart ? ` · ${formatMoney(cart.cart.total)}` : ''}</Button>}
          </div>
        </Card>
        <aside className="lg:sticky lg:top-24 lg:self-start"><Card className="flex flex-col gap-2">
          <h2 className="font-display text-base font-semibold">Items</h2>
          <ul className="flex flex-col gap-1 text-sm">{cart.items.map((i) => <li key={i.productId} className="flex justify-between gap-2"><span className="truncate">{i.name} × {i.quantity}</span><span>{formatMoney(i.unitPrice * i.quantity)}</span></li>)}</ul>
          {cart.cart && (<><Divider className="my-1" /><dl className="text-sm"><div className="flex justify-between py-0.5"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(cart.cart.subtotal)}</dd></div><div className="flex justify-between py-0.5"><dt className="text-muted">Delivery</dt><dd>{cart.cart.delivery === 0 ? 'Free' : formatMoney(cart.cart.delivery)}</dd></div>{cart.cart.discount > 0 && <div className="flex justify-between py-0.5"><dt className="text-muted">Discount</dt><dd className="text-success-text">- {formatMoney(cart.cart.discount)}</dd></div>}<div className="flex justify-between py-1 text-base font-semibold"><dt>Total</dt><dd>{formatMoney(cart.cart.total)}</dd></div></dl></>)}
        </Card></aside>
      </div>
      <Modal open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }} title={editing === 'new' ? 'Add address' : 'Edit address'} size="lg"><AddressFormFields initial={editing === 'new' ? null : editing} onSubmit={saveAddress} onCancel={() => setEditing(null)} /></Modal>
      <MockGatewaySheet open={!!gateway} onOpenChange={() => undefined} payment={gateway?.payment ?? null} orderId={gateway?.orderId} onPaid={() => { toast.success('Payment received'); if (gateway) navigate(`/orders/${gateway.orderId}`, { replace: true }); }} onFailed={(m) => { setPayError(m); if (gateway) navigate(`/orders/${gateway.orderId}`, { replace: true }); setGateway(null); }} />
    </Page>
  );
}
