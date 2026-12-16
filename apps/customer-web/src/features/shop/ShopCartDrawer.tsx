import { useNavigate } from 'react-router';
import { ShoppingBag, Trash2 } from 'lucide-react';
import { Button, Divider, Drawer, EmptyState, ErrorState, IconButton, InlineAlert, Skeleton, formatMoney } from '@fixit/ui';
import { useAuth } from '@/lib/auth-store';
import { Img } from '@/components/Img';
import { QuantityStepper } from '@/components/QuantityStepper';
import { useAuthModal } from '@/features/auth/AuthModal';
import { useShopCart } from './useShopCart';

export function ShopCartDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const cart = useShopCart();
  const { isAuthenticated } = useAuth();
  const { openAuth } = useAuthModal();
  const navigate = useNavigate();
  const checkout = () => { onOpenChange(false); if (isAuthenticated) navigate('/shop/checkout'); else openAuth({ next: '/shop/checkout' }); };
  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Shop cart" description={cart.count ? `${cart.count} item${cart.count > 1 ? 's' : ''}` : undefined} width="max-w-md"
      footer={cart.items.length > 0 ? <Button variant="accent" size="lg" fullWidth onClick={checkout}>{isAuthenticated ? 'Checkout' : 'Log in to checkout'}</Button> : undefined}>
      {cart.isLoading ? <div className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        : cart.isError ? <ErrorState compact onRetry={() => void cart.refetch()} />
        : cart.items.length === 0 ? <EmptyState compact icon={<ShoppingBag className="h-7 w-7" aria-hidden />} title="Your shop cart is empty" description="Filters, spares and cleaning supplies, delivered with your service or on their own." action={<Button variant="outline" onClick={() => { onOpenChange(false); navigate('/shop'); }}>Browse the shop</Button>} />
        : (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y divide-border">
              {cart.items.map((it) => (
                <li key={it.productId} className="flex gap-3 py-3">
                  <Img src={it.imageUrl} alt={it.name} ratio="1/1" className="h-16 w-16 shrink-0 rounded-[var(--radius-md)]" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex items-start justify-between gap-2"><p className="truncate text-sm font-medium">{it.name}</p><IconButton label={`Remove ${it.name}`} size="sm" onClick={() => cart.remove.mutate(it.productId)}><Trash2 className="h-4 w-4" /></IconButton></div>
                    <div className="flex items-center justify-between gap-2">
                      <QuantityStepper label={it.name} value={it.quantity} min={1} max={it.stock} onChange={(v) => cart.update.mutate({ productId: it.productId, quantity: v })} />
                      <span className="text-sm font-semibold">{formatMoney(it.unitPrice * it.quantity)}</span>
                    </div>
                    {it.quantity >= it.stock && <p className="text-xs text-warning-text">Only {it.stock} in stock</p>}
                  </div>
                </li>
              ))}
            </ul>
            {cart.cart ? (
              <dl className="text-sm">
                <div className="flex justify-between py-1"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(cart.cart.subtotal)}</dd></div>
                <div className="flex justify-between py-1"><dt className="text-muted">Delivery</dt><dd>{cart.cart.delivery === 0 ? <span className="font-medium text-success-text">Free</span> : formatMoney(cart.cart.delivery)}</dd></div>
                {cart.cart.discount > 0 && <div className="flex justify-between py-1"><dt className="text-muted">Discount</dt><dd className="text-success-text">- {formatMoney(cart.cart.discount)}</dd></div>}
                <Divider className="my-2" />
                <div className="flex justify-between py-1 text-base font-semibold"><dt>Total</dt><dd>{formatMoney(cart.cart.total)}</dd></div>
              </dl>
            ) : <InlineAlert tone="info">Log in to see delivery charges and your total.</InlineAlert>}
          </div>
        )}
    </Drawer>
  );
}
