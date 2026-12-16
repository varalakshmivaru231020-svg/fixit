import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CreditCard, LifeBuoy, ShieldCheck } from 'lucide-react';
import { Card, ErrorState, Skeleton } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Page } from '@/components/Container';

export default function HelpPage() {
  useDocumentTitle('Help centre');
  const { isAuthenticated } = useAuth();
  const faqs = useQuery({ queryKey: ['catalogue', 'faqs'], queryFn: () => api.catalogue.faqs(), staleTime: 3_600_000 });
  const topics = [
    { icon: CalendarCheck, title: 'Bookings', body: 'Cancel or reschedule from the booking page before the cut-off shown there. Track your technician live on the day.', to: '/bookings' },
    { icon: CreditCard, title: 'Payments and refunds', body: 'Refunds reach the original method in 5 to 7 working days. Every transaction is listed under Account > Payments.', to: '/account/payments' },
    { icon: ShieldCheck, title: 'Warranty claims', body: 'Workmanship is covered for the period on the service page. Raise a ticket with your booking reference.', to: '/account/support' },
    { icon: LifeBuoy, title: 'Talk to us', body: 'Call +91 80000 00000 (8 am to 10 pm) or open a support ticket. We reply within 4 working hours.', to: '/account/support' },
  ];
  return (
    <Page title="Help centre" description="Answers to common questions, and how to reach us.">
      <ul className="grid gap-4 sm:grid-cols-2">{topics.map((t) => <li key={t.title}><Card className="flex h-full flex-col gap-2"><t.icon className="h-6 w-6 text-secondary" aria-hidden /><h2 className="font-display text-base font-semibold">{t.title}</h2><p className="text-sm text-muted">{t.body}</p><Link to={isAuthenticated ? t.to : `/login?next=${encodeURIComponent(t.to)}`} className="mt-auto inline-flex min-h-[44px] items-center text-sm font-medium text-link hover:underline">Open</Link></Card></li>)}</ul>
      <section aria-labelledby="help-faq" className="mt-10">
        <h2 id="help-faq" className="font-display text-xl font-bold">Frequently asked questions</h2>
        {faqs.isPending ? <div className="mt-4 flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div> : faqs.isError ? <ErrorState compact onRetry={() => void faqs.refetch()} />
          : <dl className="mt-4 divide-y divide-border rounded-[var(--radius-lg)] border border-border bg-surface">{faqs.data.map((f) => <div key={f.q} className="px-5 py-4"><dt className="font-medium">{f.q}</dt><dd className="mt-1 text-sm text-muted">{f.a}</dd></div>)}</dl>}
      </section>
      <p className="mt-8 text-sm text-muted">Legal: <Link to="/terms" className="text-link hover:underline">Terms of service</Link> · <Link to="/privacy" className="text-link hover:underline">Privacy policy</Link></p>
    </Page>
  );
}
