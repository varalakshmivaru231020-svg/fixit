import * as React from 'react';
import { Checkbox as RCheckbox, Switch as RSwitch, RadioGroup as RRadio } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from '../lib/cn';

export interface CheckboxProps extends React.ComponentProps<typeof RCheckbox.Root> { label?: React.ReactNode; description?: string }
export function Checkbox({ label, description, className, id, ...rest }: CheckboxProps) {
  const auto = React.useId();
  const cid = id ?? auto;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <RCheckbox.Root id={cid} className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border border-border-strong bg-surface data-[state=checked]:border-secondary data-[state=checked]:bg-secondary focus-visible:shadow-[var(--shadow-focus)] outline-none transition-colors" {...rest}>
        <RCheckbox.Indicator><Check className="h-3.5 w-3.5 text-white" strokeWidth={3} /></RCheckbox.Indicator>
      </RCheckbox.Root>
      {label && (
        <label htmlFor={cid} className="cursor-pointer text-sm leading-5">
          <span className="font-medium text-text">{label}</span>
          {description && <span className="block text-muted">{description}</span>}
        </label>
      )}
    </div>
  );
}

export interface SwitchProps extends React.ComponentProps<typeof RSwitch.Root> { label?: string }
export function Switch({ label, className, id, ...rest }: SwitchProps) {
  const auto = React.useId();
  const sid = id ?? auto;
  return (
    <div className={cn('inline-flex items-center gap-3', className)}>
      <RSwitch.Root id={sid} className="relative h-6 w-11 shrink-0 rounded-full bg-border-strong transition-colors data-[state=checked]:bg-success outline-none focus-visible:shadow-[var(--shadow-focus)]" {...rest}>
        <RSwitch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[22px]" />
      </RSwitch.Root>
      {label && <label htmlFor={sid} className="cursor-pointer text-sm font-medium">{label}</label>}
    </div>
  );
}

export interface RadioOption { value: string; label: string; description?: string; disabled?: boolean }
export interface RadioGroupProps extends Omit<React.ComponentProps<typeof RRadio.Root>, 'children'> { options: RadioOption[]; variant?: 'list' | 'cards' }
export function RadioGroup({ options, variant = 'list', className, ...rest }: RadioGroupProps) {
  return (
    <RRadio.Root className={cn('flex flex-col gap-2', className)} {...rest}>
      {options.map((o) => {
        const id = `${rest.name ?? 'radio'}-${o.value}`;
        return (
          <label key={o.value} htmlFor={id}
            className={cn('flex cursor-pointer items-start gap-3', variant === 'cards' && 'rounded-[var(--radius-md)] border border-border p-3 has-[[data-state=checked]]:border-secondary has-[[data-state=checked]]:bg-secondary-soft transition-colors', o.disabled && 'opacity-50')}>
            <RRadio.Item id={id} value={o.value} disabled={o.disabled} className="mt-0.5 h-5 w-5 shrink-0 rounded-full border border-border-strong bg-surface data-[state=checked]:border-secondary outline-none focus-visible:shadow-[var(--shadow-focus)]">
              <RRadio.Indicator className="flex h-full w-full items-center justify-center after:block after:h-2.5 after:w-2.5 after:rounded-full after:bg-secondary" />
            </RRadio.Item>
            <span className="text-sm"><span className="font-medium">{o.label}</span>{o.description && <span className="block text-muted">{o.description}</span>}</span>
          </label>
        );
      })}
    </RRadio.Root>
  );
}
