import * as React from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, LifeBuoy, Send } from 'lucide-react';
import type { SupportTicket } from '@fixit/api-client';
import { Button, Card, EmptyState, ErrorState, Skeleton, Tabs, cn, formatDateTime, formatRelative } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, errorMessage, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, TablePagination } from '@/components/Filters';
import { SelectField, TextareaField } from '@/components/Fields';
import { PriorityBadge, SupportStatusBadge } from './SupportStatusBadge';
import { TICKET_STATUSES, ticketReplySchema, type TicketReplyValues } from './schemas';

const KEY = ['admin', 'support', 'tickets'] as const;

export default function TicketsPage() {
  const { params, set, page } = useListParams(['q', 'status', 'open'] as const);
  const status = (params.status || undefined) as SupportTicket['status'] | undefined;
  const q = useQuery({ queryKey: [...KEY, 'list', { q: params.q, status, page }], queryFn: () => api.admin.reviews.tickets({ q: params.q || undefined, status, page, pageSize: DEFAULT_PAGE_SIZE, sort: 'updatedAt:desc' }), placeholderData: (p) => p });
  const items = q.data?.items;
  const selected = items?.find((t) => t.id === params.open) ?? null;
  const hasFilters = !!params.q || !!params.status;
  const select = (id: string | undefined) => set({ open: id, page });

  return (
    <>
      <PageHeader title="Support tickets" description="Customer questions and problems. Reply in the thread and move the ticket along." crumbs={[{ label: 'Support tickets' }]} />
      <Tabs aria-label="Ticket status" value={params.status} onValueChange={(v) => set({ status: v, open: undefined })} className="mb-4" items={[{ value: '', label: 'All' }, ...TICKET_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))]} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section aria-label="Tickets" className={cn(selected && 'hidden lg:block')}>
          <FilterBar hasFilters={!!params.q} onClear={() => set({ q: undefined })}><FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search subject or customer" /></FilterBar>
          {q.isPending ? (
            <div className="flex flex-col gap-2" aria-busy="true">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
          ) : q.isError ? (
            <ErrorState compact description={errorMessage(q.error)} onRetry={() => void q.refetch()} />
          ) : !items?.length ? (
            <EmptyState compact icon={<LifeBuoy className="h-6 w-6" />} title={hasFilters ? 'No tickets match' : 'No support tickets yet'} description={hasFilters ? 'Try another status or search term.' : 'Tickets customers open from their account will arrive here.'} />
          ) : (
            <ul className="flex flex-col gap-2">
              {items.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => select(t.id)} aria-current={selected?.id === t.id ? 'true' : undefined}
                    className={cn('flex min-h-11 w-full flex-col gap-1.5 rounded-[var(--radius-lg)] border bg-surface p-3 text-left outline-none transition-colors hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)]', selected?.id === t.id ? 'border-secondary bg-secondary-soft hover:bg-secondary-soft' : 'border-border')}>
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold text-text">{t.subject}</span>
                      <span className="shrink-0 text-xs text-muted">{formatRelative(t.updatedAt)}</span>
                    </span>
                    <span className="truncate text-xs text-muted">{t.customer.name} · {t.messages.length} message{t.messages.length === 1 ? '' : 's'}</span>
                    <span className="flex flex-wrap gap-1.5"><SupportStatusBadge status={t.status} /><PriorityBadge priority={t.priority} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p, open: undefined })} />
        </section>

        <section aria-label="Conversation" className={cn(!selected && 'hidden lg:block')}>
          {selected ? <Thread key={selected.id} ticket={selected} onBack={() => select(undefined)} /> : (
            <Card><EmptyState compact icon={<LifeBuoy className="h-6 w-6" />} title="Select a ticket" description="Pick a ticket from the list to read the conversation and reply." /></Card>
          )}
        </section>
      </div>
    </>
  );
}

function Thread({ ticket, onBack }: { ticket: SupportTicket; onBack: () => void }) {
  const { can } = useAuth();
  const edit = can('reviews:edit');
  const nextStatus = (s: SupportTicket['status']) => (s === 'OPEN' ? 'IN_PROGRESS' : s);
  const form = useForm<TicketReplyValues>({ resolver: zodResolver(ticketReplySchema), defaultValues: { message: '', status: nextStatus(ticket.status) } });
  const send = useAppMutation({ fn: (v: TicketReplyValues) => api.admin.reviews.replyTicket(ticket.id, v.message, v.status), success: 'Reply sent', invalidate: [KEY, ['admin', 'customers']], onSuccess: (t) => form.reset({ message: '', status: t.status }) });
  const endRef = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [ticket.messages.length]);
  return (
    <Card padded={false} className="flex flex-col">
      <header className="flex flex-col gap-2 border-b border-border p-4">
        <Button variant="ghost" size="sm" className="self-start lg:hidden" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>All tickets</Button>
        <h2 className="font-display text-lg font-semibold text-text">{ticket.subject}</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {can('customers:view') ? <Link to={`/customers/${ticket.customer.id}`} className="font-medium text-link hover:underline">{ticket.customer.name}</Link> : <span className="font-medium text-text">{ticket.customer.name}</span>}
          <span>Opened {formatDateTime(ticket.createdAt)}</span>
          {ticket.bookingId && can('bookings:view') && <Link to={`/bookings/${ticket.bookingId}`} className="text-link hover:underline">View booking</Link>}
          {ticket.orderId && can('orders:view') && <Link to={`/orders/${ticket.orderId}`} className="text-link hover:underline">View order</Link>}
        </p>
        <span className="flex flex-wrap gap-1.5"><SupportStatusBadge status={ticket.status} /><PriorityBadge priority={ticket.priority} /></span>
      </header>
      <ol className="flex max-h-[420px] flex-col gap-3 overflow-y-auto p-4" aria-label="Messages">
        {ticket.messages.map((m) => (
          <li key={m.id} className={cn('flex max-w-[85%] flex-col gap-1', m.from === 'AGENT' ? 'self-end items-end' : 'self-start items-start')}>
            <span className={cn('whitespace-pre-wrap rounded-[var(--radius-lg)] px-3 py-2 text-sm', m.from === 'AGENT' ? 'bg-secondary-soft text-text' : 'bg-surface-sunken text-text')}>{m.body}</span>
            <span className="text-xs text-muted">{m.from === 'AGENT' ? 'FixiT support' : ticket.customer.name} · {formatDateTime(m.at)}</span>
          </li>
        ))}
        <li ref={endRef} aria-hidden />
      </ol>
      {edit ? (
        <form noValidate onSubmit={form.handleSubmit((v) => send.mutate(v))} className="flex flex-col gap-3 border-t border-border p-4">
          <TextareaField label="Reply" required rows={3} maxLength={1000} error={form.formState.errors.message?.message} {...form.register('message')} />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SelectField label="Set status" className="w-full sm:w-52" options={TICKET_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))} error={form.formState.errors.status?.message} {...form.register('status')} />
            <Button type="submit" loading={send.isPending} leftIcon={<Send className="h-4 w-4" />}>Send reply</Button>
          </div>
        </form>
      ) : <p className="border-t border-border p-4 text-sm text-muted">You have view-only access to support tickets.</p>}
    </Card>
  );
}
