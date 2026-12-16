import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { LogOut } from 'lucide-react';
import { Avatar, Button, Card, CardHeader, FormField, Input, KeyValue, fieldA11y, formatDate, formatMoney, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { profileSchema, type ProfileFormValues } from './schemas';

export default function ProfilePage() {
  useDocumentTitle('Profile');
  const { user, setUser, signOut } = useAuth();
  const toast = useToast(); const navigate = useNavigate();
  const form = useForm<ProfileFormValues>({ resolver: zodResolver(profileSchema), mode: 'onBlur', defaultValues: { name: user?.name ?? '', email: user?.email ?? '' } });
  const e = form.formState.errors;
  const save = useMutation({ mutationFn: (d: ProfileFormValues) => api.customer.updateProfile({ name: d.name, email: d.email || null }), onSuccess: (u) => { setUser(u); form.reset({ name: u.name, email: u.email ?? '' }); toast.success('Profile updated'); }, onError: (err) => toast.error('Could not save', errorMessage(err)) });
  const logout = async () => { try { await api.auth.logout(); } catch { /* ignore */ } signOut(); toast.info('You have been logged out'); navigate('/'); };
  if (!user) return null;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex items-center gap-4"><Avatar name={user.name} src={user.avatarUrl} size="xl" /><div><h2 className="font-display text-xl font-bold">{user.name}</h2><p className="text-sm text-muted">+91 {user.phone.replace(/^\+91/, '')} · Member since {formatDate(user.createdAt)}</p></div></div>
        <KeyValue className="mt-5" columns={2} items={[{ label: 'Bookings', value: user.bookingsCount }, { label: 'Orders', value: user.ordersCount }, { label: 'Total spent', value: formatMoney(user.totalSpent) }, { label: 'Your rating', value: user.rating ? user.rating.toFixed(1) : 'Not rated yet' }]} />
      </Card>
      <Card>
        <CardHeader title="Personal details" description="Your phone number is your login and cannot be changed here. Contact support to change it." />
        <form onSubmit={form.handleSubmit((d) => save.mutate(d))} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField label="Full name" htmlFor="p-name" required error={e.name?.message}><Input {...form.register('name')} {...fieldA11y('p-name', e.name?.message)} autoComplete="name" /></FormField>
          <FormField label="Email" htmlFor="p-email" hint="Invoices and booking updates" error={e.email?.message}><Input {...form.register('email')} {...fieldA11y('p-email', e.email?.message)} type="email" autoComplete="email" /></FormField>
          <FormField label="Mobile number" htmlFor="p-phone"><Input id="p-phone" value={`+91 ${user.phone.replace(/^\+91/, '')}`} disabled readOnly /></FormField>
          <div className="flex items-end justify-end sm:col-span-2"><Button type="submit" loading={save.isPending} disabled={!form.formState.isDirty}>Save changes</Button></div>
        </form>
      </Card>
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="font-display text-base font-semibold">Log out</h2><p className="text-sm text-muted">You will need an OTP to log in again.</p></div>
        <Button variant="outline" leftIcon={<LogOut className="h-4 w-4" aria-hidden />} onClick={() => void logout()}>Log out</Button>
      </Card>
    </div>
  );
}
