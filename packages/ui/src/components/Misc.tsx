import * as React from 'react';
import { ChevronRight, Search, Star } from 'lucide-react';
import { cn } from '../lib/cn';
import { Input } from './Input';

export function Breadcrumbs({ items }: { items: { label: string; href?: string; onClick?: () => void }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1">
              {last ? <span aria-current="page" className="font-medium text-text">{it.label}</span>
                : it.href ? <a href={it.href} className="hover:text-text">{it.label}</a>
                : <button type="button" onClick={it.onClick} className="hover:text-text">{it.label}</button>}
              {!last && <ChevronRight className="h-4 w-4 text-subtle" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className, ...rest }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; 'aria-label'?: string }) {
  return <Input type="search" aria-label={rest['aria-label'] ?? placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} leftAddon={<Search className="h-4 w-4" />} className={className} />;
}

export function Rating({ value, count, size = 'sm', className }: { value: number; count?: number; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-text', size === 'sm' ? 'text-xs' : 'text-sm', className)} aria-label={`Rated ${value.toFixed(1)} out of 5${count ? ` from ${count} reviews` : ''}`}>
      <Star className={cn('fill-accent text-accent', size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')} aria-hidden />
      <span className="font-medium tabular-nums">{value.toFixed(1)}</span>
      {count !== undefined && <span className="text-muted">({count})</span>}
    </span>
  );
}

export function StarPicker({ value, onChange, id }: { value: number; onChange: (v: number) => void; id?: string }) {
  const [hover, setHover] = React.useState(0);
  return (
    <div id={id} role="radiogroup" aria-label="Rating" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => onChange(n)}
          className="h-11 w-11 rounded-[var(--radius-md)] outline-none transition-transform hover:scale-110 focus-visible:shadow-[var(--shadow-focus)]">
          <Star className={cn('mx-auto h-8 w-8 transition-colors', (hover || value) >= n ? 'fill-accent text-accent' : 'text-border-strong')} />
        </button>
      ))}
    </div>
  );
}

export function Divider({ className, label }: { className?: string; label?: string }) {
  return label ? <div className={cn('flex items-center gap-3 text-xs uppercase tracking-wide text-subtle', className)}><span className="h-px flex-1 bg-border" />{label}<span className="h-px flex-1 bg-border" /></div>
    : <hr className={cn('border-0 border-t border-border', className)} />;
}

export function KeyValue({ items, className, columns = 1 }: { items: { label: string; value: React.ReactNode }[]; className?: string; columns?: 1 | 2 }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3 text-sm', columns === 2 && 'sm:grid-cols-2', className)}>
      {items.map((it) => <div key={it.label}><dt className="text-muted">{it.label}</dt><dd className="mt-0.5 font-medium text-text">{it.value ?? '—'}</dd></div>)}
    </dl>
  );
}

export interface TimelineEvent { title: string; at: string; by?: string; note?: string; tone?: 'neutral' | 'success' | 'danger' | 'info' }
export function Timeline({ events }: { events: TimelineEvent[] }) {
  const dot = { neutral: 'bg-border-strong', success: 'bg-success', danger: 'bg-danger', info: 'bg-secondary' };
  return (
    <ol className="relative ml-2 border-l border-border pl-5">
      {events.map((e, i) => (
        <li key={i} className="relative pb-5 last:pb-0">
          <span aria-hidden className={cn('absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-surface', dot[e.tone ?? 'neutral'])} />
          <p className="text-sm font-medium text-text">{e.title}</p>
          <p className="text-xs text-muted">{e.at}{e.by && ` · ${e.by}`}</p>
          {e.note && <p className="mt-1 text-sm text-muted">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'active' : 'todo';
        return (
          <li key={s} className="flex items-center gap-2" aria-current={state === 'active' ? 'step' : undefined}>
            <span className={cn('flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold', state === 'done' && 'bg-success text-white', state === 'active' && 'bg-primary text-on-primary', state === 'todo' && 'bg-surface-sunken text-muted')}>{i + 1}</span>
            <span className={cn('hidden sm:inline', state === 'active' ? 'font-medium text-text' : 'text-muted')}>{s}</span>
            {i < steps.length - 1 && <span aria-hidden className={cn('h-px w-6 sm:w-10', i < current ? 'bg-success' : 'bg-border')} />}
          </li>
        );
      })}
    </ol>
  );
}

export function Logo({ className, variant = 'dark', size = 'md' }: { className?: string; variant?: 'dark' | 'light'; size?: 'sm' | 'md' | 'lg' }) {
  const s = { sm: 'text-lg', md: 'text-2xl', lg: 'text-4xl' }[size];
  return (
    <span className={cn('font-display font-extrabold tracking-tight leading-none', s, variant === 'dark' ? 'text-text' : 'text-white', className)} aria-label="FixiT">
      Fixi<span className="text-accent">T</span>
    </span>
  );
}
