import * as React from 'react';
import { ErrorState } from '@fixit/ui';

interface State { error: Error | null }
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  override state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  override componentDidCatch(error: Error, info: React.ErrorInfo) { console.error('Unhandled UI error', error, info.componentStack); }
  override render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-dvh items-center justify-center p-6">
          <ErrorState title="The page crashed" description={import.meta.env.DEV ? this.state.error.message : 'Please reload. If this keeps happening, contact support.'} onRetry={() => { this.setState({ error: null }); window.location.reload(); }} />
        </div>
      );
    }
    return this.props.children;
  }
}

/** Route-level boundary (used as errorElement) so a broken screen does not take down the shell. */
export function RouteError() {
  return <ErrorState title="This screen failed to load" description="Try again or go back to the dashboard." onRetry={() => window.location.reload()} />;
}
