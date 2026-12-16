import * as React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, CheckCircle2, Eye, FileText, Pencil, RotateCcw, ShieldCheck, Wallet } from 'lucide-react';
import type { Booking, KycDocument, LedgerEntry, Payout, Review, Technician } from '@fixit/api-client';
import { Avatar, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, InlineAlert, KeyValue, Modal, Rating, Skeleton, Stat, StatusBadge, Tabs, Textarea, FormField, fieldA11y, formatDate, formatDateTime, formatMoney, formatTime, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { DEFAULT_PAGE_SIZE, errorMessage, titleCase, toDateInput } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { ReasonDialog } from '@/components/ReasonDialog';
import { TablePagination } from '@/components/Filters';
import { SelectField, TextareaField } from '@/components/Fields';
import { TechnicianForm } from './TechnicianForm';
import { kycReviewSchema, type KycReviewValues, type TechnicianValues } from './schemas';

const TABS = [{ value: 'profile', label: 'Profile' }, { value: 'kyc', label: 'KYC documents' }, { value: 'jobs', label: 'Jobs' }, { value: 'reviews', label: 'Reviews' }, { value: 'earnings', label: 'Earnings & ledger' }, { value: 'payouts', label: 'Payouts' }, { value: 'schedule', label: 'Schedule' }];
const key = (id: string) => ['admin', 'technicians', 'detail', id] as const;

export default function TechnicianDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: key(id), queryFn: () => api.admin.technicians.get(id) });
  return <QueryState query={q}>{(t) => <Detail t={t} />}</QueryState>;
}

function Detail({ t }: { t: Technician }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'profile';
  const setTab = (v: string) => setSp((p) => { const n = new URLSearchParams(p); n.set('tab', v); n.delete('page'); return n; }, { replace: true });
  const [confirm, setConfirm] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const status = useAppMutation({ fn: (v: { action: 'SUSPEND' | 'REACTIVATE'; reason: string }) => api.admin.technicians.setStatus(t.id, v.action, v.reason), success: (x) => x.active ? 'Technician reactivated' : 'Technician suspended', invalidate: [['admin', 'technicians'], ['admin', 'dashboard']], onSuccess: () => setConfirm(false) });
  const update = useAppMutation({ fn: (v: TechnicianValues) => api.admin.technicians.update(t.id, { name: v.name, email: v.email || undefined, skills: v.skills, categoryIds: v.categoryIds, serviceAreaIds: v.serviceAreaIds, experienceYears: v.experienceYears }), success: 'Profile updated', invalidate: [['admin', 'technicians']], onSuccess: () => setEditing(false) });
  const edit = can('technicians:edit');
  const kycPending = t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW';

  return (
    <>
      <PageHeader crumbs={[{ label: 'Technicians', to: '/technicians' }, { label: t.name }]}
        title={<span className="flex flex-wrap items-center gap-3"><Avatar name={t.name} src={t.avatarUrl} size="lg" />{t.name}<StatusBadge status={t.kycStatus} />{!t.active ? <StatusBadge status="SUSPENDED" size="sm" /> : <StatusBadge status={t.online ? 'ONLINE' : 'OFFLINE'} size="sm" />}</span>}
        description={`${t.phone} · Joined ${formatDate(t.joinedAt)} · ${t.jobsCompleted} jobs completed`}
        actions={<>
          {kycPending && can('technicians:approve') && <Button leftIcon={<ShieldCheck className="h-4 w-4" />} onClick={() => setTab('kyc')}>Review KYC</Button>}
          {can('payouts:view') && <Button variant="outline" leftIcon={<Wallet className="h-4 w-4" />} onClick={() => nav(`/payouts/ledger/${t.id}`)}>Ledger</Button>}
          {edit && <Button variant={t.active ? 'danger' : 'primary'} leftIcon={t.active ? <Ban className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />} onClick={() => setConfirm(true)}>{t.active ? 'Suspend' : 'Reactivate'}</Button>}
        </>} />
      {t.rejectionReason && t.kycStatus === 'REJECTED' && <InlineAlert tone="danger" title="KYC rejected" className="mb-4">{t.rejectionReason}</InlineAlert>}
      <Tabs aria-label="Technician sections" value={tab} onValueChange={setTab} items={TABS} className="mb-4" />

      {tab === 'profile' && (
        editing ? <Card className="max-w-3xl"><CardHeader title="Edit profile" description="Skills, categories and areas drive assignment suggestions." /><TechnicianForm hidePhone defaultValues={{ name: t.name, phone: t.phone, email: t.email ?? '', experienceYears: t.experienceYears, skills: t.skills, categoryIds: t.categoryIds, serviceAreaIds: t.serviceAreaIds }} onSubmit={(v) => update.mutate(v)} submitting={update.isPending} onCancel={() => setEditing(false)} /></Card> : (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2"><CardHeader title="Profile" action={edit && <Button size="sm" variant="outline" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>} />
              <KeyValue columns={2} items={[
                { label: 'Phone', value: t.phone }, { label: 'Email', value: t.email ?? '—' }, { label: 'Experience', value: `${t.experienceYears} years` }, { label: 'Rating', value: <Rating value={t.rating} count={t.ratingCount} size="md" /> },
                { label: 'Skills', value: <span className="flex flex-wrap gap-1">{t.skills.map((s) => <Badge key={s} size="sm">{s}</Badge>)}</span> },
                { label: 'Jobs this month', value: t.jobsThisMonth }, { label: 'Current load (today)', value: `${t.currentLoad} jobs` }, { label: 'Last active', value: t.lastActiveAt ? formatDateTime(t.lastActiveAt) : '—' },
              ]} />
              <AreaNames categoryIds={t.categoryIds} areaIds={t.serviceAreaIds} />
            </Card>
            <Card><CardHeader title="Bank account" />
              {t.bank ? <KeyValue columns={1} items={[{ label: 'Account holder', value: t.bank.accountHolder }, { label: 'Account', value: t.bank.accountNumberMasked }, { label: 'IFSC', value: t.bank.ifsc }, { label: 'Verified', value: t.bank.verified ? <Badge tone="success" size="sm">Verified</Badge> : <Badge tone="warning" size="sm">Not verified</Badge> }]} /> : <p className="text-sm text-muted">No bank account added yet. The technician adds it from their app.</p>}
            </Card>
          </div>
        )
      )}
      {tab === 'kyc' && <KycTab t={t} />}
      {tab === 'jobs' && <JobsTab id={t.id} />}
      {tab === 'reviews' && <ReviewsTab id={t.id} />}
      {tab === 'earnings' && <EarningsTab id={t.id} />}
      {tab === 'payouts' && <PayoutsTab id={t.id} />}
      {tab === 'schedule' && <ScheduleTab id={t.id} />}

      <ReasonDialog open={confirm} onOpenChange={setConfirm} title={t.active ? `Suspend ${t.name}?` : `Reactivate ${t.name}?`} description={t.active ? 'They will stop receiving jobs immediately. Active jobs must be reassigned.' : 'They will be able to go online and receive jobs again.'} confirmLabel={t.active ? 'Suspend' : 'Reactivate'} destructive={t.active} loading={status.isPending} onConfirm={(reason) => status.mutate({ action: t.active ? 'SUSPEND' : 'REACTIVATE', reason })} />
    </>
  );
}

function AreaNames({ categoryIds, areaIds }: { categoryIds: string[]; areaIds: string[] }) {
  const cats = useQuery({ queryKey: ['admin', 'catalogue', 'categories'], queryFn: () => api.admin.catalogue.categories(), staleTime: 300_000 });
  const areas = useQuery({ queryKey: ['admin', 'catalogue', 'areas'], queryFn: () => api.admin.catalogue.areas(), staleTime: 300_000 });
  return (
    <div className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2 text-sm">
      <div><p className="text-muted">Categories</p><p className="mt-0.5 font-medium">{cats.data ? cats.data.filter((c) => categoryIds.includes(c.id)).map((c) => c.name).join(', ') || '—' : <Skeleton className="h-4 w-32" />}</p></div>
      <div><p className="text-muted">Service areas</p><p className="mt-0.5 font-medium">{areas.data ? areas.data.filter((a) => areaIds.includes(a.id)).map((a) => a.name).join(', ') || '—' : <Skeleton className="h-4 w-32" />}</p></div>
    </div>
  );
}

const DOC_LABEL: Record<KycDocument['type'], string> = { AADHAAR: 'Aadhaar', PAN: 'PAN card', DRIVING_LICENCE: 'Driving licence', ADDRESS_PROOF: 'Address proof', CERTIFICATE: 'Trade certificate', PHOTO: 'Profile photo' };

function KycTab({ t }: { t: Technician }) {
  const { can } = useAuth();
  const [preview, setPreview] = React.useState<{ doc: KycDocument; url: string } | null>(null);
  const [loadingDoc, setLoadingDoc] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const form = useForm<KycReviewValues>({ resolver: zodResolver(kycReviewSchema), defaultValues: { decision: 'APPROVED', reason: '', documents: t.kycDocuments.map((d) => ({ id: d.id, status: d.status, note: d.note ?? '' })) } });
  const { fields } = useFieldArray({ control: form.control, name: 'documents' });
  const decision = form.watch('decision');
  const review = useAppMutation({ fn: (v: KycReviewValues) => api.admin.technicians.reviewKyc(t.id, v.decision, v.reason || undefined, v.documents.filter((d) => d.status !== 'PENDING').map((d) => ({ id: d.id, status: d.status as 'VERIFIED' | 'REJECTED', note: d.note || undefined }))), success: (x) => x.kycStatus === 'APPROVED' ? `${x.name} approved and can now go online` : `${x.name}'s KYC rejected`, invalidate: [['admin', 'technicians'], ['admin', 'dashboard']] });
  const open = async (doc: KycDocument) => {
    setLoadingDoc(doc.id); setErr(null);
    try { const { url } = await api.admin.technicians.kycDocumentUrl(t.id, doc.id); setPreview({ doc, url }); } catch (e) { setErr(errorMessage(e)); } finally { setLoadingDoc(null); }
  };
  const canReview = can('technicians:approve') && (t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW' || t.kycStatus === 'REJECTED');
  const isImg = (name: string) => /\.(png|jpe?g|webp|gif)$/i.test(name);

  if (!t.kycDocuments.length) return <Card><EmptyState compact icon={<FileText className="h-7 w-7" />} title="No documents uploaded yet" description="The technician uploads KYC documents from their app." /></Card>;
  return (
    <form noValidate onSubmit={form.handleSubmit((v) => review.mutate(v))} className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2" padded={false}>
        <CardHeader className="px-5 pt-5" title="Documents" description="Open each document, then mark it verified or rejected." />
        {err && <InlineAlert tone="danger" className="mx-5 mb-3">{err}</InlineAlert>}
        <ul className="divide-y divide-border">
          {fields.map((f, i) => {
            const doc = t.kycDocuments[i]!;
            const st = form.watch(`documents.${i}.status`);
            return (
              <li key={f.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-start">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-surface-sunken text-subtle"><FileText className="h-5 w-5" /></span>
                  <div className="min-w-0"><p className="font-medium">{DOC_LABEL[doc.type]}</p><p className="truncate text-xs text-muted">{doc.fileName} · uploaded {formatDate(doc.uploadedAt)}</p>
                    <Button type="button" size="sm" variant="link" className="mt-1" leftIcon={<Eye className="h-4 w-4" />} loading={loadingDoc === doc.id} onClick={() => void open(doc)}>View document</Button>
                  </div>
                </div>
                <div className="flex w-full flex-col gap-2 md:w-72">
                  <SelectField label="Verdict" disabled={!canReview} options={[{ value: 'PENDING', label: 'Not checked' }, { value: 'VERIFIED', label: 'Verified' }, { value: 'REJECTED', label: 'Rejected' }]} {...form.register(`documents.${i}.status`)} />
                  {st === 'REJECTED' && <TextareaField label="Note to technician" rows={2} placeholder="Blurry, expired, name mismatch…" disabled={!canReview} {...form.register(`documents.${i}.note`)} />}
                  {st === 'VERIFIED' && <p className="inline-flex items-center gap-1 text-xs text-success-text"><CheckCircle2 className="h-3.5 w-3.5" />Verified</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Decision" description={`Current status: ${t.kycStatus.replace(/_/g, ' ').toLowerCase()}`} />
        {canReview ? (
          <div className="flex flex-col gap-4">
            <Controller control={form.control} name="decision" render={({ field }) => (
              <FormField label="Outcome" htmlFor="decision" required error={form.formState.errors.decision?.message}>
                <div className="grid grid-cols-2 gap-2">
                  {(['APPROVED', 'REJECTED'] as const).map((d) => <button key={d} type="button" role="radio" aria-checked={field.value === d} onClick={() => field.onChange(d)} className={`h-11 rounded-[var(--radius-md)] border text-sm font-medium ${field.value === d ? (d === 'APPROVED' ? 'border-success bg-success-soft text-success-text' : 'border-danger bg-danger-soft text-danger-text') : 'border-border hover:bg-surface-sunken'}`}>{d === 'APPROVED' ? 'Approve' : 'Reject'}</button>)}
                </div>
              </FormField>
            )} />
            {decision === 'REJECTED' && <FormField label="Reason shown to technician" htmlFor="kyc-reason" required error={form.formState.errors.reason?.message}><Textarea {...fieldA11y('kyc-reason', form.formState.errors.reason?.message)} rows={3} {...form.register('reason')} /></FormField>}
            <Button type="submit" variant={decision === 'REJECTED' ? 'danger' : 'primary'} loading={review.isPending} fullWidth>{decision === 'APPROVED' ? 'Approve technician' : 'Reject KYC'}</Button>
            <p className="text-xs text-muted">Approval requires every document to be marked verified.</p>
          </div>
        ) : <p className="text-sm text-muted">{can('technicians:approve') ? 'This KYC has already been decided.' : 'You do not have permission to approve technicians.'}</p>}
      </Card>
      <Modal open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title={preview ? DOC_LABEL[preview.doc.type] : ''} description={preview?.doc.fileName} size="lg"
        footer={preview && <Button variant="outline" onClick={() => window.open(preview.url, '_blank', 'noopener')}>Open in new tab</Button>}>
        {preview && (isImg(preview.doc.fileName) ? <div className="aspect-[4/3] w-full overflow-hidden rounded-[var(--radius-md)] bg-surface-sunken"><img src={preview.url} alt={preview.doc.fileName} className="h-full w-full object-contain" /></div> : <iframe title={preview.doc.fileName} src={preview.url} className="aspect-[4/3] w-full rounded-[var(--radius-md)] border border-border" />)}
        <p className="mt-2 text-xs text-muted">Signed link, expires shortly.</p>
      </Modal>
    </form>
  );
}

function usePage() { const [sp, setSp] = useSearchParams(); const page = Math.max(1, Number(sp.get('page')) || 1); return { page, setPage: (p: number) => setSp((x) => { const n = new URLSearchParams(x); n.set('page', String(p)); return n; }) }; }

function JobsTab({ id }: { id: string }) {
  const nav = useNavigate(); const { page, setPage } = usePage();
  const q = useQuery({ queryKey: ['admin', 'technicians', id, 'jobs', page], queryFn: () => api.admin.technicians.jobs(id, { page, pageSize: DEFAULT_PAGE_SIZE }) });
  const cols: Column<Booking>[] = [
    { key: 'ref', header: 'Reference', cell: (b) => <span className="font-medium">{b.reference}</span> },
    { key: 'service', header: 'Service', cell: (b) => b.items.map((i) => i.serviceName).join(', ') },
    { key: 'customer', header: 'Customer', hideBelow: 'md', cell: (b) => b.customer.name },
    { key: 'when', header: 'Scheduled', cell: (b) => formatDateTime(b.scheduledStart) },
    { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.status} size="sm" /> },
    { key: 'earn', header: 'Technician share', align: 'right', hideBelow: 'lg', cell: (b) => b.commission ? formatMoney(b.commission.technician) : '—' },
  ];
  return <><DataTable columns={cols} rows={q.data?.items} rowKey={(b) => b.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={(b) => nav(`/bookings/${b.id}`)} empty={{ title: 'No jobs yet', description: 'Assigned bookings will appear here.' }} caption="Technician jobs" /><TablePagination page={page} total={q.data?.total} onPageChange={setPage} /></>;
}

function ReviewsTab({ id }: { id: string }) {
  const { page, setPage } = usePage();
  const q = useQuery({ queryKey: ['admin', 'technicians', id, 'reviews', page], queryFn: () => api.admin.technicians.reviews(id, { page, pageSize: DEFAULT_PAGE_SIZE }) });
  const cols: Column<Review>[] = [
    { key: 'rating', header: 'Rating', cell: (r) => <Rating value={r.rating} /> },
    { key: 'comment', header: 'Comment', cell: (r) => <span className="block max-w-md">{r.comment || <span className="text-muted">No comment</span>}</span> },
    { key: 'customer', header: 'Customer', hideBelow: 'md', cell: (r) => r.customerName },
    { key: 'service', header: 'Service', hideBelow: 'lg', cell: (r) => r.serviceName ?? '—' },
    { key: 'date', header: 'Date', cell: (r) => formatDate(r.createdAt) },
  ];
  return <><DataTable columns={cols} rows={q.data?.items} rowKey={(r) => r.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} empty={{ title: 'No reviews yet' }} caption="Technician reviews" /><TablePagination page={page} total={q.data?.total} onPageChange={setPage} /></>;
}

export function LedgerTable({ rows, loading, error, onRetry }: { rows: LedgerEntry[] | undefined; loading: boolean; error: boolean; onRetry: () => void }) {
  const cols: Column<LedgerEntry>[] = [
    { key: 'at', header: 'Date', cell: (l) => formatDateTime(l.at) },
    { key: 'type', header: 'Type', cell: (l) => <Badge size="sm" tone={l.type === 'CREDIT' || l.type === 'INCENTIVE' ? 'success' : l.type === 'PAYOUT' ? 'info' : l.type === 'ADJUSTMENT' ? 'warning' : 'neutral'}>{titleCase(l.type)}</Badge> },
    { key: 'desc', header: 'Description', cell: (l) => l.description },
    { key: 'amount', header: 'Amount', align: 'right', cell: (l) => <span className={l.amount < 0 ? 'text-danger-text' : 'text-success-text'}>{l.amount < 0 ? '−' : '+'}{formatMoney(Math.abs(l.amount))}</span> },
    { key: 'bal', header: 'Balance', align: 'right', hideBelow: 'md', cell: (l) => formatMoney(l.balanceAfter) },
  ];
  return <DataTable dense columns={cols} rows={rows} rowKey={(l) => l.id} loading={loading} error={error} onRetry={onRetry} empty={{ title: 'No ledger entries yet' }} caption="Ledger" />;
}

function EarningsTab({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'technicians', id, 'earnings'], queryFn: () => api.admin.technicians.earnings(id) });
  const s = q.data?.summary;
  return (
    <div className="flex flex-col gap-4">
      {q.isError ? <ErrorState compact onRetry={() => void q.refetch()} /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="This month" value={formatMoney(s?.month ?? 0)} hint={`${s?.jobsCompleted ?? 0} jobs`} loading={q.isPending} />
          <Stat label="Available for payout" value={formatMoney(s?.available ?? 0)} hint={`${formatMoney(s?.pending ?? 0)} pending`} loading={q.isPending} />
          <Stat label="Commission deducted" value={formatMoney(s?.commissionDeducted ?? 0)} loading={q.isPending} />
          <Stat label="Incentives" value={formatMoney(s?.incentives ?? 0)} loading={q.isPending} />
        </div>
      )}
      <LedgerTable rows={q.data?.ledger} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} />
    </div>
  );
}

function PayoutsTab({ id }: { id: string }) {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['admin', 'technicians', id, 'payouts'], queryFn: () => api.admin.technicians.payouts(id) });
  const cols: Column<Payout>[] = [
    { key: 'req', header: 'Requested', cell: (p) => formatDateTime(p.requestedAt) },
    { key: 'amount', header: 'Amount', align: 'right', cell: (p) => formatMoney(p.amount) },
    { key: 'bank', header: 'Bank', hideBelow: 'md', cell: (p) => p.bankMasked },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} size="sm" /> },
    { key: 'ref', header: 'Reference', hideBelow: 'lg', cell: (p) => p.reference ?? '—' },
  ];
  return <DataTable columns={cols} rows={q.data} rowKey={(p) => p.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} onRowClick={(p) => nav(`/payouts?open=${p.id}`)} empty={{ title: 'No payout requests yet' }} caption="Payouts" />;
}

function ScheduleTab({ id }: { id: string }) {
  const nav = useNavigate();
  const [date, setDate] = React.useState(toDateInput());
  const q = useQuery({ queryKey: ['admin', 'technicians', id, 'schedule', date], queryFn: () => api.admin.technicians.schedule(id, date) });
  return (
    <Card>
      <CardHeader title="Day schedule" action={<><label htmlFor="sched-date" className="sr-only">Date</label><input id="sched-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-sm" /></>} />
      {q.isPending ? <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div> : q.isError ? <ErrorState compact onRetry={() => void q.refetch()} /> : !q.data.length ? <EmptyState compact title="No jobs on this day" description="Pick another date or assign a booking." /> : (
        <ol className="flex flex-col divide-y divide-border">
          {q.data.slice().sort((a, b) => +new Date(a.scheduledStart) - +new Date(b.scheduledStart)).map((b) => (
            <li key={b.id}><button type="button" onClick={() => nav(`/bookings/${b.id}`)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-surface-sunken">
              <span className="w-28 shrink-0 text-sm font-medium tabular-nums">{formatTime(b.scheduledStart)} – {formatTime(b.scheduledEnd)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{b.items.map((i) => i.serviceName).join(', ')}</span><span className="block truncate text-xs text-muted">{b.reference} · {b.customer.name} · {b.address.area}</span></span>
              <StatusBadge status={b.status} size="sm" />
            </button></li>
          ))}
        </ol>
      )}
    </Card>
  );
}
