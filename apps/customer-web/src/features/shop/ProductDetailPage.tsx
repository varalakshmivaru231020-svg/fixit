import * as React from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus, Truck } from 'lucide-react';
import { Badge, Breadcrumbs, Button, Card, ErrorState, Rating, Skeleton, SkeletonText, cn, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Container } from '@/components/Container';
import { Img } from '@/components/Img';
import { QuantityStepper } from '@/components/QuantityStepper';
import { useShopCart } from './useShopCart';

export default function ProductDetailPage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: ['shop', 'product', slug], queryFn: () => api.shop.product(slug) });
  useDocumentTitle(q.data?.name ?? 'Product');
  const [img, setImg] = React.useState(0);
  const cart = useShopCart();
  if (q.isPending) return <Container className="py-8"><div className="grid gap-8 md:grid-cols-2"><Skeleton className="aspect-square" /><div><Skeleton className="h-8 w-2/3" /><SkeletonText className="mt-4" /></div></div></Container>;
  if (q.isError) return <Container className="py-8"><ErrorState onRetry={() => void q.refetch()} /></Container>;
  const p = q.data; const qty = cart.qtyOf(p.id); const out = p.stock <= 0;
  return (
    <Container className="py-6 md:py-10">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Shop', href: '/shop' }, { label: p.categoryName, href: `/shop?categoryId=${p.categoryId}` }, { label: p.name }]} />
      <div className="mt-4 grid gap-8 md:grid-cols-2">
        <section aria-label="Photos">
          <Img src={p.images[img]} alt={`${p.name} photo ${img + 1}`} ratio="1/1" className="rounded-[var(--radius-lg)]" eager />
          {p.images.length > 1 && <ul className="mt-3 flex gap-2 overflow-x-auto" aria-label="Choose photo">{p.images.map((s, i) => <li key={s}><button type="button" aria-label={`Show photo ${i + 1}`} aria-pressed={i === img} onClick={() => setImg(i)} className={cn('block h-16 w-16 overflow-hidden rounded-[var(--radius-md)] border-2', i === img ? 'border-primary' : 'border-transparent')}><Img src={s} alt="" ratio="1/1" /></button></li>)}</ul>}
        </section>
        <div className="flex flex-col gap-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{p.categoryName}</p>
          <h1 className="font-display text-2xl font-bold md:text-3xl">{p.name}</h1>
          <Rating value={p.rating} count={p.ratingCount} size="md" />
          <div className="flex items-end gap-3"><p className="font-display text-3xl font-bold">{formatMoney(p.price)}</p>{p.mrp && p.mrp > p.price && <><p className="text-muted line-through">{formatMoney(p.mrp)}</p><Badge tone="success">{Math.round((1 - p.price / p.mrp) * 100)}% off</Badge></>}{p.unit && <span className="text-sm text-muted">per {p.unit}</span>}</div>
          <p className="text-base leading-relaxed">{p.description}</p>
          <p className="text-sm">{out ? <Badge tone="danger">Out of stock</Badge> : p.stock <= p.lowStockThreshold ? <Badge tone="warning">Only {p.stock} left</Badge> : <Badge tone="success">In stock</Badge>}</p>
          <Card className="flex flex-col gap-3">
            {qty > 0 ? <div className="flex items-center justify-between"><span className="text-sm font-medium">In your cart</span><QuantityStepper label={p.name} value={qty} min={0} max={p.stock} onChange={(v) => (v <= 0 ? cart.remove.mutate(p.id) : cart.update.mutate({ productId: p.id, quantity: v }))} /></div>
              : <Button variant="accent" size="lg" disabled={out} loading={cart.add.isPending} leftIcon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => cart.add.mutate({ product: p })}>{out ? 'Out of stock' : 'Add to cart'}</Button>}
            <p className="inline-flex items-center gap-2 text-sm text-muted"><Truck className="h-4 w-4" aria-hidden />Delivery charges and timing shown at checkout.</p>
          </Card>
        </div>
      </div>
    </Container>
  );
}
