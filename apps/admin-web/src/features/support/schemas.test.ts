import { complaintSchema, reviewReplySchema, ticketReplySchema } from './schemas';
import { inviteUserSchema, permissionsInOrder } from '@/features/roles/schemas';
import { bookingSettingsSchema, businessSchema } from '@/features/settings/schemas';

const firstError = (r: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) => r.error?.issues[0];

describe('support schemas', () => {
  it('requires a review reply of 2 to 500 characters', () => {
    expect(reviewReplySchema.safeParse({ reply: ' a ' }).success).toBe(false);
    expect(reviewReplySchema.safeParse({ reply: 'x'.repeat(501) }).success).toBe(false);
    expect(reviewReplySchema.parse({ reply: '  Thanks for the feedback  ' })).toEqual({ reply: 'Thanks for the feedback' });
  });

  it('requires a resolution note only when resolving or dismissing a complaint', () => {
    expect(complaintSchema.safeParse({ status: 'INVESTIGATING', resolution: '' }).success).toBe(true);
    for (const status of ['RESOLVED', 'DISMISSED'] as const) {
      const bad = complaintSchema.safeParse({ status, resolution: 'too short' });
      expect(bad.success).toBe(false);
      expect(firstError(bad)?.path).toEqual(['resolution']);
      expect(complaintSchema.safeParse({ status, resolution: 'Refunded the visit fee to the customer.' }).success).toBe(true);
    }
  });

  it('rejects an empty ticket reply and an unknown status', () => {
    expect(ticketReplySchema.safeParse({ message: '', status: 'OPEN' }).success).toBe(false);
    expect(ticketReplySchema.safeParse({ message: 'On it', status: 'ARCHIVED' }).success).toBe(false);
    expect(ticketReplySchema.safeParse({ message: 'On it', status: 'RESOLVED' }).success).toBe(true);
  });
});

describe('role schemas', () => {
  it('validates an invite', () => {
    expect(firstError(inviteUserSchema.safeParse({ name: 'Asha Rao', email: 'not-an-email', role: 'ADMIN' }))?.path).toEqual(['email']);
    expect(firstError(inviteUserSchema.safeParse({ name: 'Asha Rao', email: 'asha@fixit.in', role: '' }))?.message).toBe('Choose a role');
    expect(inviteUserSchema.safeParse({ name: 'Asha Rao', email: 'asha@fixit.in', role: 'FINANCE_MANAGER' }).success).toBe(true);
  });

  it('orders permissions by module then action regardless of click order', () => {
    expect(permissionsInOrder(new Set(['reviews:edit', 'bookings:view', 'reviews:view', 'bookings:export'] as const))).toEqual(['bookings:view', 'bookings:export', 'reviews:view', 'reviews:edit']);
  });
});

describe('settings schemas', () => {
  const booking = { slotDurationMinutes: '60', operatingStart: '08:00', operatingEnd: '20:00', maxDaysAhead: '14', freeCancellationHours: '2', cancellationFeePercent: '20', rescheduleLimit: '1', technicianResponseSeconds: '45', autoAssign: true, payAfterServiceEnabled: true };

  it('coerces numeric inputs and accepts valid booking rules', () => {
    const r = bookingSettingsSchema.parse(booking);
    expect(r.slotDurationMinutes).toBe(60);
    expect(r.technicianResponseSeconds).toBe(45);
  });

  it('rejects closing before opening and out-of-range limits', () => {
    expect(firstError(bookingSettingsSchema.safeParse({ ...booking, operatingEnd: '07:00' }))?.path).toEqual(['operatingEnd']);
    expect(firstError(bookingSettingsSchema.safeParse({ ...booking, maxDaysAhead: '61' }))?.path).toEqual(['maxDaysAhead']);
    expect(firstError(bookingSettingsSchema.safeParse({ ...booking, technicianResponseSeconds: '10' }))?.path).toEqual(['technicianResponseSeconds']);
    expect(firstError(bookingSettingsSchema.safeParse({ ...booking, cancellationFeePercent: '120' }))?.path).toEqual(['cancellationFeePercent']);
  });

  it('accepts an empty or well-formed GSTIN only', () => {
    const base = { name: 'FixiT Home Services', supportEmail: 'support@fixit.in', supportPhone: '+91 80 4567 8900', address: '12/1 Lalbagh Fort Road, Bengaluru', timezone: 'Asia/Kolkata' };
    expect(businessSchema.safeParse({ ...base, gstin: '' }).success).toBe(true);
    expect(businessSchema.safeParse({ ...base, gstin: '29abcde1234f1z5' }).success).toBe(true);
    expect(firstError(businessSchema.safeParse({ ...base, gstin: '29ABCDE1234' }))?.path).toEqual(['gstin']);
  });
});
