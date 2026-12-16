import * as React from 'react';
import { useNavigate } from 'react-router';
import { Breadcrumbs, SectionHeading } from '@fixit/ui';

export interface Crumb { label: string; to?: string }
export function PageHeader({ title, description, actions, crumbs }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; crumbs?: Crumb[] }) {
  const nav = useNavigate();
  return (
    <div className="mb-6 flex flex-col gap-3">
      {crumbs && crumbs.length > 0 && (
        <Breadcrumbs items={[{ label: 'Home', onClick: () => nav('/') }, ...crumbs.map((c) => ({ label: c.label, onClick: c.to ? () => nav(c.to!) : undefined }))]} />
      )}
      <SectionHeading level="h1" title={title} description={description} action={actions} />
    </div>
  );
}
