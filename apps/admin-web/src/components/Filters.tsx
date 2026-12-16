import * as React from 'react';
import { Button, NativeSelect, SearchInput, Pagination } from '@fixit/ui';
import { X } from 'lucide-react';
import { DEFAULT_PAGE_SIZE } from '@/lib/utils';

export function FilterBar({ children, onClear, hasFilters }: { children: React.ReactNode; onClear?: () => void; hasFilters?: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      {children}
      {onClear && hasFilters && <Button variant="ghost" size="sm" onClick={onClear} leftIcon={<X className="h-4 w-4" />}>Clear filters</Button>}
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options, className }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string }) {
  const id = React.useId();
  return (
    <div className={`flex min-w-[160px] flex-col gap-1 ${className ?? ''}`}>
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 text-sm">
        <option value="">All</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
    </div>
  );
}

export function FilterDate({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-sm outline-none focus:border-ring focus:shadow-[var(--shadow-focus)]" />
    </div>
  );
}

export function FilterSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [local, setLocal] = React.useState(value);
  React.useEffect(() => setLocal(value), [value]);
  React.useEffect(() => { const t = setTimeout(() => { if (local !== value) onChange(local); }, 350); return () => clearTimeout(t); }, [local, value, onChange]);
  return <div className="w-full sm:w-72"><SearchInput value={local} onChange={setLocal} placeholder={placeholder} /></div>;
}

export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void }) {
  return (<>
    <FilterDate label="From" value={from} onChange={(v) => onChange({ from: v, to })} />
    <FilterDate label="To" value={to} onChange={(v) => onChange({ from, to: v })} />
  </>);
}

export function TablePagination({ page, total, pageSize = DEFAULT_PAGE_SIZE, onPageChange }: { page: number; total: number | undefined; pageSize?: number; onPageChange: (p: number) => void }) {
  if (!total) return null;
  return <Pagination className="mt-4" page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />;
}
