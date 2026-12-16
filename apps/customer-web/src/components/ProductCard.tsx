import { Link } from 'react-router';
import { Check, Plus } from 'lucide-react';
import type { Product } from '@fixit/api-client';
import { Badge, Button, Card, Rating, formatMoney } from '@fixit/ui';
import { Img } from './Img';
import { useShopCart } from '@/features/shop/useShopCart';
import { QuantityStepper } from './QuantityStepper';

export function ProductCard({ product }: { product: Product }) {
  const cart = useShopCart();
  const qty = cart.qtyOf(product.id);
  const out = product.stock <= 0;
  return (
    <Card as="article" padded={false} className="flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <Link to={`/shop/${product.slug}`} className="relative block outline-none focus-visible:shadow-[var(--shadow-focus)]" aria-label={`${product.name} details`}>
        <Img src={product.images[0]} alt={product.name} ratio="1/1" />
        {product.mrp && product.mrp > product.price && <Badge tone="success" className="absolute left-2 top-2">{Math.round((1 - product.price / product.mrp) * 100)}% off</Badge>}
        {out && <Badge tone="danger" className="absolute right-2 top-2">Out of stock</Badge>}
        {!out && product.stock <= product.lowStockThreshold && <Badge tone="warning" className="absolute right-2 top-2">Only {product.stock} left</Badge>}
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{product.categoryName}</p>
        <h3 className="font-display text-base font-semibold text-text"><Link to={`/shop/${product.slug}`} className="hover:underline">{product.name}</Link></h3>
        <Rating value={product.rating} count={product.ratingCount} />
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <div>
            <p className="font-display text-lg font-bold text-text">{formatMoney(product.price)}{product.unit && <span className="text-xs font-normal text-muted"> / {product.unit}</span>}</p>
            {product.mrp && product.mrp > product.price && <p className="text-xs text-muted line-through">{formatMoney(product.mrp)}</p>}
          </div>
          {qty > 0 ? (
            <QuantityStepper label={product.name} value={qty} min={0} max={product.stock} onChange={(v) => (v <= 0 ? cart.remove.mutate(product.id) : cart.update.mutate({ productId: product.id, quantity: v }))} />
          ) : (
            <Button variant={out ? 'outline' : 'accent'} disabled={out} leftIcon={out ? undefined : <Plus className="h-4 w-4" aria-hidden />} loading={cart.add.isPending && cart.add.variables?.product.id === product.id} onClick={() => cart.add.mutate({ product })} aria-label={`Add ${product.name} to cart`}>{out ? 'Notify me' : 'Add'}</Button>
          )}
        </div>
        {qty > 0 && <p className="inline-flex items-center gap-1 text-xs font-medium text-success-text"><Check className="h-3.5 w-3.5" aria-hidden />Added</p>}
      </div>
    </Card>
  );
}
