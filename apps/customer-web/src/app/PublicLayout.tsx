import * as React from 'react';
import { Link, NavLink, Outlet, useLocation as useRouterLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarCheck, ChevronDown, Home, LogOut, MapPin, Menu as MenuIcon, ShoppingBag, ShoppingCart, User, X } from 'lucide-react';
import { Avatar, Button, IconButton, Logo, Menu, cn, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useLocation } from '@/lib/location-store';
import { useAuthModal } from '@/features/auth/AuthModal';
import { useServiceCart } from '@/features/cart/useServiceCart';
import { useShopCart } from '@/features/shop/useShopCart';
import { ShopCartDrawer } from '@/features/shop/ShopCartDrawer';
import { LocationModal } from './LocationModal';
import { Container } from '@/components/Container';

const navLinks = [
  { to: '/services', label: 'Services' },
  { to: '/shop', label: 'Shop' },
  { to: '/bookings', label: 'My bookings' },
  { to: '/partner', label: 'Become a partner' },
];

export function useUnreadCount() {
  const { isAuthenticated } = useAuth();
  return useQuery({ queryKey: ['customer', 'notifications', 'unread'], queryFn: () => api.customer.notifications({ page: 1, pageSize: 50, read: false }), enabled: isAuthenticated, refetchInterval: 60_000, select: (d) => d.items.filter((n) => !n.read).length });
}

function Header() {
  const { user, isAuthenticated, signOut } = useAuth();
  const { area, openSelector } = useLocation();
  const { openAuth } = useAuthModal();
  const navigate = useNavigate();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const serviceCart = useServiceCart();
  const shopCart = useShopCart();
  const [shopOpen, setShopOpen] = React.useState(false);
  const unread = useUnreadCount();
  const loc = useRouterLocation();
  React.useEffect(() => { setMobileOpen(false); }, [loc.pathname]);

  const logout = async () => { try { await api.auth.logout(); } catch { /* ignore */ } signOut(); toast.info('You have been logged out'); navigate('/'); };

  return (
    <header className="sticky top-0 z-[50] border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      <Container className="flex h-16 items-center gap-3 md:gap-6">
        <Link to="/" className="shrink-0 rounded-[var(--radius-sm)] outline-none focus-visible:shadow-[var(--shadow-focus)]" aria-label="FixiT home"><Logo /></Link>
        <button type="button" onClick={openSelector} className="flex min-h-[44px] max-w-[150px] items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-left text-sm hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)] sm:max-w-[280px]" aria-label={`Serving at ${area ? `${area.name}, ${area.city}` : 'no location chosen'}. Change location`}>
          <MapPin className="h-4 w-4 shrink-0 text-secondary" aria-hidden />
          <span className="min-w-0 leading-tight">
            <span className="hidden text-[11px] uppercase tracking-wide text-muted sm:block">Serving at</span>
            <span className="block truncate font-medium">{area ? `${area.name}, ${area.city}` : 'Choose location'}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
        </button>
        <nav aria-label="Primary" className="ml-auto hidden items-center gap-1 lg:flex">
          {navLinks.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => cn('inline-flex h-11 items-center rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors hover:bg-surface-sunken', isActive ? 'text-primary' : 'text-text')}>{l.label}</NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <IconButton label={`Shop cart, ${shopCart.count} items`} onClick={() => setShopOpen(true)} className="relative">
            <ShoppingBag className="h-5 w-5" />
            {shopCart.count > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] font-bold leading-[18px] text-on-accent">{shopCart.count}</span>}
          </IconButton>
          <Link to="/cart" aria-label={`Service cart, ${serviceCart.count} items`} className="relative inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)] outline-none">
            <ShoppingCart className="h-5 w-5" aria-hidden />
            {serviceCart.count > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] font-bold leading-[18px] text-on-accent">{serviceCart.count}</span>}
          </Link>
          {isAuthenticated && (
            <Link to="/account/notifications" aria-label={`Notifications${unread.data ? `, ${unread.data} unread` : ''}`} className="relative hidden h-11 w-11 items-center justify-center rounded-[var(--radius-md)] hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)] outline-none sm:inline-flex">
              <Bell className="h-5 w-5" aria-hidden />
              {!!unread.data && <span aria-hidden className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface" />}
            </Link>
          )}
          {isAuthenticated && user ? (
            <div className="hidden sm:block">
              <Menu trigger={<button type="button" className="flex h-11 items-center gap-2 rounded-[var(--radius-md)] px-2 hover:bg-surface-sunken outline-none focus-visible:shadow-[var(--shadow-focus)]" aria-label="Account menu"><Avatar name={user.name} src={user.avatarUrl} size="sm" /><span className="hidden max-w-[120px] truncate text-sm font-medium md:inline">{user.name.split(' ')[0]}</span><ChevronDown className="h-4 w-4 text-subtle" aria-hidden /></button>}
                items={[
                  { label: 'My bookings', icon: <CalendarCheck />, onSelect: () => navigate('/bookings') },
                  { label: 'Orders', icon: <ShoppingBag />, onSelect: () => navigate('/orders') },
                  { label: 'Account', icon: <User />, onSelect: () => navigate('/account') },
                  'separator',
                  { label: 'Log out', icon: <LogOut />, onSelect: () => void logout(), destructive: true },
                ]} />
            </div>
          ) : (
            <Button variant="primary" className="hidden bg-surface-inverse text-on-inverse hover:bg-primary sm:inline-flex" onClick={() => openAuth()}>Log in</Button>
          )}
          <IconButton label={mobileOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileOpen} aria-controls="mobile-menu" className="lg:hidden" onClick={() => setMobileOpen((o) => !o)}>{mobileOpen ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}</IconButton>
        </div>
      </Container>
      {mobileOpen && (
        <nav id="mobile-menu" aria-label="Mobile" className="border-t border-border bg-surface lg:hidden">
          <Container className="flex flex-col gap-1 py-3">
            <button type="button" onClick={() => { setMobileOpen(false); openSelector(); }} className="flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] px-3 text-left text-sm hover:bg-surface-sunken">
              <MapPin className="h-4 w-4 text-secondary" aria-hidden /><span className="font-medium">{area ? `${area.name}, ${area.city}` : 'Choose location'}</span><span className="ml-auto text-xs text-link">Change</span>
            </button>
            {navLinks.map((l) => <NavLink key={l.to} to={l.to} className={({ isActive }) => cn('flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-sm font-medium hover:bg-surface-sunken', isActive && 'text-primary')}>{l.label}</NavLink>)}
            {isAuthenticated ? (
              <>
                <NavLink to="/account" className="flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-sm font-medium hover:bg-surface-sunken">Account</NavLink>
                <NavLink to="/account/notifications" className="flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-sm font-medium hover:bg-surface-sunken">Notifications{!!unread.data && <span className="ml-2 rounded-full bg-danger px-1.5 text-xs font-bold text-white">{unread.data}</span>}</NavLink>
                <Button variant="outline" onClick={() => void logout()} className="mt-2">Log out</Button>
              </>
            ) : <Button className="mt-2" onClick={() => { setMobileOpen(false); openAuth(); }}>Log in</Button>}
          </Container>
        </nav>
      )}
      <LocationModal />
      <ShopCartDrawer open={shopOpen} onOpenChange={setShopOpen} />
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-16 border-t border-border bg-surface pb-24 md:pb-0">
      <Container className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-muted">Verified technicians for AC repair, cleaning, electrical, plumbing and more, at your door when you choose. Bengaluru first, more cities soon.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="inline-flex h-11 w-40 items-center justify-center rounded-[var(--radius-md)] bg-surface-inverse text-xs font-semibold text-on-inverse" role="img" aria-label="Download on the App Store (coming soon)">App Store · soon</span>
            <span className="inline-flex h-11 w-40 items-center justify-center rounded-[var(--radius-md)] bg-surface-inverse text-xs font-semibold text-on-inverse" role="img" aria-label="Get it on Google Play (coming soon)">Google Play · soon</span>
          </div>
        </div>
        <FooterGroup title="For customers" links={[{ to: '/services', label: 'All services' }, { to: '/shop', label: 'Shop' }, { to: '/bookings', label: 'My bookings' }, { to: '/help', label: 'Help and FAQs' }]} />
        <FooterGroup title="For professionals" links={[{ to: '/partner', label: 'Register as a technician' }, { to: '/partner#earnings', label: 'How earnings work' }, { to: '/help', label: 'Partner support' }]} />
        <FooterGroup title="Company" links={[{ to: '/help#contact', label: 'Contact us' }, { to: '/terms', label: 'Terms and conditions' }, { to: '/privacy', label: 'Privacy policy' }, { to: '/terms#refunds', label: 'Cancellation and refunds' }]} />
        <div>
          <p className="mb-3 text-sm font-semibold text-text">Serving</p>
          <ul className="flex flex-col gap-2 text-sm text-muted"><li>Bengaluru</li><li className="text-subtle">More cities soon</li></ul>
        </div>
      </Container>
      <div className="border-t border-border"><Container className="flex flex-col gap-1 py-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between"><span>© {new Date().getFullYear()} FixiT. All rights reserved.</span><span>Prices include GST where applicable. Listed technicians are independent professionals verified by FixiT.</span></Container></div>
    </footer>
  );
}

function FooterGroup({ title, links }: { title: string; links: { to: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <p className="mb-3 text-sm font-semibold text-text">{title}</p>
      <ul className="flex flex-col gap-2 text-sm text-muted">
        {links.map((l) => <li key={l.to + l.label}><Link to={l.to} className="inline-flex min-h-[44px] items-center hover:text-text md:min-h-0">{l.label}</Link></li>)}
      </ul>
    </nav>
  );
}

function BottomNav() {
  const items = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/bookings', label: 'Bookings', icon: CalendarCheck },
    { to: '/shop', label: 'Shop', icon: ShoppingBag },
    { to: '/account', label: 'Account', icon: User },
  ];
  return (
    <nav aria-label="Bottom navigation" className="fixed inset-x-0 bottom-0 z-[50] border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-4">
        {items.map((it) => (
          <li key={it.to}>
            <NavLink to={it.to} end={it.end} className={({ isActive }) => cn('flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium', isActive ? 'text-primary' : 'text-muted')}>
              {({ isActive }) => (<><it.icon className={cn('h-5 w-5', isActive && 'text-primary')} aria-hidden />{it.label}</>)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[var(--radius-md)] focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lg">Skip to content</a>
      <Header />
      <main id="main" className="flex-1">
        <React.Suspense fallback={<Container className="py-10"><div className="h-8 w-48 animate-pulse rounded bg-surface-sunken" /><div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-[var(--radius-lg)] bg-surface-sunken" />)}</div></Container>}>
          <Outlet />
        </React.Suspense>
      </main>
      <Footer />
      <BottomNav />
    </div>
  );
}
