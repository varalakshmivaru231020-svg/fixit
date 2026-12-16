import { Navigate, Outlet, useLocation as useRouterLocation } from 'react-router';
import { useAuth } from '@/lib/auth-store';

export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const loc = useRouterLocation();
  if (!isAuthenticated) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Outlet />;
}
