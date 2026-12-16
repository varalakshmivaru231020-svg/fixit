import * as React from 'react';
import { ConfirmDialog, Textarea, FormField, fieldA11y } from '@fixit/ui';

/** Confirmation that requires a written reason (deactivate, suspend, reject, cancel). */
export function ReasonDialog({ open, onOpenChange, title, description, confirmLabel, destructive = true, loading, onConfirm, minLength = 5, label = 'Reason', children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; confirmLabel?: string; destructive?: boolean; loading?: boolean; onConfirm: (reason: string) => void | Promise<void>; minLength?: number; label?: string; children?: React.ReactNode }) {
  const [reason, setReason] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  React.useEffect(() => { if (!open) { setReason(''); setTouched(false); } }, [open]);
  const error = touched && reason.trim().length < minLength ? `Please give a reason (at least ${minLength} characters).` : undefined;
  return (
    <ConfirmDialog open={open} onOpenChange={onOpenChange} title={title} description={description} confirmLabel={confirmLabel} destructive={destructive} loading={loading}
      onConfirm={() => { setTouched(true); if (reason.trim().length >= minLength) return onConfirm(reason.trim()); }}>
      <div className="flex flex-col gap-3">
        {children}
        <FormField label={label} htmlFor="reason-dialog-reason" required error={error}>
          <Textarea {...fieldA11y('reason-dialog-reason', error)} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => setTouched(true)} rows={3} />
        </FormField>
      </div>
    </ConfirmDialog>
  );
}
