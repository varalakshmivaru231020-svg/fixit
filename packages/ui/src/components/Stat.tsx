import * as React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '../lib/cn';
import { Skeleton } from './Skeleton';

export interface StatProps { label: string; value: React.ReactNode; delta?: number; deltaLabel?: string; icon?: React.ReactNode; hint?: string; loading?: boolean; className?: string; onClick?: () => void }
export function Stat({ label, value, delta, deltaLabel, icon, hint, loading, className, onClick }: StatProps) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cn('rounded-[var(--radius-lg)] border border-border bg-surface p-5 text-left shadow-xs', onClick && 'transition-shadow hover:shadow-md focus-visible:shadow-[var(--shadow-focus)] outline-none', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon && <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-secondary-soft text-secondary">{icon}</span>}
      </div>
      {loading ? <Skeleton className="mt-2 h-8 w-28" /> : <p className="mt-1 font-display text-2xl font-bold tabular-nums text-text md:text-3xl">{value}</p>}
      {(delta !== undefined || hint) && !loading && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          {delta !== undefined && (
            <span className={cn('inline-flex items-center gap-0.5 font-medium', delta >= 0 ? 'text-success-text' : 'text-danger-text')}>
              {delta >= 0 ? <TrendingUp className="h-3.5 w-3.5" aria-hidden /> : <TrendingDown className="h-3.5 w-3.5" aria-hidden />}
              <span className="sr-only">{delta >= 0 ? 'Up' : 'Down'}</span>{Math.abs(delta)}%
            </span>
          )}
          <span>{deltaLabel ?? hint}</span>
        </p>
      )}
    </Tag>
  );
}
