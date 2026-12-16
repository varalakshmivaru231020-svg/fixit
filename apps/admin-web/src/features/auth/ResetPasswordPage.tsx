import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Button, InlineAlert, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/utils';
import { TextField } from '@/components/Fields';
import { AuthShell } from './AuthShell';
import { resetSchema, type ResetValues } from './schemas';

export default function ResetPasswordPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const nav = useNavigate();
  const toast = useToast();
  const form = useForm<ResetValues>({ resolver: zodResolver(resetSchema), defaultValues: { password: '', confirm: '' }, mode: 'onBlur' });
  const m = useMutation({ mutationFn: (v: ResetValues) => api.auth.adminResetPassword(token, v.password), onSuccess: () => { toast.success('Password updated', 'Sign in with your new password.'); nav('/login', { replace: true }); } });
  return (
    <AuthShell title="Choose a new password" description="At least 8 characters with an uppercase letter and a number." footer={<Link to="/login" className="text-link hover:underline">Back to sign in</Link>}>
      {!token ? <InlineAlert tone="danger" title="This link is invalid">Request a new reset link from the sign-in page.</InlineAlert> : (
        <form noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
          {m.isError && <InlineAlert tone="danger">{errorMessage(m.error)}</InlineAlert>}
          <TextField label="New password" type="password" autoComplete="new-password" required error={form.formState.errors.password?.message} {...form.register('password')} />
          <TextField label="Confirm password" type="password" autoComplete="new-password" required error={form.formState.errors.confirm?.message} {...form.register('confirm')} />
          <Button type="submit" size="lg" fullWidth loading={m.isPending}>Update password</Button>
        </form>
      )}
    </AuthShell>
  );
}
