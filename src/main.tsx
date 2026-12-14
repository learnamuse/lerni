import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// Self-hosted (bundled into assets/) instead of Google Fonts.
import '@fontsource-variable/vazirmatn';
import './index.css';
import {registerServiceWorker} from './registerSW';
import {ToastProvider} from './components/common/Toast';

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
);

