import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Phone } from 'lucide-react';
import { Button, FormField, Input, InlineAlert, fieldA11y, useToast } from '@fixit/ui';
import { HttpError } from '@fixit/api-client';
import { api } from '@/lib/api';
import { authStore, useAuth } from '@/lib/auth-store';
import { errorMessage } from '@/lib/utils';
import { phoneSchema, profileSchema, type PhoneForm, type ProfileForm } from './schemas';
import { OtpInput } from './OtpInput';

type Step = { kind: 'phone' } | { kind: 'otp'; phone: string; requestId: string; resendAfter: number; expiresIn: number } | { kind: 'profile' };

export interface AuthFlowProps { onSuccess: () => void; compact?: boolean }
/** Phone -> OTP -> (new user) profile. Shared by the modal and the /login page. */
export function AuthFlow({ onSuccess, compact }: AuthFlowProps) {
  const [step, setStep] = React.useState<Step>({ kind: 'phone' });
  const auth = useAuth();
  const toast = useToast();

  const request = async (phone: string) => {
    const r = await api.auth.requestOtp(phone, 'CUSTOMER');
    setStep({ kind: 'otp', phone, requestId: r.requestId, resendAfter: r.resendAfterSeconds, expiresIn: r.expiresInSeconds });
  };

  const finish = async (name?: string, email?: string) => {
    let me = await api.customer.profile();
    if (name !== undefined) me = await api.customer.updateProfile({ name, email: email || null });
    const session = authStore.getState().session;
    if (!session) throw new Error('Session missing');
    auth.signIn(session, me);
    toast.success(name !== undefined ? `Welcome to FixiT, ${me.name.split(' ')[0]}` : `Welcome back, ${me.name.split(' ')[0]}`);
    onSuccess();
  };

  if (step.kind === 'phone') return <PhoneStep compact={compact} onSubmit={request} />;
  if (step.kind === 'otp') return (
    <OtpStep step={step} onBack={() => setStep({ kind: 'phone' })} onResend={() => request(step.phone)}
      onVerified={async (isNewUser) => { if (isNewUser) setStep({ kind: 'profile' }); else await finish(); }} />
  );
  return <ProfileStep onSubmit={(d) => finish(d.name, d.email)} />;
}

function PhoneStep({ onSubmit, compact }: { onSubmit: (phone: string) => Promise<void>; compact?: boolean }) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const form = useForm<PhoneForm>({ resolver: zodResolver(phoneSchema), defaultValues: { phone: '' }, mode: 'onBlur' });
  const submit = form.handleSubmit(async (d) => { setServerError(null); try { await onSubmit(d.phone); } catch (e) { setServerError(errorMessage(e)); } });
  const err = form.formState.errors.phone?.message;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {!compact && <p className="text-sm text-muted">We will send a one-time password to your mobile number.</p>}
      <FormField label="Mobile number" htmlFor="phone" required error={err} hint="10-digit Indian number, no country code">
        <Input {...form.register('phone')} {...fieldA11y('phone', err)} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} placeholder="98765 43210"
          leftAddon={<span className="inline-flex items-center gap-1 text-sm font-medium text-text"><Phone className="h-4 w-4" aria-hidden />+91</span>} className="pl-20" />
      </FormField>
      {serverError && <InlineAlert tone="danger">{serverError}</InlineAlert>}
      <Button type="submit" size="lg" fullWidth loading={form.formState.isSubmitting}>Send OTP</Button>
      <p className="text-xs text-muted">By continuing you agree to our <a href="/terms" className="underline">Terms</a> and <a href="/privacy" className="underline">Privacy policy</a>.</p>
    </form>
  );
}

function useCountdown(seconds: number, key: string) {
  const [left, setLeft] = React.useState(seconds);
  React.useEffect(() => { setLeft(seconds); }, [seconds, key]);
  React.useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [left > 0, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return left;
}

function OtpStep({ step, onBack, onResend, onVerified }: { step: Extract<Step, { kind: 'otp' }>; onBack: () => void; onResend: () => Promise<void>; onVerified: (isNewUser: boolean) => Promise<void> }) {
  const [otp, setOtp] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const auth = useAuth();
  const resendLeft = useCountdown(step.resendAfter, step.requestId);
  const expiryLeft = useCountdown(step.expiresIn, step.requestId);
  const expired = expiryLeft <= 0;

  const verify = async () => {
    if (!/^\d{6}$/.test(otp)) { setError('Enter the 6-digit code'); return; }
    setBusy(true); setError(null);
    try {
      const r = await api.auth.verifyOtp(step.requestId, otp);
      auth.setSession(r.session);
      await onVerified(r.isNewUser);
    } catch (e) {
      const msg = e instanceof HttpError && e.body?.details?.attemptsLeft?.[0] ? `${errorMessage(e)} (${e.body.details.attemptsLeft[0]} attempts left)` : errorMessage(e, 'That code did not work. Try again.');
      setError(msg); setOtp('');
    } finally { setBusy(false); }
  };
  React.useEffect(() => { if (otp.length === 6 && !busy && !expired) void verify(); }, [otp]); // eslint-disable-line react-hooks/exhaustive-deps

  const mm = String(Math.floor(expiryLeft / 60)).padStart(1, '0'); const ss = String(expiryLeft % 60).padStart(2, '0');
  return (
    <form onSubmit={(e) => { e.preventDefault(); void verify(); }} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted">Enter the 6-digit code sent to <span className="font-medium text-text">+91 {step.phone}</span>. <button type="button" onClick={onBack} className="text-link underline-offset-4 hover:underline">Change number</button></p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="otp" className="text-sm font-medium text-text">One-time password</label>
        <OtpInput value={otp} onChange={(v) => { setOtp(v); setError(null); }} disabled={busy || expired} invalid={!!error} autoFocus />
        {error ? <p role="alert" className="text-sm text-danger-text">{error}</p>
          : expired ? <p role="alert" className="text-sm text-danger-text">This code has expired. Request a new one.</p>
          : <p className="text-sm text-muted">Code expires in {mm}:{ss}</p>}
      </div>
      <Button type="submit" size="lg" fullWidth loading={busy} disabled={expired}>Verify and continue</Button>
      <div className="text-center text-sm text-muted">
        {resendLeft > 0 ? <span>Resend code in {resendLeft}s</span>
          : <Button type="button" variant="link" loading={resending} onClick={async () => { setResending(true); try { await onResend(); setOtp(''); setError(null); } catch (e) { setError(errorMessage(e)); } finally { setResending(false); } }}>Resend code</Button>}
      </div>
    </form>
  );
}

function ProfileStep({ onSubmit }: { onSubmit: (d: ProfileForm) => Promise<void> }) {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const form = useForm<ProfileForm>({ resolver: zodResolver(profileSchema), defaultValues: { name: '', email: '' }, mode: 'onBlur' });
  const e = form.formState.errors;
  return (
    <form onSubmit={form.handleSubmit(async (d) => { setServerError(null); try { await onSubmit(d); } catch (err) { setServerError(errorMessage(err)); } })} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted">You are new here. Tell us a little about yourself.</p>
      <FormField label="Full name" htmlFor="name" required error={e.name?.message}><Input {...form.register('name')} {...fieldA11y('name', e.name?.message)} autoComplete="name" placeholder="Priya Sharma" /></FormField>
      <FormField label="Email" htmlFor="email" hint="For invoices and booking updates" error={e.email?.message}><Input {...form.register('email')} {...fieldA11y('email', e.email?.message)} type="email" autoComplete="email" placeholder="priya@example.com" /></FormField>
      {serverError && <InlineAlert tone="danger">{serverError}</InlineAlert>}
      <Button type="submit" size="lg" fullWidth loading={form.formState.isSubmitting}>Create my account</Button>
    </form>
  );
}
