import { z } from 'zod';
import type { AdminRole, Permission, PermissionAction, PermissionModule } from '@fixit/api-client';

export const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS_MANAGER', 'BOOKING_MANAGER', 'TECHNICIAN_MANAGER', 'FINANCE_MANAGER', 'CUSTOMER_SUPPORT'] as const satisfies readonly AdminRole[];
export const MODULES: { key: PermissionModule; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard' }, { key: 'bookings', label: 'Bookings' }, { key: 'customers', label: 'Customers' }, { key: 'technicians', label: 'Technicians' },
  { key: 'services', label: 'Services' }, { key: 'pricing', label: 'Pricing' }, { key: 'coupons', label: 'Coupons' }, { key: 'banners', label: 'Banners' },
  { key: 'payments', label: 'Payments' }, { key: 'payouts', label: 'Payouts' }, { key: 'products', label: 'Products' }, { key: 'orders', label: 'Orders' },
  { key: 'reviews', label: 'Reviews & support' }, { key: 'reports', label: 'Reports' }, { key: 'roles', label: 'Roles & users' }, { key: 'settings', label: 'Settings' },
];
export const ACTIONS: { key: PermissionAction; label: string }[] = [
  { key: 'view', label: 'View' }, { key: 'create', label: 'Create' }, { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' }, { key: 'approve', label: 'Approve' }, { key: 'export', label: 'Export' },
];

export const perm = (m: PermissionModule, a: PermissionAction): Permission => `${m}:${a}`;
/** Stable module/action order so the saved payload does not depend on click order. */
export function permissionsInOrder(set: Set<Permission>): Permission[] {
  return MODULES.flatMap((m) => ACTIONS.map((a) => perm(m.key, a.key))).filter((p) => set.has(p));
}

export const inviteUserSchema = z.object({
  name: z.string().trim().min(2, 'Enter the full name'),
  email: z.string().trim().min(1, 'Enter an email').email('Enter a valid email'),
  role: z.enum(ADMIN_ROLES, { errorMap: () => ({ message: 'Choose a role' }) }),
});
export type InviteUserValues = z.infer<typeof inviteUserSchema>;
