import { signalBySound } from './acoustic';
import markup from './reader.html?raw';
import { PeerSession } from './peer';
import { drawQr, sizeQr, type PairCode } from './signaling';
import './pair.css';
import { authenticate, type PairOptions } from './identity';
import { recordWifi } from './diagnostics';

// The reader owns its camera and keeps one dialog outside the game's rendering root.
async function reader() {
  if (!document.getElementById('reader')) document.body.insertAdjacentHTML('beforeend', markup);
  return import('./reader');
}
export async function pairWifi(
  host: boolean,
  signal: AbortSignal,
  options?: PairOptions,
): Promise<PeerSession> {
  signal.throwIfAborted();
  if (!window.RTCPeerConnection) throw new Error('Local Wi-Fi pairing is unavailable in this browser.');
  const scan = await reader();
  signal.throwIfAborted();
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.setAttribute('aria-labelledby', 'll-pair-title');
  d.innerHTML = `<h2 id="ll-pair-title">${host ? 'Pair a phone' : 'Join over Wi-Fi'}</h2><p data-note role="status"></p><canvas hidden aria-label="Wi-Fi pairing code"></canvas>
    <div class="ll-pair-actions"><button data-read>Scan code</button><button data-paste>Paste code</button></div>
    <div data-mic hidden><button data-sound>Use sound · microphone</button>
    <small>Experimental. Tap on the guest first, then the host. Keep speakers on and phones close. Shares local connection details by sound.</small></div>
    <details hidden><summary>Show pairing code</summary><textarea readonly aria-label="Outgoing pairing code"></textarea><button data-copy>Copy code</button></details>
    <button data-retry hidden>Try again with camera access</button><button data-cancel>Cancel</button>`;
  document.body.append(d);
  d.showModal();
  const el = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!;
  const note = el('[data-note]'),
    canvas = el<HTMLCanvasElement>('canvas'),
    details = el<HTMLDetailsElement>('details'),
    outgoing = el<HTMLTextAreaElement>('textarea');
  let acoustic = false,
    sound: AbortController | undefined,
    verifying = false,
    peer: PeerSession | undefined,
    incoming: PairCode | null = null,
    finished = false;
  return new Promise((resolve, reject) => {
    function end(error?: Error) {
      if (finished) return;
      finished = true;
      sound?.abort();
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
      if (stage === 'linked' && peer) {
        if (!options) {
          end();
          return;
        }
        if (verifying) return;
        verifying = true;
        note.textContent = 'Checking the other phone…';
        const current = peer;
        void authenticate(current, host, options, signal, acoustic)
          .then((identity) => {
            if (finished) return;
            current.identity = identity;
            end();
          })
          .catch((error) => {
            recordWifi('Phone verification failed');
            end(error);
          });
        return;
      }
      if (sound) return;
      const canRead = host ? stage === 'offer' : !peer;
      el('[data-read]').hidden = el('[data-paste]').hidden = !canRead;
      el('[data-mic]').hidden = !canRead || !options?.sound;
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
      verifying = false;
      peer?.close();
      peer = new PeerSession(host ? 'host' : 'join', host ? null : incoming, draw, recordWifi);
      return peer.start(camera);
    }
    async function read(mode: 'camera' | 'paste') {
      const packet = await scan.openReader(host ? 'answer' : 'offer', mode, host ? peer?.id : undefined);
      if (!packet || finished) return;
      incoming = packet;
      if (host) await peer?.acceptAnswer(packet);
      else start();
    }
    async function listen() {
      if (sound || !options?.sound || finished || (host ? peer?.stage !== 'offer' : !!peer)) return;
      const attempt = (sound = new AbortController());
      acoustic = true;
      el('[data-read]').hidden =
        el('[data-paste]').hidden =
        el('[data-mic]').hidden =
        details.hidden =
        canvas.hidden =
          true;
      note.textContent = 'Starting microphone…';
      try {
        const packet = await signalBySound(
          host ? { id: peer!.id, code: peer!.code } : undefined,
          attempt,
          async (offer) => {
            incoming = offer;
            await start();
            if (!peer?.code) throw Error(peer?.problem || 'Could not prepare a Wi-Fi reply.');
            return peer.code;
          },
          (text) => {
            if (!verifying) note.textContent = text;
          },
        );
        if (finished || verifying) return;
        sound = undefined;
        if (packet) await peer?.acceptAnswer(packet);
        else draw();
      } catch (error) {
        if (finished || verifying) return;
        sound = undefined;
        acoustic = false;
        recordWifi('Sound negotiation interrupted or unavailable');
        peer?.close();
        peer = undefined;
        incoming = null;
        if (host) await start();
        else draw();
        const reason =
          error instanceof Error && error.name === 'Error' ? error.message : 'Microphone unavailable.';
        if (!finished) note.textContent = reason + ' Use QR or try sound again.';
      }
    }
    el('[data-sound]').onclick = () => void listen();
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
