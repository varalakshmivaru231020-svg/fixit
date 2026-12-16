import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, Clock, ShieldCheck, ShoppingCart, Star } from 'lucide-react';
import type { Service } from '@fixit/api-client';
import { Avatar, Badge, Breadcrumbs, Button, Card, Checkbox, Divider, EmptyState, ErrorState, Pagination, Rating, Skeleton, SkeletonText, cn, formatDate, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { formatDuration } from '@/lib/utils';
import { Container } from '@/components/Container';
import { Img } from '@/components/Img';
import { useServiceCart } from '@/features/cart/useServiceCart';

export default function ServiceDetailPage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: ['catalogue', 'service', slug], queryFn: () => api.catalogue.service(slug), enabled: !!slug });
  useDocumentTitle(q.data?.name ?? 'Service');
  if (q.isPending) return <Container className="py-8"><div className="grid gap-8 lg:grid-cols-[1fr_380px]"><div><Skeleton className="aspect-[4/3] w-full rounded-[var(--radius-lg)]" /><Skeleton className="mt-6 h-8 w-2/3" /><SkeletonText className="mt-4" lines={4} /></div><Skeleton className="h-72 rounded-[var(--radius-lg)]" /></div></Container>;
  if (q.isError) return <Container className="py-8"><ErrorState title="Could not load this service" onRetry={() => void q.refetch()} /></Container>;
  return <Detail service={q.data} />;
}

function Detail({ service }: { service: Service }) {
  const [img, setImg] = React.useState(0);
  const [opts, setOpts] = React.useState<string[]>([]);
  const cart = useServiceCart();
  const navigate = useNavigate();
  const added = cart.has(service.id);
  const optTotal = service.options.filter((o) => opts.includes(o.id)).reduce((s, o) => s + o.price, 0);
  const add = () => cart.add.mutate({ service, optionIds: opts });

  const Cta = ({ full }: { full?: boolean }) => added
    ? <Button variant="outline" fullWidth={full} size="lg" leftIcon={<Check className="h-4 w-4" aria-hidden />} onClick={() => navigate('/cart')}>In cart · View cart</Button>
    : <Button variant="accent" fullWidth={full} size="lg" leftIcon={<ShoppingCart className="h-4 w-4" aria-hidden />} loading={cart.add.isPending} onClick={add}>Add to cart · {formatMoney(service.price + optTotal)}</Button>;

  return (
    <Container className="py-6 md:py-10">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Services', href: '/services' }, { label: service.categoryName, href: `/services?categoryId=${service.categoryId}` }, { label: service.name }]} />
      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-8">
          <section aria-label="Photos">
            <Img src={service.images[img]} alt={`${service.name} photo ${img + 1}`} ratio="4/3" className="rounded-[var(--radius-lg)]" eager />
            {service.images.length > 1 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto" aria-label="Choose photo">
                {service.images.map((src, i) => <li key={src}><button type="button" aria-label={`Show photo ${i + 1}`} aria-pressed={i === img} onClick={() => setImg(i)} className={cn('block h-16 w-20 overflow-hidden rounded-[var(--radius-md)] border-2 outline-none focus-visible:shadow-[var(--shadow-focus)]', i === img ? 'border-primary' : 'border-transparent')}><Img src={src} alt="" ratio="5/4" /></button></li>)}
              </ul>
            )}
          </section>
          <section>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{service.categoryName}</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-text md:text-3xl">{service.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
              <Rating value={service.rating} count={service.ratingCount} size="md" /><span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" aria-hidden />{formatDuration(service.durationMinutes)}</span><span>{service.completedCount.toLocaleString('en-IN')} jobs done</span>
            </div>
            <p className="mt-4 text-base leading-relaxed text-text">{service.description}</p>
            {service.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{service.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
          </section>
          <section aria-labelledby="included">
            <h2 id="included" className="font-display text-lg font-semibold">What is included</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {[`Visit by a verified ${service.categoryName.toLowerCase()} technician`, 'Inspection and diagnosis', 'Standard tools and consumables', 'Clean-up after the job', ...(service.warrantyDays ? [`${service.warrantyDays}-day workmanship warranty`] : [])].map((t) => <li key={t} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />{t}</li>)}
            </ul>
          </section>
          {service.additionalCharges.length > 0 && (
            <section aria-labelledby="extra">
              <h2 id="extra" className="font-display text-lg font-semibold">Additional charges</h2>
              <p className="mt-1 text-sm text-muted">Charged only if needed and always confirmed with you first.</p>
              <ul className="mt-3 divide-y divide-border rounded-[var(--radius-md)] border border-border">{service.additionalCharges.map((c) => <li key={c.label} className="flex items-center justify-between px-4 py-3 text-sm"><span>{c.label}{c.optional && <span className="ml-2 text-xs text-muted">optional</span>}</span><span className="font-medium">{formatMoney(c.amount)}</span></li>)}</ul>
            </section>
          )}
          {service.visitFee > 0 && <p className="text-sm text-muted">A visit fee of {formatMoney(service.visitFee)} applies if you cancel after the technician arrives.</p>}
          <Reviews serviceId={service.id} />
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="flex flex-col gap-4">
            <div><p className="text-sm text-muted">Starts at</p><p className="font-display text-3xl font-bold">{formatMoney(service.price)}</p><p className="text-xs text-muted">Taxes {service.taxRatePercent}% shown at checkout</p></div>
            {service.options.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold">Add-ons</legend>
                {service.options.map((o) => (
                  <Checkbox key={o.id} id={`opt-${o.id}`} checked={opts.includes(o.id)} onCheckedChange={(v) => setOpts((s) => (v === true ? [...s, o.id] : s.filter((x) => x !== o.id)))} label={<span className="flex justify-between gap-2"><span>{o.name}</span><span>+{formatMoney(o.price)}</span></span>} description={o.description} className="rounded-[var(--radius-md)] border border-border p-3" />
                ))}
              </fieldset>
            )}
            <div className="hidden lg:block"><Cta full /></div>
            <Divider />
            <ul className="flex flex-col gap-2 text-sm text-muted">
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-success" aria-hidden />{service.warrantyDays ? `${service.warrantyDays}-day warranty` : 'Quality guaranteed'}</li>
              <li className="flex items-center gap-2"><Star className="h-4 w-4 text-accent" aria-hidden />Rated {service.rating.toFixed(1)} by {service.ratingCount} customers</li>
              <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-secondary" aria-hidden />Free cancellation up to the server-set cutoff</li>
            </ul>
          </Card>
        </aside>
      </div>
      {/* Sticky mobile CTA */}
      <div className="fixed inset-x-0 bottom-14 z-[45] border-t border-border bg-surface p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden"><Cta full /></div>
      <div className="h-20 lg:hidden" aria-hidden />
    </Container>
  );
}

function Reviews({ serviceId }: { serviceId: string }) {
  const [page, setPage] = React.useState(1);
  const q = useQuery({ queryKey: ['catalogue', 'reviews', serviceId, page], queryFn: () => api.catalogue.reviews(serviceId, { page, pageSize: 5 }) });
  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-4">
      <h2 id="reviews" className="font-display text-lg font-semibold">Customer reviews</h2>
      {q.isPending ? <SkeletonText lines={5} /> : q.isError ? <ErrorState compact onRetry={() => void q.refetch()} />
        : q.data.items.length === 0 ? <EmptyState compact title="No reviews yet" description="Be the first to book and share how it went." />
        : (
          <>
            <ul className="flex flex-col divide-y divide-border">
              {q.data.items.map((r) => (
                <li key={r.id} className="flex gap-3 py-4">
                  <Avatar name={r.customerName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{r.customerName}</p><span className="text-xs text-muted">{formatDate(r.createdAt)}</span></div>
                    <Rating value={r.rating} className="mt-0.5" />
                    {r.comment && <p className="mt-2 text-sm text-text">{r.comment}</p>}
                    {r.technicianName && <p className="mt-1 text-xs text-muted">Technician: {r.technicianName}</p>}
                    {r.reply && <p className="mt-2 rounded-[var(--radius-md)] bg-surface-sunken p-3 text-sm text-muted"><span className="font-medium text-text">FixiT replied:</span> {r.reply}</p>}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPageChange={setPage} />
          </>
        )}
      <p className="text-sm text-muted">Looking for something else? <Link to="/services" className="text-link hover:underline">Browse all services</Link>.</p>
    </section>
  );
}
