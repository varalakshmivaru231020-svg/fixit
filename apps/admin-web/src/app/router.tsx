import * as React from 'react';
import { createBrowserRouter, Outlet, type RouteObject } from 'react-router';
import type { Permission } from '@fixit/api-client';
import { SkeletonCard } from '@fixit/ui';
import { AppLayout } from './AppLayout';
import { RequireAuth, RequirePermission, PublicOnly } from './guards';
import { NotFound } from './NotFound';
import { RouteError } from './ErrorBoundary';

const lazy = (f: () => Promise<{ default: React.ComponentType }>) => {
  const C = React.lazy(f);
  return <React.Suspense fallback={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>}><C /></React.Suspense>;
};
const guarded = (permission: Permission | Permission[], el: React.ReactNode) => <RequirePermission permission={permission}>{el}</RequirePermission>;

export const appRoutes: RouteObject[] = [
  { index: true, element: guarded('dashboard:view', lazy(() => import('@/features/dashboard/DashboardPage'))) },
  { path: 'bookings', element: guarded('bookings:view', lazy(() => import('@/features/bookings/BookingsListPage'))) },
  { path: 'bookings/new', element: guarded('bookings:create', lazy(() => import('@/features/bookings/CreateBookingPage'))) },
  { path: 'bookings/:id', element: guarded('bookings:view', lazy(() => import('@/features/bookings/BookingDetailPage'))) },
  { path: 'scheduling', element: guarded('bookings:view', lazy(() => import('@/features/scheduling/SchedulingPage'))) },
  { path: 'customers', element: guarded('customers:view', lazy(() => import('@/features/customers/CustomersListPage'))) },
  { path: 'customers/:id', element: guarded('customers:view', lazy(() => import('@/features/customers/CustomerDetailPage'))) },
  { path: 'technicians', element: guarded('technicians:view', lazy(() => import('@/features/technicians/TechniciansListPage'))) },
  { path: 'technicians/new', element: guarded('technicians:create', lazy(() => import('@/features/technicians/TechnicianFormPage'))) },
  { path: 'technicians/:id', element: guarded('technicians:view', lazy(() => import('@/features/technicians/TechnicianDetailPage'))) },
  { path: 'services', element: guarded('services:view', lazy(() => import('@/features/services/ServicesListPage'))) },
  { path: 'services/new', element: guarded('services:create', lazy(() => import('@/features/services/ServiceFormPage'))) },
  { path: 'services/:id/edit', element: guarded('services:edit', lazy(() => import('@/features/services/ServiceFormPage'))) },
  { path: 'services/categories', element: guarded('services:view', lazy(() => import('@/features/services/CategoriesPage'))) },
  { path: 'services/areas', element: guarded('services:view', lazy(() => import('@/features/services/AreasPage'))) },
  { path: 'pricing', element: guarded('pricing:view', lazy(() => import('@/features/pricing/PricingPage'))) },
  { path: 'coupons', element: guarded('coupons:view', lazy(() => import('@/features/marketing/CouponsPage'))) },
  { path: 'banners', element: guarded('banners:view', lazy(() => import('@/features/marketing/BannersPage'))) },
  { path: 'payments', element: guarded('payments:view', lazy(() => import('@/features/payments/PaymentsPage'))) },
  { path: 'payouts', element: guarded('payouts:view', lazy(() => import('@/features/payouts/PayoutsPage'))) },
  { path: 'payouts/ledger/:technicianId', element: guarded('payouts:view', lazy(() => import('@/features/payouts/LedgerPage'))) },
  { path: 'products', element: guarded('products:view', lazy(() => import('@/features/products/ProductsListPage'))) },
  { path: 'products/new', element: guarded('products:create', lazy(() => import('@/features/products/ProductFormPage'))) },
  { path: 'products/:id/edit', element: guarded('products:edit', lazy(() => import('@/features/products/ProductFormPage'))) },
  { path: 'products/categories', element: guarded('products:view', lazy(() => import('@/features/products/ProductCategoriesPage'))) },
  { path: 'orders', element: guarded('orders:view', lazy(() => import('@/features/orders/OrdersListPage'))) },
  { path: 'orders/:id', element: guarded('orders:view', lazy(() => import('@/features/orders/OrderDetailPage'))) },
  { path: 'reviews', element: guarded('reviews:view', lazy(() => import('@/features/support/ReviewsPage'))) },
  { path: 'complaints', element: guarded('reviews:view', lazy(() => import('@/features/support/ComplaintsPage'))) },
  { path: 'support', element: guarded('reviews:view', lazy(() => import('@/features/support/TicketsPage'))) },
  { path: 'reports', element: guarded('reports:view', lazy(() => import('@/features/reports/ReportsPage'))) },
  { path: 'roles', element: guarded('roles:view', lazy(() => import('@/features/roles/RoleMatrixPage'))) },
  { path: 'roles/users', element: guarded('roles:view', lazy(() => import('@/features/roles/AdminUsersPage'))) },
  { path: 'roles/audit', element: guarded('roles:view', lazy(() => import('@/features/roles/AuditLogPage'))) },
  { path: 'settings', element: guarded('settings:view', lazy(() => import('@/features/settings/SettingsPage'))) },
  { path: '*', element: <NotFound /> },
];

export const routes: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      { path: '/login', element: lazy(() => import('@/features/auth/LoginPage')) },
      { path: '/forgot-password', element: lazy(() => import('@/features/auth/ForgotPasswordPage')) },
      { path: '/reset-password', element: lazy(() => import('@/features/auth/ResetPasswordPage')) },
    ],
  },
  {
    element: <RequireAuth />,
    children: [{ path: '/', element: <AppLayout><Outlet /></AppLayout>, errorElement: <RouteError />, children: appRoutes }],
  },
];

export const router = createBrowserRouter(routes);
