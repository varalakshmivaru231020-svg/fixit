import * as React from 'react';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from './Button';

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Prevent closing while a mutation is in flight. */
  locked?: boolean;
}
export function Modal({ open, onOpenChange, title, description, children, footer, size = 'md', locked }: ModalProps) {
  const w = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-3xl' }[size];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!locked) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-overlay data-[state=open]:animate-[fx-fade-in_var(--duration-base)_ease-out]" />
        <Dialog.Content
          className={cn('fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-xl)] bg-surface p-6 shadow-xl outline-none data-[state=open]:animate-[fx-pop-in_var(--duration-slow)_var(--ease-emphasized)] max-h-[calc(100dvh-2rem)] flex flex-col', w)}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-display text-lg font-semibold text-text">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close" className="-mr-2 -mt-2 h-9 w-9" disabled={locked}><X className="h-5 w-5" /></Button></Dialog.Close>
          </div>
          {children && <div className="mt-4 overflow-y-auto">{children}</div>}
          {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string;
  confirmLabel?: string; cancelLabel?: string; destructive?: boolean; loading?: boolean; onConfirm: () => void | Promise<void>; children?: React.ReactNode;
}
/** Destructive actions must go through this so they always get an explicit confirmation. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive, loading, onConfirm, children }: ConfirmDialogProps) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={description} size="sm" locked={loading}
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>{cancelLabel}</Button>
        <Button variant={destructive ? 'danger' : 'primary'} loading={loading} onClick={() => void onConfirm()}>{confirmLabel}</Button>
      </>}>
      {children}
    </Modal>
  );
}

export interface DrawerProps extends Omit<ModalProps, 'size'> { side?: 'right' | 'bottom'; width?: string }
export function Drawer({ open, onOpenChange, title, description, children, footer, side = 'right', width = 'max-w-xl', locked }: DrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!locked) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-overlay data-[state=open]:animate-[fx-fade-in_var(--duration-base)_ease-out]" />
        <Dialog.Content className={cn('fixed z-[60] flex flex-col bg-surface shadow-xl outline-none',
          side === 'right' ? cn('inset-y-0 right-0 w-full data-[state=open]:animate-[fx-slide-left_var(--duration-slow)_var(--ease-emphasized)]', width)
            : 'inset-x-0 bottom-0 max-h-[90dvh] rounded-t-[var(--radius-2xl)] data-[state=open]:animate-[fx-slide-up_var(--duration-slow)_var(--ease-emphasized)]')}>
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <Dialog.Title className="font-display text-lg font-semibold">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-sm text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close" className="h-9 w-9" disabled={locked}><X className="h-5 w-5" /></Button></Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex flex-col-reverse gap-2 border-t border-border px-6 py-4 sm:flex-row sm:justify-end">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
