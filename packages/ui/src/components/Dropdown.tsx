import * as React from 'react';
import { DropdownMenu as RDM, Tooltip as RTooltip, Select as RSelect } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../lib/cn';

export interface MenuItem { label: string; icon?: React.ReactNode; onSelect: () => void; destructive?: boolean; disabled?: boolean }
export function Menu({ trigger, items, align = 'end' }: { trigger: React.ReactNode; items: (MenuItem | 'separator')[]; align?: 'start' | 'end' }) {
  return (
    <RDM.Root>
      <RDM.Trigger asChild>{trigger}</RDM.Trigger>
      <RDM.Portal>
        <RDM.Content align={align} sideOffset={6} className="z-[40] min-w-[180px] rounded-[var(--radius-md)] border border-border bg-surface p-1 shadow-lg data-[state=open]:animate-[fx-fade-in_var(--duration-base)_ease-out]">
          {items.map((it, i) => it === 'separator' ? <RDM.Separator key={i} className="my-1 h-px bg-border" /> : (
            <RDM.Item key={it.label} disabled={it.disabled} onSelect={it.onSelect}
              className={cn('flex h-10 cursor-pointer select-none items-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-sm outline-none data-[highlighted]:bg-surface-sunken data-[disabled]:opacity-50', it.destructive ? 'text-danger-text' : 'text-text')}>
              {it.icon && <span className="text-subtle [&>svg]:h-4 [&>svg]:w-4">{it.icon}</span>}{it.label}
            </RDM.Item>
          ))}
        </RDM.Content>
      </RDM.Portal>
    </RDM.Root>
  );
}

export function Tooltip({ content, children }: { content: React.ReactNode; children: React.ReactElement }) {
  return (
    <RTooltip.Provider delayDuration={300}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content sideOffset={6} className="z-[80] rounded-[var(--radius-sm)] bg-surface-inverse px-2.5 py-1.5 text-xs text-on-inverse shadow-md">{content}<RTooltip.Arrow className="fill-[var(--color-surface-inverse)]" /></RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}

export interface SelectOption { value: string; label: string; disabled?: boolean }
export interface SelectProps { value?: string; onValueChange: (v: string) => void; options: SelectOption[]; placeholder?: string; id?: string; invalid?: boolean; disabled?: boolean; className?: string; 'aria-label'?: string; size?: 'sm' | 'md' }
export function Select({ value, onValueChange, options, placeholder = 'Select…', id, invalid, disabled, className, size = 'md', ...rest }: SelectProps) {
  return (
    <RSelect.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <RSelect.Trigger id={id} aria-label={rest['aria-label']} aria-invalid={invalid || undefined}
        className={cn('inline-flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 text-sm text-text outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:shadow-[var(--shadow-focus)] data-[placeholder]:text-subtle disabled:bg-surface-sunken aria-[invalid=true]:border-danger', size === 'sm' ? 'h-9' : 'h-11', className)}>
        <RSelect.Value placeholder={placeholder} />
        <RSelect.Icon><ChevronDown className="h-4 w-4 text-subtle" /></RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content position="popper" sideOffset={4} className="z-[80] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[var(--radius-md)] border border-border bg-surface p-1 shadow-lg">
          <RSelect.Viewport>
            {options.map((o) => (
              <RSelect.Item key={o.value} value={o.value} disabled={o.disabled} className="relative flex h-10 cursor-pointer select-none items-center rounded-[var(--radius-sm)] pl-8 pr-3 text-sm outline-none data-[highlighted]:bg-surface-sunken data-[disabled]:opacity-50">
                <RSelect.ItemIndicator className="absolute left-2"><Check className="h-4 w-4 text-secondary" /></RSelect.ItemIndicator>
                <RSelect.ItemText>{o.label}</RSelect.ItemText>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}
