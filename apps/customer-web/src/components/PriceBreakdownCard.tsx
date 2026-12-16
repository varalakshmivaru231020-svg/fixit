import type { PriceBreakdown } from '@fixit/api-client';
import { Divider, formatMoney } from '@fixit/ui';
export function PriceBreakdownLines({ b, className }: { b: PriceBreakdown; className?: string }) {
  const rows: { label: string; value: number; tone?: 'discount' }[] = [
    { label: 'Services', value: b.subtotal },
    ...(b.additionalCharges ? [{ label: 'Additional charges', value: b.additionalCharges }] : []),
    ...(b.visitFee ? [{ label: 'Visit fee', value: b.visitFee }] : []),
    { label: 'Taxes', value: b.tax },
    ...(b.discount ? [{ label: b.couponCode ? `Discount (${b.couponCode})` : 'Discount', value: -b.discount, tone: 'discount' as const }] : []),
  ];
  return (
    <dl className={className}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between py-1.5 text-sm"><dt className="text-muted">{r.label}</dt><dd className={r.tone === 'discount' ? 'font-medium text-success-text' : 'text-text'}>{r.tone === 'discount' ? `- ${formatMoney(-r.value)}` : formatMoney(r.value)}</dd></div>
      ))}
      <Divider className="my-2" />
      <div className="flex items-center justify-between py-1 text-base"><dt className="font-semibold text-text">Total</dt><dd className="font-display text-lg font-bold text-text">{formatMoney(b.total)}</dd></div>
      <p className="mt-1 text-xs text-muted">Calculated by FixiT. Includes all taxes.</p>
    </dl>
  );
}
