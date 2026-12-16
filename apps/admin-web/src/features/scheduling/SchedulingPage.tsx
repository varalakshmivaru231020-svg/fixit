import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, UserPlus } from 'lucide-react';
import type { Booking } from '@fixit/api-client';
import { Avatar, Badge, Button, Card, Drawer, EmptyState, ErrorState, IconButton, KeyValue, Skeleton, StatusBadge, formatDateTime, formatMoney, formatTime, statusMeta, cn } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, toDateInput, addDays, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSelect } from '@/components/Filters';
import { useCategoryOptions } from '@/features/bookings/hooks';
import { AssignmentDrawer } from '@/features/bookings/AssignmentDrawer';

const START = 8, END = 20, HOURS = Array.from({ length: END - START }, (_, i) => START + i);

export default function SchedulingPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const { params, set } = useListParams(['date', 'categoryId', 'areaId'] as const, { date: toDateInput() });
  const date = params.date || toDateInput();
  const [openJob, setOpenJob] = React.useState<Booking | null>(null);
  const [assignFor, setAssignFor] = React.useState<string | null>(null);
  const cats = useCategoryOptions();
  const areas = useQuery({ queryKey: ['admin', 'catalogue', 'areas'], queryFn: () => api.admin.catalogue.areas(), staleTime: 300_000 });
  const board = useQuery({ queryKey: ['admin', 'scheduling', 'board', date, params.categoryId, params.areaId], queryFn: () => api.admin.scheduling.board(date, { categoryId: params.categoryId || undefined, areaId: params.areaId || undefined }), refetchInterval: 60_000 });

  const shift = (n: number) => set({ date: toDateInput(addDays(new Date(date), n)) });
  const pos = (b: Booking) => {
    const s = new Date(b.scheduledStart), e = new Date(b.scheduledEnd);
    const sh = s.getHours() + s.getMinutes() / 60, eh = e.getHours() + e.getMinutes() / 60;
    const left = Math.max(0, (sh - START) / (END - START)) * 100;
    const width = Math.max(4, (Math.min(END, eh) - Math.max(START, sh)) / (END - START) * 100);
    return { left: `${left}%`, width: `${width}%` };
  };
  const tone = (s: string) => ({ info: 'bg-info-soft text-info-text border-info/40', success: 'bg-success-soft text-success-text border-success/40', warning: 'bg-warning-soft text-warning-text border-warning/40', danger: 'bg-danger-soft text-danger-text border-danger/40', accent: 'bg-accent-soft text-text border-accent/60', purple: 'bg-purple-soft text-purple-text border-purple/40', neutral: 'bg-surface-sunken text-muted border-border' }[statusMeta[s]?.tone ?? 'neutral']);

  return (
    <>
      <PageHeader title="Scheduling board" description="Day view of every technician's jobs. Click a block for details." crumbs={[{ label: 'Bookings', to: '/bookings' }, { label: 'Scheduling' }]}
        actions={<div className="flex items-center gap-2">
          <IconButton label="Previous day" variant="outline" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></IconButton>
          <label className="sr-only" htmlFor="board-date">Date</label>
          <input id="board-date" type="date" value={date} onChange={(e) => set({ date: e.target.value })} className="h-11 rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-sm" />
          <IconButton label="Next day" variant="outline" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></IconButton>
          <Button variant="ghost" onClick={() => set({ date: toDateInput() })}>Today</Button>
        </div>} />
      <FilterBar hasFilters={!!(params.categoryId || params.areaId)} onClear={() => set({ categoryId: undefined, areaId: undefined })}>
        <FilterSelect label="Category" value={params.categoryId} onChange={(v) => set({ categoryId: v })} options={cats.data ?? []} />
        <FilterSelect label="Area" value={params.areaId} onChange={(v) => set({ areaId: v })} options={areas.data?.map((a) => ({ value: a.id, label: a.name })) ?? []} />
      </FilterBar>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card padded={false} className="overflow-hidden">
          {board.isPending ? <div className="p-4"><Skeleton className="mb-3 h-8 w-full" />{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="mb-2 h-14 w-full" />)}</div>
            : board.isError ? <ErrorState compact onRetry={() => void board.refetch()} />
            : !board.data.technicians.length ? <EmptyState compact title="No technicians match these filters" description="Clear the filters or pick another day." />
            : (
              <div className="overflow-x-auto">
                <div className="min-w-[900px]">
                  <div className="grid grid-cols-[200px_1fr] border-b border-border bg-surface-sunken text-xs font-semibold uppercase tracking-wide text-muted">
                    <div className="px-4 py-2">Technician</div>
                    <div className="grid" style={{ gridTemplateColumns: `repeat(${HOURS.length}, minmax(0, 1fr))` }}>{HOURS.map((h) => <div key={h} className="border-l border-border px-1 py-2 text-center tabular-nums">{h % 12 || 12}{h < 12 ? 'am' : 'pm'}</div>)}</div>
                  </div>
                  {board.data.technicians.map((t) => (
                    <div key={t.id} className="grid grid-cols-[200px_1fr] border-b border-border last:border-b-0">
                      <div className="flex items-center gap-2 px-4 py-3">
                        <Avatar name={t.name} src={t.avatarUrl} size="sm" />
                        <div className="min-w-0"><button type="button" onClick={() => can('technicians:view') && nav(`/technicians/${t.id}`)} className="block truncate text-sm font-medium hover:underline">{t.name}</button><span className={cn('inline-flex items-center gap-1 text-xs', t.online ? 'text-success-text' : 'text-muted')}><span className={cn('h-1.5 w-1.5 rounded-full', t.online ? 'bg-success' : 'bg-border-strong')} aria-hidden />{t.online ? 'Online' : 'Offline'} · {t.jobs.length} job{t.jobs.length === 1 ? '' : 's'}</span></div>
                      </div>
                      <div className="relative h-16">
                        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${HOURS.length}, minmax(0, 1fr))` }} aria-hidden>{HOURS.map((h) => <div key={h} className="border-l border-border/70" />)}</div>
                        {t.jobs.map((j) => (
                          <button key={j.id} type="button" onClick={() => setOpenJob(j)} style={pos(j)} title={`${j.reference} · ${j.items[0]?.serviceName ?? ''} · ${formatTime(j.scheduledStart)}`}
                            className={cn('absolute top-2 h-12 overflow-hidden rounded-[var(--radius-sm)] border px-2 text-left text-xs leading-tight shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:shadow-[var(--shadow-focus)]', tone(j.status))}>
                            <span className="block truncate font-semibold">{j.items[0]?.serviceName ?? j.reference}</span>
                            <span className="block truncate">{formatTime(j.scheduledStart)} · {j.address.area}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between"><h3 className="font-display text-base font-semibold">Unassigned</h3>{board.data && <Badge tone={board.data.unassigned.length ? 'warning' : 'success'}>{board.data.unassigned.length}</Badge>}</div>
          {board.isPending ? <Skeleton className="h-40 w-full" /> : board.isError ? null : !board.data.unassigned.length ? <EmptyState compact title="Nothing waiting" description="All bookings for this day have a technician." /> : (
            <ul className="flex flex-col gap-2">
              {board.data.unassigned.map((b) => (
                <li key={b.id} className="rounded-[var(--radius-md)] border border-dashed border-warning/60 bg-warning-soft/40 p-3">
                  <button type="button" onClick={() => setOpenJob(b)} className="block w-full text-left"><span className="block text-sm font-medium">{b.items[0]?.serviceName ?? b.reference}</span><span className="block text-xs text-muted">{formatTime(b.scheduledStart)} – {formatTime(b.scheduledEnd)} · {b.address.area}</span></button>
                  {can('bookings:edit') && <Button size="sm" className="mt-2" fullWidth leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setAssignFor(b.id)}>Assign</Button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Drawer open={!!openJob} onOpenChange={(o) => !o && setOpenJob(null)} title={openJob?.reference ?? ''} description={openJob ? formatDateTime(openJob.scheduledStart) : undefined}
        footer={openJob && <>
          {can('bookings:edit') && !['COMPLETED', 'CANCELLED'].includes(openJob.status) && <Button variant="outline" onClick={() => { setAssignFor(openJob.id); }}>{openJob.technician ? 'Reassign' : 'Assign'}</Button>}
          <Button onClick={() => nav(`/bookings/${openJob.id}`)}>Open booking</Button>
        </>}>
        {openJob && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2"><StatusBadge status={openJob.status} /><StatusBadge status={openJob.paymentStatus} size="sm" /></div>
            <KeyValue columns={2} items={[
              { label: 'Customer', value: `${openJob.customer.name} · ${openJob.customer.phone}` },
              { label: 'Technician', value: openJob.technician?.name ?? 'Unassigned' },
              { label: 'Services', value: openJob.items.map((i) => `${i.serviceName}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(', ') },
              { label: 'Window', value: `${formatTime(openJob.scheduledStart)} – ${formatTime(openJob.scheduledEnd)}` },
              { label: 'Address', value: `${openJob.address.line1}, ${openJob.address.area}, ${openJob.address.pincode}` },
              { label: 'Payment', value: `${titleCase(openJob.paymentMethod)} · ${formatMoney(openJob.breakdown.total)}` },
            ]} />
            {openJob.instructions && <p className="rounded-[var(--radius-md)] bg-accent-soft p-3 text-sm">“{openJob.instructions}”</p>}
          </div>
        )}
      </Drawer>
      <AssignmentDrawer bookingId={assignFor} open={!!assignFor} currentTechnicianId={openJob?.technician?.id} onOpenChange={(o) => !o && setAssignFor(null)} onAssigned={() => setOpenJob(null)} />
    </>
  );
}
