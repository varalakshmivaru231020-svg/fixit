import { Badge } from '@fixit/ui';
import { titleCase } from '@/lib/utils';

type Tone = NonNullable<React.ComponentProps<typeof Badge>['tone']>;
const TONES: Record<string, Tone> = { OPEN: 'warning', INVESTIGATING: 'info', IN_PROGRESS: 'accent', RESOLVED: 'success', DISMISSED: 'neutral', CLOSED: 'neutral' };
const PRIORITY: Record<string, Tone> = { HIGH: 'danger', MEDIUM: 'warning', LOW: 'neutral' };

/** Complaint and ticket statuses are not in the shared statusMeta, so their tones are mapped here (token tones only). */
export function SupportStatusBadge({ status, size = 'sm' }: { status: string; size?: 'sm' | 'md' }) {
  return <Badge tone={TONES[status] ?? 'neutral'} dot size={size}>{titleCase(status)}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  return <Badge tone={PRIORITY[priority] ?? 'neutral'} size="sm">{titleCase(priority)} priority</Badge>;
}
