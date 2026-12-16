import { useNavigate } from 'react-router';
import { Compass } from 'lucide-react';
import { Button, EmptyState } from '@fixit/ui';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
export default function NotFound() {
  useDocumentTitle('Page not found');
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <EmptyState icon={<Compass className="h-7 w-7" aria-hidden />} title="We could not find that page" description="The link may be old or mistyped. Head back home to find what you need."
        action={<Button onClick={() => navigate('/')}>Go to home</Button>} />
    </div>
  );
}
