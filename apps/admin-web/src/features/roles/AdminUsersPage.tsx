import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MoreHorizontal, UserCog, UserPlus, UserX, UserCheck } from 'lucide-react';
import type { AdminRole, AdminUser } from '@fixit/api-client';
import { Badge, Button, ConfirmDialog, DataTable, IconButton, InlineAlert, Menu, Modal, StatusBadge, formatRelative, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { useAppMutation } from '@/lib/mutation';
import { useListParams, DEFAULT_PAGE_SIZE, fieldErrors, titleCase } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { FilterBar, FilterSearch, TablePagination } from '@/components/Filters';
import { TextField, SelectField } from '@/components/Fields';
import { PersonCell } from '@/components/Entity';
import { ADMIN_ROLES, inviteUserSchema, type InviteUserValues } from './schemas';

const KEY = ['admin', 'users'] as const;
const ROLES_KEY = ['admin', 'roles'] as const;

function useRoleOptions() {
  const q = useQuery({ queryKey: [...ROLES_KEY, 'list'], queryFn: () => api.admin.roles.list(), staleTime: 300_000 });
  const label = React.useCallback((r: AdminRole) => q.data?.find((d) => d.role === r)?.label ?? titleCase(r), [q.data]);
  const options = (q.data?.map((d) => d.role) ?? [...ADMIN_ROLES]).map((r) => ({ value: r, label: label(r) }));
  return { label, options };
}

export default function AdminUsersPage() {
  const { can, user: me } = useAuth();
  const { params, set, page } = useListParams(['q'] as const);
  const q = useQuery({ queryKey: [...KEY, 'list', { q: params.q, page }], queryFn: () => api.admin.roles.users({ q: params.q || undefined, page, pageSize: DEFAULT_PAGE_SIZE }), placeholderData: (p) => p });
  const roles = useRoleOptions();
  const [inviting, setInviting] = React.useState(false);
  const [changing, setChanging] = React.useState<AdminUser | null>(null);
  const [toggling, setToggling] = React.useState<AdminUser | null>(null);
  const status = useAppMutation({ fn: (u: AdminUser) => api.admin.roles.updateUser(u.id, { status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), success: (u) => `${u.name} ${u.status === 'ACTIVE' ? 'reactivated' : 'deactivated'}`, invalidate: [KEY, ROLES_KEY], onSuccess: () => setToggling(null) });
  const edit = can('roles:edit');
  const columns: Column<AdminUser>[] = [
    { key: 'name', header: 'User', cell: (u) => <PersonCell name={u.id === me?.id ? `${u.name} (you)` : u.name} sub={u.email} avatarUrl={u.avatarUrl} /> },
    { key: 'role', header: 'Role', cell: (u) => <Badge size="sm" tone={u.role === 'SUPER_ADMIN' ? 'purple' : 'info'}>{roles.label(u.role)}</Badge> },
    { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.status} size="sm" /> },
    { key: 'mfa', header: 'Two-step login', hideBelow: 'md', cell: (u) => <Badge size="sm" tone={u.mfaEnabled ? 'success' : 'warning'}>{u.mfaEnabled ? 'Enabled' : 'Not set up'}</Badge> },
    { key: 'lastLoginAt', header: 'Last login', hideBelow: 'lg', cell: (u) => u.lastLoginAt ? <span className="whitespace-nowrap">{formatRelative(u.lastLoginAt)}</span> : <span className="text-muted">Never</span> },
    ...(edit ? [{
      key: 'actions', header: '', align: 'right' as const, cell: (u: AdminUser) => {
        const self = u.id === me?.id;
        return (
          <Menu trigger={<IconButton label={`Actions for ${u.name}`} size="sm"><MoreHorizontal className="h-4 w-4" /></IconButton>} items={[
            { label: self ? 'Change role (not for yourself)' : 'Change role', icon: <UserCog />, disabled: self, onSelect: () => setChanging(u) },
            u.status === 'ACTIVE'
              ? { label: self ? 'Deactivate (not for yourself)' : 'Deactivate', icon: <UserX />, destructive: true, disabled: self, onSelect: () => setToggling(u) }
              : { label: 'Reactivate', icon: <UserCheck />, onSelect: () => setToggling(u) },
          ]} />
        );
      },
    }] : []),
  ];
  return (
    <>
      <PageHeader title="Admin users" description="People who can sign in to this panel and the role each one holds." crumbs={[{ label: 'Roles & users', to: '/roles' }, { label: 'Admin users' }]}
        actions={can('roles:create') && <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setInviting(true)}>Invite user</Button>} />
      <FilterBar hasFilters={!!params.q} onClear={() => set({ q: undefined })}><FilterSearch value={params.q} onChange={(v) => set({ q: v })} placeholder="Search name or email" /></FilterBar>
      <DataTable columns={columns} rows={q.data?.items} rowKey={(u) => u.id} loading={q.isPending} error={q.isError} onRetry={() => void q.refetch()} caption="Admin users"
        empty={{ title: params.q ? 'No users match' : 'No admin users yet', description: params.q ? 'Try a different name or email.' : 'Invite a teammate to share the workload.', action: !params.q && can('roles:create') ? <Button onClick={() => setInviting(true)}>Invite user</Button> : undefined }} />
      <TablePagination page={page} total={q.data?.total} onPageChange={(p) => set({ page: p })} />
      {inviting && <InviteModal options={roles.options} onClose={() => setInviting(false)} />}
      {changing && <ChangeRoleModal user={changing} options={roles.options} onClose={() => setChanging(null)} />}
      <ConfirmDialog open={!!toggling} onOpenChange={(o) => !o && setToggling(null)} loading={status.isPending} destructive={toggling?.status === 'ACTIVE'}
        title={toggling?.status === 'ACTIVE' ? `Deactivate ${toggling.name}?` : `Reactivate ${toggling?.name ?? 'user'}?`}
        description={toggling?.status === 'ACTIVE' ? 'They will be signed out and unable to log in until reactivated. Their past actions stay in the audit log.' : 'They will be able to sign in again with their existing role.'}
        confirmLabel={toggling?.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'} onConfirm={() => { if (toggling) status.mutate(toggling); }} />
    </>
  );
}

function InviteModal({ options, onClose }: { options: { value: string; label: string }[]; onClose: () => void }) {
  const form = useForm<InviteUserValues>({ resolver: zodResolver(inviteUserSchema), defaultValues: { name: '', email: '' }, mode: 'onBlur' });
  const e = form.formState.errors;
  const invite = useAppMutation({
    fn: (v: InviteUserValues) => api.admin.roles.inviteUser(v), success: (u) => `Invitation sent to ${u.email}`, invalidate: [KEY, ROLES_KEY], onSuccess: onClose,
    onError: (err) => { for (const [k, msg] of Object.entries(fieldErrors(err))) if (k === 'name' || k === 'email' || k === 'role') form.setError(k, { message: msg }); },
  });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Invite user" description="They receive an email with a link to set their password." locked={invite.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="invite-user-form" type="submit" loading={invite.isPending}>Send invite</Button></>}>
      <form id="invite-user-form" noValidate onSubmit={form.handleSubmit((v) => invite.mutate(v))} className="flex flex-col gap-4">
        <TextField label="Full name" required autoComplete="name" error={e.name?.message} {...form.register('name')} />
        <TextField label="Work email" required type="email" autoComplete="email" error={e.email?.message} {...form.register('email')} />
        <SelectField label="Role" required placeholder="Choose a role" options={options} hint="Permissions come from the role matrix." error={e.role?.message} {...form.register('role')} />
      </form>
    </Modal>
  );
}

function ChangeRoleModal({ user, options, onClose }: { user: AdminUser; options: { value: string; label: string }[]; onClose: () => void }) {
  const [role, setRole] = React.useState<AdminRole>(user.role);
  const save = useAppMutation({ fn: (r: AdminRole) => api.admin.roles.updateUser(user.id, { role: r }), success: (u) => `${u.name} is now ${options.find((o) => o.value === u.role)?.label ?? titleCase(u.role)}`, invalidate: [KEY, ROLES_KEY], onSuccess: onClose });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Change role for ${user.name}`} description={user.email} size="sm" locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={role === user.role} loading={save.isPending} onClick={() => save.mutate(role)}>Change role</Button></>}>
      <div className="flex flex-col gap-4">
        <SelectField label="Role" name="change-role" options={options} value={role} onChange={(ev) => setRole(ev.target.value as AdminRole)} />
        {role !== user.role && <InlineAlert tone="warning">Their permissions switch to the new role immediately.</InlineAlert>}
      </div>
    </Modal>
  );
}
