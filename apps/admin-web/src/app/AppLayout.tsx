import * as React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, LogOut, Menu as MenuIcon, Search, User, X, CalendarCheck, Users, Wrench, AlertTriangle, UserCheck } from 'lucide-react';
import { Avatar, Button, IconButton, Logo, Menu, cn } from '@fixit/ui';
import { useAuth } from '@/lib/auth-store';
import { api } from '@/lib/api';
import { NAV, type NavItem } from '@/lib/nav';
import { Popover } from '@/components/Popover';

const COLLAPSE_KEY = 'fixit.admin.sidebar';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const loc = useLocation();
  React.useEffect(() => { setMobileOpen(false); }, [loc.pathname]);
  const toggle = () => setCollapsed((c) => { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1'); return !c; });

  return (
    <div className="min-h-dvh bg-bg text-text">
      {/* Desktop sidebar (>= lg). Below lg it becomes a drawer. */}
      <aside className={cn('fixed inset-y-0 left-0 z-[30] hidden flex-col bg-[var(--color-surface-inverse)] text-on-inverse transition-[width] duration-[var(--duration-base)] ease-[var(--ease-standard)] lg:flex', collapsed ? 'w-[72px]' : 'w-64')} aria-label="Primary">
        <SidebarContent collapsed={collapsed} onToggle={toggle} />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-[50] lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-overlay" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] flex-col bg-[var(--color-surface-inverse)] text-on-inverse shadow-xl animate-[fx-slide-left_var(--duration-slow)_var(--ease-emphasized)]" aria-label="Primary">
            <SidebarContent collapsed={false} onClose={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className={cn('flex min-h-dvh flex-col transition-[padding] duration-[var(--duration-base)]', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function SidebarContent({ collapsed, onToggle, onClose }: { collapsed: boolean; onToggle?: () => void; onClose?: () => void }) {
  const { can } = useAuth();
  const loc = useLocation();
  const items = NAV.filter((n) => can(n.permission));
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({});
  const isActive = (n: NavItem) => n.to === '/' ? loc.pathname === '/' : (loc.pathname === n.to || loc.pathname.startsWith(n.to + '/') || (n.children?.some((c) => loc.pathname === c.to || loc.pathname.startsWith(c.to + '/')) ?? false));
  return (
    <>
      <div className={cn('flex h-16 items-center border-b border-white/10 px-4', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && <Logo variant="light" size="sm" />}
        {collapsed && <span className="font-display text-xl font-extrabold text-white" aria-label="FixiT">F<span className="text-accent">T</span></span>}
        {onClose && <IconButton label="Close menu" size="sm" className="text-on-inverse hover:bg-white/10" onClick={onClose}><X className="h-5 w-5" /></IconButton>}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Sections">
        <ul className="flex flex-col gap-0.5">
          {items.map((n) => {
            const active = isActive(n);
            const kids = n.children?.filter((c) => can(c.permission)) ?? [];
            const open = openGroups[n.to] ?? active;
            return (
              <li key={n.to}>
                <div className="flex items-center">
                  <NavLink to={n.to} end={n.to === '/'} title={collapsed ? n.label : undefined}
                    className={cn('flex h-11 flex-1 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-medium text-white/80 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:shadow-[var(--shadow-focus)]', active && 'bg-white/15 text-white', collapsed && 'justify-center px-0')}>
                    <n.icon className="h-5 w-5 shrink-0" aria-hidden />
                    {!collapsed && <span className="truncate">{n.label}</span>}
                  </NavLink>
                  {!collapsed && kids.length > 1 && (
                    <button type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${n.label}`} aria-expanded={open} onClick={() => setOpenGroups((g) => ({ ...g, [n.to]: !open }))} className="flex h-11 w-9 items-center justify-center rounded-[var(--radius-md)] text-white/60 hover:bg-white/10 hover:text-white">
                      <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
                    </button>
                  )}
                </div>
                {!collapsed && kids.length > 1 && open && (
                  <ul className="mb-1 ml-5 mt-0.5 flex flex-col gap-0.5 border-l border-white/10 pl-3">
                    {kids.map((c) => (
                      <li key={c.to}>
                        <NavLink to={c.to} end className={({ isActive: a }) => cn('flex h-10 items-center rounded-[var(--radius-sm)] px-2 text-sm text-white/70 hover:bg-white/10 hover:text-white', a && 'bg-white/10 text-white font-medium')}>{c.label}</NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      {onToggle && (
        <div className="border-t border-white/10 p-2">
          <button type="button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] text-sm text-white/70 hover:bg-white/10 hover:text-white">
            {collapsed ? <ChevronRight className="h-5 w-5" /> : <><ChevronLeft className="h-5 w-5" /><span>Collapse</span></>}
          </button>
        </div>
      )}
    </>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user, signOut, can } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = React.useState('');
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); inputRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (where: 'bookings' | 'customers' | 'technicians') => {
    const term = q.trim(); if (!term) return;
    nav(`/${where}?q=${encodeURIComponent(term)}`); setSearchOpen(false); setQ('');
  };
  const targets = [
    { key: 'bookings' as const, label: 'bookings', icon: CalendarCheck, perm: 'bookings:view' as const },
    { key: 'customers' as const, label: 'customers', icon: Users, perm: 'customers:view' as const },
    { key: 'technicians' as const, label: 'technicians', icon: Wrench, perm: 'technicians:view' as const },
  ].filter((t) => can(t.perm));
  const guess = (): typeof targets[number]['key'] => /^fx|^bk|^#/i.test(q) ? 'bookings' : /^\+?\d{6,}/.test(q) ? 'customers' : (targets[0]?.key ?? 'bookings');

  return (
    <header className="sticky top-0 z-[20] flex h-16 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur sm:px-6 lg:px-8">
      <IconButton label="Open menu" className="lg:hidden" onClick={onMenu}><MenuIcon className="h-5 w-5" /></IconButton>
      <div className="relative flex-1 max-w-xl">
        <label htmlFor="global-search" className="sr-only">Search bookings, customers, technicians</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <input ref={inputRef} id="global-search" type="search" value={q} placeholder="Search bookings, customers, technicians…  (press /)" autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setSearchOpen(!!e.target.value); }} onFocus={() => setSearchOpen(!!q)} onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
          onKeyDown={(e) => { if (e.key === 'Enter') go(guess()); if (e.key === 'Escape') { setSearchOpen(false); inputRef.current?.blur(); } }}
          className="h-11 w-full rounded-[var(--radius-md)] border border-border-strong bg-surface pl-9 pr-3 text-sm outline-none transition-[border-color,box-shadow] focus:border-ring focus:shadow-[var(--shadow-focus)]" />
        {searchOpen && q.trim() && (
          <ul role="listbox" aria-label="Search targets" className="absolute left-0 right-0 top-full z-[40] mt-1 overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface p-1 shadow-lg">
            {targets.map((t) => (
              <li key={t.key} role="option" aria-selected={guess() === t.key}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(t.key)} className={cn('flex h-10 w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-left text-sm hover:bg-surface-sunken', guess() === t.key && 'bg-surface-sunken')}>
                  <t.icon className="h-4 w-4 text-subtle" aria-hidden /> Search {t.label} for <span className="font-medium">“{q.trim()}”</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1">
        {can('dashboard:view') && <Notifications open={notifOpen} onOpenChange={setNotifOpen} />}
        {user && (
          <Menu align="end" trigger={
            <button type="button" aria-label="Account menu" className="flex h-11 items-center gap-2 rounded-[var(--radius-md)] px-2 hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)] outline-none">
              <Avatar name={user.name} src={user.avatarUrl} size="sm" />
              <span className="hidden text-left sm:block"><span className="block text-sm font-medium leading-tight">{user.name}</span><span className="block text-xs text-muted leading-tight">{user.role.replace(/_/g, ' ').toLowerCase()}</span></span>
              <ChevronDown className="hidden h-4 w-4 text-subtle sm:block" aria-hidden />
            </button>}
            items={[
              { label: 'My profile & users', icon: <User />, onSelect: () => nav('/roles/users'), disabled: !can('roles:view') },
              'separator',
              { label: 'Sign out', icon: <LogOut />, destructive: true, onSelect: () => { void api.auth.logout().catch(() => undefined); signOut(); nav('/login'); } },
            ]} />
        )}
      </div>
    </header>
  );
}

/** No dedicated admin notifications endpoint exists; derive an operational inbox from dashboard metrics + pending approvals. */
function Notifications({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const nav = useNavigate();
  const metrics = useQuery({ queryKey: ['admin', 'dashboard', 'metrics'], queryFn: () => api.admin.dashboard.metrics(), refetchInterval: 60_000 });
  const approvals = useQuery({ queryKey: ['admin', 'dashboard', 'pending-approvals'], queryFn: () => api.admin.dashboard.pendingApprovals(), enabled: open });
  const m = metrics.data;
  const items: { key: string; icon: React.ReactNode; title: string; body: string; to: string }[] = [];
  if (m?.unassignedBookings) items.push({ key: 'unassigned', icon: <AlertTriangle className="h-4 w-4 text-warning-text" />, title: `${m.unassignedBookings} unassigned booking${m.unassignedBookings > 1 ? 's' : ''}`, body: 'Assign a technician before the slot starts.', to: '/bookings?status=unassigned' });
  if (m?.pendingApprovals) items.push({ key: 'approvals', icon: <UserCheck className="h-4 w-4 text-info-text" />, title: `${m.pendingApprovals} technician approval${m.pendingApprovals > 1 ? 's' : ''} waiting`, body: 'Review KYC documents.', to: '/technicians?kycStatus=SUBMITTED' });
  if (m?.pendingPayoutCount) items.push({ key: 'payouts', icon: <Bell className="h-4 w-4 text-subtle" />, title: `${m.pendingPayoutCount} payout request${m.pendingPayoutCount > 1 ? 's' : ''} pending`, body: 'Approve or reject in Payouts.', to: '/payouts?status=PENDING' });
  if (m?.lowStockProducts) items.push({ key: 'stock', icon: <Bell className="h-4 w-4 text-subtle" />, title: `${m.lowStockProducts} product${m.lowStockProducts > 1 ? 's' : ''} low on stock`, body: 'Restock from Products.', to: '/products?lowStock=true' });
  approvals.data?.slice(0, 3).forEach((t) => items.push({ key: `t-${t.id}`, icon: <UserCheck className="h-4 w-4 text-info-text" />, title: `${t.name} submitted KYC`, body: `${t.skills.slice(0, 2).join(', ')} · ${t.experienceYears} yrs experience`, to: `/technicians/${t.id}?tab=kyc` }));
  const count = items.length;
  return (
    <Popover open={open} onOpenChange={onOpenChange} trigger={(p) => (
      <button type="button" {...p} aria-label={`Notifications${count ? `, ${count} new` : ''}`} className="relative flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)] outline-none">
        <Bell className="h-5 w-5" />
        {count > 0 && <span className="absolute right-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{count}</span>}
      </button>
    )}>
      <div className="flex items-center justify-between px-2 py-1.5"><p className="text-sm font-semibold">Needs attention</p><Button variant="link" size="sm" onClick={() => { nav('/'); onOpenChange(false); }}>Dashboard</Button></div>
      {items.length === 0 ? <p className="px-2 py-6 text-center text-sm text-muted">You are all caught up.</p> : (
        <ul className="max-h-80 overflow-y-auto">
          {items.map((it) => (
            <li key={it.key}>
              <button type="button" onClick={() => { nav(it.to); onOpenChange(false); }} className="flex w-full items-start gap-3 rounded-[var(--radius-md)] px-2 py-2.5 text-left hover:bg-surface-sunken">
                <span className="mt-0.5 shrink-0">{it.icon}</span>
                <span className="min-w-0"><span className="block text-sm font-medium text-text">{it.title}</span><span className="block text-xs text-muted">{it.body}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
