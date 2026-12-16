import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Avatar, Button, Card, CardHeader, InlineAlert, Stat, formatMoney, SkeletonCard } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, rupeesToPaise } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { TablePagination } from '@/components/Filters';
import { MoneyField, SelectField, TextareaField } from '@/components/Fields';
import { LedgerTable } from '@/features/technicians/TechnicianDetailPage';

const adjustSchema = z.object({ direction: z.enum(['CREDIT', 'DEBIT']), amountRupees: z.coerce.number({ invalid_type_error: 'Enter an amount' }).positive('Amount must be greater than zero'), reason: z.string().min(10, 'Explain the adjustment in at least 10 characters') });
type AdjustValues = z.infer<typeof adjustSchema>;

export default function LedgerPage() {
  const { technicianId = '' } = useParams();
  const { can } = useAuth();
  const { page, set } = useListParams([] as const);
  const tech = useQuery({ queryKey: ['admin', 'technicians', 'detail', technicianId], queryFn: () => api.admin.technicians.get(technicianId) });
  const earnings = useQuery({ queryKey: ['admin', 'technicians', technicianId, 'earnings'], queryFn: () => api.admin.technicians.earnings(technicianId) });
  const ledger = useQuery({ queryKey: ['admin', 'payouts', 'ledger', technicianId, page], queryFn: () => api.admin.payouts.ledger(technicianId, { page, pageSize: DEFAULT_PAGE_SIZE }), placeholderData: (p) => p });
  const form = useForm<AdjustValues>({ resolver: zodResolver(adjustSchema), defaultValues: { direction: 'CREDIT', amountRupees: 0, reason: '' } });
  const adjust = useAppMutation({ fn: (v: AdjustValues) => api.admin.payouts.adjust(technicianId, (v.direction === 'DEBIT' ? -1 : 1) * rupeesToPaise(v.amountRupees), v.reason), success: 'Adjustment recorded', invalidate: [['admin', 'payouts'], ['admin', 'technicians']], onSuccess: () => form.reset() });
  const t = tech.data; const s = earnings.data?.summary;
  const finance = can('payouts:edit');
  return (
    <>
      <PageHeader crumbs={[{ label: 'Payouts', to: '/payouts' }, { label: t?.name ?? 'Ledger' }]} title={<span className="flex items-center gap-3">{t && <Avatar name={t.name} src={t.avatarUrl} size="lg" />}{t?.name ?? 'Technician ledger'}</span>} description="Every credit, commission, adjustment and payout." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Available balance" value={formatMoney(s?.available ?? 0)} loading={earnings.isPending} />
        <Stat label="Pending (unsettled jobs)" value={formatMoney(s?.pending ?? 0)} loading={earnings.isPending} />
        <Stat label="Earned this month" value={formatMoney(s?.month ?? 0)} hint={`${s?.jobsCompleted ?? 0} jobs`} loading={earnings.isPending} />
        <Stat label="Commission deducted" value={formatMoney(s?.commissionDeducted ?? 0)} loading={earnings.isPending} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div>
          <LedgerTable rows={ledger.data?.items} loading={ledger.isPending} error={ledger.isError} onRetry={() => void ledger.refetch()} />
          <TablePagination page={page} total={ledger.data?.total} onPageChange={(p) => set({ page: p })} />
        </div>
        {finance ? (
          <Card className="h-fit">
            <CardHeader title="Manual adjustment" description="Credits or debits the balance with an audit trail." />
            {tech.isPending ? <SkeletonCard /> : (
              <form noValidate onSubmit={form.handleSubmit((v) => adjust.mutate(v))} className="flex flex-col gap-4">
                <SelectField label="Direction" required options={[{ value: 'CREDIT', label: 'Credit (add to balance)' }, { value: 'DEBIT', label: 'Debit (deduct from balance)' }]} {...form.register('direction')} />
                <MoneyField label="Amount" required error={form.formState.errors.amountRupees?.message} {...form.register('amountRupees')} />
                <TextareaField label="Reason" required rows={3} hint="Shown to the technician and in the audit log" error={form.formState.errors.reason?.message} {...form.register('reason')} />
                <Button type="submit" loading={adjust.isPending}>Record adjustment</Button>
              </form>
            )}
          </Card>
        ) : <InlineAlert tone="info" className="h-fit">Manual adjustments require the finance permission (payouts:edit).</InlineAlert>}
      </div>
    </>
  );
}
