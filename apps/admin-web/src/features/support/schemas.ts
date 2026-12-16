import { z } from 'zod';

export const reviewReplySchema = z.object({
  reply: z.string().trim().min(2, 'Write at least 2 characters').max(500, 'Keep the reply under 500 characters'),
});
export type ReviewReplyValues = z.infer<typeof reviewReplySchema>;

export const COMPLAINT_STATUSES = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'] as const;
export const complaintSchema = z.object({
  status: z.enum(COMPLAINT_STATUSES),
  resolution: z.string().trim().max(500, 'Keep the note under 500 characters').optional(),
}).refine((v) => (v.status !== 'RESOLVED' && v.status !== 'DISMISSED') || (v.resolution ?? '').length >= 10, { path: ['resolution'], message: 'Add a resolution note of at least 10 characters' });
export type ComplaintValues = z.infer<typeof complaintSchema>;

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export const ticketReplySchema = z.object({
  message: z.string().trim().min(2, 'Write a reply first').max(1000, 'Keep the reply under 1000 characters'),
  status: z.enum(TICKET_STATUSES),
});
export type TicketReplyValues = z.infer<typeof ticketReplySchema>;
