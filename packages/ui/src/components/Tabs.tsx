import * as React from 'react';
import { Tabs as RTabs } from 'radix-ui';
import { cn } from '../lib/cn';

export interface TabItem { value: string; label: React.ReactNode; count?: number; disabled?: boolean }
export interface TabsProps { items: TabItem[]; value: string; onValueChange: (v: string) => void; variant?: 'underline' | 'pills'; className?: string; 'aria-label'?: string }
/** Controlled tab strip. Render content yourself keyed by `value`. */
export function Tabs({ items, value, onValueChange, variant = 'underline', className, ...rest }: TabsProps) {
  return (
    <RTabs.Root value={value} onValueChange={onValueChange}>
      <RTabs.List aria-label={rest['aria-label']} className={cn('flex gap-1 overflow-x-auto', variant === 'underline' ? 'border-b border-border' : 'rounded-full bg-surface-sunken p-1 w-fit', className)}>
        {items.map((t) => (
          <RTabs.Trigger key={t.value} value={t.value} disabled={t.disabled}
            className={cn('inline-flex h-10 shrink-0 items-center gap-2 px-3 text-sm font-medium text-muted outline-none transition-colors focus-visible:shadow-[var(--shadow-focus)] disabled:opacity-50',
              variant === 'underline' ? '-mb-px border-b-2 border-transparent hover:text-text data-[state=active]:border-secondary data-[state=active]:text-text rounded-t-[var(--radius-sm)]'
                : 'h-9 rounded-full hover:text-text data-[state=active]:bg-surface data-[state=active]:text-text data-[state=active]:shadow-sm')}>
            {t.label}
            {t.count !== undefined && <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 text-xs tabular-nums text-muted">{t.count}</span>}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
    </RTabs.Root>
  );
}
