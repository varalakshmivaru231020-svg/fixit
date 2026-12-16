import * as React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { Permission } from '@fixit/api-client';
import { useAuth } from '@/lib/auth-store';
import { Forbidden } from './NotFound';

export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const loc = useLocation();
  if (!isAuthenticated) {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <Outlet />;
}

export function RequirePermission({ permission, children }: { permission: Permission | Permission[]; children: React.ReactNode }) {
  const { can } = useAuth();
  if (!can(permission)) return <Forbidden />;
  return <>{children}</>;
}

/** Redirect signed-in users away from auth pages. */
export function PublicOnly() {
  const { isAuthenticated } = useAuth();
  const loc = useLocation();
  if (isAuthenticated) {
    const next = new URLSearchParams(loc.search).get('next');
    return <Navigate to={next && next.startsWith('/') ? next : '/'} replace />;
  }
  return <Outlet />;
}
