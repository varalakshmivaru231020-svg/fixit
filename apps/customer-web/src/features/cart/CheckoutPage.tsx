import * as React from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MapPin, Pencil, Plus } from 'lucide-react';
import type { Address, PaymentMethod, TimeSlot } from '@fixit/api-client';
import { Button, Card, Checkbox, EmptyState, ErrorState, FormField, InlineAlert, Modal, RadioGroup, Skeleton, Stepper, Textarea, cn, formatDateTime, formatMoney, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { Page } from '@/components/Container';
import { AddressFormFields } from '@/components/AddressFormFields';
import { SlotPicker } from '@/components/SlotPicker';
import { PriceBreakdownLines } from '@/components/PriceBreakdownCard';
import { MockGatewaySheet, type GatewayPayment } from '@/components/MockGatewaySheet';
import { useServiceCart, cartKey } from './useServiceCart';
import { PAYMENT_METHOD_LABELS } from './schemas';

const STEPS = ['Address', 'Date & time', 'Payment', 'Review'];
const METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];
/** No customer-facing settings endpoint exists; we assume pay-after-service is enabled until the server rejects it. */
const PAY_AFTER_SERVICE_ENABLED = true;

export default function CheckoutPage() {
  useDocumentTitle('Checkout');
  const cart = useServiceCart();
  const { area } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [step, setStep] = React.useState(0);
  const [addressId, setAddressId] = React.useState<string | null>(null);
  const [slotState, setSlotState] = React.useState<{ date: string; slot: TimeSlot | null }>({ date: '', slot: null });
  const [method, setMethod] = React.useState<PaymentMethod>('UPI');
  const [instructions, setInstructions] = React.useState('');
  const [terms, setTerms] = React.useState(false);
  const [termsError, setTermsError] = React.useState<string | null>(null);
  const [gateway, setGateway] = React.useState<{ payment: GatewayPayment; bookingId: string } | null>(null);
  const [payError, setPayError] = React.useState<string | null>(null);

  const addresses = useQuery({ queryKey: ['customer', 'addresses'], queryFn: () => api.customer.addresses() });
  React.useEffect(() => { if (!addressId && addresses.data?.length) setAddressId((addresses.data.find((a) => a.isDefault) ?? addresses.data[0])!.id); }, [addresses.data, addressId]);
  const serviceIds = cart.items.map((i) => i.serviceId);
  const canNext = step === 0 ? !!addressId : step === 1 ? !!slotState.slot : step === 2 ? !!method : true;

  const quote = useQuery({
    queryKey: ['customer', 'cart', 'quote', addressId, slotState.slot?.id, cart.cart?.couponCode, method],
    queryFn: () => api.cart.quote({ addressId: addressId!, slotId: slotState.slot!.id, couponCode: cart.cart?.couponCode ?? null, paymentMethod: method }),
    enabled: step === 3 && !!addressId && !!slotState.slot,
  });

  const create = useMutation({
    mutationFn: () => api.bookings.create({ addressId: addressId!, slotId: slotState.slot!.id, couponCode: cart.cart?.couponCode ?? null, paymentMethod: method, instructions: instructions.trim() || undefined }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: cartKey }); void qc.invalidateQueries({ queryKey: ['customer', 'bookings'] });
      if (r.payment) setGateway({ payment: r.payment, bookingId: r.booking.id });
      else { toast.success('Booking confirmed', `Reference ${r.booking.reference}`); navigate(`/bookings/${r.booking.id}/confirmed`, { replace: true }); }
    },
    onError: (e) => toast.error('Could not place booking', errorMessage(e)),
  });
  const retry = useMutation({ mutationFn: (bookingId: string) => api.payments.retry(bookingId), onSuccess: (p, bookingId) => { setPayError(null); setGateway({ payment: p, bookingId }); }, onError: (e) => toast.error('Could not restart payment', errorMessage(e)) });

  const confirm = () => { if (!terms) { setTermsError('Please accept the terms to continue'); return; } setTermsError(null); create.mutate(); };

  if (cart.isLoading) return <Page title="Checkout"><Skeleton className="h-96" /></Page>;
  if (cart.items.length === 0 && !create.isSuccess) return <Page title="Checkout"><EmptyState title="Nothing to check out" description="Your cart is empty. Add a service first." action={<Button onClick={() => navigate('/services')}>Browse services</Button>} /></Page>;
  const selectedAddress = addresses.data?.find((a) => a.id === addressId);

  return (
    <Page title="Checkout">
      <div className="mb-6 overflow-x-auto"><Stepper steps={STEPS} current={step} /></div>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="flex flex-col gap-5">
          {step === 0 && <AddressStep addresses={addresses.data} loading={addresses.isPending} error={addresses.isError} onRetry={() => void addresses.refetch()} value={addressId} onChange={setAddressId} />}
          {step === 1 && (<><h2 className="font-display text-lg font-semibold">When should we come?</h2><SlotPicker serviceIds={serviceIds} areaId={area?.areaId} value={slotState} onChange={setSlotState} /></>)}
          {step === 2 && (
            <>
              <h2 className="font-display text-lg font-semibold">How would you like to pay?</h2>
              <RadioGroup name="method" variant="cards" value={method} onValueChange={(v) => setMethod(v as PaymentMethod)} aria-label="Payment method"
                options={METHODS.filter((m) => m !== 'PAY_AFTER_SERVICE' || PAY_AFTER_SERVICE_ENABLED).map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m]!.label, description: PAYMENT_METHOD_LABELS[m]!.description }))} />
              <p className="text-xs text-muted">Online payments are processed by our payment partner and verified by FixiT before confirmation.</p>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="font-display text-lg font-semibold">Review your booking</h2>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Address</dt><dd className="mt-0.5 font-medium">{selectedAddress ? `${selectedAddress.line1}, ${selectedAddress.area}, ${selectedAddress.city} ${selectedAddress.pincode}` : '—'}</dd><Button variant="link" size="sm" onClick={() => setStep(0)}>Change</Button></div>
                <div><dt className="text-muted">Slot</dt><dd className="mt-0.5 font-medium">{slotState.slot ? `${formatDateTime(slotState.slot.start)} – ${new Date(slotState.slot.end).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : '—'}</dd><Button variant="link" size="sm" onClick={() => setStep(1)}>Change</Button></div>
                <div><dt className="text-muted">Payment</dt><dd className="mt-0.5 font-medium">{PAYMENT_METHOD_LABELS[method]?.label}</dd><Button variant="link" size="sm" onClick={() => setStep(2)}>Change</Button></div>
                <div><dt className="text-muted">Services</dt><dd className="mt-0.5 font-medium">{cart.items.map((i) => `${i.serviceName} × ${i.quantity}`).join(', ')}</dd></div>
              </dl>
              <FormField label="Instructions for the technician" htmlFor="instructions" hint="Optional. Problem details, parking, pets." error={instructions.length > 300 ? 'Keep instructions under 300 characters' : undefined}>
                <Textarea id="instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={320} rows={3} />
              </FormField>
              <div>
                <Checkbox id="terms" checked={terms} onCheckedChange={(v) => { setTerms(v === true); setTermsError(null); }} label={<>I agree to the <a href="/terms" target="_blank" rel="noreferrer" className="text-link underline">terms</a> and cancellation policy</>} />
                {termsError && <p role="alert" className="mt-1.5 text-sm text-danger-text">{termsError}</p>}
              </div>
              {payError && <InlineAlert tone="danger" title="Payment not completed">{payError}<div className="mt-2"><Button size="sm" variant="outline" loading={retry.isPending} onClick={() => gateway && retry.mutate(gateway.bookingId)}>Retry payment</Button></div></InlineAlert>}
            </>
          )}
          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
            <Button variant="outline" disabled={step === 0 || create.isPending} onClick={() => setStep((s) => s - 1)}>Back</Button>
            {step < 3 ? <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>Continue</Button>
              : <Button variant="accent" size="lg" loading={create.isPending} disabled={quote.isPending || quote.isError || !!payError} onClick={confirm}>Confirm booking{quote.data ? ` · ${formatMoney(quote.data.total)}` : ''}</Button>}
          </div>
        </Card>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base font-semibold">Order summary</h2>
            <ul className="flex flex-col gap-1 text-sm">{cart.items.map((i) => <li key={i.serviceId} className="flex justify-between gap-2"><span className="truncate">{i.serviceName} × {i.quantity}</span><span>{formatMoney(i.unitPrice * i.quantity)}</span></li>)}</ul>
            {step === 3 ? (quote.isPending ? <Skeleton className="h-32" /> : quote.isError ? <ErrorState compact title="Could not get a quote" description={errorMessage(quote.error)} onRetry={() => void quote.refetch()} /> : <PriceBreakdownLines b={quote.data} />)
              : cart.cart ? <PriceBreakdownLines b={cart.cart.breakdown} /> : null}
          </Card>
        </aside>
      </div>
      <MockGatewaySheet open={!!gateway} onOpenChange={(o) => { if (!o) setGateway((g) => g); }} payment={gateway?.payment ?? null} bookingId={gateway?.bookingId}
        onPaid={() => { toast.success('Payment received'); if (gateway) navigate(`/bookings/${gateway.bookingId}/confirmed`, { replace: true }); }}
        onFailed={(m) => { setPayError(m); setGateway(null); }} />
    </Page>
  );
}

function AddressStep({ addresses, loading, error, onRetry, value, onChange }: { addresses?: Address[]; loading: boolean; error: boolean; onRetry: () => void; value: string | null; onChange: (id: string) => void }) {
  const [editing, setEditing] = React.useState<Address | null | 'new'>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const save = async (data: Omit<Address, 'id'>) => {
    const saved = editing === 'new' || !editing ? await api.customer.createAddress(data) : await api.customer.updateAddress(editing.id, data);
    await qc.invalidateQueries({ queryKey: ['customer', 'addresses'] }); onChange(saved.id); setEditing(null); toast.success('Address saved');
  };
  return (
    <>
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Where do you need the service?</h2><Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditing('new')}>Add address</Button></div>
      {loading ? <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        : error ? <ErrorState compact onRetry={onRetry} />
        : !addresses?.length ? <EmptyState compact icon={<MapPin className="h-7 w-7" aria-hidden />} title="No saved addresses" description="Add the address where the technician should come." action={<Button onClick={() => setEditing('new')}>Add address</Button>} />
        : (
          <div role="radiogroup" aria-label="Saved addresses" className="grid gap-3 sm:grid-cols-2">
            {addresses.map((a) => { const sel = a.id === value; return (
              <div key={a.id} className={cn('relative rounded-[var(--radius-lg)] border p-4 transition-colors', sel ? 'border-secondary bg-secondary-soft' : 'border-border bg-surface')}>
                <button type="button" role="radio" aria-checked={sel} onClick={() => onChange(a.id)} className="w-full text-left outline-none focus-visible:shadow-[var(--shadow-focus)] rounded-[var(--radius-md)]">
                  <span className="flex items-center gap-2 text-sm font-semibold">{sel && <Check className="h-4 w-4 text-secondary" aria-hidden />}{a.label}{a.isDefault && <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-medium text-muted">Default</span>}</span>
                  <span className="mt-1 block text-sm text-text">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</span>
                  <span className="block text-sm text-muted">{a.area}, {a.city} {a.pincode}</span>
                  <span className="mt-1 block text-xs text-muted">{a.contactName} · {a.contactPhone}</span>
                </button>
                <Button variant="ghost" size="sm" className="absolute right-2 top-2" leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden />} onClick={() => setEditing(a)} aria-label={`Edit ${a.label} address`}>Edit</Button>
              </div>
            ); })}
          </div>
        )}
      <Modal open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }} title={editing === 'new' ? 'Add address' : 'Edit address'} size="lg">
        <AddressFormFields initial={editing === 'new' ? null : editing} onSubmit={save} onCancel={() => setEditing(null)} />
      </Modal>
    </>
  );
}
