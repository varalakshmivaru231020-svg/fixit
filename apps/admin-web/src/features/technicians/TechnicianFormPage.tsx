import { useNavigate } from 'react-router';
import { Card } from '@fixit/ui';
import { api } from '@/lib/api';
import { useAppMutation } from '@/lib/mutation';
import { PageHeader } from '@/components/PageHeader';
import { TechnicianForm } from './TechnicianForm';
import type { TechnicianValues } from './schemas';

export default function TechnicianFormPage() {
  const nav = useNavigate();
  const create = useAppMutation({
    fn: (v: TechnicianValues) => api.admin.technicians.create({ ...v, email: v.email || undefined }),
    success: (t) => `${t.name} added. They can now sign in with their phone number.`,
    invalidate: [['admin', 'technicians']],
    onSuccess: (t) => nav(`/technicians/${t.id}`),
  });
  return (
    <>
      <PageHeader title="Add technician" description="Create a partner profile. KYC documents are uploaded by the technician from their app." crumbs={[{ label: 'Technicians', to: '/technicians' }, { label: 'Add' }]} />
      <Card className="max-w-3xl">
        <TechnicianForm onSubmit={(v) => create.mutate(v)} submitting={create.isPending} submitLabel="Add technician" onCancel={() => nav('/technicians')} />
      </Card>
    </>
  );
}
