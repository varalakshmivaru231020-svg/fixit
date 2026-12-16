import * as React from 'react';
import { cn } from '@fixit/ui';
export function Container({ className, children, as: Tag = 'div' }: { className?: string; children: React.ReactNode; as?: 'div' | 'section' | 'main' }) {
  return <Tag className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>{children}</Tag>;
}
export function Page({ title, description, action, children, className }: { title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Container className={cn('py-6 md:py-10', className)}>
      {title && (
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h1 className="font-display text-2xl font-bold text-text md:text-3xl">{title}</h1>{description && <p className="mt-1 text-sm text-muted md:text-base">{description}</p>}</div>
          {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
        </div>
      )}
      {children}
    </Container>
  );
}
