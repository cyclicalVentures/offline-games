import '../transport/wifi/pair.css';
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
  d.innerHTML = `<h2 id="ll-update-title">Share a game update</h2><p>Open this screen on both phones. Send from the phone with the newer build.</p>
    <fieldset><legend>Link</legend><button data-medium="wifi" aria-pressed="true">Local Wi-Fi</button><button data-medium="sound" aria-pressed="false">Sound</button></fieldset>
    <p data-help>Connect both phones to the same Wi-Fi or hotspot.</p>
    <div data-controls><button data-send>Send update</button><button data-receive>Receive update</button></div>
    <progress hidden aria-label="Update progress"></progress><p data-status role="status"></p>
    <button data-restart hidden>Open updated game</button><button data-close>Close</button>`;
  document.body.append(d);
  d.showModal();
  const el = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!;
  let medium: 'wifi' | 'sound' = 'wifi',
    active: AbortController | undefined;
  const close = () => {
    active?.abort();
    d.close();
    d.remove();
  };
  el('[data-close]').onclick = close;
  d.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  el('[data-restart]').onclick = () => location.reload();
  for (const btn of d.querySelectorAll<HTMLButtonElement>('[data-medium]'))
    btn.onclick = () => {
      medium = btn.dataset.medium as typeof medium;
      d.querySelectorAll('[data-medium]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      el('[data-help]').textContent =
        medium === 'wifi'
          ? 'Connect both phones to the same Wi-Fi or hotspot.'
          : 'Place the phones together. A large update over sound can take hours. You can pause and finish over Wi-Fi.';
    };
  const show = (s: TransferStatus) => {
    const bar = el<HTMLProgressElement>('progress');
    bar.hidden = s.total === undefined;
    if (s.total !== undefined) {
      bar.max = s.total;
      bar.value = s.done ?? 0;
    }
    el('[data-status]').textContent =
      s.text +
      (s.total
        ? ' · ' +
          ((s.done ?? 0) / 1024).toFixed(1) +
          ' / ' +
          (s.total / 1024).toFixed(1) +
          ' KiB (' +
          Math.floor((100 * (s.done ?? 0)) / s.total) +
          '%)'
        : '');
    el('[data-restart]').hidden = !s.version;
  };
  async function start(send: boolean) {
    if (active) return;
    const abort = (active = new AbortController());
    let cleanup: () => void | Promise<void> = () => {};
    d.querySelector('fieldset')!.disabled = true;
    el('[data-controls]').hidden = true;
    el('[data-close]').textContent = 'Pause and close';
    show({ text: medium === 'wifi' ? 'Pairing the two phones…' : 'Opening the microphone…' });
    const onHide = () => abort.abort();
    window.addEventListener('pagehide', onHide, { once: true });
    try {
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
        await wifi.pair();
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
      show({ text: error instanceof Error ? error.message : 'Transfer paused. Completed chunks are saved.' });
    } finally {
      window.removeEventListener('pagehide', onHide);
      await cleanup();
      active = undefined;
      d.querySelector('fieldset')!.disabled = false;
      el('[data-controls]').hidden = false;
      el('[data-close]').textContent = 'Close';
    }
  }
  el('[data-send]').onclick = () => void start(true);
  el('[data-receive]').onclick = () => void start(false);
}
