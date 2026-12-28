import { versionLabel } from '../pwa/version.js';
import { updates, updateStatus, watchLobby } from '../lobby/room';
import '../transport/wifi/pair.css';
import './panel.css';
import { keepScreenAwake } from '../transport/wifi/awake';
import { receiveBuild, sendBuild, type TransferStatus } from './transfer';
import type { Link } from '../net/link';
import { Radio } from '../net/radio';
import { AcousticLink } from '../net/acoustic-link';
import { gameCarriers } from '../net/acoustic-channels';

export function shareUpdate() {
  if (document.querySelector('[data-peer-update]')) return;
  const scope = new URL(
    document.querySelector<HTMLMetaElement>('meta[name="last-light-scope"]')!.content,
    document.baseURI,
  ).href;
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.dataset.peerUpdate = '';
  d.setAttribute('role', 'dialog');
  d.setAttribute('aria-labelledby', 'll-update-title');
  d.innerHTML = `<div class="dialog-heading"><h2 id="ll-update-title">Offline Games updates</h2><button data-close>Close</button></div>
    <p class="peer-version">This phone · <strong data-build></strong></p>
    <div class="update-options"><section><div data-online><strong>Internet</strong>
    <button type="button" data-play-offline hidden>Play offline</button></div>
    <p class="peer-scope" data-automatic role="status"></p></section>
    <section><strong>Share manually</strong>
    <fieldset aria-label="Transfer method">
      <button data-medium="wifi" aria-pressed="true">Local Wi-Fi</button>
      <button data-medium="sound" aria-pressed="false">Sound</button>
    </fieldset>
    <p data-help></p>
    <div data-controls><button data-send>Send update</button><button data-receive>Receive update</button></div>
    <progress data-transfer hidden aria-label="Update progress"></progress><p data-status role="status" aria-atomic="true"></p>
    <button data-restart hidden>Open updated library</button>
    </section></div>`;
  const el = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!;
  el('[data-build]').textContent = versionLabel(
    document.querySelector<HTMLMetaElement>('meta[name="last-light-build"]')!.content,
  );
  const life = new AbortController();
  const slot = document.createComment('update status');
  const updater = document.querySelector<HTMLElement>('app-update') ?? document.createElement('app-update');
  updater.replaceWith(slot);
  el('[data-play-offline]').before(updater);
  document.body.append(d);
  d.showModal();
  let medium: 'wifi' | 'sound' = 'wifi',
    active: AbortController | undefined;
  watchLobby(life.signal, (rows) => {
    el('[data-automatic]').textContent = rows.length
      ? updateStatus() || 'Lobby phones share verified updates automatically. Stay here or return to Games.'
      : 'In the Wi-Fi lobby, updates transfer automatically. Your saves stay on this phone.';
  });
  const close = () => {
    life.abort();
    active?.abort();
    slot.replaceWith(updater);
    d.close();
    d.remove();
  };
  window.addEventListener('popstate', close, { signal: life.signal });
  updater.addEventListener(
    'click',
    () => {
      if (updater.getAttribute('data-phase') === 'ready' && !active) close();
    },
    { signal: life.signal, capture: true },
  );
  el('[data-close]').onclick = close;
  d.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  el('[data-restart]').onclick = () => {
    close();
    if (document.querySelector('.game-library')) {
      if (document.dispatchEvent(new Event('offline-games-restart', { cancelable: true }))) location.reload();
    } else document.querySelector<HTMLAnchorElement>('.fl-library-link,.lib-back')?.click();
  };
  const help = () => {
    el('[data-help]').textContent =
      medium === 'wifi'
        ? 'Join the same Wi-Fi or hotspot. Scan the sender’s code, then show your reply code.'
        : 'Keep the phones close. Sound can take hours. You can pause and finish over Wi-Fi.';
  };
  help();
  for (const btn of d.querySelectorAll<HTMLButtonElement>('[data-medium]'))
    btn.onclick = () => {
      medium = btn.dataset.medium as typeof medium;
      d.querySelectorAll('[data-medium]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      help();
    };
  const show = (s: TransferStatus) => {
    const bar = el<HTMLProgressElement>('[data-transfer]');
    bar.hidden = s.total === undefined;
    if (s.total !== undefined) {
      bar.max = s.total;
      bar.value = s.done ?? 0;
    }
    const percent = s.total ? Math.floor((100 * (s.done ?? 0)) / s.total) : 0;
    const info = s.payload === undefined ? '' : ' · ' + (s.payload / 1024).toFixed(1) + ' KiB transferred';
    el('[data-status]').textContent = s.text + (s.total && !s.version ? ' · ' + percent + '%' : '') + info;
    el('[data-restart]').hidden = !s.version;
  };
  async function start(send: boolean) {
    if (active) return;
    if (!updates.pauseForManual(true)) {
      show({ text: 'Finishing the current transfer. Try again when it completes.' });
      return;
    }
    el('[data-online]').hidden = true;
    el('[data-automatic]').hidden = true;
    const abort = (active = new AbortController());
    let cleanup: () => void | Promise<void> = () => {};
    d.querySelector('fieldset')!.disabled = true;
    el('[data-controls]').hidden = true;
    el('[data-close]').textContent = 'Pause and close';
    show({ text: medium === 'wifi' ? 'Pairing the two phones…' : 'Opening the microphone…' });
    const onHide = () => abort.abort(new Error('Transfer paused. Reconnect to continue where you left off.'));
    window.addEventListener('pagehide', onHide, { once: true });
    try {
      keepScreenAwake(abort.signal);
      let link: Link;
      if (medium === 'wifi') {
        const { WifiLink } = await import('../transport/wifi/link');
        let paired = false;
        const wifi = new WifiLink(send, () => {
          if (wifi.connected) paired = true;
          else if (paired && !abort.signal.aborted)
            abort.abort(new Error('Wi-Fi disconnected. Pair again or choose Sound to resume the transfer.'));
        });
        cleanup = () => {
          paired = false;
          wifi.close();
        };
        abort.signal.addEventListener('abort', () => wifi.close(), { once: true });
        abort.signal.throwIfAborted();
        d.close();
        try {
          await wifi.pair();
        } finally {
          if (!life.signal.aborted) d.showModal();
        }
        link = wifi;
      } else {
        const radio = new Radio();
        if (!radio.settings.audio.volume) throw new Error('Raise the transmit volume in Audio check.');
        cleanup = () => radio.stop();
        abort.signal.addEventListener('abort', () => void radio.stop(), { once: true });
        radio.onInterrupted = () =>
          abort.abort(new Error('Sound paused. Reopen the link to continue from your last chunk.'));
        await radio.start();
        abort.signal.throwIfAborted();
        const sound = new AcousticLink(radio, gameCarriers(radio.settings.modem.carrierHz));
        link = sound;
        cleanup = async () => {
          radio.onInterrupted = null;
          sound.close();
          await radio.stop();
        };
      }
      abort.signal.throwIfAborted();
      if (send) await sendBuild(scope, link, abort.signal, show);
      else await receiveBuild(scope, link, abort.signal, show);
    } catch (error) {
      const reason = abort.signal.reason ?? error;
      show({
        text: reason instanceof Error ? reason.message : 'Transfer paused. Completed chunks are saved.',
      });
    } finally {
      window.removeEventListener('pagehide', onHide);
      await cleanup();
      abort.abort();
      active = undefined;
      const ready = !el('[data-restart]').hidden;
      updates.pauseForManual(false);
      el('[data-online]').hidden = ready;
      el('[data-automatic]').hidden = ready;
      d.querySelector('fieldset')!.disabled = ready;
      el('[data-controls]').hidden = ready;
      el('[data-close]').textContent = 'Close';
    }
  }
  el('[data-send]').onclick = () => void start(true);
  el('[data-receive]').onclick = () => void start(false);
}
