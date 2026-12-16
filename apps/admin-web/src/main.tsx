import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import { App } from './app/App';

async function bootstrap() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API === 'true') await (await import('@fixit/api-client/mock')).startMockWorker();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
void bootstrap();
