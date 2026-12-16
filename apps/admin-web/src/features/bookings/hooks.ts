import { useQuery, useQueries } from '@tanstack/react-query';
import type { BookingStatus } from '@fixit/api-client';
import { api } from '@/lib/api';

export const bookingKeys = {
  all: ['admin', 'bookings'] as const,
  list: (params: Record<string, unknown>) => ['admin', 'bookings', 'list', params] as const,
  detail: (id: string) => ['admin', 'bookings', 'detail', id] as const,
  suggestions: (id: string) => ['admin', 'bookings', 'suggestions', id] as const,
  counts: ['admin', 'bookings', 'counts'] as const,
};

export function useBooking(id: string | undefined) {
  return useQuery({ queryKey: bookingKeys.detail(id ?? ''), queryFn: () => api.admin.bookings.get(id!), enabled: !!id });
}

export const STATUS_TABS: { value: '' | 'unassigned' | BookingStatus; label: string }[] = [
  { value: '', label: 'All' }, { value: 'unassigned', label: 'Unassigned' }, { value: 'PENDING', label: 'Pending' }, { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'TECHNICIAN_ASSIGNED', label: 'Assigned' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'CANCELLED', label: 'Cancelled' },
];

/** Tab counts: the list endpoint has no aggregate counts, so fetch total per status with pageSize=1. */
export function useBookingStatusCounts(filters: Record<string, string | undefined>) {
  const results = useQueries({
    queries: STATUS_TABS.map((t) => ({
      queryKey: [...bookingKeys.counts, t.value, filters],
      queryFn: async () => (await api.admin.bookings.list({ ...filters, status: t.value || undefined, page: 1, pageSize: 1 })).total,
      staleTime: 60_000,
    })),
  });
  return Object.fromEntries(STATUS_TABS.map((t, i) => [t.value, results[i]?.data])) as Record<string, number | undefined>;
}

export function useTechnicianOptions() {
  return useQuery({ queryKey: ['admin', 'technicians', 'options'], queryFn: async () => (await api.admin.technicians.list({ pageSize: 200, kycStatus: 'APPROVED' })).items.map((t) => ({ value: t.id, label: t.name })), staleTime: 300_000 });
}
export function useCategoryOptions() {
  return useQuery({ queryKey: ['admin', 'catalogue', 'categories'], queryFn: () => api.admin.catalogue.categories(), staleTime: 300_000, select: (c) => c.map((x) => ({ value: x.id, label: x.name })) });
}
