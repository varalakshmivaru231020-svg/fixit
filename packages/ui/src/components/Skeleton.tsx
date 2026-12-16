import { cn } from '../lib/cn';
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-[var(--radius-sm)] bg-surface-sunken', className)} />;
}
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)} aria-hidden>
      {Array.from({ length: lines }).map((_, i) => <Skeleton key={i} className={cn('h-4', i === lines - 1 ? 'w-2/3' : 'w-full')} />)}
    </div>
  );
}
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-[var(--radius-lg)] border border-border bg-surface p-5', className)} aria-hidden>
      <Skeleton className="h-4 w-1/3" /><Skeleton className="mt-3 h-8 w-1/2" /><Skeleton className="mt-3 h-3 w-2/3" />
    </div>
  );
}
