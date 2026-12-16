import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useToast } from '@fixit/ui';
import { errorMessage } from './utils';

interface Opts<TData, TVars> {
  fn: (vars: TVars) => Promise<TData>;
  success?: string | ((data: TData, vars: TVars) => string);
  invalidate?: QueryKey[] | ((data: TData, vars: TVars) => QueryKey[]);
  onSuccess?: (data: TData, vars: TVars) => void;
  onError?: (e: unknown, vars: TVars) => void;
  silent?: boolean;
}
/** useMutation with the brief's defaults: toast on success and error, invalidate affected keys. */
export function useAppMutation<TData, TVars = void>(opts: Opts<TData, TVars>) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: opts.fn,
    onSuccess: (data, vars) => {
      const keys = typeof opts.invalidate === 'function' ? opts.invalidate(data, vars) : opts.invalidate ?? [];
      keys.forEach((k) => void qc.invalidateQueries({ queryKey: k }));
      if (opts.success && !opts.silent) toast.success(typeof opts.success === 'function' ? opts.success(data, vars) : opts.success);
      opts.onSuccess?.(data, vars);
    },
    onError: (e, vars) => { if (!opts.silent) toast.error('Action failed', errorMessage(e)); opts.onError?.(e, vars); },
  });
}
