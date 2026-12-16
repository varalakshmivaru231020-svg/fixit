import * as React from 'react';
import { cn } from '../lib/cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
}
export const inputClass =
  'h-11 w-full rounded-[var(--radius-md)] border bg-surface px-3 text-base md:text-sm text-text placeholder:text-subtle ' +
  'transition-[border-color,box-shadow] duration-[var(--duration-base)] focus:outline-none focus:border-ring focus:shadow-[var(--shadow-focus)] ' +
  'disabled:bg-surface-sunken disabled:text-disabled aria-[invalid=true]:border-danger';

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, leftAddon, rightAddon, ...rest }, ref,
) {
  const el = (
    <input ref={ref} aria-invalid={invalid || undefined}
      className={cn(inputClass, 'border-border-strong', leftAddon && 'pl-10', rightAddon && 'pr-10', className)} {...rest} />
  );
  if (!leftAddon && !rightAddon) return el;
  return (
    <div className="relative">
      {leftAddon && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-subtle">{leftAddon}</span>}
      {el}
      {rightAddon && <span className="absolute inset-y-0 right-2 flex items-center text-subtle">{rightAddon}</span>}
    </div>
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> { invalid?: boolean }
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, invalid, ...rest }, ref) {
  return <textarea ref={ref} aria-invalid={invalid || undefined}
    className={cn(inputClass, 'border-border-strong h-auto min-h-[96px] py-2.5 resize-y', className)} {...rest} />;
});

export interface NativeSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> { invalid?: boolean }
export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(function NativeSelect({ className, invalid, children, ...rest }, ref) {
  return (
    <div className="relative">
      <select ref={ref} aria-invalid={invalid || undefined}
        className={cn(inputClass, 'border-border-strong appearance-none pr-9', className)} {...rest}>{children}</select>
      <svg aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
    </div>
  );
});
