import * as React from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AirVent, BadgeCheck, Bug, CalendarCheck, ChevronDown, Droplets, Hammer, Paintbrush, Plug, ShieldCheck, Sparkles, Star, UserCheck, Wrench, Zap, type LucideIcon } from 'lucide-react';
import type { FeaturedCategory, Review, Service, ServiceCategory } from '@fixit/api-client';
import { Avatar, Card, ErrorState, Rating, Skeleton, SkeletonCard, cn, formatDate, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { ServiceCard } from '@/components/ServiceCard';

const icons: Record<string, LucideIcon> = { ac: AirVent, cleaning: Sparkles, electrical: Zap, plumbing: Droplets, carpentry: Hammer, painting: Paintbrush, appliance: Plug, pest: Bug, repair: Wrench };
export function categoryIcon(key: string): LucideIcon { return icons[key.toLowerCase()] ?? Wrench; }

export function CategoryGrid({ categories, loading, error, onRetry }: { categories?: ServiceCategory[]; loading: boolean; error: boolean; onRetry: () => void }) {
  if (error) return <ErrorState compact onRetry={onRetry} />;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
      {loading ? Array.from({ length: 6 }).map((_, i) => <li key={i}><Skeleton className="h-28 rounded-[var(--radius-lg)]" /></li>)
        : categories?.filter((c) => c.active).sort((a, b) => a.displayOrder - b.displayOrder).map((c) => { const Icon = categoryIcon(c.iconKey); return (
          <li key={c.id}>
            <Link to={`/services/c/${c.slug}`} className="flex h-full min-h-[112px] flex-col items-start justify-between gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-md outline-none focus-visible:shadow-[var(--shadow-focus)] motion-reduce:hover:translate-y-0">
              <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-secondary-soft text-primary"><Icon className="h-5 w-5" aria-hidden /></span>
              <span><span className="block font-display text-sm font-semibold text-text">{c.name}</span><span className="block text-xs text-muted">{c.servicesCount} services</span></span>
            </Link>
          </li>
        ); })}
    </ul>
  );
}

/** Category rails like a rate-card index: rating and the price range of each category, linking to its page. */
export function CategoryRail({ categories, loading }: { categories?: FeaturedCategory[]; loading: boolean }) {
  if (!loading && !categories?.length) return null;
  return (
    <section aria-labelledby="cat-rail" className="flex flex-col gap-4">
      <div><h2 id="cat-rail" className="font-display text-xl font-bold text-text md:text-2xl">Browse by category</h2><p className="mt-1 text-sm text-muted">Fixed prices, shown before you book.</p></div>
      <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 md:grid md:grid-cols-2 md:overflow-visible lg:grid-cols-4">
        {loading ? Array.from({ length: 4 }).map((_, i) => <li key={i} className="min-w-[240px] snap-start md:min-w-0"><Skeleton className="h-28 rounded-[var(--radius-lg)]" /></li>)
          : categories!.map(({ category: c, rating, minPrice, maxPrice }) => { const Icon = categoryIcon(c.iconKey); return (
            <li key={c.id} className="min-w-[240px] snap-start md:min-w-0">
              <Link to={`/services/c/${c.slug}`} className="flex h-full flex-col gap-3 rounded-[var(--radius-lg)] border border-border bg-surface p-4 transition-shadow hover:shadow-md outline-none focus-visible:shadow-[var(--shadow-focus)]">
                <div className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-secondary-soft text-primary"><Icon className="h-5 w-5" aria-hidden /></span><span className="font-display text-base font-semibold text-text">{c.name}</span></div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  {rating > 0 ? <Rating value={rating} /> : <span className="text-muted">New</span>}
                  <span className="text-muted">{minPrice === maxPrice ? formatMoney(minPrice) : `${formatMoney(minPrice)} – ${formatMoney(maxPrice)}`}</span>
                </div>
              </Link>
            </li>
          ); })}
      </ul>
    </section>
  );
}

export function ServiceRow({ title, description, services, loading, error, onRetry, moreHref }: { title: string; description?: string; services?: Service[]; loading: boolean; error: boolean; onRetry: () => void; moreHref?: string }) {
  if (!loading && !error && !services?.length) return null;
  return (
    <section aria-labelledby={`row-${title.replace(/\s/g, '-')}`} className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div><h2 id={`row-${title.replace(/\s/g, '-')}`} className="font-display text-xl font-bold text-text md:text-2xl">{title}</h2>{description && <p className="mt-1 text-sm text-muted">{description}</p>}</div>
        {moreHref && <Link to={moreHref} className="shrink-0 text-sm font-medium text-link hover:underline">See all</Link>}
      </div>
      {error ? <ErrorState compact onRetry={onRetry} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {loading ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} className="h-72" />) : services?.slice(0, 8).map((s) => <ServiceCard key={s.id} service={s} compact />)}
        </div>
      )}
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    { icon: CalendarCheck, title: 'Pick a service and slot', body: 'Choose what needs fixing, see the upfront price and pick a 2-hour window that suits you.' },
    { icon: UserCheck, title: 'A verified technician arrives', body: 'Background-checked, skill-tested professionals. Track them live and share your start OTP.' },
    { icon: ShieldCheck, title: 'Pay when you are happy', body: 'Pay online or after the job. Every service is covered by a 30-day workmanship warranty.' },
  ];
  return (
    <section aria-labelledby="how" className="rounded-[var(--radius-xl)] bg-surface-inverse px-5 py-10 text-on-inverse md:px-10 md:py-14">
      <h2 id="how" className="font-display text-2xl font-bold md:text-3xl">How FixiT works</h2>
      <p className="mt-2 max-w-xl text-sm text-on-inverse/80 md:text-base">Three steps from problem to fixed. No haggling, no waiting around all day.</p>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-white/5 p-5">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent font-display font-bold text-on-accent">{i + 1}</span><s.icon className="h-6 w-6 text-accent" aria-hidden /></div>
            <h3 className="font-display text-lg font-semibold">{s.title}</h3>
            <p className="text-sm text-on-inverse/80">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ReviewsSection({ services }: { services?: Service[] }) {
  const top = (services ?? []).slice(0, 2);
  const q = useQuery({ queryKey: ['catalogue', 'home-reviews', top.map((s) => s.id)], enabled: top.length > 0, queryFn: async () => { const all = await Promise.all(top.map((s) => api.catalogue.reviews(s.id, { pageSize: 3, sort: 'rating:desc' }))); return all.flatMap((r) => r.items).slice(0, 6); } });
  const reviews: Review[] = q.data ?? [];
  if (!top.length || (q.isSuccess && !reviews.length)) return null;
  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-4">
      <div><h2 id="reviews" className="font-display text-xl font-bold text-text md:text-2xl">What customers say</h2><p className="mt-1 text-sm text-muted">Real reviews from completed bookings.</p></div>
      <ul className="grid gap-4 md:grid-cols-3">
        {q.isPending ? Array.from({ length: 3 }).map((_, i) => <li key={i}><SkeletonCard /></li>) : reviews.map((r) => (
          <li key={r.id}><Card as="article" className="flex h-full flex-col gap-3">
            <div className="flex items-center justify-between"><Rating value={r.rating} /><span className="text-xs text-muted">{formatDate(r.createdAt)}</span></div>
            <p className="flex-1 text-sm text-text">“{r.comment ?? 'Great service, would book again.'}”</p>
            <div className="flex items-center gap-3"><Avatar name={r.customerName} size="sm" /><div><p className="text-sm font-semibold">{r.customerName}</p>{r.serviceName && <p className="text-xs text-muted">{r.serviceName}</p>}</div></div>
          </Card></li>
        ))}
      </ul>
    </section>
  );
}

export function FaqSection() {
  const q = useQuery({ queryKey: ['catalogue', 'faqs'], queryFn: () => api.catalogue.faqs(), staleTime: 3_600_000 });
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <section aria-labelledby="faqs" className="grid gap-6 md:grid-cols-[1fr_2fr]">
      <div><h2 id="faqs" className="font-display text-xl font-bold text-text md:text-2xl">Frequently asked questions</h2><p className="mt-1 text-sm text-muted">Still stuck? <Link to="/help" className="text-link hover:underline">Visit the help centre</Link>.</p></div>
      {q.isPending ? <div className="flex flex-col gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
        : q.isError ? <ErrorState compact onRetry={() => void q.refetch()} />
        : (
          <ul className="divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">
            {q.data.map((f, i) => (
              <li key={i}>
                <h3><button type="button" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-3 text-left font-medium text-text hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)]">{f.q}<ChevronDown className={cn('h-5 w-5 shrink-0 text-subtle transition-transform', open === i && 'rotate-180')} aria-hidden /></button></h3>
                {open === i && <div id={`faq-${i}`} className="px-5 pb-4 text-sm text-muted">{f.a}</div>}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

export function PartnerCta() {
  return (
    <section aria-labelledby="partner" className="flex flex-col items-start gap-5 rounded-[var(--radius-xl)] border border-border bg-accent-soft p-6 md:flex-row md:items-center md:justify-between md:p-10">
      <div className="max-w-xl">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning-text"><BadgeCheck className="h-4 w-4" aria-hidden />For professionals</p>
        <h2 id="partner" className="mt-2 font-display text-2xl font-bold text-text">Earn more as a FixiT partner</h2>
        <p className="mt-2 text-sm text-muted md:text-base">Steady jobs near you, weekly payouts, zero lead fees. Join 400+ technicians already on the platform.</p>
      </div>
      <Link to="/partner" className="inline-flex h-12 items-center justify-center rounded-[var(--radius-md)] bg-surface-inverse px-6 text-sm font-medium text-on-inverse hover:bg-primary outline-none focus-visible:shadow-[var(--shadow-focus)]">Become a partner</Link>
    </section>
  );
}

export function TrustStrip() {
  const items = [{ icon: UserCheck, text: 'Verified technicians' }, { icon: ShieldCheck, text: '30-day warranty' }, { icon: Star, text: '4.8 average rating' }];
  return <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/90">{items.map((i) => <li key={i.text} className="inline-flex items-center gap-2"><i.icon className="h-4 w-4 text-accent" aria-hidden />{i.text}</li>)}</ul>;
}
