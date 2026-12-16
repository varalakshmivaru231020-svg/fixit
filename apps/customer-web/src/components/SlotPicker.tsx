import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { TimeSlot } from '@fixit/api-client';
import { EmptyState, ErrorState, Skeleton, cn, formatTime } from '@fixit/ui';
import { api } from '@/lib/api';
import { nextDays, toDateInput } from '@/lib/utils';

export interface SlotPickerProps { serviceIds: string[]; areaId?: string; value: { date: string; slot: TimeSlot | null }; onChange: (v: { date: string; slot: TimeSlot | null }) => void }
export function SlotPicker({ serviceIds, areaId, value, onChange }: SlotPickerProps) {
  const days = React.useMemo(() => nextDays(7), []);
  const date = value.date || toDateInput(days[0]!);
  const q = useQuery({ queryKey: ['catalogue', 'slots', serviceIds, date, areaId], queryFn: () => api.catalogue.slots(serviceIds, date, areaId), enabled: serviceIds.length > 0 });
  const fmtDay = (d: Date, i: number) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short' }));
  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Choose a date" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {days.map((d, i) => { const v = toDateInput(d); const sel = v === date; return (
          <button key={v} type="button" role="radio" aria-checked={sel} onClick={() => onChange({ date: v, slot: null })}
            className={cn('flex min-h-[64px] min-w-[72px] shrink-0 flex-col items-center justify-center rounded-[var(--radius-md)] border px-3 py-2 text-sm transition-colors outline-none focus-visible:shadow-[var(--shadow-focus)]', sel ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface hover:bg-surface-sunken')}>
            <span className={cn('text-xs', sel ? 'text-on-primary/80' : 'text-muted')}>{fmtDay(d, i)}</span>
            <span className="font-display text-lg font-bold">{d.getDate()}</span>
            <span className={cn('text-xs', sel ? 'text-on-primary/80' : 'text-muted')}>{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
          </button>
        ); })}
      </div>
      {q.isPending ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        : q.isError ? <ErrorState compact title="Could not load slots" onRetry={() => void q.refetch()} />
        : !q.data.length ? <EmptyState compact title="No slots on this day" description="Try another date. Our technicians work 8 am to 8 pm." />
        : (
          <div role="radiogroup" aria-label="Choose a time slot" className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {q.data.map((s) => { const sel = value.slot?.id === s.id; return (
              <button key={s.id} type="button" role="radio" aria-checked={sel} disabled={!s.available} onClick={() => onChange({ date, slot: s })}
                className={cn('flex min-h-[48px] flex-col items-center justify-center rounded-[var(--radius-md)] border px-2 py-1.5 text-sm transition-colors outline-none focus-visible:shadow-[var(--shadow-focus)] disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through', sel ? 'border-secondary bg-secondary-soft font-semibold text-primary' : 'border-border bg-surface hover:bg-surface-sunken')}>
                {formatTime(s.start)} – {formatTime(s.end)}
                {s.available && s.capacityLeft !== undefined && s.capacityLeft <= 2 && <span className="text-xs text-warning-text">{s.capacityLeft} left</span>}
              </button>
            ); })}
          </div>
        )}
    </div>
  );
}
