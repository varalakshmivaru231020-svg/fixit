import * as React from 'react';
import { cn } from '../lib/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> { padded?: boolean; interactive?: boolean; as?: 'div' | 'section' | 'article' }
export function Card({ className, padded = true, interactive, as: Tag = 'div', ...rest }: CardProps) {
  return <Tag className={cn('rounded-[var(--radius-lg)] border border-border bg-surface shadow-xs', padded && 'p-5', interactive && 'transition-shadow hover:shadow-md cursor-pointer', className)} {...rest} />;
}
export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <h3 className="font-display text-base font-semibold text-text">{title}</h3>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
export function SectionHeading({ title, description, action, level = 'h2', className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; level?: 'h1' | 'h2'; className?: string }) {
  const H = level;
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div>
        <H className={cn('font-display font-bold text-text', level === 'h1' ? 'text-2xl md:text-3xl' : 'text-xl')}>{title}</H>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}
