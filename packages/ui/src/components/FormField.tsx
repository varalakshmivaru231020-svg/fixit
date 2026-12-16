import * as React from 'react';
import { cn } from '../lib/cn';

export interface FormFieldProps {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}
/** Visible label + hint + inline error, wired with aria-describedby. Children must spread `fieldProps`-style ids via htmlFor. */
export function FormField({ label, htmlFor, required, hint, error, className, children }: FormFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-text">
        {label}{required && <span aria-hidden className="ml-0.5 text-danger">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-sm text-danger-text">{error}</p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
/** Helper for inputs inside FormField. */
export function fieldA11y(id: string, error?: string, hint?: string) {
  return {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
  } as const;
}
