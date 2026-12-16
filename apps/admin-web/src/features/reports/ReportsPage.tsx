import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BarChart3, Boxes, CalendarCheck, CalendarX, CreditCard, Download, IndianRupee, Layers, Package, Percent, Trophy, Users, Wallet, Wrench, type LucideIcon } from 'lucide-react';
import type { TechnicianPerformance } from '@fixit/api-client';
import { Button, Card, CardHeader, DataTable, EmptyState, InlineAlert, Menu, NativeSelect, Rating, formatMoney, useToast, type Column, type SortState } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useListParams, DEFAULT_PAGE_SIZE, defaultRange, errorMessage, openUrl } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSelect, DateRange, TablePagination } from '@/components/Filters';
import { SeriesChart, BarList } from '@/components/Charts';
import { describeTotals, formatReportValue, isValidRange, type ReportRow } from './format';

interface ReportDef { type: string; label: string; description: string; icon: LucideIcon; grouped: boolean; chart?: { label: string; secondaryLabel?: string; money?: boolean; kind?: 'area' | 'bar' | 'line'; categorical?: boolean } }
const PERFORMANCE = 'technician-performance';
/** The 11 report types the contract documents for GET /admin/reports/:type, plus the technician leaderboard. */
const REPORTS: ReportDef[] = [
  { type: 'bookings', label: 'Bookings', description: 'Every booking in the period with status and amount.', icon: CalendarCheck, grouped: true, chart: { label: 'Bookings', secondaryLabel: 'Completed', kind: 'bar' } },
  { type: 'revenue', label: 'Revenue', description: 'Gross revenue, tax, discounts and the commission split.', icon: IndianRupee, grouped: true, chart: { label: 'Gross revenue', secondaryLabel: 'Commission', money: true } },
  { type: 'commissions', label: 'Commissions', description: 'Platform commission earned by category.', icon: Percent, grouped: true, chart: { label: 'Commission', money: true } },
  { type: 'payments', label: 'Payments', description: 'Gateway payments and refunds.', icon: CreditCard, grouped: true, chart: { label: 'Net collected', money: true } },
  { type: 'payouts', label: 'Payouts', description: 'Technician payout requests and settlements.', icon: Wallet, grouped: true, chart: { label: 'Paid out', money: true, kind: 'bar' } },
  { type: 'customers', label: 'Customers', description: 'Customer activity and spend.', icon: Users, grouped: true, chart: { label: 'New customers', kind: 'bar' } },
  { type: 'technicians', label: 'Technicians', description: 'Jobs, earnings and commission per technician.', icon: Wrench, grouped: true, chart: { label: 'Technician earnings', money: true } },
  { type: 'services', label: 'Services', description: 'Bookings and revenue per service.', icon: Layers, grouped: false, chart: { label: 'Revenue by category', money: true, categorical: true } },
  { type: 'products', label: 'Products', description: 'Units sold and revenue per product.', icon: Package, grouped: true, chart: { label: 'Order value', secondaryLabel: 'Orders', money: true } },
  { type: 'inventory', label: 'Inventory', description: 'Current stock, thresholds and stock value.', icon: Boxes, grouped: false },
  { type: 'cancellations', label: 'Cancellations', description: 'Cancelled and refunded bookings with reasons.', icon: CalendarX, grouped: true, chart: { label: 'Cancellations', kind: 'bar' } },
];
const KEYS = ['type', 'from', 'to', 'groupBy'] as const;
const GROUPS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }];

export default function ReportsPage() {
  const initial = React.useMemo(() => defaultRange(30), []);
  const { params, set, page, sort } = useListParams(KEYS, { from: initial.from, to: initial.to, groupBy: 'day' });
  const def = REPORTS.find((r) => r.type === params.type);

  if (!params.type) {
    return (
      <>
        <PageHeader title="Reports" description="Pick a report, choose a period, then review or export it." crumbs={[{ label: 'Reports' }]} />
        <ul aria-label="Reports" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[...REPORTS.map((r) => ({ type: r.type, label: r.label, description: r.description, icon: r.icon })), { type: PERFORMANCE, label: 'Technician performance', description: 'Leaderboard by jobs, rating, earnings and punctuality.', icon: Trophy }].map((r) => (
            <li key={r.type}>
              <button type="button" onClick={() => set({ type: r.type })} className="flex h-full w-full items-start gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-5 text-left shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:shadow-[var(--shadow-focus)]">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-secondary-soft text-secondary"><r.icon className="h-5 w-5" aria-hidden /></span>
                <span><span className="block font-display text-base font-semibold text-text">{r.label}</span><span className="mt-0.5 block text-sm text-muted">{r.description}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  const back = <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => set({ type: undefined, sort: undefined })}>All reports</Button>;
  const range = { from: params.from, to: params.to };
  if (params.type === PERFORMANCE) return <PerformanceReport range={range} onRange={(r) => set(r)} sort={sort} onSort={(s) => set({ sort: s })} back={back} />;
  if (!def) {
    return (
      <>
        <PageHeader title="Reports" crumbs={[{ label: 'Reports', to: '/reports' }, { label: 'Unknown report' }]} />
        <EmptyState icon={<BarChart3 className="h-6 w-6" />} title="That report does not exist" description="Choose one of the available reports instead." action={back} />
      </>
    );
  }
  return <StandardReport key={def.type} def={def} range={range} groupBy={(params.groupBy || 'day') as 'day' | 'week' | 'month'} page={page} set={set} back={back} />;
}

function RangeAlert({ from, to }: { from: string; to: string }) {
  return <InlineAlert tone="warning" title="Choose a valid period">{!from || !to ? 'Both a start and an end date are required to run this report.' : 'The start date must be on or before the end date.'}</InlineAlert>;
}

function StandardReport({ def, range, groupBy, page, set, back }: { def: ReportDef; range: { from: string; to: string }; groupBy: 'day' | 'week' | 'month'; page: number; set: (patch: Partial<Record<(typeof KEYS)[number] | 'page' | 'sort', string | number | undefined>>) => void; back: React.ReactNode }) {
  const { can } = useAuth();
  const toast = useToast();
  const valid = isValidRange(range.from, range.to);
  const q = useQuery({ queryKey: ['admin', 'reports', def.type, range, groupBy], queryFn: () => api.admin.reports.run(def.type, { from: range.from, to: range.to, groupBy }), enabled: valid, placeholderData: (p) => p });
  const [exporting, setExporting] = React.useState<string | null>(null);
  const doExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setExporting(format);
    try { const { url } = await api.admin.reports.export(def.type, format, { from: range.from, to: range.to, groupBy }); openUrl(url); toast.success(`${def.label} report exported`, `Your ${format.toUpperCase()} file opened in a new tab.`); }
    catch (e) { toast.error('Export failed', errorMessage(e)); }
    finally { setExporting(null); }
  };
  const data = q.data;
  const rows = React.useMemo(() => data?.rows.map((r, i) => ({ ...r, __key: String(i) })), [data]);
  const columns = React.useMemo<Column<ReportRow>[]>(() => (data?.columns ?? []).map((c, i) => ({
    key: c.key, header: c.label, align: c.type === 'money' || c.type === 'number' || c.type === 'percent' ? 'right' as const : 'left' as const, hideBelow: i > 5 ? 'lg' as const : i > 3 ? 'md' as const : undefined,
    cell: (r: ReportRow) => <span className={c.type === 'text' ? 'block max-w-[240px] truncate' : 'whitespace-nowrap tabular-nums'}>{formatReportValue(r[c.key], c.type)}</span>,
  })), [data]);
  const totals = describeTotals(data?.totals, data?.columns ?? []);
  const pageRows = rows?.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE);
  const chart = def.chart;

  return (
    <>
      <PageHeader title={`${def.label} report`} description={def.description} crumbs={[{ label: 'Reports', to: '/reports' }, { label: def.label }]}
        actions={<>
          {back}
          {can('reports:export') && <Menu trigger={<Button variant="outline" leftIcon={<Download className="h-4 w-4" />} loading={!!exporting} disabled={!valid}>Export</Button>} items={(['csv', 'xlsx', 'pdf'] as const).map((f) => ({ label: `Export as ${f.toUpperCase()}`, onSelect: () => void doExport(f) }))} />}
        </>} />
      <FilterBar>
        <DateRange from={range.from} to={range.to} onChange={(r) => set(r)} />
        {def.grouped && (
          <div className="flex min-w-[160px] flex-col gap-1">
            <label htmlFor="report-group" className="text-xs font-medium text-muted">Group by</label>
            <NativeSelect id="report-group" value={groupBy} onChange={(e) => set({ groupBy: e.target.value })} className="h-10 text-sm">
              {GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </NativeSelect>
          </div>
        )}
      </FilterBar>
      {!valid ? <RangeAlert from={range.from} to={range.to} /> : (
        <div className="flex flex-col gap-6">
          {chart && !q.isError && (
            <Card>
              <CardHeader title={chart.label} description={chart.categorical ? 'For the selected period' : `Grouped by ${groupBy}`} />
              {chart.categorical
                ? <BarList loading={q.isPending} items={data?.series?.map((s) => ({ key: s.date, label: s.date, value: s.value, display: chart.money ? formatMoney(s.value) : s.value.toLocaleString('en-IN'), sub: s.secondary !== undefined ? `${s.secondary} bookings` : undefined }))} />
                : <SeriesChart data={data?.series} kind={chart.kind ?? 'area'} money={chart.money} loading={q.isPending} label={chart.label} secondaryLabel={chart.secondaryLabel} />}
            </Card>
          )}
          {totals.length > 0 && (
            <Card aria-label="Totals">
              <CardHeader title="Totals" description="For the whole period, across all pages" />
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {totals.map((t) => <div key={t.key}><dt className="text-xs font-medium text-muted">{t.label}</dt><dd className="font-display text-xl font-bold tabular-nums text-text">{t.display}</dd></div>)}
              </dl>
            </Card>
          )}
          <div>
            <DataTable columns={columns.length ? columns : [{ key: 'loading', header: def.label, cell: () => null }]} rows={pageRows} rowKey={(r) => String(r.__key)} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption={`${def.label} report`} dense
              empty={{ title: `No ${def.label.toLowerCase()} data for this period`, description: 'Try a wider date range.' }} />
            <TablePagination page={page} total={rows?.length} onPageChange={(p) => set({ page: p })} />
          </div>
        </div>
      )}
    </>
  );
}

function PerformanceReport({ range, onRange, sort, onSort, back }: { range: { from: string; to: string }; onRange: (r: { from: string; to: string }) => void; sort: string; onSort: (s: string) => void; back: React.ReactNode }) {
  const valid = isValidRange(range.from, range.to);
  const q = useQuery({ queryKey: ['admin', 'reports', PERFORMANCE, range], queryFn: () => api.admin.reports.technicianPerformance(range.from, range.to), enabled: valid, placeholderData: (p) => p });
  const [key, dir] = (sort || 'earnings:desc').split(':') as [keyof TechnicianPerformance, 'asc' | 'desc'];
  const state: SortState = { key, dir: dir === 'asc' ? 'asc' : 'desc' };
  const rows = React.useMemo(() => q.data?.slice().sort((a, b) => {
    const x = a[state.key as keyof TechnicianPerformance]; const y = b[state.key as keyof TechnicianPerformance];
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return state.dir === 'asc' ? d : -d;
  }), [q.data, state.key, state.dir]);
  const columns: Column<TechnicianPerformance>[] = [
    { key: 'name', header: 'Technician', sortable: true, cell: (t) => <span className="font-medium">{t.name}</span> },
    { key: 'jobs', header: 'Jobs completed', sortable: true, align: 'right', cell: (t) => t.jobs.toLocaleString('en-IN') },
    { key: 'rating', header: 'Rating', sortable: true, cell: (t) => <Rating value={t.rating} /> },
    { key: 'earnings', header: 'Earnings', sortable: true, align: 'right', cell: (t) => formatMoney(t.earnings) },
    { key: 'cancellations', header: 'Cancellations', sortable: true, align: 'right', hideBelow: 'md', cell: (t) => t.cancellations },
    { key: 'onTimeRate', header: 'On-time rate', sortable: true, align: 'right', hideBelow: 'md', cell: (t) => `${t.onTimeRate.toFixed(1)}%` },
  ];
  return (
    <>
      <PageHeader title="Technician performance" description="Leaderboard for the selected period. Click a column heading to sort." crumbs={[{ label: 'Reports', to: '/reports' }, { label: 'Technician performance' }]} actions={back} />
      <FilterBar><DateRange from={range.from} to={range.to} onChange={onRange} /></FilterBar>
      {!valid ? <RangeAlert from={range.from} to={range.to} /> : (
        <DataTable columns={columns} rows={rows} rowKey={(t) => t.technicianId} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} sort={state} onSortChange={(s) => onSort(`${s.key}:${s.dir}`)} caption="Technician performance"
          empty={{ title: 'No approved technicians yet', description: 'Performance appears once technicians are approved and complete jobs.' }} />
      )}
    </>
  );
}
