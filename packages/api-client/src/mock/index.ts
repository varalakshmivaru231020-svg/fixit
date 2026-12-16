/**
 * FixiT development mock API (MSW 2). Dev-only: guard imports with `import.meta.env.DEV`.
 *
 *   import { startMockWorker, mockCredentials } from '@fixit/api-client/mock';
 *   if (import.meta.env.VITE_USE_MOCK_API === 'true') await startMockWorker();
 */
import type { RequestHandler } from 'msw';
import type { AdminRole, AdminUser } from '../types';
import { db } from './db';
import { ADMIN_PASSWORD, adminEmailFor } from './seed/users';
import { authHandlers, MOCK_OTP } from './handlers/auth';
import { catalogueHandlers } from './handlers/catalogue';
import { customerHandlers } from './handlers/customer';
import { technicianHandlers } from './handlers/technician';
import { adminBookingHandlers, adminCustomerHandlers, adminDashboardHandlers, adminSchedulingHandlers, adminTechnicianHandlers } from './handlers/admin-ops';
import { adminCatalogueHandlers, adminMarketingHandlers, adminPricingHandlers, adminShopHandlers } from './handlers/admin-catalogue';
import { adminPaymentHandlers, adminPayoutHandlers, adminReportHandlers } from './handlers/admin-finance';
import { adminReviewHandlers, adminRoleHandlers, adminSettingsHandlers } from './handlers/admin-system';

export { db } from './db';
export type { MockDb, MockState } from './db';
export { setLatency, MockError } from './util';

/** All MSW handlers, base path `/api/v1` (matched on any origin). Use with `setupServer(...handlers)` in Node tests. */
export const handlers: RequestHandler[] = [
  ...authHandlers,
  ...catalogueHandlers,
  ...customerHandlers,
  ...technicianHandlers,
  ...adminDashboardHandlers,
  ...adminBookingHandlers,
  ...adminCustomerHandlers,
  ...adminTechnicianHandlers,
  ...adminSchedulingHandlers,
  ...adminCatalogueHandlers,
  ...adminPricingHandlers,
  ...adminMarketingHandlers,
  ...adminShopHandlers,
  ...adminPaymentHandlers,
  ...adminPayoutHandlers,
  ...adminReportHandlers,
  ...adminReviewHandlers,
  ...adminRoleHandlers,
  ...adminSettingsHandlers,
];

/** Credentials that work against the mock. */
export const mockCredentials = {
  admin: { email: 'admin@fixit.in', password: ADMIN_PASSWORD },
  customerPhone: '9876543210',
  technicianPhone: '9876501234',
  otp: MOCK_OTP,
} as const;

const ROLES: AdminRole[] = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS_MANAGER', 'BOOKING_MANAGER', 'TECHNICIAN_MANAGER', 'FINANCE_MANAGER', 'CUSTOMER_SUPPORT'];

/** One admin login per role (`<role-lowercase>@fixit.in`, password `Admin@123`) with that role's realistic permission set. */
export const mockUsers: Record<AdminRole, AdminUser & { password: string }> = Object.fromEntries(
  ROLES.map((role) => {
    const user = db.adminUsers.find((u) => u.role === role);
    if (!user) throw new Error(`Seed is missing an admin user for role ${role}`);
    return [role, { ...user, email: adminEmailFor(role), password: ADMIN_PASSWORD }];
  }),
) as Record<AdminRole, AdminUser & { password: string }>;

let workerPromise: Promise<void> | null = null;

/** Start the MSW browser worker. Requires `/mockServiceWorker.js` in the app's `public/` folder. Safe to call more than once. */
export async function startMockWorker(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    console.warn('[fixit-mock] Service workers are not available in this environment; mock API not started.');
    return;
  }
  workerPromise ??= (async () => {
    const { setupWorker } = await import('msw/browser');
    const worker = setupWorker(...handlers);
    await worker.start({ onUnhandledRequest: 'bypass', serviceWorker: { url: '/mockServiceWorker.js' }, quiet: false });
    console.info(`[fixit-mock] API mock ready. Admin: ${mockCredentials.admin.email} / ${mockCredentials.admin.password} · Customer OTP ${mockCredentials.otp}`);
  })();
  return workerPromise;
}
