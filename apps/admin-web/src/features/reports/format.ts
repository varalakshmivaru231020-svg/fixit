import { formatDate, formatMoney } from '@fixit/ui';

export type ReportColumnType = 'text' | 'number' | 'money' | 'date' | 'percent';
export interface ReportColumn { key: string; label: string; type: ReportColumnType }
export type ReportRow = Record<string, string | number>;

/** Only real ISO dates are reformatted; Date.parse is too lenient (it accepts labels such as "Week of 2026-12-07"). */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const CODE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$|^[A-Z]{3,}$/;

/** Renders one report cell from the server's column metadata. Money is integer paise. */
export function formatReportValue(value: string | number | undefined | null, type: ReportColumnType): string {
  if (value === undefined || value === null || value === '') return '—';
  switch (type) {
    case 'money': return typeof value === 'number' ? formatMoney(value) : String(value);
    case 'percent': return typeof value === 'number' ? `${value.toFixed(1)}%` : String(value);
    case 'number': return typeof value === 'number' ? value.toLocaleString('en-IN') : String(value);
    case 'date': { const s = String(value); return ISO_DATE.test(s) && !Number.isNaN(new Date(s).getTime()) ? formatDate(s) : s; }
    default: { const s = String(value); return CODE.test(s) ? s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : s; }
  }
}

/** Totals come back as a flat map. Keys that match a column inherit that column's type and label; the rest are plain counts, except the few named below. */
const EXTRA_TOTALS: Record<string, { label: string; type: ReportColumnType }> = {
  count: { label: 'Rows', type: 'number' },
  paid: { label: 'Paid out', type: 'money' },
  low: { label: 'Low or out of stock', type: 'number' },
  rate: { label: 'Cancellation rate', type: 'percent' },
};
export function describeTotals(totals: Record<string, number> | undefined, columns: ReportColumn[]): { key: string; label: string; display: string }[] {
  if (!totals) return [];
  return Object.entries(totals).map(([key, value]) => {
    const col = columns.find((c) => c.key === key);
    const meta = col ? { label: col.label, type: col.type } : EXTRA_TOTALS[key] ?? { label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, (c) => c.toUpperCase()), type: 'number' as const };
    return { key, label: meta.label, display: formatReportValue(value, meta.type) };
  });
}

export function isValidRange(from: string, to: string) {
  return !!from && !!to && from <= to;
}
