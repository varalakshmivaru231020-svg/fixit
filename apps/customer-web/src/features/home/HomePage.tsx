import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, Tag } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useLocation } from '@/lib/location-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Container } from '@/components/Container';
import { HeroSearch } from './HeroSearch';
import { BannerCarousel } from './BannerCarousel';
import { CategoryGrid, CategoryRail, FaqSection, HowItWorks, PartnerCta, ReviewsSection, ServiceRow, TrustStrip } from './sections';

export default function HomePage() {
  useDocumentTitle('');
  const { area } = useLocation();
  const { isAuthenticated } = useAuth();
  const cats = useQuery({ queryKey: ['catalogue', 'categories'], queryFn: () => api.catalogue.categories(), staleTime: 600_000 });
  const featured = useQuery({ queryKey: ['catalogue', 'featured', area?.areaId], queryFn: () => api.catalogue.featured(area?.areaId) });
  const banners = useQuery({ queryKey: ['catalogue', 'banners'], queryFn: () => api.catalogue.banners(), staleTime: 600_000 });

  return (
    <>
      <section aria-labelledby="hero" className="bg-primary text-on-primary">
        <Container className="grid gap-8 py-12 md:grid-cols-[1fr_360px] md:items-center md:py-20">
          <div className="flex flex-col gap-6">
            <h1 id="hero" className="font-display text-3xl font-extrabold leading-tight sm:text-4xl lg:text-5xl">Home services, booked in a minute</h1>
            <p className="max-w-xl text-base text-white/85 md:text-lg">AC repair, deep cleaning, plumbing, electrical and more. Verified technicians in {area ? area.name : 'your area'}, at a time you choose.</p>
            <HeroSearch />
            <TrustStrip />
          </div>
          <aside aria-label="First booking offer" className="rounded-[var(--radius-xl)] bg-surface p-6 text-text shadow-xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-warning-text"><Tag className="h-3.5 w-3.5" aria-hidden />First booking offer</p>
            <p className="mt-3 font-display text-3xl font-extrabold">₹100 off</p>
            <p className="mt-1 text-sm text-muted">Use code <code className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-sm font-semibold text-text">FIXIT100</code> at checkout</p>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              {['Verified, background-checked technicians', '30-day workmanship warranty', 'Pay online or after the service'].map((t) => <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />{t}</li>)}
            </ul>
            <Link to="/services" className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-[var(--radius-md)] bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover outline-none focus-visible:shadow-[var(--shadow-focus)]">Book a service</Link>
          </aside>
        </Container>
      </section>

      <Container className="flex flex-col gap-14 py-10 md:py-14">
        {banners.data && banners.data.length > 0 && <BannerCarousel banners={banners.data.filter((b) => b.active).sort((a, b) => a.displayOrder - b.displayOrder)} />}
        <section aria-labelledby="cats" className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-3"><h2 id="cats" className="font-display text-xl font-bold text-text md:text-2xl">What do you need fixed?</h2><Link to="/services" className="text-sm font-medium text-link hover:underline">All services</Link></div>
          <CategoryGrid categories={cats.data} loading={cats.isPending} error={cats.isError} onRetry={() => void cats.refetch()} />
        </section>
        <ServiceRow title="Most booked" description="Popular with neighbours this month" services={featured.data?.popular} loading={featured.isPending} error={featured.isError} onRetry={() => void featured.refetch()} moreHref="/services?sort=popular" />
        <CategoryRail categories={featured.data?.categories} loading={featured.isPending} />
        <ServiceRow title="Recommended for you" services={featured.data?.recommended} loading={featured.isPending} error={featured.isError} onRetry={() => void featured.refetch()} moreHref="/services?sort=rating" />
        {(featured.isPending || (featured.data?.newest?.length ?? 0) > 0) && <ServiceRow title="New on FixiT" description="Recently added services" services={featured.data?.newest} loading={featured.isPending} error={featured.isError} onRetry={() => void featured.refetch()} moreHref="/services?sort=newest" />}
        {isAuthenticated && <ServiceRow title="Book again" description="Services you have used before" services={featured.data?.recent} loading={featured.isPending} error={featured.isError} onRetry={() => void featured.refetch()} moreHref="/bookings?tab=past" />}
        <HowItWorks />
        <ReviewsSection services={featured.data?.popular} />
        <FaqSection />
        <PartnerCta />
      </Container>
    </>
  );
}
