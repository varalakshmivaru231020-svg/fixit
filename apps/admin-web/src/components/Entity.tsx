import { Link } from 'react-router';
import { Avatar, cn } from '@fixit/ui';

export function PersonCell({ name, sub, avatarUrl, to }: { name: string; sub?: string | null; avatarUrl?: string | null; to?: string }) {
  const inner = (<>
    <Avatar name={name} src={avatarUrl} size="sm" />
    <span className="min-w-0"><span className="block truncate font-medium text-text">{name}</span>{sub && <span className="block truncate text-xs text-muted">{sub}</span>}</span>
  </>);
  return to ? <Link to={to} onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 hover:underline">{inner}</Link> : <span className="flex items-center gap-2">{inner}</span>;
}

export function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('font-mono text-xs text-muted', className)}>{children}</span>;
}
