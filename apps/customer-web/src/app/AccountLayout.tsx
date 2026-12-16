import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Bell, CreditCard, LifeBuoy, MapPin, Tag, Trash2, User } from 'lucide-react';
import { Tabs, cn } from '@fixit/ui';
import { Container } from '@/components/Container';

const items = [
  { to: '/account', label: 'Profile', icon: User, end: true },
  { to: '/account/addresses', label: 'Addresses', icon: MapPin },
  { to: '/account/payments', label: 'Payments', icon: CreditCard },
  { to: '/account/coupons', label: 'Coupons', icon: Tag },
  { to: '/account/notifications', label: 'Notifications', icon: Bell },
  { to: '/account/support', label: 'Support', icon: LifeBuoy },
  { to: '/account/delete', label: 'Delete account', icon: Trash2 },
];

export function AccountLayout() {
  const loc = useLocation();
  const navigate = useNavigate();
  const current = items.find((i) => (i.end ? loc.pathname === i.to : loc.pathname.startsWith(i.to)))?.to ?? '/account';
  return (
    <Container className="py-6 md:py-10">
      <h1 className="mb-6 font-display text-2xl font-bold text-text md:text-3xl">Account</h1>
      <div className="md:hidden"><Tabs aria-label="Account sections" variant="pills" items={items.map((i) => ({ value: i.to, label: i.label }))} value={current} onValueChange={(v) => navigate(v)} className="w-full max-w-full" /></div>
      <div className="mt-4 grid gap-8 md:mt-0 md:grid-cols-[240px_1fr]">
        <nav aria-label="Account sections" className="hidden md:block">
          <ul className="flex flex-col gap-1">
            {items.map((i) => (
              <li key={i.to}>
                <NavLink to={i.to} end={i.end} className={({ isActive }) => cn('flex min-h-[44px] items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors hover:bg-surface-sunken', isActive ? 'bg-secondary-soft text-primary' : 'text-text', i.to.endsWith('delete') && 'text-danger-text')}>
                  <i.icon className="h-4 w-4" aria-hidden />{i.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </Container>
  );
}
