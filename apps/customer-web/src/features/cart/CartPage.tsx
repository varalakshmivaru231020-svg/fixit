import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ShoppingCart, Tag, Trash2, X } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, IconButton, InlineAlert, Input, Skeleton, formatMoney } from '@fixit/ui';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage, formatDuration } from '@/lib/utils';
import { Page } from '@/components/Container';
import { Img } from '@/components/Img';
import { PriceBreakdownLines } from '@/components/PriceBreakdownCard';
import { QuantityStepper } from '@/components/QuantityStepper';
import { useAuthModal } from '@/features/auth/AuthModal';
import { useServiceCart } from './useServiceCart';

export default function CartPage() {
  useDocumentTitle('Your cart');
  const cart = useServiceCart();
  const { isAuthenticated } = useAuth();
  const { openAuth } = useAuthModal();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const [code, setCode] = React.useState(sp.get('coupon') ?? '');
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const applied = cart.cart?.couponCode ?? cart.cart?.breakdown.couponCode ?? null;

  const apply = () => { if (!code.trim()) { setCouponError('Enter a coupon code'); return; } setCouponError(null); cart.applyCoupon.mutate(code.trim().toUpperCase(), { onError: (e) => setCouponError(errorMessage(e, 'This coupon cannot be applied.')) }); };
  const checkout = () => { if (isAuthenticated) navigate('/checkout'); else openAuth({ next: '/checkout' }); };

  if (cart.isLoading) return <Page title="Your cart"><div className="grid gap-6 lg:grid-cols-[1fr_380px]"><Skeleton className="h-64" /><Skeleton className="h-80" /></div></Page>;
  if (cart.isError) return <Page title="Your cart"><ErrorState onRetry={() => void cart.refetch()} /></Page>;
  if (cart.items.length === 0) return <Page title="Your cart"><EmptyState icon={<ShoppingCart className="h-7 w-7" aria-hidden />} title="Your cart is empty" description="Add a service to get started. Most bookings take under a minute." action={<Button onClick={() => navigate('/services')}>Browse services</Button>} /></Page>;

  return (
    <Page title="Your cart" description={`${cart.count} ${cart.count === 1 ? 'service' : 'services'}`}>
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <ul className="flex flex-col gap-3" aria-label="Cart items">
          {cart.items.map((it) => (
            <li key={it.serviceId}><Card className="flex gap-4 p-4">
              <Img src={it.imageUrl} alt={it.serviceName} ratio="1/1" className="h-20 w-20 shrink-0 rounded-[var(--radius-md)]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><h2 className="truncate font-display text-base font-semibold">{it.serviceName}</h2><p className="text-xs text-muted">{formatDuration(it.durationMinutes)}{it.optionIds.length > 0 && ` · ${it.optionIds.length} add-on${it.optionIds.length > 1 ? 's' : ''}`}</p></div>
                  <IconButton label={`Remove ${it.serviceName}`} size="sm" onClick={() => cart.remove.mutate(it.serviceId)} loading={cart.remove.isPending && cart.remove.variables === it.serviceId}><Trash2 className="h-4 w-4" /></IconButton>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <QuantityStepper label={it.serviceName} value={it.quantity} min={1} max={10} disabled={cart.update.isPending} onChange={(v) => cart.update.mutate({ serviceId: it.serviceId, quantity: v })} />
                  <p className="font-semibold">{formatMoney(it.unitPrice * it.quantity)}</p>
                </div>
              </div>
            </Card></li>
          ))}
          <li><Link to="/services" className="text-sm font-medium text-link hover:underline">Add another service</Link></li>
        </ul>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="flex flex-col gap-4">
            <h2 className="font-display text-lg font-semibold">Summary</h2>
            {cart.isGuest ? (
              <InlineAlert tone="info" title="Log in to see your total">Taxes, offers and the exact total are calculated once you log in. Your items are saved.</InlineAlert>
            ) : cart.cart ? (
              <>
                <div>
                  <label htmlFor="coupon" className="mb-1.5 block text-sm font-medium">Coupon code</label>
                  {applied ? (
                    <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-success/40 bg-success-soft px-3 py-2 text-sm"><span className="inline-flex items-center gap-2 font-medium text-success-text"><Tag className="h-4 w-4" aria-hidden />{applied} applied</span><IconButton label="Remove coupon" size="sm" loading={cart.removeCoupon.isPending} onClick={() => cart.removeCoupon.mutate()}><X className="h-4 w-4" /></IconButton></div>
                  ) : (
                    <div className="flex gap-2"><Input id="coupon" value={code} onChange={(e) => { setCode(e.target.value); setCouponError(null); }} placeholder="FIXIT100" aria-invalid={!!couponError} aria-describedby={couponError ? 'coupon-error' : undefined} className="uppercase" /><Button variant="outline" onClick={apply} loading={cart.applyCoupon.isPending}>Apply</Button></div>
                  )}
                  {couponError && <p id="coupon-error" role="alert" className="mt-1.5 text-sm text-danger-text">{couponError}</p>}
                  {!couponError && cart.cart.breakdown.couponMessage && <p className="mt-1.5 text-sm text-success-text">{cart.cart.breakdown.couponMessage}</p>}
                </div>
                <PriceBreakdownLines b={cart.cart.breakdown} />
              </>
            ) : null}
            <Button variant="accent" size="lg" fullWidth onClick={checkout}>{isAuthenticated ? 'Proceed to checkout' : 'Log in to checkout'}</Button>
            <p className="text-xs text-muted">Pay online or after the service. Free cancellation window shown before you confirm.</p>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
