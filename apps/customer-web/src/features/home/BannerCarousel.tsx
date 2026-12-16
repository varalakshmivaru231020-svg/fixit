import * as React from 'react';
import { useNavigate } from 'react-router';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { Banner } from '@fixit/api-client';
import { IconButton, cn } from '@fixit/ui';
import { Img } from '@/components/Img';

export function BannerCarousel({ banners }: { banners: Banner[] }) {
  const [i, setI] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const navigate = useNavigate();
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const n = banners.length;
  React.useEffect(() => {
    if (paused || reduce || n < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 5000);
    return () => clearInterval(t);
  }, [paused, reduce, n]);
  if (!n) return null;
  const act = (b: Banner) => {
    if (b.actionType === 'SERVICE' && b.actionValue) navigate(`/services/${b.actionValue}`);
    else if (b.actionType === 'CATEGORY' && b.actionValue) navigate(`/services?categoryId=${b.actionValue}`);
    else if (b.actionType === 'COUPON' && b.actionValue) navigate(`/cart?coupon=${b.actionValue}`);
    else if (b.actionType === 'URL' && b.actionValue) window.open(b.actionValue, '_blank', 'noopener');
  };
  return (
    <section aria-roledescription="carousel" aria-label="Offers" className="relative" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="overflow-hidden rounded-[var(--radius-lg)]">
        <div className="flex transition-transform duration-[var(--duration-slow)] ease-[var(--ease-standard)] motion-reduce:transition-none" style={{ transform: `translateX(-${i * 100}%)` }}>
          {banners.map((b, k) => (
            <div key={b.id} role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}: ${b.title}`} aria-hidden={k !== i} className="w-full shrink-0">
              <button type="button" onClick={() => act(b)} tabIndex={k === i ? 0 : -1} className="relative block w-full text-left outline-none focus-visible:shadow-[var(--shadow-focus)]" aria-label={`${b.title}. ${b.description ?? ''}`}>
                <Img src={b.imageUrl} alt="" ratio="21/9" className="rounded-[var(--radius-lg)] md:[aspect-ratio:32/9]" eager={k === 0} />
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-surface-inverse/80 to-transparent p-5 md:p-8">
                  <h3 className="font-display text-xl font-bold text-white md:text-3xl">{b.title}</h3>
                  {b.description && <p className="mt-1 max-w-xl text-sm text-white/90 md:text-base">{b.description}</p>}
                </div>
              </button>
            </div>
          ))}
        </div>
      </div>
      {n > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <IconButton label="Previous offer" size="sm" onClick={() => setI((x) => (x - 1 + n) % n)}><ChevronLeft className="h-4 w-4" /></IconButton>
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Choose slide">
            {banners.map((b, k) => <button key={b.id} type="button" role="tab" aria-selected={k === i} aria-label={`Go to slide ${k + 1}`} onClick={() => setI(k)} className={cn('h-11 w-6 outline-none focus-visible:shadow-[var(--shadow-focus)]')}><span aria-hidden className={cn('block h-2 rounded-full transition-all', k === i ? 'w-6 bg-primary' : 'mx-auto w-2 bg-border-strong')} /></button>)}
          </div>
          <IconButton label="Next offer" size="sm" onClick={() => setI((x) => (x + 1) % n)}><ChevronRight className="h-4 w-4" /></IconButton>
          <IconButton label={paused ? 'Play carousel' : 'Pause carousel'} size="sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</IconButton>
        </div>
      )}
    </section>
  );
}
