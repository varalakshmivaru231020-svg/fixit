import * as React from 'react';
import { cn } from '../lib/cn';
import { statusMeta, type Tone } from '../lib/status';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-sunken text-muted',
  info: 'bg-info-soft text-info-text',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
  accent: 'bg-accent-soft text-accent-text',
  purple: 'bg-purple-soft text-purple-text',
};
const dots: Record<Tone, string> = {
  neutral: 'bg-subtle', info: 'bg-info', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', accent: 'bg-accent', purple: 'bg-purple',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> { tone?: Tone; dot?: boolean; size?: 'sm' | 'md' }
export function Badge({ tone = 'neutral', dot, size = 'md', className, children, ...rest }: BadgeProps) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap', size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs', tones[tone], className)} {...rest}>
      {dot && <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', dots[tone])} />}
      {children}
    </span>
  );
}

/** Renders any canonical status code (booking, payment, KYC, payout, order) with its label and tone. */
export function StatusBadge({ status, className, size }: { status: string; className?: string; size?: 'sm' | 'md' }) {
  const meta = statusMeta[status] ?? { label: status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), tone: 'neutral' as Tone };
  return <Badge tone={meta.tone} dot size={size} className={className}>{meta.label}</Badge>;
}
