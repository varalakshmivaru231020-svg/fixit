import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DataTable, ErrorState, Modal, formatRelative, useToast, type Column } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { errorMessage } from '@/lib/utils';
import { TextField } from '@/components/Fields';
import { secretSchema, type SecretValues } from './schemas';

const STATUS_KEY = ['admin', 'settings', 'integrations', 'status'] as const;
interface IntegrationKey { key: string; label: string; configured: boolean; lastTestedAt?: string }

/** Write-only integration secrets: the API only ever reports whether a key is configured. */
export function SecretsCard({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const q = useQuery({ queryKey: STATUS_KEY, queryFn: () => api.admin.settings.integrationStatus() });
  const [setting, setSetting] = React.useState<IntegrationKey | null>(null);
  const test = useAppMutation({
    fn: (key: string) => api.admin.settings.testIntegration(key), silent: true, invalidate: [STATUS_KEY],
    onSuccess: (r) => { if (r.ok) toast.success('Connection works', r.message); else toast.error('Test failed', r.message); },
    onError: (err) => toast.error('Test failed', errorMessage(err)),
  });
  const columns: Column<IntegrationKey>[] = [
    { key: 'label', header: 'Secret', cell: (k) => <><span className="font-medium">{k.label}</span><span className="block font-mono text-xs text-muted">{k.key}</span></> },
    { key: 'configured', header: 'Status', cell: (k) => <Badge size="sm" tone={k.configured ? 'success' : 'warning'}>{k.configured ? 'Configured' : 'Not set'}</Badge> },
    { key: 'lastTestedAt', header: 'Last tested', hideBelow: 'md', cell: (k) => k.lastTestedAt ? formatRelative(k.lastTestedAt) : <span className="text-muted">Never</span> },
    ...(canEdit ? [{ key: 'actions', header: '', align: 'right' as const, cell: (k: IntegrationKey) => (
      <span className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => setSetting(k)}>{k.configured ? 'Replace' : 'Set'}</Button>
        <Button size="sm" variant="ghost" disabled={!k.configured} loading={test.isPending && test.variables === k.key} onClick={() => test.mutate(k.key)}>Test</Button>
      </span>
    ) }] : []),
  ];
  return (
    <Card>
      <CardHeader title="API keys and secrets" description="Write-only. A saved value is never shown again, only whether it is configured." />
      {q.isError ? <ErrorState compact description={errorMessage(q.error)} onRetry={() => void q.refetch()} /> : (
        <DataTable columns={columns} rows={q.data} rowKey={(k) => k.key} loading={q.isPending} caption="Integration secrets" dense empty={{ title: 'No integration keys defined', description: 'The backend has not declared any secrets for this deployment.' }} />
      )}
      {setting && <SecretModal item={setting} onClose={() => setSetting(null)} />}
    </Card>
  );
}

function SecretModal({ item, onClose }: { item: IntegrationKey; onClose: () => void }) {
  const form = useForm<SecretValues>({ resolver: zodResolver(secretSchema), defaultValues: { value: '' } });
  const save = useAppMutation({ fn: (v: SecretValues) => api.admin.settings.setSecret(item.key, v.value), success: `${item.label} saved`, invalidate: [STATUS_KEY], onSuccess: onClose });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`${item.configured ? 'Replace' : 'Set'} ${item.label}`} description="The value is stored securely and cannot be read back." size="sm" locked={save.isPending}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button form="secret-form" type="submit" loading={save.isPending}>Save secret</Button></>}>
      <form id="secret-form" noValidate onSubmit={form.handleSubmit((v) => save.mutate(v))}>
        <TextField label="Secret value" required type="password" autoComplete="off" spellCheck={false} leftAddon={<KeyRound className="h-4 w-4" aria-hidden />} error={form.formState.errors.value?.message} {...form.register('value')} />
      </form>
    </Modal>
  );
}
