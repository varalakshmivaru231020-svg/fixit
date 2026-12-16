import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Minus, Plus, Trash2 } from 'lucide-react';
import type { Service } from '@fixit/api-client';
import { Button, Card, Stepper, SearchInput, Avatar, RadioGroup, Skeleton, EmptyState, ErrorState, Checkbox, InlineAlert, formatMoney, formatTime, NativeSelect, FormField } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { useDebounced, toDateInput, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { TextareaField, TextField, SelectField } from '@/components/Fields';
import { createBookingSchema, type CreateBookingValues } from './schemas';
import { bookingKeys, useCategoryOptions } from './hooks';

const STEPS = ['Customer', 'Services', 'Address', 'Slot', 'Payment'];
const METHODS = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'] as const;

export default function CreateBookingPage() {
  const nav = useNavigate();
  const [step, setStep] = React.useState(0);
  const [date, setDate] = React.useState(toDateInput());
  const form = useForm<CreateBookingValues>({ resolver: zodResolver(createBookingSchema), defaultValues: { customerId: '', items: [], addressId: '', slotId: '', paymentMethod: 'UPI', instructions: '', couponCode: '' } });
  const v = form.watch();
  const [customerName, setCustomerName] = React.useState('');
  const [serviceCache, setServiceCache] = React.useState<Record<string, Service>>({});

  const create = useAppMutation({ fn: (d: CreateBookingValues) => api.admin.bookings.create({ ...d, instructions: d.instructions || undefined, couponCode: d.couponCode || undefined }), success: (b) => `Booking ${b.reference} created`, invalidate: [bookingKeys.all, ['admin', 'dashboard']], onSuccess: (b) => nav(`/bookings/${b.id}`) });

  const stepValid = [() => !!v.customerId, () => v.items.length > 0, () => !!v.addressId, () => !!v.slotId, () => true][step]!;
  const next = async () => {
    const fieldsFor: (keyof CreateBookingValues)[][] = [['customerId'], ['items'], ['addressId'], ['slotId'], []];
    const ok = await form.trigger(fieldsFor[step]);
    if (ok) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  return (
    <>
      <PageHeader title="New booking" description="Create a booking on behalf of a customer (phone or walk-in)." crumbs={[{ label: 'Bookings', to: '/bookings' }, { label: 'New' }]} />
      <div className="mb-6 overflow-x-auto"><Stepper steps={STEPS} current={step} /></div>
      <form noValidate onSubmit={form.handleSubmit((d) => create.mutate(d))} className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {step === 0 && <CustomerStep value={v.customerId} onChange={(id, name) => { form.setValue('customerId', id, { shouldValidate: true }); setCustomerName(name); form.setValue('addressId', ''); }} error={form.formState.errors.customerId?.message} />}
          {step === 1 && <ServicesStep items={v.items} onChange={(items) => form.setValue('items', items, { shouldValidate: true })} cache={serviceCache} setCache={setServiceCache} error={form.formState.errors.items?.message} />}
          {step === 2 && <AddressStep customerId={v.customerId} value={v.addressId} onChange={(id) => form.setValue('addressId', id, { shouldValidate: true })} error={form.formState.errors.addressId?.message} />}
          {step === 3 && <SlotStep serviceIds={v.items.map((i) => i.serviceId)} date={date} setDate={(d) => { setDate(d); form.setValue('slotId', ''); }} value={v.slotId} onChange={(id) => form.setValue('slotId', id, { shouldValidate: true })} error={form.formState.errors.slotId?.message} />}
          {step === 4 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-lg font-semibold">Payment & notes</h2>
              <SelectField label="Payment method" required options={METHODS.map((m) => ({ value: m, label: titleCase(m) }))} {...form.register('paymentMethod')} />
              <TextField label="Coupon code (optional)" placeholder="FIRST50" {...form.register('couponCode')} />
              <TextareaField label="Instructions for technician (optional)" rows={3} error={form.formState.errors.instructions?.message} {...form.register('instructions')} />
              <InlineAlert tone="info">The server calculates the final price (taxes, visit fee, coupon) when the booking is created. You will see the full breakdown on the booking page.</InlineAlert>
            </div>
          )}
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</Button>
            {step < STEPS.length - 1 ? <Button type="button" onClick={() => void next()} disabled={!stepValid()}>Continue</Button> : <Button type="submit" loading={create.isPending}>Create booking</Button>}
          </div>
        </Card>
        <Card as="section" aria-label="Summary" className="h-fit">
          <h3 className="font-display text-base font-semibold">Summary</h3>
          <dl className="mt-3 flex flex-col gap-2 text-sm">
            <div><dt className="text-muted">Customer</dt><dd className="font-medium">{customerName || '—'}</dd></div>
            <div><dt className="text-muted">Services</dt><dd>{v.items.length ? <ul>{v.items.map((it) => <li key={it.serviceId} className="flex justify-between gap-2"><span>{serviceCache[it.serviceId]?.name ?? it.serviceId} × {it.quantity}</span><span className="tabular-nums">{serviceCache[it.serviceId] ? formatMoney(serviceCache[it.serviceId]!.price * it.quantity) : ''}</span></li>)}</ul> : '—'}</dd></div>
            <div><dt className="text-muted">Slot</dt><dd className="font-medium">{v.slotId ? date : '—'}</dd></div>
            <div><dt className="text-muted">Payment</dt><dd className="font-medium">{titleCase(v.paymentMethod)}</dd></div>
          </dl>
          <p className="mt-4 text-xs text-muted">Totals, taxes and discounts are computed by the server.</p>
        </Card>
      </form>
    </>
  );
}

function CustomerStep({ value, onChange, error }: { value: string; onChange: (id: string, name: string) => void; error?: string }) {
  const [q, setQ] = React.useState('');
  const dq = useDebounced(q);
  const list = useQuery({ queryKey: ['admin', 'customers', 'search', dq], queryFn: () => api.admin.customers.list({ q: dq, pageSize: 10, status: 'ACTIVE' }) });
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-semibold">Who is this booking for?</h2>
      <SearchInput value={q} onChange={setQ} placeholder="Search customers by name or phone" />
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {list.isPending ? <Skeleton className="h-40 w-full" /> : list.isError ? <ErrorState compact onRetry={() => void list.refetch()} /> : !list.data?.items.length ? <EmptyState compact title="No customers found" description="Customers must register in the app before an admin can book for them." /> : (
        <ul role="radiogroup" aria-label="Customers" className="flex flex-col gap-2">
          {list.data.items.map((c) => (
            <li key={c.id}><button type="button" role="radio" aria-checked={value === c.id} onClick={() => onChange(c.id, c.name)} className={`flex w-full items-center gap-3 rounded-[var(--radius-md)] border p-3 text-left ${value === c.id ? 'border-secondary bg-secondary-soft' : 'border-border hover:bg-surface-sunken'}`}>
              <Avatar name={c.name} src={c.avatarUrl} size="sm" /><span className="min-w-0 flex-1"><span className="block font-medium">{c.name}</span><span className="block text-xs text-muted">{c.phone} · {c.bookingsCount} bookings</span></span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ServicesStep({ items, onChange, cache, setCache, error }: { items: CreateBookingValues['items']; onChange: (i: CreateBookingValues['items']) => void; cache: Record<string, Service>; setCache: React.Dispatch<React.SetStateAction<Record<string, Service>>>; error?: string }) {
  const cats = useCategoryOptions();
  const [cat, setCat] = React.useState('');
  const [q, setQ] = React.useState('');
  const dq = useDebounced(q);
  const list = useQuery({ queryKey: ['admin', 'catalogue', 'services', { cat, dq }], queryFn: () => api.admin.catalogue.services({ categoryId: cat || undefined, q: dq || undefined, active: true, pageSize: 30 }) });
  React.useEffect(() => { if (list.data) setCache((c) => ({ ...c, ...Object.fromEntries(list.data.items.map((s) => [s.id, s])) })); }, [list.data, setCache]);
  void cache;
  const upd = (serviceId: string, patch: Partial<CreateBookingValues['items'][number]> | null) => {
    if (patch === null) return onChange(items.filter((i) => i.serviceId !== serviceId));
    const ex = items.find((i) => i.serviceId === serviceId);
    onChange(ex ? items.map((i) => i.serviceId === serviceId ? { ...i, ...patch } : i) : [...items, { serviceId, optionIds: [], quantity: 1, ...patch }]);
  };
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-semibold">Pick services</h2>
      <div className="flex flex-col gap-2 sm:flex-row">
        <NativeSelect aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="sm:w-56"><option value="">All categories</option>{cats.data?.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</NativeSelect>
        <SearchInput value={q} onChange={setQ} placeholder="Search services" />
      </div>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {list.isPending ? <Skeleton className="h-40 w-full" /> : list.isError ? <ErrorState compact onRetry={() => void list.refetch()} /> : !list.data?.items.length ? <EmptyState compact title="No services match" /> : (
        <ul className="flex flex-col gap-2">
          {list.data.items.map((s) => {
            const sel = items.find((i) => i.serviceId === s.id);
            return (
              <li key={s.id} className={`rounded-[var(--radius-md)] border p-3 ${sel ? 'border-secondary bg-secondary-soft/40' : 'border-border'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="font-medium">{s.name}</p><p className="text-xs text-muted">{s.categoryName} · {s.durationMinutes} min · {formatMoney(s.price)}{s.visitFee > 0 && ` + ${formatMoney(s.visitFee)} visit fee`}</p></div>
                  {sel ? (
                    <div className="flex items-center gap-1">
                      <Button type="button" size="sm" variant="outline" aria-label="Decrease quantity" onClick={() => sel.quantity > 1 ? upd(s.id, { quantity: sel.quantity - 1 }) : upd(s.id, null)}><Minus className="h-4 w-4" /></Button>
                      <span className="w-6 text-center tabular-nums">{sel.quantity}</span>
                      <Button type="button" size="sm" variant="outline" aria-label="Increase quantity" onClick={() => upd(s.id, { quantity: sel.quantity + 1 })}><Plus className="h-4 w-4" /></Button>
                      <Button type="button" size="sm" variant="ghost" aria-label="Remove service" onClick={() => upd(s.id, null)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ) : <Button type="button" size="sm" variant="outline" onClick={() => upd(s.id, {})}>Add</Button>}
                </div>
                {sel && s.options.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {s.options.map((o) => <Checkbox key={o.id} label={`${o.name} (+${formatMoney(o.price)})`} description={o.description} checked={sel.optionIds.includes(o.id)} onCheckedChange={(c) => upd(s.id, { optionIds: c ? [...sel.optionIds, o.id] : sel.optionIds.filter((x) => x !== o.id) })} />)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function AddressStep({ customerId, value, onChange, error }: { customerId: string; value: string; onChange: (id: string) => void; error?: string }) {
  const c = useQuery({ queryKey: ['admin', 'customers', 'detail', customerId], queryFn: () => api.admin.customers.get(customerId), enabled: !!customerId });
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-semibold">Service address</h2>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {c.isPending ? <Skeleton className="h-32 w-full" /> : c.isError ? <ErrorState compact onRetry={() => void c.refetch()} /> : !c.data?.addresses.length ? <EmptyState compact title="This customer has no saved addresses" description="Ask the customer to add an address in the app first." /> : (
        <RadioGroup name="addressId" variant="cards" value={value} onValueChange={onChange} options={c.data.addresses.map((a) => ({ value: a.id, label: `${a.label} · ${a.contactName}`, description: `${a.line1}, ${a.area}, ${a.city} ${a.pincode}` }))} />
      )}
    </div>
  );
}

function SlotStep({ serviceIds, date, setDate, value, onChange, error }: { serviceIds: string[]; date: string; setDate: (d: string) => void; value: string; onChange: (id: string) => void; error?: string }) {
  const slots = useQuery({ queryKey: ['catalogue', 'slots', serviceIds, date], queryFn: () => api.catalogue.slots(serviceIds, date), enabled: serviceIds.length > 0 && !!date });
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-semibold">Pick a time slot</h2>
      <FormField label="Date" htmlFor="slot-date" required><input id="slot-date" type="date" min={toDateInput()} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-sm sm:w-56" /></FormField>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      {slots.isPending ? <Skeleton className="h-24 w-full" /> : slots.isError ? <ErrorState compact onRetry={() => void slots.refetch()} /> : !slots.data?.length ? <EmptyState compact title="No slots available on this date" description="Try the next day." /> : (
        <RadioGroup name="slotId" variant="cards" value={value} onValueChange={onChange} className="grid grid-cols-2 gap-2 sm:grid-cols-3" options={slots.data.map((s) => ({ value: s.id, label: `${formatTime(s.start)} – ${formatTime(s.end)}`, disabled: !s.available, description: s.available ? (s.capacityLeft != null ? `${s.capacityLeft} left` : undefined) : 'Full' }))} />
      )}
    </div>
  );
}
