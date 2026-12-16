import { formatMoney } from '@fixit/ui';
import { describeTotals, formatReportValue, isValidRange, type ReportColumn } from './format';

describe('formatReportValue', () => {
  it('formats money from integer paise through the shared helper', () => {
    expect(formatReportValue(129900, 'money')).toBe(formatMoney(129900));
    expect(formatReportValue(-5000, 'money')).toBe(formatMoney(-5000));
  });

  it('formats percent to one decimal and numbers with Indian grouping', () => {
    expect(formatReportValue(12.345, 'percent')).toBe('12.3%');
    expect(formatReportValue(0, 'percent')).toBe('0.0%');
    expect(formatReportValue(1234567, 'number')).toBe('12,34,567');
  });

  it('shows a dash for missing values and keeps non-date text in date columns', () => {
    expect(formatReportValue('', 'date')).toBe('—');
    expect(formatReportValue(undefined, 'text')).toBe('—');
    expect(formatReportValue('Week of 2026-12-07', 'date')).toBe('Week of 2026-12-07');
    expect(formatReportValue('2026-12-01T10:00:00.000Z', 'date')).toMatch(/2026/);
  });

  it('humanises status codes but leaves ordinary text alone', () => {
    expect(formatReportValue('REFUND_PENDING', 'text')).toBe('Refund pending');
    expect(formatReportValue('UPI', 'text')).toBe('Upi');
    expect(formatReportValue('AC deep cleaning', 'text')).toBe('AC deep cleaning');
    expect(formatReportValue('FX-B-10042', 'text')).toBe('FX-B-10042');
  });
});

describe('describeTotals', () => {
  const columns: ReportColumn[] = [{ key: 'reference', label: 'Reference', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }];

  it('labels and formats totals from the matching column, with named extras', () => {
    expect(describeTotals({ amount: 250000, count: 12, rate: 8.25 }, columns)).toEqual([
      { key: 'amount', label: 'Amount', display: formatMoney(250000) },
      { key: 'count', label: 'Rows', display: '12' },
      { key: 'rate', label: 'Cancellation rate', display: '8.3%' },
    ]);
  });

  it('returns nothing when the report has no totals', () => {
    expect(describeTotals(undefined, columns)).toEqual([]);
  });
});

describe('isValidRange', () => {
  it('needs both dates in order', () => {
    expect(isValidRange('2026-11-01', '2026-11-30')).toBe(true);
    expect(isValidRange('2026-11-30', '2026-11-01')).toBe(false);
    expect(isValidRange('', '2026-11-30')).toBe(false);
  });
});
