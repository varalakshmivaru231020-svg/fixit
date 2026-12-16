import * as React from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Button, InlineAlert } from '@fixit/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/utils';
import { TextField } from '@/components/Fields';
import { AuthShell } from './AuthShell';
import { forgotSchema, type ForgotValues } from './schemas';

export default function ForgotPasswordPage() {
  const form = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const [sent, setSent] = React.useState<string | null>(null);
  const m = useMutation({ mutationFn: (v: ForgotValues) => api.auth.adminForgotPassword(v.email), onSuccess: (_d, v) => setSent(v.email) });
  return (
    <AuthShell title="Reset your password" description="We will email you a link to choose a new password." footer={<Link to="/login" className="text-link hover:underline">Back to sign in</Link>}>
      {sent ? <InlineAlert tone="success" title="Check your inbox">If an admin account exists for {sent}, a reset link is on its way. It expires in 30 minutes.</InlineAlert> : (
        <form noValidate onSubmit={form.handleSubmit((v) => m.mutate(v))} className="flex flex-col gap-4">
          {m.isError && <InlineAlert tone="danger">{errorMessage(m.error)}</InlineAlert>}
          <TextField label="Email" type="email" autoComplete="username" required error={form.formState.errors.email?.message} {...form.register('email')} />
          <Button type="submit" size="lg" fullWidth loading={m.isPending}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
