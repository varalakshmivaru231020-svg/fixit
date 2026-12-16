import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Card, Logo } from '@fixit/ui';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { AuthFlow } from './AuthFlow';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/';
  const safeNext = next.startsWith('/') ? next : '/';
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  if (isAuthenticated) return <Navigate to={safeNext} replace />;
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center px-4 py-10">
      <Card className="p-6 sm:p-8">
        <Logo className="mb-6" />
        <h1 className="font-display text-2xl font-bold text-text">Log in or sign up</h1>
        <p className="mt-1 mb-6 text-sm text-muted">Use your mobile number. No passwords to remember.</p>
        <AuthFlow compact onSuccess={() => navigate(safeNext, { replace: true })} />
      </Card>
    </div>
  );
}
