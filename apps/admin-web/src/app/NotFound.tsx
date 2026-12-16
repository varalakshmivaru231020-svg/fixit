import { useNavigate } from 'react-router';
import { Button, EmptyState } from '@fixit/ui';
import { Compass, Lock } from 'lucide-react';

export function NotFound() {
  const nav = useNavigate();
  return <EmptyState icon={<Compass className="h-7 w-7" />} title="Page not found" description="The link may be broken or the page may have moved." action={<Button onClick={() => nav('/')}>Go to dashboard</Button>} />;
}
export function Forbidden() {
  const nav = useNavigate();
  return <EmptyState icon={<Lock className="h-7 w-7" />} title="You do not have access to this page" description="Ask a super admin to grant you the permission for this module." action={<Button variant="outline" onClick={() => nav('/')}>Back to dashboard</Button>} />;
}
