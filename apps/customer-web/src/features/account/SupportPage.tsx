import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LifeBuoy, Plus, Send } from 'lucide-react';
import type { SupportTicket } from '@fixit/api-client';
import { Badge, Button, Card, EmptyState, ErrorState, FormField, Input, Modal, SkeletonCard, Textarea, cn, fieldA11y, formatDateTime, formatRelative, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { ticketSchema, type TicketForm } from './schemas';

const key = ['customer', 'tickets'];
const statusTone = { OPEN: 'warning', IN_PROGRESS: 'info', RESOLVED: 'success', CLOSED: 'neutral' } as const;

export default function SupportPage() {
  useDocumentTitle('Support');
  const q = useQuery({ queryKey: key, queryFn: () => api.customer.tickets() });
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState<string | null>(null);
  const tickets = [...(q.data ?? [])].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  const current = tickets.find((t) => t.id === active) ?? tickets[0];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">Support</h2><Button leftIcon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setOpen(true)}>New ticket</Button></div>
      <p className="text-sm text-muted">Need help fast? Call <a href="tel:+918000000000" className="font-medium text-link">+91 80000 00000</a> (8 am to 10 pm) or email <a href="mailto:support@fixit.example" className="font-medium text-link">support@fixit.example</a>.</p>
      {q.isPending ? <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <SkeletonCard key={i} />)}</div>
        : q.isError ? <ErrorState onRetry={() => void q.refetch()} />
        : tickets.length === 0 ? <EmptyState icon={<LifeBuoy className="h-7 w-7" aria-hidden />} title="No support tickets" description="Raise a ticket and we reply within 4 working hours." action={<Button onClick={() => setOpen(true)}>New ticket</Button>} />
        : (
          <div className="grid gap-4 md:grid-cols-[280px_1fr]">
            <ul className="flex flex-col gap-2" aria-label="Tickets">{tickets.map((t) => (
              <li key={t.id}><button type="button" aria-current={current?.id === t.id ? 'true' : undefined} onClick={() => setActive(t.id)} className={cn('w-full rounded-[var(--radius-md)] border p-3 text-left text-sm outline-none focus-visible:shadow-[var(--shadow-focus)]', current?.id === t.id ? 'border-secondary bg-secondary-soft' : 'border-border bg-surface hover:bg-surface-sunken')}>
                <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{t.subject}</span><Badge size="sm" tone={statusTone[t.status]}>{t.status.replace('_', ' ').toLowerCase()}</Badge></div>
                <p className="mt-0.5 text-xs text-muted">Updated {formatRelative(t.updatedAt)}</p>
              </button></li>))}</ul>
            {current && <Thread ticket={current} />}
          </div>
        )}
      <NewTicketModal open={open} onOpenChange={setOpen} onCreated={(t) => setActive(t.id)} />
    </div>
  );
}

function Thread({ ticket }: { ticket: SupportTicket }) {
  const [msg, setMsg] = React.useState(''); const [err, setErr] = React.useState<string | null>(null);
  const qc = useQueryClient(); const toast = useToast();
  const reply = useMutation({ mutationFn: () => api.customer.replyTicket(ticket.id, msg.trim()), onSuccess: () => { void qc.invalidateQueries({ queryKey: key }); setMsg(''); toast.success('Reply sent'); }, onError: (e) => setErr(errorMessage(e)) });
  const closed = ticket.status === 'CLOSED';
  return (
    <Card className="flex flex-col gap-4">
      <div><h3 className="font-display text-base font-semibold">{ticket.subject}</h3><p className="text-xs text-muted">Opened {formatDateTime(ticket.createdAt)} · Priority {ticket.priority.toLowerCase()}{ticket.bookingId ? ` · Booking ${ticket.bookingId}` : ''}</p></div>
      <ol className="flex flex-col gap-3" aria-label="Conversation">{ticket.messages.map((m) => (
        <li key={m.id} className={cn('max-w-[85%] rounded-[var(--radius-lg)] px-4 py-2.5 text-sm', m.from === 'CUSTOMER' ? 'self-end bg-primary text-on-primary' : 'self-start bg-surface-sunken')}><p>{m.body}</p><p className={cn('mt-1 text-xs', m.from === 'CUSTOMER' ? 'text-on-primary/70' : 'text-muted')}>{m.from === 'CUSTOMER' ? 'You' : 'FixiT support'} · {formatDateTime(m.at)}</p></li>))}</ol>
      {closed ? <p className="text-sm text-muted">This ticket is closed. Open a new one if you still need help.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); if (msg.trim().length < 2) { setErr('Type a message first'); return; } setErr(null); reply.mutate(); }} className="flex flex-col gap-2">
          <FormField label="Reply" htmlFor="reply" error={err ?? undefined}><Textarea id="reply" rows={2} value={msg} onChange={(e) => { setMsg(e.target.value); setErr(null); }} maxLength={2000} aria-invalid={!!err} /></FormField>
          <Button type="submit" className="self-end" leftIcon={<Send className="h-4 w-4" aria-hidden />} loading={reply.isPending}>Send</Button>
        </form>
      )}
    </Card>
  );
}

function NewTicketModal({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (t: SupportTicket) => void }) {
  const qc = useQueryClient(); const toast = useToast();
  const form = useForm<TicketForm>({ resolver: zodResolver(ticketSchema), mode: 'onBlur', defaultValues: { subject: '', message: '', bookingId: '' } });
  const e = form.formState.errors;
  const create = useMutation({ mutationFn: (d: TicketForm) => api.customer.createTicket({ subject: d.subject, message: d.message, bookingId: d.bookingId || undefined }), onSuccess: (t) => { void qc.invalidateQueries({ queryKey: key }); toast.success('Ticket created', 'We will reply within 4 working hours.'); form.reset(); onOpenChange(false); onCreated(t); }, onError: (err) => toast.error('Could not create ticket', errorMessage(err)) });
  return (
    <Modal open={open} onOpenChange={(o) => { if (!create.isPending) onOpenChange(o); }} title="New support ticket" locked={create.isPending} footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button form="ticket-form" type="submit" loading={create.isPending}>Create ticket</Button></>}>
      <form id="ticket-form" onSubmit={form.handleSubmit((d) => create.mutate(d))} noValidate className="flex flex-col gap-4">
        <FormField label="Subject" htmlFor="t-subject" required error={e.subject?.message}><Input {...form.register('subject')} {...fieldA11y('t-subject', e.subject?.message)} placeholder="Technician did not arrive" /></FormField>
        <FormField label="Booking reference" htmlFor="t-booking" hint="Optional. Helps us find your booking faster." error={e.bookingId?.message}><Input {...form.register('bookingId')} {...fieldA11y('t-booking', e.bookingId?.message)} placeholder="FX-2024-00123" /></FormField>
        <FormField label="Describe the issue" htmlFor="t-message" required error={e.message?.message}><Textarea {...form.register('message')} {...fieldA11y('t-message', e.message?.message)} rows={4} /></FormField>
      </form>
    </Modal>
  );
}
