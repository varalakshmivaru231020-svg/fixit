/** Canonical status vocabularies shared by every FixiT frontend. Keep in sync with docs/05-api-contract. */
export const BOOKING_STATUSES = [
  'PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED',
  'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED', 'PAY_AFTER_SERVICE'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const KYC_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export type KycStatus = (typeof KYC_STATUSES)[number];

export const PAYOUT_STATUSES = ['PENDING', 'PROCESSING', 'APPROVED', 'PAID', 'REJECTED'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const ORDER_STATUSES = ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'RETURNED', 'REFUNDED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent' | 'purple';

export const statusMeta: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  TECHNICIAN_ASSIGNED: { label: 'Technician assigned', tone: 'info' },
  TECHNICIAN_ACCEPTED: { label: 'Technician accepted', tone: 'info' },
  ON_THE_WAY: { label: 'On the way', tone: 'purple' },
  ARRIVED: { label: 'Arrived', tone: 'purple' },
  IN_PROGRESS: { label: 'In progress', tone: 'accent' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  REFUND_PENDING: { label: 'Refund pending', tone: 'warning' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
  PAID: { label: 'Paid', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  PAY_AFTER_SERVICE: { label: 'Pay after service', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'info' },
  UNDER_REVIEW: { label: 'Under review', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  SUSPENDED: { label: 'Suspended', tone: 'danger' },
  PROCESSING: { label: 'Processing', tone: 'info' },
  PLACED: { label: 'Placed', tone: 'info' },
  PACKED: { label: 'Packed', tone: 'info' },
  SHIPPED: { label: 'Shipped', tone: 'purple' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'purple' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  RETURNED: { label: 'Returned', tone: 'neutral' },
  ACTIVE: { label: 'Active', tone: 'success' },
  INACTIVE: { label: 'Inactive', tone: 'neutral' },
  ONLINE: { label: 'Online', tone: 'success' },
  OFFLINE: { label: 'Offline', tone: 'neutral' },
};

/** Transitions a customer may trigger from a given booking status. */
export const customerActions: Record<BookingStatus, Array<'cancel' | 'reschedule' | 'rate' | 'track' | 'invoice'>> = {
  PENDING: ['cancel', 'reschedule'],
  CONFIRMED: ['cancel', 'reschedule'],
  TECHNICIAN_ASSIGNED: ['cancel', 'reschedule', 'track'],
  TECHNICIAN_ACCEPTED: ['cancel', 'track'],
  ON_THE_WAY: ['track'],
  ARRIVED: ['track'],
  IN_PROGRESS: ['track'],
  COMPLETED: ['rate', 'invoice'],
  CANCELLED: [],
  REFUND_PENDING: [],
  REFUNDED: ['invoice'],
};
