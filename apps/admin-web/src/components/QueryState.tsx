import * as React from 'react';
import { ErrorState, SkeletonCard } from '@fixit/ui';
import { errorMessage } from '@/lib/utils';

/** Wraps a detail query: skeleton while loading, ErrorState with retry, else render(data). */
export function QueryState<T>({ query, children, skeleton }: { query: { data: T | undefined; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }; children: (data: T) => React.ReactNode; skeleton?: React.ReactNode }) {
  if (query.isPending) return <>{skeleton ?? <div className="grid gap-4 md:grid-cols-2"><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>}</>;
  if (query.isError || query.data === undefined) return <ErrorState description={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}
