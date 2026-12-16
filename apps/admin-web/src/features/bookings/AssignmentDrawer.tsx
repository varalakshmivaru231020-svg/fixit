import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, MapPin, Star } from 'lucide-react';
import type { Technician, TechnicianSuggestion } from '@fixit/api-client';
import { Avatar, Badge, Button, Drawer, EmptyState, ErrorState, SearchInput, Skeleton, Textarea, FormField, Tooltip, Tabs, cn } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { useDebounced } from '@/lib/utils';
import { bookingKeys } from './hooks';

export interface AssignmentDrawerProps { bookingId: string | null; open: boolean; onOpenChange: (o: boolean) => void; currentTechnicianId?: string | null; onAssigned?: () => void }

export function AssignmentDrawer({ bookingId, open, onOpenChange, currentTechnicianId, onAssigned }: AssignmentDrawerProps) {
  const [tab, setTab] = React.useState<'suggested' | 'manual'>('suggested');
  const [selected, setSelected] = React.useState<{ tech: Pick<Technician, 'id' | 'name'>; conflicts: string[] } | null>(null);
  const [note, setNote] = React.useState('');
  const [q, setQ] = React.useState('');
  const dq = useDebounced(q);
  React.useEffect(() => { if (!open) { setSelected(null); setNote(''); setQ(''); setTab('suggested'); } }, [open]);

  const suggestions = useQuery({ queryKey: bookingKeys.suggestions(bookingId ?? ''), queryFn: () => api.admin.bookings.suggestions(bookingId!), enabled: open && !!bookingId });
  const manual = useQuery({ queryKey: ['admin', 'technicians', 'search', dq], queryFn: () => api.admin.technicians.list({ q: dq, kycStatus: 'APPROVED', pageSize: 20 }), enabled: open && tab === 'manual' });

  const assign = useAppMutation({
    fn: (v: { technicianId: string; note?: string }) => api.admin.bookings.assign(bookingId!, v.technicianId, v.note || undefined),
    success: (b) => `${b.technician?.name ?? 'Technician'} assigned to ${b.reference}`,
    invalidate: [bookingKeys.all, ['admin', 'scheduling'], ['admin', 'dashboard']],
    onSuccess: () => { onOpenChange(false); onAssigned?.(); },
  });

  const blocked = !!selected && selected.conflicts.length > 0;
  const assignBtn = (
    <Button disabled={!selected || blocked} loading={assign.isPending} onClick={() => selected && assign.mutate({ technicianId: selected.tech.id, note })}>
      {currentTechnicianId ? 'Reassign' : 'Assign'}{selected ? ` ${selected.tech.name.split(' ')[0]}` : ''}
    </Button>
  );

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title={currentTechnicianId ? 'Reassign technician' : 'Assign technician'} description="Suggestions are ranked by skills, distance, rating and availability." locked={assign.isPending}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={assign.isPending}>Cancel</Button>
        {blocked ? <Tooltip content={<span>Cannot assign: {selected!.conflicts.join('; ')}</span>}><span tabIndex={0} className="inline-flex rounded-[var(--radius-md)]">{assignBtn}</span></Tooltip> : assignBtn}
      </>}>
      <Tabs variant="pills" aria-label="Assignment source" value={tab} onValueChange={(v) => setTab(v as 'suggested' | 'manual')} items={[{ value: 'suggested', label: 'Suggested', count: suggestions.data?.length }, { value: 'manual', label: 'Search all' }]} className="mb-4" />
      {tab === 'suggested' ? (
        suggestions.isPending ? <div className="flex flex-col gap-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        : suggestions.isError ? <ErrorState compact onRetry={() => void suggestions.refetch()} />
        : !suggestions.data?.length ? <EmptyState compact title="No suitable technicians right now" description="Try searching all technicians, or reschedule the booking." action={<Button variant="outline" size="sm" onClick={() => setTab('manual')}>Search all</Button>} />
        : <ul className="flex flex-col gap-2" role="radiogroup" aria-label="Suggested technicians">
            {suggestions.data.map((s) => <SuggestionRow key={s.technician.id} s={s} selected={selected?.tech.id === s.technician.id} current={s.technician.id === currentTechnicianId} onSelect={() => setSelected({ tech: s.technician, conflicts: s.conflicts })} />)}
          </ul>
      ) : (
        <div className="flex flex-col gap-3">
          <SearchInput value={q} onChange={setQ} placeholder="Search approved technicians by name or phone" />
          {manual.isPending ? <Skeleton className="h-40 w-full" /> : manual.isError ? <ErrorState compact onRetry={() => void manual.refetch()} />
            : !manual.data?.items.length ? <EmptyState compact title="No technicians match" description="Check the spelling or clear the search." />
            : <ul className="flex flex-col gap-2" role="radiogroup" aria-label="All technicians">
                {manual.data.items.map((t) => {
                  const conflicts = [...(!t.online ? ['Technician is offline'] : []), ...(!t.active ? ['Technician is suspended'] : []), ...(t.currentLoad >= 4 ? [`Already has ${t.currentLoad} jobs today`] : [])];
                  return <TechRow key={t.id} name={t.name} avatarUrl={t.avatarUrl} rating={t.rating} sub={`${t.skills.slice(0, 3).join(', ')} · ${t.jobsCompleted} jobs`} conflicts={conflicts} selected={selected?.tech.id === t.id} current={t.id === currentTechnicianId} onSelect={() => setSelected({ tech: t, conflicts })} />;
                })}
              </ul>}
        </div>
      )}
      <FormField label="Note to technician (optional)" htmlFor="assign-note" className="mt-5">
        <Textarea id="assign-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Gate code, parking, customer preference…" />
      </FormField>
    </Drawer>
  );
}

function SuggestionRow({ s, selected, current, onSelect }: { s: TechnicianSuggestion; selected: boolean; current: boolean; onSelect: () => void }) {
  return <TechRow name={s.technician.name} avatarUrl={s.technician.avatarUrl} rating={s.technician.rating} score={s.score} distanceKm={s.distanceKm} reasons={s.reasons} conflicts={s.conflicts} selected={selected} current={current} onSelect={onSelect} sub={`${s.technician.jobsCompleted} jobs · ${s.technician.currentLoad} today`} />;
}

function TechRow({ name, avatarUrl, rating, score, distanceKm, reasons = [], conflicts, selected, current, onSelect, sub }: { name: string; avatarUrl?: string | null; rating: number; score?: number; distanceKm?: number | null; reasons?: string[]; conflicts: string[]; selected: boolean; current: boolean; onSelect: () => void; sub: string }) {
  const hasConflict = conflicts.length > 0;
  return (
    <li>
      <button type="button" role="radio" aria-checked={selected} onClick={onSelect} data-testid={`tech-${name}`}
        className={cn('flex w-full items-start gap-3 rounded-[var(--radius-lg)] border p-3 text-left transition-colors outline-none focus-visible:shadow-[var(--shadow-focus)]', selected ? 'border-secondary bg-secondary-soft' : 'border-border hover:bg-surface-sunken', hasConflict && 'border-dashed')}>
        <Avatar name={name} src={avatarUrl} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{name}</span>
            {current && <Badge tone="info" size="sm">Current</Badge>}
            {score !== undefined && <Badge tone={score >= 80 ? 'success' : score >= 50 ? 'warning' : 'neutral'} size="sm">Score {Math.round(score)}</Badge>}
            <span className="inline-flex items-center gap-1 text-xs text-muted"><Star className="h-3 w-3 fill-accent text-accent" aria-hidden />{rating.toFixed(1)}</span>
            {distanceKm != null && <span className="inline-flex items-center gap-1 text-xs text-muted"><MapPin className="h-3 w-3" aria-hidden />{distanceKm.toFixed(1)} km</span>}
          </span>
          <span className="block text-xs text-muted">{sub}</span>
          {reasons.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1">{reasons.map((r) => <span key={r} className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs text-success-text"><CheckCircle2 className="h-3 w-3" aria-hidden />{r}</span>)}</span>}
          {hasConflict && <span className="mt-1.5 flex flex-wrap gap-1">{conflicts.map((c) => <span key={c} className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs text-danger-text"><AlertTriangle className="h-3 w-3" aria-hidden />{c}</span>)}</span>}
        </span>
      </button>
    </li>
  );
}
