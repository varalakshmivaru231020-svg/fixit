import * as React from 'react';
import { useBlocker } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Bell, Building2, CalendarClock, Percent, Plug, Receipt, Scale, type LucideIcon } from 'lucide-react';
import type { AppSettings } from '@fixit/api-client';
import { Button, Card, CardHeader, Checkbox, ConfirmDialog, DataTable, FormField, InlineAlert, RadioGroup, Skeleton, Switch, cn, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, fieldErrors, paiseToRupees, rupeesToPaise, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { TextField, TextareaField, SelectField, MoneyField, FormRow } from '@/components/Fields';
import { SecretsCard } from './SecretsCard';
import { businessSchema, bookingSettingsSchema, taxesSchema, commissionSchema, integrationsSchema, legalSchema, type BusinessValues, type BookingSettingsValues, type TaxesValues, type CommissionValues, type IntegrationsValues, type LegalValues } from './schemas';

export const SETTINGS_KEY = ['admin', 'settings'] as const;
type TabKey = 'business' | 'booking' | 'taxes' | 'commission' | 'integrations' | 'notifications' | 'legal';
const TABS: { value: TabKey; label: string; icon: LucideIcon }[] = [
  { value: 'business', label: 'Business', icon: Building2 }, { value: 'booking', label: 'Booking', icon: CalendarClock }, { value: 'taxes', label: 'Taxes', icon: Receipt },
  { value: 'commission', label: 'Commission', icon: Percent }, { value: 'integrations', label: 'Integrations', icon: Plug }, { value: 'notifications', label: 'Notifications', icon: Bell }, { value: 'legal', label: 'Legal', icon: Scale },
];
const withCurrent = (list: string[], current: string) => (list.includes(current) ? list : [current, ...list]);
const opts = (list: string[], label: (v: string) => string = (v) => v) => list.map((v) => ({ value: v, label: label(v) }));

interface SectionProps { settings: AppSettings; canEdit: boolean; onDirty: (dirty: boolean) => void }

export default function SettingsPage() {
  const { can } = useAuth();
  const canEdit = can('settings:edit');
  const { params, set } = useListParams(['tab'] as const);
  const tab: TabKey = TABS.some((t) => t.value === params.tab) ? (params.tab as TabKey) : 'business';
  const q = useQuery({ queryKey: [...SETTINGS_KEY, 'all'], queryFn: () => api.admin.settings.get() });
  const [dirty, setDirty] = React.useState(false);
  // Guards both leaving the page and switching section (the section lives in the query string).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return (
    <>
      <PageHeader title="Settings" description="Business details and the rules the platform runs on." crumbs={[{ label: 'Settings' }]} />
      {!canEdit && <InlineAlert tone="info" className="mb-4">You can view these settings but not change them.</InlineAlert>}
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {TABS.map((t) => (
              <li key={t.value} className="shrink-0">
                <button type="button" onClick={() => { if (t.value !== tab) set({ tab: t.value }); }} aria-current={t.value === tab ? 'page' : undefined}
                  className={cn('flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-md)] px-3 text-left text-sm font-medium outline-none transition-colors focus-visible:shadow-[var(--shadow-focus)]', t.value === tab ? 'bg-secondary-soft text-primary' : 'text-muted hover:bg-surface-sunken hover:text-text')}>
                  <t.icon className="h-4 w-4 shrink-0" aria-hidden />{t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          <QueryState query={q} skeleton={<Card aria-busy="true"><div className="flex flex-col gap-4"><Skeleton className="h-6 w-48" /><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-24 w-full" /></div></Card>}>
            {(settings) => {
              const section: SectionProps = { settings, canEdit, onDirty: setDirty };
              return (
                <React.Fragment key={tab}>
                  {tab === 'business' && <BusinessSection {...section} />}
                  {tab === 'booking' && <BookingSection {...section} />}
                  {tab === 'taxes' && <TaxesSection {...section} />}
                  {tab === 'commission' && <CommissionSection {...section} />}
                  {tab === 'integrations' && <IntegrationsSection {...section} />}
                  {tab === 'notifications' && <NotificationsSection {...section} />}
                  {tab === 'legal' && <LegalSection {...section} />}
                </React.Fragment>
              );
            }}
          </QueryState>
        </div>
      </div>
      <ConfirmDialog open={blocker.state === 'blocked'} onOpenChange={(o) => { if (!o && blocker.state === 'blocked') blocker.reset(); }} title="Leave without saving?" description="You have unsaved changes in this section. They will be lost if you leave." confirmLabel="Discard changes" cancelLabel="Keep editing" destructive
        onConfirm={() => { if (blocker.state === 'blocked') blocker.proceed(); }} />
    </>
  );
}

/* ---------------- shared section plumbing ---------------- */

function useReportDirty(dirty: boolean, onDirty: (d: boolean) => void) {
  React.useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  React.useEffect(() => () => onDirty(false), [onDirty]);
}

/** Saves one settings section; maps server field errors back onto the form. */
function useSectionSave<V extends FieldValues>(section: keyof AppSettings, form: UseFormReturn<V>, toPayload: (v: V) => unknown, errorField: Record<string, Path<V>> = {}) {
  return useAppMutation({
    fn: (v: V) => api.admin.settings.update(section, toPayload(v)),
    success: 'Settings saved', invalidate: [SETTINGS_KEY, ['admin', 'pricing']],
    onSuccess: (_d, v) => form.reset(v),
    onError: (e) => { for (const [k, msg] of Object.entries(fieldErrors(e))) form.setError(errorField[k] ?? (k as Path<V>), { message: msg }); },
  });
}

function SectionShell({ title, description, formId, onSubmit, dirty, saving, canEdit, onDiscard, children }: { title: string; description: string; formId: string; onSubmit: (e: React.FormEvent<HTMLFormElement>) => void; dirty: boolean; saving: boolean; canEdit: boolean; onDiscard: () => void; children: React.ReactNode }) {
  return (
    <Card padded={false}>
      <div className="p-5">
        <CardHeader title={title} description={description} />
        <form id={formId} noValidate onSubmit={onSubmit}>
          <fieldset disabled={!canEdit || saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">{children}</fieldset>
        </form>
      </div>
      {canEdit && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-lg)] border-t border-border bg-surface px-5 py-3">
          {dirty && <span className="mr-auto text-sm text-muted" role="status">You have unsaved changes</span>}
          <Button variant="outline" disabled={!dirty || saving} onClick={onDiscard}>Discard</Button>
          <Button type="submit" form={formId} disabled={!dirty} loading={saving}>Save changes</Button>
        </div>
      )}
    </Card>
  );
}

/* ---------------- sections ---------------- */

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'UTC'];
function BusinessSection({ settings, canEdit, onDirty }: SectionProps) {
  const b = settings.business;
  const form = useForm<BusinessValues>({ resolver: zodResolver(businessSchema), defaultValues: { name: b.name, supportEmail: b.supportEmail, supportPhone: b.supportPhone, address: b.address, gstin: b.gstin ?? '', timezone: b.timezone }, mode: 'onBlur' });
  const e = form.formState.errors; const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('business', form, (v) => ({ ...v, gstin: v.gstin || undefined }));
  return (
    <SectionShell title="Business" description="Shown on invoices, emails and the customer apps." formId="settings-business" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
      <TextField label="Business name" required error={e.name?.message} {...form.register('name')} />
      <FormRow>
        <TextField label="Support email" required type="email" error={e.supportEmail?.message} {...form.register('supportEmail')} />
        <TextField label="Support phone" required type="tel" error={e.supportPhone?.message} {...form.register('supportPhone')} />
      </FormRow>
      <TextareaField label="Registered address" required rows={2} error={e.address?.message} {...form.register('address')} />
      <FormRow cols={3}>
        <TextField label="GSTIN (optional)" className="uppercase" maxLength={15} hint="15 characters" error={e.gstin?.message} {...form.register('gstin')} />
        <SelectField label="Timezone" required options={opts(withCurrent(TIMEZONES, b.timezone))} hint="Dates are displayed in this timezone" error={e.timezone?.message} {...form.register('timezone')} />
        <TextField label="Currency" name="currency" value={b.currency} readOnly disabled hint="Fixed for this deployment" />
      </FormRow>
    </SectionShell>
  );
}

function BookingSection({ settings, canEdit, onDirty }: SectionProps) {
  const b = settings.booking;
  const form = useForm<BookingSettingsValues>({ resolver: zodResolver(bookingSettingsSchema), defaultValues: { slotDurationMinutes: b.slotDurationMinutes, operatingStart: b.operatingHours.start, operatingEnd: b.operatingHours.end, maxDaysAhead: b.maxDaysAhead, freeCancellationHours: b.freeCancellationHours, cancellationFeePercent: b.cancellationFeePercent, rescheduleLimit: b.rescheduleLimit, technicianResponseSeconds: b.technicianResponseSeconds, autoAssign: b.autoAssign, payAfterServiceEnabled: b.payAfterServiceEnabled }, mode: 'onBlur' });
  const e = form.formState.errors; const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('booking', form, ({ operatingStart, operatingEnd, ...rest }) => ({ ...rest, operatingHours: { start: operatingStart, end: operatingEnd } }), { operatingHours: 'operatingEnd' });
  return (
    <SectionShell title="Booking rules" description="Slots, cancellation policy and how jobs reach technicians." formId="settings-booking" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
      <FormRow cols={3}>
        <SelectField label="Slot duration" required options={opts(withCurrent(['15', '30', '60'], String(b.slotDurationMinutes)), (v) => `${v} minutes`)} error={e.slotDurationMinutes?.message} {...form.register('slotDurationMinutes')} />
        <TextField label="Opening time" required type="time" error={e.operatingStart?.message} {...form.register('operatingStart')} />
        <TextField label="Closing time" required type="time" error={e.operatingEnd?.message} {...form.register('operatingEnd')} />
      </FormRow>
      <FormRow cols={3}>
        <TextField label="Book up to (days ahead)" required type="number" min={1} max={60} hint="1 to 60" error={e.maxDaysAhead?.message} {...form.register('maxDaysAhead')} />
        <TextField label="Free cancellation window (hours)" required type="number" min={0} step="0.5" hint="Before the slot starts" error={e.freeCancellationHours?.message} {...form.register('freeCancellationHours')} />
        <TextField label="Late cancellation fee (%)" required type="number" min={0} max={100} hint="Of the booking total" error={e.cancellationFeePercent?.message} {...form.register('cancellationFeePercent')} />
      </FormRow>
      <FormRow>
        <TextField label="Reschedules allowed per booking" required type="number" min={0} max={5} hint="0 to 5" error={e.rescheduleLimit?.message} {...form.register('rescheduleLimit')} />
        <TextField label="Technician response time (seconds)" required type="number" min={30} max={600} hint="30 to 600, then the job is offered to the next technician" error={e.technicianResponseSeconds?.message} {...form.register('technicianResponseSeconds')} />
      </FormRow>
      <div className="flex flex-wrap gap-6">
        <Controller control={form.control} name="autoAssign" render={({ field }) => <Switch label="Auto-assign technicians" checked={field.value} onCheckedChange={field.onChange} />} />
        <Controller control={form.control} name="payAfterServiceEnabled" render={({ field }) => <Switch label="Allow pay after service" checked={field.value} onCheckedChange={field.onChange} />} />
      </div>
    </SectionShell>
  );
}

function TaxesSection({ settings, canEdit, onDirty }: SectionProps) {
  const form = useForm<TaxesValues>({ resolver: zodResolver(taxesSchema), defaultValues: settings.taxes, mode: 'onBlur' });
  const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('taxes', form, (v) => v);
  return (
    <SectionShell title="Taxes" description="The default rate for services that do not set their own." formId="settings-taxes" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
      <TextField label="Default tax rate (%)" required type="number" min={0} max={100} step="0.01" className="sm:max-w-xs" error={form.formState.errors.defaultRatePercent?.message} {...form.register('defaultRatePercent')} />
      <Controller control={form.control} name="inclusive" render={({ field }) => <Switch label="Listed prices already include tax" checked={field.value} onCheckedChange={field.onChange} />} />
    </SectionShell>
  );
}

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
function CommissionSection({ settings, canEdit, onDirty }: SectionProps) {
  const c = settings.commission;
  const form = useForm<CommissionValues>({ resolver: zodResolver(commissionSchema), defaultValues: { defaultRatePercent: c.defaultRatePercent, payoutMode: c.payoutMode, minPayoutRupees: paiseToRupees(c.minPayout), payoutDay: c.payoutDay }, mode: 'onBlur' });
  const e = form.formState.errors; const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('commission', form, ({ minPayoutRupees, ...rest }) => ({ ...rest, minPayout: rupeesToPaise(minPayoutRupees) }), { minPayout: 'minPayoutRupees' });
  return (
    <SectionShell title="Commission and payouts" description="The platform's default share and how technicians are paid." formId="settings-commission" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
      <InlineAlert tone="info">Category and service commission rules keep their own rates. This is the fallback used when no specific rule applies.</InlineAlert>
      <FormRow cols={3}>
        <TextField label="Default commission (%)" required type="number" min={0} max={100} step="0.01" error={e.defaultRatePercent?.message} {...form.register('defaultRatePercent')} />
        <MoneyField label="Minimum payout" required error={e.minPayoutRupees?.message} {...form.register('minPayoutRupees')} />
        <SelectField label="Payout day" required options={opts(withCurrent(DAYS, c.payoutDay), titleCase)} error={e.payoutDay?.message} {...form.register('payoutDay')} />
      </FormRow>
      <Controller control={form.control} name="payoutMode" render={({ field }) => (
        <FormField label="Payout mode" htmlFor="payoutMode" required error={e.payoutMode?.message}>
          <RadioGroup id="payoutMode" name="payoutMode" variant="cards" className="grid gap-2 sm:grid-cols-2" value={field.value} onValueChange={field.onChange} disabled={!canEdit}
            options={[{ value: 'MANUAL', label: 'Manual', description: 'Finance approves and marks each payout as paid.' }, { value: 'AUTO', label: 'Automatic', description: 'Payouts are released on the payout day.' }]} />
        </FormField>
      )} />
    </SectionShell>
  );
}

function IntegrationsSection({ settings, canEdit, onDirty }: SectionProps) {
  const form = useForm<IntegrationsValues>({ resolver: zodResolver(integrationsSchema), defaultValues: settings.integrations, mode: 'onBlur' });
  const e = form.formState.errors; const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('integrations', form, (v) => v);
  return (
    <div className="flex flex-col gap-4">
      <SectionShell title="Integrations" description="The outside services FixiT relies on." formId="settings-integrations" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
        <FormRow>
          <SelectField label="Payment gateway" required options={opts(['RAZORPAY', 'PAYU', 'STRIPE'], titleCase)} error={e.paymentGateway?.message} {...form.register('paymentGateway')} />
          <TextField label="SMS provider" required error={e.smsProvider?.message} {...form.register('smsProvider')} />
        </FormRow>
        <div className="flex flex-wrap gap-6">
          <Controller control={form.control} name="mapsEnabled" render={({ field }) => <Switch label="Maps and live tracking" checked={field.value} onCheckedChange={field.onChange} />} />
          <Controller control={form.control} name="pushEnabled" render={({ field }) => <Switch label="Push notifications" checked={field.value} onCheckedChange={field.onChange} />} />
        </div>
      </SectionShell>
      <SecretsCard canEdit={canEdit} />
    </div>
  );
}

type Template = AppSettings['notificationTemplates'][number];
const CHANNELS: Template['channels'][number][] = ['PUSH', 'SMS', 'EMAIL'];
function NotificationsSection({ settings, canEdit, onDirty }: SectionProps) {
  const saved = settings.notificationTemplates;
  const [rows, setRows] = React.useState<Template[]>(saved);
  React.useEffect(() => setRows(saved), [saved]);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  useReportDirty(dirty, onDirty);
  const save = useAppMutation({ fn: (v: Template[]) => api.admin.settings.update('notificationTemplates', v), success: 'Notification settings saved', invalidate: [SETTINGS_KEY] });
  const patch = (key: string, p: Partial<Template>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const locked = !canEdit || save.isPending;
  const columns: Column<Template>[] = [
    { key: 'label', header: 'Notification', cell: (t) => <><span className="font-medium">{t.label}</span><span className="block font-mono text-xs text-muted">{t.key}</span></> },
    { key: 'channels', header: 'Channels', cell: (t) => (
      <span className="flex flex-wrap gap-x-4 gap-y-2">
        {CHANNELS.map((c) => <Checkbox key={c} label={c === 'SMS' ? 'SMS' : titleCase(c)} aria-label={`${t.label}: ${c}`} checked={t.channels.includes(c)} disabled={locked || !t.enabled} onCheckedChange={(v) => patch(t.key, { channels: v === true ? CHANNELS.filter((x) => x === c || t.channels.includes(x)) : t.channels.filter((x) => x !== c) })} />)}
      </span>
    ) },
    { key: 'enabled', header: 'Enabled', align: 'right', cell: (t) => <Switch aria-label={`${t.label} enabled`} checked={t.enabled} disabled={locked} onCheckedChange={(v) => patch(t.key, { enabled: v })} /> },
  ];
  const noChannel = rows.filter((r) => r.enabled && r.channels.length === 0);
  return (
    <SectionShell title="Notifications" description="Which messages go out, and on which channels." formId="settings-notifications" onSubmit={(ev) => { ev.preventDefault(); if (noChannel.length === 0) save.mutate(rows); }} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => setRows(saved)}>
      {noChannel.length > 0 && <InlineAlert tone="warning" title="Pick at least one channel">{noChannel.map((r) => r.label).join(', ')} {noChannel.length === 1 ? 'is' : 'are'} enabled but would not be sent anywhere. Choose a channel or switch {noChannel.length === 1 ? 'it' : 'them'} off.</InlineAlert>}
      <DataTable columns={columns} rows={rows} rowKey={(t) => t.key} caption="Notification templates" empty={{ title: 'No notification templates', description: 'Templates are defined by the backend and appear here once available.' }} />
    </SectionShell>
  );
}

function LegalSection({ settings, canEdit, onDirty }: SectionProps) {
  const form = useForm<LegalValues>({ resolver: zodResolver(legalSchema), defaultValues: settings.legal, mode: 'onBlur' });
  const e = form.formState.errors; const dirty = form.formState.isDirty;
  useReportDirty(dirty, onDirty);
  const save = useSectionSave('legal', form, (v) => v);
  return (
    <SectionShell title="Legal" description="Linked from checkout consent and the app footers." formId="settings-legal" onSubmit={form.handleSubmit((v) => save.mutate(v))} dirty={dirty} saving={save.isPending} canEdit={canEdit} onDiscard={() => form.reset()}>
      <FormRow>
        <TextField label="Terms of service URL" required type="url" inputMode="url" error={e.termsUrl?.message} {...form.register('termsUrl')} />
        <TextField label="Privacy policy URL" required type="url" inputMode="url" error={e.privacyUrl?.message} {...form.register('privacyUrl')} />
      </FormRow>
      <TextareaField label="Refund policy" required rows={8} hint="Markdown is supported. Shown to customers before they pay and when they cancel." error={e.refundPolicy?.message} {...form.register('refundPolicy')} />
    </SectionShell>
  );
}
