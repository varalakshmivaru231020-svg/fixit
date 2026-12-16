import * as React from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, Clock, Plus, ShieldCheck, ShoppingCart, Wrench } from 'lucide-react';
import type { Service, ServiceCategory } from '@fixit/api-client';
import { Button, Card, EmptyState, ErrorState, Rating, Skeleton, cn, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { formatDuration } from '@/lib/utils';
import { Container } from '@/components/Container';
import { useServiceCart } from '@/features/cart/useServiceCart';
import { categoryIcon } from '@/features/home/sections';

// "15K jobs done" rather than the en-IN compact "15T": K and M are what customers here are used to seeing on marketplaces.
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** Category page in the style of a rate card: everything bookable in the category on one screen, with the cart alongside. */
export default function CategoryPage() {
  const { slug = '' } = useParams();
  const { area, openSelector } = useLocation();
  const q = useQuery({ queryKey: ['catalogue', 'category', slug, area?.areaId], queryFn: () => api.catalogue.category(slug, area?.areaId), enabled: !!slug });
  useDocumentTitle(q.data?.category.name ?? 'Services');

  if (q.isPending) return <CategorySkeleton />;
  if (q.isError) return <Container className="py-8"><ErrorState title="Could not load this category" onRetry={() => void q.refetch()} /></Container>;
  const { category, services, rating, ratingCount, completedCount, related } = q.data;
  const Icon = categoryIcon(category.iconKey);
  const highlights = category.highlights ?? [];
  const process = category.process ?? [];
  const faqs = category.faqs ?? [];

  return (
    <>
      <section aria-labelledby="cat-title" className="border-b border-border bg-surface">
        <Container className="flex flex-col gap-5 py-8 md:py-10">
          <nav aria-label="Breadcrumb" className="text-sm text-muted"><ol className="flex items-center gap-1"><li><Link to="/" className="hover:underline">Home</Link></li><li aria-hidden><ChevronRight className="h-4 w-4" /></li><li><Link to="/services" className="hover:underline">Services</Link></li><li aria-hidden><ChevronRight className="h-4 w-4" /></li><li aria-current="page" className="text-text">{category.name}</li></ol></nav>
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-secondary-soft text-primary"><Icon className="h-7 w-7" aria-hidden /></span>
              <div className="min-w-0">
                <h1 id="cat-title" className="font-display text-2xl font-extrabold text-text md:text-3xl">{category.name}</h1>
                {category.description && <p className="mt-1 max-w-2xl text-sm text-muted md:text-base">{category.description}</p>}
                <dl className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <div className="flex items-center gap-2"><dt className="sr-only">Rating</dt><dd className="flex items-center gap-2"><Rating value={rating} count={ratingCount} /></dd></div>
                  {completedCount > 0 && <div><dt className="sr-only">Jobs done</dt><dd className="text-muted"><span className="font-semibold text-text">{compact.format(completedCount)}</span> jobs done</dd></div>}
                  {category.warrantyNote && <div><dt className="sr-only">Warranty</dt><dd className="inline-flex items-center gap-1.5 text-success"><ShieldCheck className="h-4 w-4" aria-hidden />{category.warrantyNote}</dd></div>}
                </dl>
              </div>
            </div>
            <button type="button" onClick={openSelector} className="inline-flex min-h-[44px] items-center gap-1 self-start rounded-[var(--radius-md)] border border-border px-3 text-sm hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)]">
              <span className="text-muted">Serving at</span><span className="font-medium">{area ? `${area.name}, ${area.city}` : 'choose location'}</span><ChevronDown className="h-4 w-4 text-subtle" aria-hidden />
            </button>
          </div>
          {highlights.length > 0 && (
            <ul aria-label="Our promises" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {highlights.map((h) => <li key={h} className="flex items-start gap-2 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-sm text-text"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />{h}</li>)}
            </ul>
          )}
        </Container>
      </section>

      <Container className="grid gap-10 py-8 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex flex-col gap-12">
          <section aria-labelledby="rate-card" className="flex flex-col gap-4">
            <div className="flex items-end justify-between gap-3">
              <h2 id="rate-card" className="font-display text-xl font-bold text-text">Rate card</h2>
              <p className="text-sm text-muted">{services.length} {services.length === 1 ? 'service' : 'services'}</p>
            </div>
            {services.length === 0
              ? <EmptyState title={area ? `Not available in ${area.name} yet` : 'No services in this category yet'} description={area ? 'Try another location, or browse the categories that are available near you.' : 'Check back soon.'} action={<div className="flex gap-2"><Button variant="outline" onClick={openSelector}>Change location</Button><Button onClick={() => { window.location.href = '/services'; }}>All services</Button></div>} />
              : <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface">{services.map((s) => <li key={s.id}><ServiceRateRow service={s} /></li>)}</ul>}
          </section>

          {process.length > 0 && (
            <section aria-labelledby="how" className="flex flex-col gap-4">
              <h2 id="how" className="font-display text-xl font-bold text-text">How it works</h2>
              <ol className="grid gap-4 sm:grid-cols-2">
                {process.map((step, i) => (
                  <li key={step.title} className="flex gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-bold text-on-primary" aria-hidden>{i + 1}</span>
                    <div><h3 className="font-semibold text-text">{step.title}</h3><p className="mt-1 text-sm text-muted">{step.body}</p></div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {faqs.length > 0 && <CategoryFaqs faqs={faqs} />}

          {related.length > 0 && (
            <section aria-labelledby="related" className="flex flex-col gap-3">
              <h2 id="related" className="font-display text-lg font-semibold text-text">Other categories</h2>
              <ul className="flex flex-wrap gap-2">{related.map((c) => <RelatedChip key={c.id} category={c} />)}</ul>
            </section>
          )}
        </div>

        <CartSummary />
      </Container>
    </>
  );
}

function ServiceRateRow({ service }: { service: Service }) {
  const cart = useServiceCart();
  const added = cart.has(service.id);
  return (
    <article className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h3 className="font-display text-base font-semibold text-text"><Link to={`/services/${service.slug}`} className="hover:underline outline-none focus-visible:shadow-[var(--shadow-focus)]">{service.name}</Link></h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <Rating value={service.rating} count={service.ratingCount} />
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{formatDuration(service.durationMinutes)}</span>
          {service.options.length > 0 && <span>{service.options.length} add-on{service.options.length === 1 ? '' : 's'}</span>}
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{service.description}</p>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-center">
        <div className="text-right"><p className="font-display text-lg font-bold text-text">{formatMoney(service.price)}</p>{service.visitFee > 0 && <p className="text-xs text-muted">+ {formatMoney(service.visitFee)} visit fee</p>}</div>
        {added
          ? <Button variant="outline" size="md" leftIcon={<Check className="h-4 w-4" aria-hidden />} onClick={() => cart.remove.mutate(service.id)} aria-label={`Remove ${service.name} from cart`}>Added</Button>
          : <Button variant="accent" size="md" leftIcon={<Plus className="h-4 w-4" aria-hidden />} loading={cart.add.isPending && cart.add.variables?.service.id === service.id} onClick={() => cart.add.mutate({ service })} aria-label={`Add ${service.name} to cart`}>Add</Button>}
      </div>
    </article>
  );
}

/** Desktop: sticky card beside the rate card. Mobile: fixed bar above the bottom navigation once something is in the cart. */
function CartSummary() {
  const cart = useServiceCart();
  const estimate = cart.cart?.breakdown.total ?? cart.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const label = cart.cart ? 'Total' : 'Estimate';
  return (
    <>
      <aside aria-label="Your cart" className="hidden lg:block lg:sticky lg:top-24">
        <Card className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-text"><ShoppingCart className="h-4 w-4" aria-hidden />Your cart</h2>
          {cart.count === 0 ? <p className="text-sm text-muted">Add services from the rate card. You pick the date and time at checkout.</p> : (
            <>
              <ul className="flex flex-col gap-1 text-sm">{cart.items.slice(0, 4).map((it) => <li key={it.serviceId} className="flex justify-between gap-3"><span className="truncate">{it.quantity > 1 ? `${it.quantity} × ` : ''}{it.serviceName}</span><span className="shrink-0 font-medium">{formatMoney(it.unitPrice * it.quantity)}</span></li>)}{cart.items.length > 4 && <li className="text-muted">and {cart.items.length - 4} more</li>}</ul>
              <p className="flex justify-between border-t border-border pt-2 text-sm"><span className="text-muted">{label}</span><span className="font-display text-lg font-bold">{formatMoney(estimate)}</span></p>
            </>
          )}
          <Link to="/cart" className={cn('inline-flex h-12 items-center justify-center rounded-[var(--radius-md)] text-sm font-semibold outline-none focus-visible:shadow-[var(--shadow-focus)]', cart.count === 0 ? 'pointer-events-none bg-surface-sunken text-subtle' : 'bg-accent text-on-accent hover:bg-accent-hover')} aria-disabled={cart.count === 0}>View cart{cart.count > 0 ? ` (${cart.count})` : ''}</Link>
          <p className="inline-flex items-center gap-1.5 text-xs text-muted"><Wrench className="h-3.5 w-3.5" aria-hidden />Prices are fixed. Extra work is quoted before it starts.</p>
        </Card>
      </aside>
      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-[56px] z-[40] border-t border-border bg-surface p-3 shadow-lg md:bottom-0 lg:hidden">
          <Container className="flex items-center justify-between gap-3">
            <p className="text-sm"><span className="font-semibold">{cart.count} {cart.count === 1 ? 'service' : 'services'}</span><span className="text-muted"> · {label} {formatMoney(estimate)}</span></p>
            <Link to="/cart" className="inline-flex h-11 items-center rounded-[var(--radius-md)] bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover">View cart</Link>
          </Container>
        </div>
      )}
    </>
  );
}

function CategoryFaqs({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <section aria-labelledby="cat-faqs" className="flex flex-col gap-4">
      <h2 id="cat-faqs" className="font-display text-xl font-bold text-text">Frequently asked questions</h2>
      <ul className="divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">
        {faqs.map((f, i) => (
          <li key={f.q}>
            <h3><button type="button" aria-expanded={open === i} aria-controls={`cat-faq-${i}`} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-3 text-left font-medium text-text hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)]">{f.q}<ChevronDown className={cn('h-5 w-5 shrink-0 text-subtle transition-transform', open === i && 'rotate-180')} aria-hidden /></button></h3>
            {open === i && <div id={`cat-faq-${i}`} className="px-5 pb-4 text-sm text-muted">{f.a}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RelatedChip({ category }: { category: ServiceCategory }) {
  const Icon = categoryIcon(category.iconKey);
  return <li><Link to={`/services/c/${category.slug}`} className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)]"><Icon className="h-4 w-4 text-primary" aria-hidden />{category.name}</Link></li>;
}

function CategorySkeleton() {
  return (
    <Container className="py-8">
      <div role="status" aria-busy="true" aria-label="Loading category" className="flex flex-col gap-6">
        <Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        <div className="flex flex-col gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      </div>
    </Container>
  );
}
