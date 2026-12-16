import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import type { AdminRole, Permission, PermissionAction, PermissionModule } from '@fixit/api-client';
import { Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, ErrorState, InlineAlert, Skeleton, cn } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, errorMessage } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ACTIONS, MODULES, perm, permissionsInOrder } from './schemas';

const KEY = ['admin', 'roles'] as const;
const same = (a: Set<Permission>, b: Permission[]) => a.size === new Set(b).size && b.every((p) => a.has(p));

export default function RoleMatrixPage() {
  const { can, user, setUser } = useAuth();
  const canEdit = can('roles:edit');
  const { params, set } = useListParams(['role'] as const);
  const q = useQuery({ queryKey: [...KEY, 'list'], queryFn: () => api.admin.roles.list() });
  const roles = q.data;
  const active = roles?.find((r) => r.role === params.role) ?? roles?.[0];
  const [draft, setDraft] = React.useState<Set<Permission>>(new Set());
  const [pendingRole, setPendingRole] = React.useState<AdminRole | null>(null);
  const activeKey = active ? `${active.role}|${active.permissions.join(',')}` : '';
  // Reset the draft whenever the selected role or its saved permissions change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (active) setDraft(new Set(active.permissions)); }, [activeKey]);
  const dirty = !!active && !same(draft, active.permissions);
  const readOnly = !active || active.system || !canEdit;

  const save = useAppMutation({
    fn: (v: { role: AdminRole; permissions: Permission[] }) => api.admin.roles.update(v.role, v.permissions),
    success: (r) => `${r.label} permissions saved`, invalidate: [KEY, ['admin', 'users']],
    onSuccess: (r) => { if (user && user.role === r.role) setUser({ ...user, permissions: r.permissions }); },
  });
  const toggle = (p: Permission, on: boolean) => setDraft((d) => { const n = new Set(d); if (on) n.add(p); else n.delete(p); return n; });
  const toggleRow = (m: PermissionModule, on: boolean) => setDraft((d) => { const n = new Set(d); for (const a of ACTIONS) { if (on) n.add(perm(m, a.key)); else n.delete(perm(m, a.key)); } return n; });
  const pick = (role: AdminRole) => { if (role === active?.role) return; if (dirty) setPendingRole(role); else set({ role }); };

  return (
    <>
      <PageHeader title="Role matrix" description="Decide what each role can see and do. Changes apply to every user with that role." crumbs={[{ label: 'Roles & users' }, { label: 'Role matrix' }]} />
      {q.isPending ? (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]" aria-busy="true" aria-label="Loading roles"><Skeleton className="h-96 w-full" /><Skeleton className="h-96 w-full" /></div>
      ) : q.isError ? (
        <ErrorState description={errorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : !roles?.length || !active ? (
        <EmptyState title="No roles defined yet" description="Roles are created by the backend. Ask a Super admin to seed the default roles." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <nav aria-label="Roles">
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {roles.map((r) => (
                <li key={r.role} className="shrink-0">
                  <button type="button" onClick={() => pick(r.role)} aria-current={r.role === active.role ? 'true' : undefined}
                    className={cn('flex min-h-11 w-full min-w-[200px] flex-col gap-1 rounded-[var(--radius-lg)] border bg-surface px-3 py-2.5 text-left outline-none transition-colors hover:bg-surface-sunken focus-visible:shadow-[var(--shadow-focus)]', r.role === active.role ? 'border-secondary bg-secondary-soft hover:bg-secondary-soft' : 'border-border')}>
                    <span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-text">{r.label}</span>{r.system && <Badge size="sm" tone="purple">System</Badge>}</span>
                    <span className="text-xs text-muted">{r.usersCount} user{r.usersCount === 1 ? '' : 's'} · {r.permissions.length} permissions</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <Card>
            <CardHeader title={active.label} description={active.description}
              action={!readOnly && <span className="flex gap-2">
                <Button variant="outline" disabled={!dirty || save.isPending} onClick={() => setDraft(new Set(active.permissions))}>Discard</Button>
                <Button leftIcon={<Save className="h-4 w-4" />} disabled={!dirty} loading={save.isPending} onClick={() => save.mutate({ role: active.role, permissions: permissionsInOrder(draft) })}>Save changes</Button>
              </span>} />
            {active.system && <InlineAlert tone="info" title="System role" className="mb-4">This role always has full access and cannot be changed.</InlineAlert>}
            {!active.system && !canEdit && <InlineAlert tone="info" className="mb-4">You can view this matrix but not change it. Editing needs the roles edit permission.</InlineAlert>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <caption className="sr-only">Permissions for {active.label}</caption>
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium text-muted">
                    <th scope="col" className="py-2 pr-3">Module</th>
                    {ACTIONS.map((a) => <th key={a.key} scope="col" className="px-2 py-2 text-center">{a.label}</th>)}
                    <th scope="col" className="px-2 py-2 text-center">All</th>
                  </tr>
                </thead>
                <tbody>
                  {MODULES.map((m) => {
                    const all = ACTIONS.every((a) => draft.has(perm(m.key, a.key)));
                    const some = ACTIONS.some((a) => draft.has(perm(m.key, a.key)));
                    return (
                      <tr key={m.key} className="border-b border-border last:border-0">
                        <th scope="row" className="py-2 pr-3 text-left font-medium text-text">{m.label}</th>
                        {ACTIONS.map((a) => (
                          <td key={a.key} className="px-2 py-1">
                            <span className="flex min-h-11 items-center justify-center">
                              <Checkbox aria-label={`${m.label}: ${a.label}`} checked={draft.has(perm(m.key, a.key))} disabled={readOnly} onCheckedChange={(v) => toggle(perm(m.key, a.key), v === true)} />
                            </span>
                          </td>
                        ))}
                        <td className="px-2 py-1">
                          <span className="flex min-h-11 items-center justify-center">
                            <Checkbox aria-label={`${m.label}: all actions`} checked={all ? true : some ? 'indeterminate' : false} disabled={readOnly} onCheckedChange={(v) => toggleRow(m.key, v === true)} />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
      <ConfirmDialog open={!!pendingRole} onOpenChange={(o) => !o && setPendingRole(null)} title="Discard unsaved changes?" description={`Your changes to ${active?.label ?? 'this role'} have not been saved.`} confirmLabel="Discard changes" destructive
        onConfirm={() => { if (pendingRole) set({ role: pendingRole }); setPendingRole(null); }} />
    </>
  );
}
