import * as React from 'react';
import { Logo } from '@fixit/ui';

export function AuthShell({ title, description, children, footer }: { title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      <aside className="hidden flex-1 flex-col justify-between bg-[var(--color-surface-inverse)] p-10 text-on-inverse lg:flex">
        <Logo variant="light" size="lg" />
        <div className="max-w-md">
          <h2 className="font-display text-3xl font-bold text-white">Run every booking, technician and payout from one place.</h2>
          <p className="mt-3 text-white/70">Admin panel for the FixiT home-services platform.</p>
        </div>
        <p className="text-xs text-white/50">© {new Date().getFullYear()} FixiT</p>
      </aside>
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden"><Logo size="md" /></div>
          <div className="rounded-[var(--radius-xl)] border border-border bg-surface p-6 shadow-sm sm:p-8">
            <h1 className="font-display text-2xl font-bold">{title}</h1>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-4 text-center text-sm text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
