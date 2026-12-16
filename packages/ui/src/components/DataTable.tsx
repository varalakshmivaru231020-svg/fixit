import * as React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/cn';
import { Skeleton } from './Skeleton';
import { EmptyState, ErrorState } from './States';
import { Button } from './Button';
import { Checkbox } from './Checkbox';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  width?: string;
  /** Hide below this breakpoint on the desktop table. */
  hideBelow?: 'sm' | 'md' | 'lg';
}
export interface SortState { key: string; dir: 'asc' | 'desc' }
export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  sort?: SortState;
  onSortChange?: (s: SortState) => void;
  onRowClick?: (row: T) => void;
  empty?: { title: string; description?: string; action?: React.ReactNode };
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (s: Set<string>) => void;
  caption?: string;
  dense?: boolean;
  /** Mobile card renderer; falls back to a stacked label/value list. */
  mobileCard?: (row: T) => React.ReactNode;
}
const hide = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

export function DataTable<T>({ columns, rows, rowKey, loading, error, onRetry, sort, onSortChange, onRowClick, empty, selectable, selected, onSelectedChange, caption, dense, mobileCard }: DataTableProps<T>) {
  const allSelected = !!rows?.length && !!selected && rows.every((r) => selected.has(rowKey(r)));
  const toggleAll = () => {
    if (!rows || !onSelectedChange) return;
    onSelectedChange(allSelected ? new Set() : new Set(rows.map(rowKey)));
  };
  const toggle = (id: string) => {
    if (!selected || !onSelectedChange) return;
    const n = new Set(selected);
    if (n.has(id)) n.delete(id); else n.add(id);
    onSelectedChange(n);
  };
  const pad = dense ? 'px-3 py-2' : 'px-4 py-3';

  if (error) return <div className="rounded-[var(--radius-lg)] border border-border bg-surface"><ErrorState compact onRetry={onRetry} /></div>;

  return (
    <div className="overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">
      {/* Mobile: cards */}
      <div className="md:hidden">
        {loading ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="border-b border-border p-4"><Skeleton className="h-4 w-1/2" /><Skeleton className="mt-2 h-3 w-3/4" /><Skeleton className="mt-2 h-3 w-1/3" /></div>)
          : !rows?.length ? <EmptyState compact title={empty?.title ?? 'Nothing here yet'} description={empty?.description} action={empty?.action} />
          : rows.map((r) => (
            <div key={rowKey(r)} onClick={() => onRowClick?.(r)} className={cn('border-b border-border p-4 last:border-b-0', onRowClick && 'cursor-pointer active:bg-surface-sunken')}>
              {mobileCard ? mobileCard(r) : (
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  {columns.map((c) => <React.Fragment key={c.key}><dt className="text-muted">{c.header}</dt><dd className="text-right text-text">{c.cell(r)}</dd></React.Fragment>)}
                </dl>
              )}
            </div>
          ))}
      </div>
      {/* Desktop: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="bg-surface-sunken text-left text-xs font-semibold uppercase tracking-wide text-muted">
            <tr>
              {selectable && <th scope="col" className={cn(pad, 'w-10')}><Checkbox aria-label="Select all rows" checked={allSelected} onCheckedChange={toggleAll} /></th>}
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" style={{ width: c.width }} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(pad, 'font-semibold', c.hideBelow && hide[c.hideBelow], c.align === 'right' && 'text-right', c.align === 'center' && 'text-center')}>
                    {c.sortable && onSortChange ? (
                      <button type="button" onClick={() => onSortChange({ key: c.key, dir: active && sort!.dir === 'asc' ? 'desc' : 'asc' })} className="inline-flex items-center gap-1 rounded hover:text-text focus-visible:shadow-[var(--shadow-focus)] outline-none">
                        {c.header}{active ? (sort!.dir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />) : <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? Array.from({ length: 6 }).map((_, i) => (
              <tr key={i} className="border-t border-border">{selectable && <td className={pad} />}{columns.map((c) => <td key={c.key} className={cn(pad, c.hideBelow && hide[c.hideBelow])}><Skeleton className="h-4 w-3/4" /></td>)}</tr>
            )) : !rows?.length ? (
              <tr><td colSpan={columns.length + (selectable ? 1 : 0)}><EmptyState compact title={empty?.title ?? 'Nothing here yet'} description={empty?.description} action={empty?.action} /></td></tr>
            ) : rows.map((r) => {
              const id = rowKey(r);
              return (
                <tr key={id} onClick={() => onRowClick?.(r)} aria-selected={selected?.has(id) || undefined}
                  className={cn('border-t border-border transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-sunken/60', selected?.has(id) && 'bg-secondary-soft/60')}>
                  {selectable && <td className={pad} onClick={(e) => e.stopPropagation()}><Checkbox aria-label={`Select row ${id}`} checked={selected?.has(id)} onCheckedChange={() => toggle(id)} /></td>}
                  {columns.map((c) => <td key={c.key} className={cn(pad, 'align-middle text-text', c.hideBelow && hide[c.hideBelow], c.align === 'right' && 'text-right tabular-nums', c.align === 'center' && 'text-center')}>{c.cell(r)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface PaginationProps { page: number; pageSize: number; total: number; onPageChange: (p: number) => void; className?: string }
export function Pagination({ page, pageSize, total, onPageChange, className }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pagination" className={cn('flex flex-col items-center justify-between gap-3 text-sm text-muted sm:flex-row', className)}>
      <p>Showing <span className="font-medium text-text tabular-nums">{from}–{to}</span> of <span className="font-medium text-text tabular-nums">{total}</span></p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1} leftIcon={<ChevronLeft className="h-4 w-4" />}>Previous</Button>
        <span className="tabular-nums" aria-current="page">Page {page} of {pages}</span>
        <Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={page >= pages} rightIcon={<ChevronRight className="h-4 w-4" />}>Next</Button>
      </div>
    </nav>
  );
}
