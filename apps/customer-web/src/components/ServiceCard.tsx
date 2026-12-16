import { Link } from 'react-router';
import { Check, Clock, Plus } from 'lucide-react';
import type { Service } from '@fixit/api-client';
import { Button, Card, Rating, formatMoney } from '@fixit/ui';
import { Img } from './Img';
import { formatDuration } from '@/lib/utils';
import { useServiceCart } from '@/features/cart/useServiceCart';

export function ServiceCard({ service, compact }: { service: Service; compact?: boolean }) {
  const cart = useServiceCart();
  const added = cart.has(service.id);
  return (
    <Card as="article" padded={false} className="flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <Link to={`/services/${service.slug}`} className="block outline-none focus-visible:shadow-[var(--shadow-focus)]" aria-label={`${service.name} details`}>
        <Img src={service.images[0]} alt={service.name} ratio="16/10" />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">{service.categoryName}</p>
            <h3 className="font-display text-base font-semibold text-text"><Link to={`/services/${service.slug}`} className="hover:underline">{service.name}</Link></h3>
          </div>
          <Rating value={service.rating} count={compact ? undefined : service.ratingCount} />
        </div>
        {!compact && <p className="line-clamp-2 text-sm text-muted">{service.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-3 pt-2">
          <div>
            <p className="font-display text-lg font-bold text-text">{formatMoney(service.price)}</p>
            <p className="inline-flex items-center gap-1 text-xs text-muted"><Clock className="h-3.5 w-3.5" aria-hidden />{formatDuration(service.durationMinutes)}</p>
          </div>
          {added ? (
            <Button variant="outline" size="md" leftIcon={<Check className="h-4 w-4" aria-hidden />} onClick={() => cart.remove.mutate(service.id)} aria-label={`Remove ${service.name} from cart`}>Added</Button>
          ) : (
            <Button variant="accent" size="md" leftIcon={<Plus className="h-4 w-4" aria-hidden />} loading={cart.add.isPending && cart.add.variables?.service.id === service.id} onClick={() => cart.add.mutate({ service })} aria-label={`Add ${service.name} to cart`}>Add</Button>
          )}
        </div>
      </div>
    </Card>
  );
}
