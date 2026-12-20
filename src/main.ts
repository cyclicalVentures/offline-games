import './style.css';
import { mountShell } from './app/shell';

declare const __APP_VERSION__: string;
const version = __APP_VERSION__;

mountShell(document.getElementById('app')!, version);

// ---- service worker + update banner ----
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const banner = document.getElementById('update')!;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  const showUpdate = (sw: ServiceWorker) => {
    banner.hidden = false;
    banner.textContent = '⬆️ A new version is ready. Tap to update.';
    banner.onclick = () => sw.postMessage('skipWaiting');
  };
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(sw);
      });
    });
    // check for updates whenever the app comes to the foreground
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => undefined);
    });
  });
}
