import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus } from 'lucide-react';
import type { CommissionRule } from '@fixit/api-client';
import { Badge, Button, Card, CardHeader, DataTable, IconButton, Modal, Skeleton, StatusBadge, Switch, formatDate, formatMoney, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { rupeesToPaise, toDateInput, useDebounced } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { TextField, SelectField, MoneyField, FormRow } from '@/components/Fields';
import { useCategoryOptions } from '@/features/bookings/hooks';

const KEY = ['admin', 'pricing', 'rules'] as const;
const ruleSchema = z.object({
  scope: z.enum(['GLOBAL', 'CATEGORY', 'SERVICE']),
  scopeId: z.string().optional(),
  ratePercent: z.coerce.number({ invalid_type_error: 'Enter a rate' }).min(0, 'Minimum 0%').max(100, 'Maximum 100%'),
  minPlatformFeeRupees: z.coerce.number({ invalid_type_error: 'Enter a fee' }).min(0),
  effectiveFrom: z.string().min(1, 'Pick a date'),
  active: z.boolean(),
}).refine((v) => v.scope === 'GLOBAL' || !!v.scopeId, { path: ['scopeId'], message: 'Pick what this rule applies to' });
type RuleValues = z.infer<typeof ruleSchema>;

export default function PricingPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.admin.pricing.commissionRules() });
  const [editing, setEditing] = React.useState<CommissionRule | 'new' | null>(null);
  const toggle = useAppMutation({ fn: (v: { id: string; active: boolean }) => api.admin.pricing.updateCommissionRule(v.id, { active: v.active }), success: 'Rule updated', invalidate: [KEY] });
  const edit = can('pricing:edit');
  const columns: Column<CommissionRule>[] = [
    { key: 'scope', header: 'Applies to', cell: (r) => <><Badge size="sm" tone={r.scope === 'GLOBAL' ? 'info' : r.scope === 'CATEGORY' ? 'purple' : 'neutral'}>{r.scope.toLowerCase()}</Badge><span className="ml-2 font-medium">{r.scopeName}</span></> },
    { key: 'rate', header: 'Platform rate', align: 'right', cell: (r) => `${r.ratePercent}%` },
    { key: 'min', header: 'Min platform fee', align: 'right', hideBelow: 'md', cell: (r) => formatMoney(r.minPlatformFee) },
    { key: 'from', header: 'Effective from', cell: (r) => formatDate(r.effectiveFrom) },
    { key: 'active', header: 'Active', cell: (r) => edit ? <Switch aria-label="Rule active" checked={r.active} onCheckedChange={(v) => toggle.mutate({ id: r.id, active: v })} /> : <StatusBadge status={r.active ? 'ACTIVE' : 'INACTIVE'} size="sm" /> },
    { key: 'actions', header: '', align: 'right', cell: (r) => edit && <IconButton label="Edit rule" size="sm" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></IconButton> },
  ];
  return (
    <>
      <PageHeader title="Commission rules" description="Most specific rule wins: service, then category, then global." crumbs={[{ label: 'Services', to: '/services' }, { label: 'Commission rules' }]}
        actions={can('pricing:create') && <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>New rule</Button>} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <DataTable columns={columns} rows={q.data} rowKey={(r) => r.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Commission rules" empty={{ title: 'No commission rules', description: 'Add a global rule so earnings can be split.', action: can('pricing:create') ? <Button onClick={() => setEditing('new')}>New rule</Button> : undefined }} />
        <PreviewCard />
      </div>
      {editing && <RuleModal rule={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PreviewCard() {
  const [amount, setAmount] = React.useState('1500');
  const [serviceId, setServiceId] = React.useState('');
  const dAmount = useDebounced(amount);
  const services = useQuery({ queryKey: ['admin', 'catalogue', 'services', 'options'], queryFn: async () => (await api.admin.catalogue.services({ pageSize: 200, active: true })).items.map((s) => ({ value: s.id, label: s.name })), staleTime: 300_000 });
  const paise = rupeesToPaise(Number(dAmount) || 0);
  const p = useQuery({ queryKey: ['admin', 'pricing', 'preview', paise, serviceId], queryFn: () => api.admin.pricing.preview(paise, serviceId || undefined), enabled: paise > 0, placeholderData: (x) => x });
  return (
    <Card className="h-fit">
      <CardHeader title="Split preview" description="Calculated by the server using the active rules." />
      <div className="flex flex-col gap-3">
        <MoneyField label="Job amount" value={amount} onChange={(e) => setAmount(e.target.value)} name="preview-amount" />
        <SelectField label="Service (optional)" placeholder="Global rule" options={services.data ?? []} value={serviceId} onChange={(e) => setServiceId(e.target.value)} name="preview-service" />
      </div>
      <div className="mt-4 rounded-[var(--radius-md)] bg-surface-sunken p-4 text-sm">
        {paise <= 0 ? <p className="text-muted">Enter an amount to preview.</p> : p.isPending ? <div className="flex flex-col gap-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div> : p.isError ? <p className="text-danger-text">Could not calculate. Try again.</p> : (
          <dl className="flex flex-col gap-1.5">
            <div className="flex justify-between"><dt className="text-muted">Rate applied</dt><dd className="font-medium">{p.data.ratePercent}%</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Platform</dt><dd className="font-medium tabular-nums">{formatMoney(p.data.platform)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Technician</dt><dd className="font-medium tabular-nums">{formatMoney(p.data.technician)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd className="font-medium tabular-nums">{formatMoney(p.data.tax)}</dd></div>
          </dl>
        )}
      </div>
    </Card>
  );
}

function RuleModal({ rule, onClose }: { rule?: CommissionRule; onClose: () => void }) {
  const form = useForm<RuleValues>({ resolver: zodResolver(ruleSchema), defaultValues: { scope: rule?.scope ?? 'GLOBAL', scopeId: rule?.scopeId ?? '', ratePercent: rule?.ratePercent ?? 20, minPlatformFeeRupees: (rule?.minPlatformFee ?? 0) / 100, effectiveFrom: toDateInput(rule?.effectiveFrom ?? new Date()), active: rule?.active ?? true } });
  const e = form.formState.errors;
  const scope = form.watch('scope');
  const cats = useCategoryOptions();
  const services = useQuery({ queryKey: ['admin', 'catalogue', 'services', 'options'], queryFn: async () => (await api.admin.catalogue.services({ pageSize: 200 })).items.map((s) => ({ value: s.id, label: s.name })), enabled: scope === 'SERVICE' });
  const save = useAppMutation({
    fn: (v: RuleValues) => { const d = { scope: v.scope, scopeId: v.scope === 'GLOBAL' ? null : v.scopeId, ratePercent: v.ratePercent, minPlatformFee: rupeesToPaise(v.minPlatformFeeRupees), effectiveFrom: new Date(v.effectiveFrom).toISOString(), active: v.active }; return rule ? api.admin.pricing.updateCommissionRule(rule.id, d) : api.admin.pricing.createCommissionRule(d); },
    success: 'Commission rule saved', invalidate: [KEY, ['admin', 'pricing', 'preview']], onSuccess: onClose,
  });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={rule ? 'Edit rule' : 'New commission rule'} locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="rule-form" type="submit" loading={save.isPending}>{rule ? 'Save' : 'Create'}</Button></>}>
      <form id="rule-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))} className="flex flex-col gap-4">
        <FormRow>
          <SelectField label="Scope" required options={[{ value: 'GLOBAL', label: 'Global (default)' }, { value: 'CATEGORY', label: 'Category' }, { value: 'SERVICE', label: 'Service' }]} {...form.register('scope', { onChange: () => form.setValue('scopeId', '') })} />
          {scope !== 'GLOBAL' && <SelectField label={scope === 'CATEGORY' ? 'Category' : 'Service'} required placeholder="Pick one" options={(scope === 'CATEGORY' ? cats.data : services.data) ?? []} error={e.scopeId?.message} {...form.register('scopeId')} />}
        </FormRow>
        <FormRow>
          <TextField label="Platform rate (%)" required type="number" step="0.5" min={0} max={100} error={e.ratePercent?.message} {...form.register('ratePercent')} />
          <MoneyField label="Minimum platform fee" required error={e.minPlatformFeeRupees?.message} {...form.register('minPlatformFeeRupees')} />
        </FormRow>
        <TextField label="Effective from" required type="date" error={e.effectiveFrom?.message} {...form.register('effectiveFrom')} />
        <Controller control={form.control} name="active" render={({ field }) => <Switch label="Active" checked={field.value} onCheckedChange={field.onChange} />} />
      </form>
    </Modal>
  );
}
