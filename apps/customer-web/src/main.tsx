import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import { Providers } from './app/providers';
import { AppRouter } from './app/router';
import { ErrorBoundary } from './app/ErrorBoundary';

async function bootstrap() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === 'true') {
    await (await import('@fixit/api-client/mock')).startMockWorker();
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <Providers><AppRouter /></Providers>
      </ErrorBoundary>
    </React.StrictMode>,
  );
}
void bootstrap();
