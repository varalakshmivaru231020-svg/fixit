import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { Button, Card, Checkbox, ConfirmDialog, FormField, InlineAlert, Textarea, fieldA11y, useToast } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { errorMessage } from '@/lib/utils';
import { deletionSchema, type DeletionForm } from './schemas';

export default function DeleteAccountPage() {
  useDocumentTitle('Delete account');
  const { signOut } = useAuth(); const toast = useToast(); const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const form = useForm<DeletionForm>({ resolver: zodResolver(deletionSchema), mode: 'onBlur', defaultValues: { reason: '' } });
  const e = form.formState.errors;
  const req = useMutation({ mutationFn: (reason: string) => api.customer.requestDeletion(reason), onSuccess: () => { setConfirmOpen(false); toast.success('Deletion requested', 'Your account will be removed within 30 days.'); signOut(); navigate('/'); }, onError: (err) => toast.error('Could not submit request', errorMessage(err)) });
  return (
    <Card className="flex flex-col gap-5">
      <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-danger" aria-hidden /><div><h2 className="font-display text-xl font-bold">Delete your account</h2><p className="mt-1 text-sm text-muted">This is permanent. Your bookings history, saved addresses and coupons will be erased after a 30-day grace period. Invoices are kept as required by law.</p></div></div>
      <InlineAlert tone="warning">You cannot delete your account while a booking or order is in progress. Cancel or complete them first.</InlineAlert>
      <form onSubmit={form.handleSubmit(() => setConfirmOpen(true))} noValidate className="flex flex-col gap-4">
        <FormField label="Why are you leaving?" htmlFor="del-reason" required error={e.reason?.message} hint="Helps us improve."><Textarea {...form.register('reason')} {...fieldA11y('del-reason', e.reason?.message)} rows={3} /></FormField>
        <div><Checkbox id="del-confirm" label="I understand this cannot be undone" checked={form.watch('confirm') === true} onCheckedChange={(v) => form.setValue('confirm', v === true ? true : (undefined as unknown as true), { shouldValidate: true })} />{e.confirm?.message && <p role="alert" className="mt-1.5 text-sm text-danger-text">{e.confirm.message}</p>}</div>
        <Button type="submit" variant="danger" className="self-start">Request deletion</Button>
      </form>
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Delete account permanently?" description="You will be logged out now and your data erased after 30 days." confirmLabel="Yes, delete my account" destructive loading={req.isPending} onConfirm={() => req.mutate(form.getValues('reason'))} />
    </Card>
  );
}
