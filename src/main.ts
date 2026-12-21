import { station } from './station';
import { mountStation } from './station-view/station';

mountStation(document.getElementById('app')!);
window.addEventListener('pagehide', () => { void station.stop(); });

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const update = document.querySelector<HTMLButtonElement>('#update')!;
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) location.reload();
  });
  const offerUpdate = (worker: ServiceWorker) => {
    update.hidden = false;
    update.onclick = () => {
      updating = true;
      worker.postMessage('skipWaiting');
    };
  };
  navigator.serviceWorker.register('./sw.js').then(reg => {
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reg.update().catch(() => {});
    });
  }).catch(error => console.warn('Offline installation unavailable', error));
}
