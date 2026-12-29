import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// Self-hosted (bundled into assets/) instead of Google Fonts.
import '@fontsource-variable/vazirmatn';
import './index.css';
import {registerServiceWorker} from './registerSW';
import {ToastProvider} from './components/common/Toast';
import {storage} from './utils/storage';
import {loadLocale} from './locales';
import {initVisualViewportInsets} from './utils/visualViewport';

registerServiceWorker();
initVisualViewportInsets();

// Non-English dictionaries are separate chunks: load the saved one before the first render so
// the UI never flashes English. loadLocale never rejects (falls back to English on failure).
void loadLocale(storage.getPreferences().language).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>,
  );
});

