import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import DesignPreview from './design-preview/DesignPreview';
import { initializeAppInstall } from './services/app-install';
import { deferAppUpdateReload, initializeAppUpdates, setUpdateRegistration } from './services/app-updates';
import './styles.css';
import './styles/audit-workspace.css';
import './styles/farm-directory.css';
import './styles/audit-summary.css';
import './styles/navigation.css';
import './styles/app-install.css';
import './styles/registration.css';
import './styles/brand.css';
import './styles/experience.css';
import './styles/wave-header.css';
import './styles/context-help.css';
import './styles/bottom-navigation.css';
import './styles/audit-directory.css';
import './styles/audit-summary-theme.css';
import './styles/new-audit.css';
import './styles/audit-mode-picker.css';
import './styles/home-hero.css';
import './styles/registration-setup.css';
import './styles/audit-directory-theme.css';
import './styles/lookup.css';
import './styles/review.css';
import './styles/bluetooth-conference.css';
import './styles/nfc-conference.css';
import './styles/registration-workspace.css';
import './styles/audit-decision.css';
import './styles/animal-attention.css';
import './styles/touch-viewport.css';

initializeAppInstall();
initializeAppUpdates();
if (window.location.pathname === '/index.html' && new URLSearchParams(window.location.search).has('biptag-update')) {
  window.history.replaceState(null, '', '/');
}

const updateServiceWorker = registerSW({
  immediate: true,
  onNeedReload: deferAppUpdateReload,
  onNeedRefresh() {
    void updateServiceWorker(true);
  },
  onRegisteredSW(_swUrl, registration) {
    setUpdateRegistration(registration);
  },
  onRegisterError(error) {
    console.warn('Nao foi possivel registrar o atualizador do BIPTAG.', error);
  }
});

const Root = window.location.pathname.replace(/\/$/, '') === '/design-preview' ? DesignPreview : App;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
