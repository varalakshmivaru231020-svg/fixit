import { BadgeCheck, Banknote, Clock, Smartphone } from 'lucide-react';
import { Card } from '@fixit/ui';
import { Page } from '@/components/Container';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

export default function PartnerPage() {
  useDocumentTitle('Become a partner');
  const perks = [
    { icon: Banknote, title: 'Weekly payouts', body: 'Earnings land in your bank every week. Track every job and commission in the app.' },
    { icon: Clock, title: 'You choose when', body: 'Go online when you want work. Accept only the jobs that fit your day and your area.' },
    { icon: BadgeCheck, title: 'Zero lead fees', body: 'We take a transparent commission only on completed jobs. No upfront charges, ever.' },
  ];
  return (
    <Page title="Become a FixiT partner" description="Join Bengaluru's fastest-growing network of verified home-service professionals.">
      <div className="grid gap-6 md:grid-cols-3">{perks.map((p) => <Card key={p.title} className="flex flex-col gap-3"><p.icon className="h-7 w-7 text-secondary" aria-hidden /><h2 className="font-display text-lg font-semibold">{p.title}</h2><p className="text-sm text-muted">{p.body}</p></Card>)}</div>
      <Card className="mt-8 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div><h2 className="font-display text-xl font-bold">Get the FixiT Partner app</h2><p className="mt-1 text-sm text-muted">Register, upload your KYC and start receiving jobs. Approval usually takes 2 working days.</p></div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <span role="img" aria-label="Download on the App Store (coming soon)" className="inline-flex h-12 w-44 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-surface-inverse text-sm font-semibold text-on-inverse"><Smartphone className="h-4 w-4" aria-hidden />App Store · soon</span>
          <span role="img" aria-label="Get it on Google Play (coming soon)" className="inline-flex h-12 w-44 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-surface-inverse text-sm font-semibold text-on-inverse"><Smartphone className="h-4 w-4" aria-hidden />Google Play · soon</span>
        </div>
      </Card>
      <section aria-labelledby="req" className="mt-8">
        <h2 id="req" className="font-display text-lg font-semibold">What you need</h2>
        <ul className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">{['Aadhaar and PAN', 'A smartphone with Android 9+ or iOS 15+', 'At least 1 year of experience in your trade', 'A bank account in your name'].map((t) => <li key={t} className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3">{t}</li>)}</ul>
      </section>
    </Page>
  );
}
