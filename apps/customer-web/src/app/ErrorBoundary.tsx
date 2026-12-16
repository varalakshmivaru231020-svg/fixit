import * as React from 'react';
import { ErrorState } from '@fixit/ui';

interface State { error: Error | null }
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  override state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  override componentDidCatch(error: Error) { if (import.meta.env.DEV) console.error(error); }
  override render() {
    if (this.state.error) {
      return (
        <main id="main" className="mx-auto max-w-lg px-4 py-16">
          <ErrorState title="This page hit a snag" description="Reload to try again. If it keeps happening, contact support from your account." onRetry={() => { this.setState({ error: null }); window.location.reload(); }} />
        </main>
      );
    }
    return this.props.children;
  }
}
