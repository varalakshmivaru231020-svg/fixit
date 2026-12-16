import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { Button, InlineAlert } from '@fixit/ui';
import { HttpError } from '@fixit/api-client';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { errorMessage } from '@/lib/utils';
import { TextField } from '@/components/Fields';
import { AuthShell } from './AuthShell';
import { loginSchema, mfaSchema, type LoginValues, type MfaValues } from './schemas';

export default function LoginPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { signIn } = useAuth();
  const [show, setShow] = React.useState(false);
  const [mfaFor, setMfaFor] = React.useState<LoginValues | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const next = sp.get('next');
  const expired = sp.get('reason') === 'expired';

  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' }, mode: 'onBlur' });
  const mfa = useForm<MfaValues>({ resolver: zodResolver(mfaSchema), defaultValues: { code: '' } });

  const login = useMutation({
    mutationFn: (v: LoginValues & { mfaCode?: string }) => api.auth.adminLogin(v.email, v.password, v.mfaCode),
    onSuccess: (res, vars) => {
      if (res.mfaRequired) { setMfaFor({ email: vars.email, password: vars.password }); setServerError(null); return; }
      signIn(res.session, res.user);
      nav(next && next.startsWith('/') ? next : '/', { replace: true });
    },
    onError: (e, vars) => {
      // The server answers 401 MFA_REQUIRED (not a 200 with mfaRequired) when the account has two-step verification.
      if (e instanceof HttpError && e.body?.code === 'MFA_REQUIRED' && !vars.mfaCode) { setMfaFor({ email: vars.email, password: vars.password }); setServerError(null); return; }
      setServerError(errorMessage(e, 'Could not sign you in.'));
    },
  });

  return (
    <AuthShell title={mfaFor ? 'Two-step verification' : 'Sign in to FixiT Admin'} description={mfaFor ? `Enter the code from your authenticator app for ${mfaFor.email}.` : 'Use your admin email and password.'}
      footer={!mfaFor && <Link to="/forgot-password" className="text-link hover:underline">Forgot your password?</Link>}>
      {expired && !serverError && <InlineAlert tone="warning" className="mb-4">Your session expired. Please sign in again.</InlineAlert>}
      {serverError && <InlineAlert tone="danger" className="mb-4">{serverError}</InlineAlert>}
      {!mfaFor ? (
        <form noValidate onSubmit={form.handleSubmit((v) => { setServerError(null); login.mutate(v); })} className="flex flex-col gap-4">
          <TextField label="Email" type="email" autoComplete="username" required placeholder="you@fixit.in" error={form.formState.errors.email?.message} {...form.register('email')} />
          <TextField label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" required error={form.formState.errors.password?.message} {...form.register('password')}
            rightAddon={<button type="button" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow((s) => !s)} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>} />
          <Button type="submit" size="lg" fullWidth loading={login.isPending}>Sign in</Button>
        </form>
      ) : (
        <form noValidate onSubmit={mfa.handleSubmit((v) => { setServerError(null); login.mutate({ ...mfaFor, mfaCode: v.code }); })} className="flex flex-col gap-4">
          <TextField label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus error={mfa.formState.errors.code?.message} {...mfa.register('code')} />
          <Button type="submit" size="lg" fullWidth loading={login.isPending}>Verify and sign in</Button>
          <Button type="button" variant="ghost" onClick={() => { setMfaFor(null); mfa.reset(); }}>Use a different account</Button>
        </form>
      )}
    </AuthShell>
  );
}
