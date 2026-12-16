import * as React from 'react';
import { cn } from '@fixit/ui';

export interface OtpInputProps { value: string; onChange: (v: string) => void; length?: number; disabled?: boolean; invalid?: boolean; autoFocus?: boolean; id?: string }
/** Six single-digit boxes with auto-advance, backspace, arrow keys and paste. Exposed as one group for screen readers. */
export function OtpInput({ value, onChange, length = 6, disabled, invalid, autoFocus, id = 'otp' }: OtpInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');
  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();
  const set = (next: string[]) => onChange(next.join('').slice(0, length));

  const onInput = (i: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) { const n = [...digits]; n[i] = ''; set(n); return; }
    if (clean.length > 1) { // paste or autofill
      const n = [...digits]; let k = i;
      for (const ch of clean) { if (k >= length) break; n[k++] = ch; }
      set(n); focus(Math.min(k, length - 1)); return;
    }
    const n = [...digits]; n[i] = clean; set(n); if (i < length - 1) focus(i + 1);
  };
  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) { e.preventDefault(); const n = [...digits]; n[i - 1] = ''; set(n); focus(i - 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); focus(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focus(i + 1); }
  };
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '');
    if (text) { e.preventDefault(); onChange(text.slice(0, length)); focus(Math.min(text.length, length - 1)); }
  };
  return (
    <div role="group" aria-label="One-time password" className="flex justify-between gap-2">
      {digits.map((d, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} id={i === 0 ? id : `${id}-${i}`}
          inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} pattern="\d*" maxLength={length}
          aria-label={`Digit ${i + 1} of ${length}`} aria-invalid={invalid || undefined} disabled={disabled} autoFocus={autoFocus && i === 0}
          value={d} onChange={(e) => onInput(i, e.target.value)} onKeyDown={(e) => onKeyDown(i, e)} onPaste={onPaste} onFocus={(e) => e.target.select()}
          className={cn('h-12 w-11 rounded-[var(--radius-md)] border bg-surface text-center font-display text-xl font-semibold text-text outline-none transition-[border-color,box-shadow] focus:border-ring focus:shadow-[var(--shadow-focus)] disabled:bg-surface-sunken sm:w-12',
            invalid ? 'border-danger' : 'border-border-strong')} />
      ))}
    </div>
  );
}
