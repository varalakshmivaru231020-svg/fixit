import { useQuery } from '@tanstack/react-query';
import { Copy, Tag } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, SkeletonCard, cn, formatDate, formatMoney, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

export default function CouponsPage() {
  useDocumentTitle('Coupons');
  const q = useQuery({ queryKey: ['customer', 'coupons'], queryFn: () => api.customer.coupons() });
  const toast = useToast();
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); toast.success(`${code} copied`); } catch { toast.info(`Use code ${code} at checkout`); } };
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-bold">Your coupons</h2>
      {q.isPending ? <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <SkeletonCard key={i} />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : q.data.length === 0 ? <EmptyState icon={<Tag className="h-7 w-7" aria-hidden />} title="No coupons right now" description="We will drop new offers here and in your notifications." />
        : <ul className="grid gap-4 md:grid-cols-2">{q.data.map((c) => { const expired = new Date(c.validTo) < new Date(); return (
          <li key={c.id}><Card className={cn('flex h-full flex-col gap-3', (expired || !c.active) && 'opacity-60')}>
            <div className="flex items-start justify-between gap-2"><div><p className="font-display text-2xl font-extrabold text-primary">{c.type === 'PERCENT' ? `${c.value}% off` : `${formatMoney(c.value)} off`}</p>{c.maxDiscount && <p className="text-xs text-muted">up to {formatMoney(c.maxDiscount)}</p>}</div>{c.firstBookingOnly && <Badge tone="accent">First booking</Badge>}</div>
            {c.description && <p className="text-sm text-muted">{c.description}</p>}
            <p className="text-xs text-muted">Min. order {formatMoney(c.minAmount)} · Valid till {formatDate(c.validTo)}{c.perUserLimit ? ` · ${c.perUserLimit} use${c.perUserLimit > 1 ? 's' : ''} per user` : ''}</p>
            <div className="mt-auto flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-dashed border-border-strong px-3 py-2"><code className="font-mono text-sm font-semibold">{c.code}</code><Button size="sm" variant="ghost" leftIcon={<Copy className="h-4 w-4" aria-hidden />} disabled={expired || !c.active} onClick={() => void copy(c.code)}>Copy</Button></div>
          </Card></li>); })}</ul>}
    </div>
  );
}
