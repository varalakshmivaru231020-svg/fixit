import * as React from 'react';
import { ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, Legend } from 'recharts';
import { chartPalette } from '@fixit/design-tokens';
import type { SeriesPoint } from '@fixit/api-client';
import { formatMoney, formatDate, Skeleton, ErrorState, EmptyState, cn } from '@fixit/ui';

export type ChartKind = 'line' | 'area' | 'bar';
export interface SeriesChartProps { data: SeriesPoint[] | undefined; kind?: ChartKind; money?: boolean; loading?: boolean; error?: boolean; onRetry?: () => void; height?: number; label?: string; secondaryLabel?: string }

const fmtAxis = (money: boolean) => (v: number) => money ? `₹${Math.round(v / 100).toLocaleString('en-IN')}` : String(v);

export function SeriesChart({ data, kind = 'area', money, loading, error, onRetry, height = 260, label = 'Value', secondaryLabel = 'Secondary' }: SeriesChartProps) {
  if (loading) return <div style={{ height }} className="w-full"><Skeleton className="h-full w-full" /></div>;
  if (error) return <ErrorState compact onRetry={onRetry} />;
  if (!data?.length) return <EmptyState compact title="No data for this range" description="Try a wider date range." />;
  const rows = data.map((d) => ({ ...d, label: formatDate(d.date, { day: 'numeric', month: 'short' }) }));
  const hasSecondary = rows.some((r) => r.secondary !== undefined);
  const tip = (v: unknown, name: unknown) => [typeof v === 'number' ? (money ? formatMoney(v) : v.toLocaleString('en-IN')) : String(v ?? ''), String(name ?? '')] as [string, string];
  const common = { data: rows, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  const axes = (<>
    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
    <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} minTickGap={24} />
    <YAxis tick={{ fontSize: 12, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} tickFormatter={fmtAxis(!!money)} width={money ? 64 : 36} />
    <RTooltip formatter={tip} contentStyle={{ borderRadius: 10, borderColor: 'var(--color-border)', fontSize: 12 }} />
    {hasSecondary && <Legend wrapperStyle={{ fontSize: 12 }} />}
  </>);
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={`${label} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'bar' ? (
          <BarChart {...common}>{axes}
            <Bar dataKey="value" name={label} fill={chartPalette[1]} radius={[4, 4, 0, 0]} />
            {hasSecondary && <Bar dataKey="secondary" name={secondaryLabel} fill={chartPalette[2]} radius={[4, 4, 0, 0]} />}
          </BarChart>
        ) : kind === 'line' ? (
          <LineChart {...common}>{axes}
            <Line type="monotone" dataKey="value" name={label} stroke={chartPalette[0]} strokeWidth={2} dot={false} />
            {hasSecondary && <Line type="monotone" dataKey="secondary" name={secondaryLabel} stroke={chartPalette[2]} strokeWidth={2} dot={false} />}
          </LineChart>
        ) : (
          <AreaChart {...common}>{axes}
            <defs><linearGradient id="fxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartPalette[1]} stopOpacity={0.35} /><stop offset="100%" stopColor={chartPalette[1]} stopOpacity={0} /></linearGradient></defs>
            <Area type="monotone" dataKey="value" name={label} stroke={chartPalette[1]} strokeWidth={2} fill="url(#fxArea)" />
            {hasSecondary && <Area type="monotone" dataKey="secondary" name={secondaryLabel} stroke={chartPalette[2]} strokeWidth={2} fill="none" />}
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal "bar list": label, bar proportional to max, formatted value. */
export function BarList({ items, loading, className }: { items: { key: string; label: string; value: number; display: string; sub?: string }[] | undefined; loading?: boolean; className?: string }) {
  if (loading) return <div className="flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>;
  if (!items?.length) return <EmptyState compact title="Nothing to show yet" />;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className={cn('flex flex-col gap-3', className)}>
      {items.map((it, i) => (
        <li key={it.key} className="text-sm">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="truncate font-medium text-text">{it.label}</span>
            <span className="shrink-0 tabular-nums text-muted">{it.display}{it.sub && <span className="ml-1 text-xs">· {it.sub}</span>}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            <div className="h-full rounded-full transition-[width] duration-[var(--duration-slow)]" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, background: chartPalette[i % chartPalette.length] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
