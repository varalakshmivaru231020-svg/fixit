import * as React from 'react';
import { FormField, Input, Textarea, NativeSelect, fieldA11y, type InputProps, type TextareaProps, type NativeSelectProps } from '@fixit/ui';

interface Common { label: string; error?: string; hint?: string; required?: boolean; className?: string }

/** Input wired to FormField; pass `{...register('name')}` so `name` becomes the id. */
export const TextField = React.forwardRef<HTMLInputElement, InputProps & Common>(function TextField({ label, error, hint, required, className, name, id, ...rest }, ref) {
  const fid = id ?? name ?? React.useId();
  return (
    <FormField label={label} htmlFor={fid} error={error} hint={hint} required={required} className={className}>
      <Input ref={ref} name={name} {...fieldA11y(fid, error, hint)} {...rest} />
    </FormField>
  );
});

export const TextareaField = React.forwardRef<HTMLTextAreaElement, TextareaProps & Common>(function TextareaField({ label, error, hint, required, className, name, id, ...rest }, ref) {
  const fid = id ?? name ?? React.useId();
  return (
    <FormField label={label} htmlFor={fid} error={error} hint={hint} required={required} className={className}>
      <Textarea ref={ref} name={name} {...fieldA11y(fid, error, hint)} {...rest} />
    </FormField>
  );
});

export const SelectField = React.forwardRef<HTMLSelectElement, NativeSelectProps & Common & { options: { value: string; label: string }[]; placeholder?: string }>(function SelectField({ label, error, hint, required, className, name, id, options, placeholder, ...rest }, ref) {
  const fid = id ?? name ?? React.useId();
  return (
    <FormField label={label} htmlFor={fid} error={error} hint={hint} required={required} className={className}>
      <NativeSelect ref={ref} name={name} {...fieldA11y(fid, error, hint)} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
    </FormField>
  );
});

/** Rupee input stored as paise in the form (use with Controller or valueAsNumber + transform). */
export const MoneyField = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type'> & Common>(function MoneyField(props, ref) {
  return <TextField ref={ref} type="number" step="0.01" min={0} inputMode="decimal" leftAddon={<span className="text-sm">₹</span>} {...props} />;
});

export function FormRow({ children, cols = 2 }: { children: React.ReactNode; cols?: 1 | 2 | 3 }) {
  const c = { 1: 'grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' }[cols];
  return <div className={`grid grid-cols-1 gap-4 ${c}`}>{children}</div>;
}

/** Comma/Enter separated chips input (pincodes, skills, tags). */
export function ChipsInput({ id, value, onChange, placeholder, invalid, validate }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; invalid?: boolean; validate?: (s: string) => boolean }) {
  const [draft, setDraft] = React.useState('');
  const commit = () => {
    const parts = draft.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).filter((s) => !validate || validate(s));
    if (parts.length) onChange(Array.from(new Set([...value, ...parts])));
    setDraft('');
  };
  return (
    <div className={`flex min-h-11 flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border bg-surface px-2 py-1.5 focus-within:border-ring focus-within:shadow-[var(--shadow-focus)] ${invalid ? 'border-danger' : 'border-border-strong'}`}>
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full bg-secondary-soft px-2.5 py-1 text-xs font-medium text-primary">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded-full px-1 text-primary hover:bg-surface">×</button>
        </span>
      ))}
      <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={value.length ? '' : placeholder}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); } if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)); }}
        onBlur={commit} className="min-w-[8ch] flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-subtle" />
    </div>
  );
}

/** Checkbox list for multi-select of ids. */
export function MultiCheck({ options, value, onChange, columns = 2 }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; columns?: 1 | 2 | 3 }) {
  const c = { 1: 'grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' }[columns];
  return (
    <div className={`grid grid-cols-1 gap-2 ${c}`}>
      {options.map((o) => {
        const checked = value.includes(o.value);
        return (
          <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border border-border px-3 py-2 text-sm has-[:checked]:border-secondary has-[:checked]:bg-secondary-soft">
            <input type="checkbox" className="h-4 w-4 accent-[var(--color-secondary)]" checked={checked} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))} />
            <span>{o.label}</span>
          </label>
        );
      })}
      {options.length === 0 && <p className="text-sm text-muted">No options available.</p>}
    </div>
  );
}
