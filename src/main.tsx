import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { systemSettings } from './store';
import { initializeAppState } from './api';
import { invalidateSettingCache, loadSettingImage } from './imageLoader';
import { shouldFetchSettingsImage } from './settingsImagePolicy';

async function applyMeta() {
  if (systemSettings.systemTitle) {
    document.title = systemSettings.systemTitle;
    try { localStorage.setItem('systemTitle', systemSettings.systemTitle); } catch {}
  }
  const favicon = document.getElementById('favicon') as HTMLLinkElement;
  if (favicon) {
    if (shouldFetchSettingsImage(systemSettings.systemFavicon)) {
      const url = await loadSettingImage('systemFavicon');
      if (url) favicon.href = url;
    } else if (systemSettings.systemFavicon) {
      favicon.href = systemSettings.systemFavicon;
    }
  }
}

async function bootstrap() {
  await initializeAppState();
  applyMeta();

  if (systemSettings.theme === 'light') {
    document.body.classList.add('theme-light');
  }

  window.addEventListener('system-settings-changed', () => {
    invalidateSettingCache('systemFavicon');
    void applyMeta();
  });

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

bootstrap();
