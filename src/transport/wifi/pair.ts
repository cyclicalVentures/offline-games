import markup from './reader.html?raw';
import { PeerSession } from './peer';
import { drawQr, sizeQr, type PairCode } from './signaling';
import './pair.css';

// The reader owns its camera and keeps one dialog outside the game's rendering root.
async function reader() {
  if (!document.getElementById('reader')) document.body.insertAdjacentHTML('beforeend', markup);
  return import('./reader');
}
export async function pairWifi(host: boolean, signal: AbortSignal): Promise<PeerSession> {
  signal.throwIfAborted();
  if (!window.RTCPeerConnection) throw new Error('Local Wi-Fi pairing is unavailable in this browser.');
  const scan = await reader();
  signal.throwIfAborted();
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.setAttribute('aria-labelledby', 'll-pair-title');
  d.innerHTML = `<h2 id="ll-pair-title">${host ? 'Pair a phone' : 'Join over Wi-Fi'}</h2><p data-note role="status"></p><canvas hidden aria-label="Wi-Fi pairing code"></canvas>
    <div class="ll-pair-actions"><button data-read>Scan code</button><button data-paste>Paste code</button></div>
    <details hidden><summary>Show pairing code</summary><textarea readonly aria-label="Outgoing pairing code"></textarea><button data-copy>Copy code</button></details>
    <button data-retry hidden>Try again with camera access</button><button data-cancel>Cancel</button>`;
  document.body.append(d);
  d.showModal();
  const el = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!;
  const note = el('[data-note]'),
    canvas = el<HTMLCanvasElement>('canvas'),
    details = el<HTMLDetailsElement>('details'),
    outgoing = el<HTMLTextAreaElement>('textarea');
  let peer: PeerSession | undefined,
    incoming: PairCode | null = null,
    finished = false;
  return new Promise((resolve, reject) => {
    function end(error?: Error) {
      if (finished) return;
      finished = true;
      scan.closeReader();
      signal.removeEventListener('abort', cancel);
      d.close();
      d.remove();
      if (error || !peer) {
        peer?.close();
        reject(error ?? new Error('Pairing cancelled.'));
      } else resolve(peer);
    }
    const cancel = () => end(new Error('Pairing cancelled.'));
    function draw() {
      if (finished) return;
      const stage = peer?.stage;
      if (stage === 'linked') {
        end();
        return;
      }
      const canRead = host ? stage === 'offer' : !peer;
      el('[data-read]').hidden = el('[data-paste]').hidden = !canRead;
      const code = peer?.code ?? '';
      if (code && outgoing.value !== code) {
        outgoing.value = code;
        drawQr(canvas, code);
        sizeQr(canvas);
      }
      details.hidden = canvas.hidden = !code;
      el('[data-retry]').hidden = !peer?.needCamera;
      note.textContent =
        stage === 'failed'
          ? peer!.problem
          : !peer
            ? 'Scan the host’s code. Both phones need the same local network.'
            : stage === 'offer'
              ? 'Show this code to the joining player, then scan their reply here.'
              : stage === 'answer'
                ? peer.waitingForHost
                  ? 'Still waiting. If the host has a new code, cancel and join again. Otherwise have them scan this reply.'
                  : 'Show this reply to the host. Keep it open until both phones connect.'
                : 'Opening the local connection…';
    }
    function start(camera = false) {
      peer?.close();
      peer = new PeerSession(host ? 'host' : 'join', incoming, draw, () => {});
      void peer.start(camera);
    }
    async function read(mode: 'camera' | 'paste') {
      const packet = await scan.openReader(host ? 'answer' : 'offer', mode, host ? peer?.id : undefined);
      if (!packet || finished) return;
      incoming = packet;
      if (host) await peer?.acceptAnswer(packet);
      else start();
    }
    el('[data-read]').onclick = () => void read('camera');
    el('[data-paste]').onclick = () => void read('paste');
    el('[data-retry]').onclick = () => start(true);
    el('[data-copy]').onclick = () =>
      void navigator.clipboard?.writeText(outgoing.value).catch(() => outgoing.select());
    el('[data-cancel]').onclick = cancel;
    d.oncancel = (e) => {
      e.preventDefault();
      cancel();
    };
    signal.addEventListener('abort', cancel, { once: true });
    if (host) start();
    else draw();
  });
}
