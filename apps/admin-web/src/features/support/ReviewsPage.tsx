import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Flag, FlagOff, MessageSquare, Star } from 'lucide-react';
import type { Review } from '@fixit/api-client';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, Rating, SkeletonCard, Switch, formatDate } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, FilterSelect, TablePagination } from '@/components/Filters';
import { TextareaField } from '@/components/Fields';
import { reviewReplySchema, type ReviewReplyValues } from './schemas';

const KEY = ['admin', 'reviews'] as const;
const KEYS = ['q', 'rating', 'flagged', 'technicianId'] as const;

export default function ReviewsPage() {
  const { can } = useAuth();
  const edit = can('reviews:edit');
  const { params, set, page } = useListParams(KEYS);
  const filters = { q: params.q || undefined, rating: params.rating ? Number(params.rating) : undefined, flagged: params.flagged === 'true' ? true : undefined, technicianId: params.technicianId || undefined };
  const q = useQuery({ queryKey: [...KEY, 'list', { ...filters, page }], queryFn: () => api.admin.reviews.list({ ...filters, page, pageSize: DEFAULT_PAGE_SIZE, sort: 'createdAt:desc' }), placeholderData: (p) => p });
  const canSeeTechs = can('technicians:view');
  const techs = useQuery({ queryKey: ['admin', 'technicians', 'options'], queryFn: async () => (await api.admin.technicians.list({ pageSize: 200, sort: 'name:asc' })).items.map((t) => ({ value: t.id, label: t.name })), staleTime: 300_000, enabled: canSeeTechs });
  const [replying, setReplying] = React.useState<Review | null>(null);
  const flag = useAppMutation({ fn: (v: { id: string; flagged: boolean }) => api.admin.reviews.flag(v.id, v.flagged), success: (r) => (r.flagged ? 'Review flagged for follow-up' : 'Flag removed'), invalidate: [KEY] });
  const hasFilters = KEYS.some((k) => !!params[k]);
  const items = q.data?.items;

  return (
    <>
      <PageHeader title="Reviews" description="What customers said after their bookings. Reply publicly or flag a review for follow-up." crumbs={[{ label: 'Reviews' }]} />
      <FilterBar hasFilters={hasFilters} onClear={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>
        <FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search comment, customer, service" />
        <FilterSelect label="Rating" value={params.rating} onChange={(v) => set({ rating: v })} options={[5, 4, 3, 2, 1].map((r) => ({ value: String(r), label: `${r} star${r === 1 ? '' : 's'}` }))} />
        {canSeeTechs && <FilterSelect label="Technician" value={params.technicianId} onChange={(v) => set({ technicianId: v })} options={techs.data ?? []} />}
        <div className="flex h-10 items-center"><Switch label="Flagged only" checked={params.flagged === 'true'} onCheckedChange={(v) => set({ flagged: v ? 'true' : undefined })} /></div>
      </FilterBar>

      {q.isPending ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true" aria-label="Loading reviews"><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>
      ) : q.isError ? (
        <ErrorState description={errorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : !items?.length ? (
        <EmptyState icon={<Star className="h-6 w-6" />} title={hasFilters ? 'No reviews match these filters' : 'No reviews yet'} description={hasFilters ? 'Try another rating or clear the filters.' : 'Reviews appear here once customers rate completed bookings.'} action={hasFilters ? <Button variant="outline" onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, undefined])))}>Clear filters</Button> : undefined} />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {items.map((r) => (
            <li key={r.id}>
              <Card as="article" className="flex h-full flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Rating value={r.rating} size="md" />
                  <span className="flex items-center gap-2">
                    {r.flagged && <Badge tone="danger" size="sm">Flagged</Badge>}
                    {r.reply && <Badge tone="success" size="sm">Replied</Badge>}
                    <span className="text-xs text-muted">{formatDate(r.createdAt)}</span>
                  </span>
                </div>
                <p className="text-sm text-text">{r.comment?.trim() ? r.comment : <span className="text-muted">No written comment.</span>}</p>
                <p className="text-xs text-muted">
                  <span className="font-medium text-text">{r.customerName}</span>
                  {r.serviceName && <> · {r.serviceName}</>}
                  {r.technicianName && <> · Technician {r.technicianName}</>}
                </p>
                {r.reply && (
                  <div className="rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-sm">
                    <p className="mb-0.5 text-xs font-semibold text-muted">FixiT replied</p>
                    <p className="whitespace-pre-wrap text-text">{r.reply}</p>
                  </div>
                )}
                {edit && (
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="outline" leftIcon={<MessageSquare className="h-4 w-4" />} onClick={() => setReplying(r)}>{r.reply ? 'Edit reply' : 'Reply'}</Button>
                    <Button size="sm" variant="ghost" leftIcon={r.flagged ? <FlagOff className="h-4 w-4" /> : <Flag className="h-4 w-4" />} loading={flag.isPending && flag.variables?.id === r.id} onClick={() => flag.mutate({ id: r.id, flagged: !r.flagged })}>{r.flagged ? 'Remove flag' : 'Flag'}</Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      {replying && <ReplyModal review={replying} onClose={() => setReplying(null)} />}
    </>
  );
}

function ReplyModal({ review, onClose }: { review: Review; onClose: () => void }) {
  const form = useForm<ReviewReplyValues>({ resolver: zodResolver(reviewReplySchema), defaultValues: { reply: review.reply ?? '' }, mode: 'onBlur' });
  const save = useAppMutation({ fn: (v: ReviewReplyValues) => api.admin.reviews.reply(review.id, v.reply), success: 'Reply posted', invalidate: [KEY], onSuccess: onClose });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Reply to ${review.customerName}`} description="The customer is notified and the reply is shown under their review." locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="review-reply-form" type="submit" loading={save.isPending}>Post reply</Button></>}>
      <div className="mb-4 rounded-[var(--radius-md)] bg-surface-sunken px-3 py-2 text-sm">
        <Rating value={review.rating} />
        <p className="mt-1 text-text">{review.comment?.trim() ? review.comment : 'No written comment.'}</p>
      </div>
      <form id="review-reply-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))}>
        <TextareaField label="Your reply" required rows={4} maxLength={500} hint="2 to 500 characters" error={form.formState.errors.reply?.message} {...form.register('reply')} />
      </form>
    </Modal>
  );
}
