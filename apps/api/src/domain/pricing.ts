/**
 * Pure pricing rules. Totals are computed ONLY here (and never in the UI).
 *   total = subtotal + additionalCharges + visitFee + tax - discount
 * Nothing in this file touches the database; all amounts are integer paise.
 */
import type { Booking, CartItem, Coupon, PriceBreakdown, Service } from '@fixit/api-client';
import { formatInr, sum } from '../http/util';

export interface PricedLine { service: Service; optionIds: string[]; quantity: number }

export function unitPriceOf(service: Service, optionIds: string[]) {
  return service.price + sum(service.options.filter((o) => optionIds.includes(o.id)).map((o) => o.price));
}

export function toCartItem(line: PricedLine): CartItem {
  return {
    serviceId: line.service.id, serviceName: line.service.name, optionIds: line.optionIds, quantity: line.quantity,
    unitPrice: unitPriceOf(line.service, line.optionIds), durationMinutes: line.service.durationMinutes * line.quantity,
    imageUrl: line.service.images[0] ?? null,
  };
}

export interface BreakdownInput { lines: PricedLine[]; discount?: number; couponCode?: string | null; couponMessage?: string | null; defaultTaxRate?: number }

export function computeBreakdown(input: BreakdownInput): PriceBreakdown {
  const { lines } = input;
  const subtotal = sum(lines.map((l) => unitPriceOf(l.service, l.optionIds) * l.quantity));
  const additionalCharges = sum(lines.map((l) => sum(l.service.additionalCharges.filter((c) => !c.optional).map((c) => c.amount))));
  // One visit per booking: the highest visit fee among selected services applies.
  const visitFee = lines.length ? Math.max(...lines.map((l) => l.service.visitFee)) : 0;
  const defaultRate = input.defaultTaxRate ?? 18;
  const lineTax = sum(lines.map((l) => Math.round((unitPriceOf(l.service, l.optionIds) * l.quantity + sum(l.service.additionalCharges.filter((c) => !c.optional).map((c) => c.amount))) * l.service.taxRatePercent / 100)));
  const tax = lineTax + Math.round(visitFee * defaultRate / 100);
  const discount = Math.min(input.discount ?? 0, subtotal + additionalCharges);
  return {
    subtotal, additionalCharges, visitFee, tax, discount,
    total: subtotal + additionalCharges + visitFee + tax - discount,
    couponCode: input.couponCode ?? null, couponMessage: input.couponMessage ?? null,
  };
}

/** Base amount a coupon applies to (service charges, excluding visit fee and tax). */
export const discountableBase = (b: Pick<PriceBreakdown, 'subtotal' | 'additionalCharges'>) => b.subtotal + b.additionalCharges;

export interface CouponContext {
  coupon: Coupon | undefined;
  code: string;
  base: number;
  serviceIds: string[];
  customerBookingsCount: number;
  customerUsage: number;
  now: Date;
}
export type CouponResult = { ok: true; discount: number; coupon: Coupon } | { ok: false; message: string };

export function evaluateCoupon(ctx: CouponContext): CouponResult {
  const { coupon } = ctx;
  if (!coupon) return { ok: false, message: `Coupon ${ctx.code.toUpperCase()} is not valid` };
  if (!coupon.active) return { ok: false, message: 'This coupon is no longer active' };
  const t = ctx.now.getTime();
  if (t < new Date(coupon.validFrom).getTime()) return { ok: false, message: 'This coupon is not valid yet' };
  if (t > new Date(coupon.validTo).getTime()) return { ok: false, message: 'This coupon has expired' };
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return { ok: false, message: 'This coupon has been fully redeemed' };
  if (coupon.perUserLimit != null && ctx.customerUsage >= coupon.perUserLimit) return { ok: false, message: 'You have already used this coupon' };
  if (coupon.firstBookingOnly && ctx.customerBookingsCount > 0) return { ok: false, message: 'This coupon is only valid on your first booking' };
  if (coupon.eligibleServiceIds.length && !ctx.serviceIds.some((id) => coupon.eligibleServiceIds.includes(id))) return { ok: false, message: 'This coupon does not apply to the selected services' };
  if (ctx.base < coupon.minAmount) return { ok: false, message: `Add services worth ${formatInr(coupon.minAmount - ctx.base)} more to use this coupon (minimum ${formatInr(coupon.minAmount)})` };
  let discount = coupon.type === 'PERCENT' ? Math.round(ctx.base * coupon.value / 100) : coupon.value;
  if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, ctx.base);
  return { ok: true, discount, coupon };
}

/** Commission snapshot: platform takes rate% of service charges (excl. visit fee & tax); technician gets the rest plus visit fee. */
export function computeCommission(breakdown: PriceBreakdown, ratePercent: number, minPlatformFee = 0): NonNullable<Booking['commission']> {
  const gross = breakdown.subtotal + breakdown.additionalCharges + breakdown.visitFee - breakdown.discount;
  const platform = Math.min(gross, Math.max(minPlatformFee, Math.round((breakdown.subtotal + breakdown.additionalCharges) * ratePercent / 100)));
  return { platform, technician: gross - platform, ratePercent };
}

export function serviceDuration(lines: PricedLine[]) {
  return sum(lines.map((l) => l.service.durationMinutes * l.quantity)) || 60;
}
