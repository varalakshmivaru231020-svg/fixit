import * as React from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { Button, cn, formatMoney } from '@fixit/ui';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location-store';
import { useDebouncedValue } from '@/lib/utils';

export function HeroSearch() {
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const dq = useDebouncedValue(q.trim(), 250);
  const { area } = useLocation();
  const navigate = useNavigate();
  const listId = 'hero-search-results';
  const results = useQuery({ queryKey: ['catalogue', 'services', { q: dq, areaId: area?.areaId, pageSize: 6 }], queryFn: () => api.catalogue.services({ q: dq, areaId: area?.areaId, pageSize: 6 }), enabled: dq.length >= 2 });
  const items = results.data?.items ?? [];
  const go = () => { setOpen(false); if (active >= 0 && items[active]) navigate(`/services/${items[active].slug}`); else navigate(`/services?q=${encodeURIComponent(q.trim())}`); };
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); go(); }} className="relative">
      <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] bg-surface p-2 shadow-lg sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-subtle" aria-hidden />
          <input role="combobox" aria-expanded={open && items.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined} aria-label="Search for a service"
            value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); } else if (e.key === 'Escape') setOpen(false); }}
            placeholder="Search for AC service, plumber, deep cleaning…" className="h-12 w-full rounded-[var(--radius-md)] bg-transparent pl-11 pr-3 text-base text-text placeholder:text-subtle outline-none focus-visible:shadow-[var(--shadow-focus)]" />
        </div>
        <Button type="submit" variant="accent" size="lg" className="sm:w-32">Search</Button>
      </div>
      {open && dq.length >= 2 && (
        <ul id={listId} role="listbox" aria-label="Suggestions" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface shadow-xl">
          {results.isPending ? <li className="px-4 py-3 text-sm text-muted">Searching…</li>
            : items.length === 0 ? <li className="px-4 py-3 text-sm text-muted">No services match "{dq}". Press Enter to browse all.</li>
            : items.map((s, i) => (
              <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={active === i} onMouseDown={() => navigate(`/services/${s.slug}`)} onMouseEnter={() => setActive(i)}
                className={cn('flex min-h-[48px] cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left text-sm', active === i ? 'bg-surface-sunken' : '')}>
                <span><span className="font-medium text-text">{s.name}</span><span className="block text-xs text-muted">{s.categoryName}</span></span>
                <span className="shrink-0 font-semibold">{formatMoney(s.price)}</span>
              </li>
            ))}
        </ul>
      )}
    </form>
  );
}
