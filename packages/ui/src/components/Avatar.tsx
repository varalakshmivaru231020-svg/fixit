import { cn } from '../lib/cn';
import { initials } from '../lib/format';
export function Avatar({ name, src, size = 'md', className }: { name: string; src?: string | null; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const s = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg', xl: 'h-20 w-20 text-2xl' }[size];
  return src ? (
    <img src={src} alt={name} className={cn('rounded-full object-cover', s, className)} />
  ) : (
    <span role="img" aria-label={name} className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-secondary-soft font-semibold text-primary', s, className)}>{initials(name)}</span>
  );
}
