import * as React from 'react';
import { AlertTriangle, Inbox, WifiOff } from 'lucide-react';
import { Button } from './Button';
import { cn } from '../lib/cn';

export interface EmptyStateProps { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode; className?: string; compact?: boolean }
export function EmptyState({ icon, title, description, action, className, compact }: EmptyStateProps) {
  return (
    <div role="status" className={cn('flex flex-col items-center justify-center text-center', compact ? 'py-8' : 'py-16', className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-sunken text-subtle">{icon ?? <Inbox className="h-7 w-7" aria-hidden />}</div>
      <h3 className="font-display text-base font-semibold text-text">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps { title?: string; description?: string; onRetry?: () => void; className?: string; compact?: boolean; offline?: boolean }
export function ErrorState({ title, description, onRetry, className, compact, offline }: ErrorStateProps) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center text-center', compact ? 'py-8' : 'py-16', className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-danger-soft text-danger-text">
        {offline ? <WifiOff className="h-7 w-7" aria-hidden /> : <AlertTriangle className="h-7 w-7" aria-hidden />}
      </div>
      <h3 className="font-display text-base font-semibold text-text">{title ?? (offline ? 'You are offline' : 'Something went wrong')}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{description ?? (offline ? 'Check your connection and try again.' : 'We could not load this. Please try again.')}</p>
      {onRetry && <Button variant="outline" className="mt-5" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function InlineAlert({ tone = 'info', title, children, className }: { tone?: 'info' | 'success' | 'warning' | 'danger'; title?: string; children?: React.ReactNode; className?: string }) {
  const map = { info: 'bg-info-soft text-info-text border-info/30', success: 'bg-success-soft text-success-text border-success/30', warning: 'bg-warning-soft text-warning-text border-warning/40', danger: 'bg-danger-soft text-danger-text border-danger/30' };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-[var(--radius-md)] border px-4 py-3 text-sm', map[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && 'mt-0.5')}>{children}</div>}
    </div>
  );
}
