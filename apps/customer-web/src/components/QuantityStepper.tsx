import { Minus, Plus } from 'lucide-react';
import { IconButton } from '@fixit/ui';
export function QuantityStepper({ value, onChange, min = 1, max = 99, disabled, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; disabled?: boolean; label: string }) {
  return (
    <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-strong" role="group" aria-label={`Quantity for ${label}`}>
      <IconButton label={`Decrease quantity of ${label}`} size="sm" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Minus className="h-4 w-4" /></IconButton>
      <output aria-live="polite" className="min-w-[32px] text-center text-sm font-semibold tabular-nums">{value}</output>
      <IconButton label={`Increase quantity of ${label}`} size="sm" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}><Plus className="h-4 w-4" /></IconButton>
    </div>
  );
}
