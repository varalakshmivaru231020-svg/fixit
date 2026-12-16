import * as React from 'react';
import { cn } from '@fixit/ui';

/** Minimal accessible popover (no extra dependency): click outside / Escape closes. */
export function Popover({ trigger, children, open, onOpenChange, align = 'end', className }: { trigger: (p: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'dialog' }) => React.ReactNode; children: React.ReactNode; open: boolean; onOpenChange: (o: boolean) => void; align?: 'start' | 'end'; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onOpenChange(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open, onOpenChange]);
  return (
    <div ref={ref} className="relative">
      {trigger({ onClick: () => onOpenChange(!open), 'aria-expanded': open, 'aria-haspopup': 'dialog' })}
      {open && (
        <div role="dialog" className={cn('absolute top-full z-[40] mt-2 w-[calc(100vw-2rem)] max-w-sm rounded-[var(--radius-lg)] border border-border bg-surface p-2 shadow-lg animate-[fx-fade-in_var(--duration-base)_ease-out]', align === 'end' ? 'right-0' : 'left-0', className)}>
          {children}
        </div>
      )}
    </div>
  );
}
