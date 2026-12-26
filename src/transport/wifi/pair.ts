import { Turns, answerBySound, callBySound, openMicrophone, sleep, type Ear, type Talk } from './acoustic';
import { markedId } from './acoustic-message';
import markup from './reader.html?raw';
import { PeerSession } from './peer';
import { drawQr, sizeQr, type PairCode } from './signaling';
import './pair.css';
import { authenticate, deviceKey, phones, trusted, type PairOptions } from './identity';
import { recordWifi } from './diagnostics';
import { soundRecovery, soundWasAllowed } from './recover';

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
  d.className = 'll-pair ll-pairing';
  d.setAttribute('aria-labelledby', 'll-pair-title');
  d.innerHTML = `<div class="dialog-heading"><h2 id="ll-pair-title">${host ? 'Pair a phone' : 'Join over Wi-Fi'}</h2><button data-cancel>Cancel</button></div>
    <div class="ll-pair-ways"><div data-mic hidden><p data-heard role="status" hidden></p>
    <div class="ll-pair-progress" role="progressbar" aria-label="Finding the other phone" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>
    <button data-sound></button>
    <small>For phones that have met before. The microphone is used now, and again when a link is lost. Nothing is recorded.</small></div>
    <p data-note role="status"></p><canvas hidden aria-label="Wi-Fi pairing code"></canvas>
    <div class="ll-pair-actions"><button data-read>Scan code</button><button data-paste>Paste code</button></div>
    <details hidden><summary>Show pairing code</summary><textarea readonly aria-label="Outgoing pairing code"></textarea><button data-copy>Copy code</button></details>
    <button data-retry hidden>Try again with camera access</button></div>`;
  document.body.append(d);
  d.showModal();
  // Otherwise the first button has the focus, and that one is Cancel.
  d.tabIndex = -1;
  d.focus();
  const el = <T extends HTMLElement>(q: string) => d.querySelector<T>(q)!;
  const note = el('[data-note]'),
    canvas = el<HTMLCanvasElement>('canvas'),
    details = el<HTMLDetailsElement>('details'),
    outgoing = el<HTMLTextAreaElement>('textarea');
  const heard = el('[data-heard]'),
    bar = el('.ll-pair-progress');
  // Only phones that met before can find each other by sound.
  const friends = options?.sound ? phones().filter((p) => trusted(p.id)) : [];
  const known = friends.map((p) => p.id);
  let acoustic = false,
    caller: string | undefined,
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
        heard.textContent = '';
        tell('', 1);
        sound?.abort();
        const current = peer;
        const from = caller;
        const allowed: PairOptions = {
          ...options,
          sound: (phone) => (!from || phone.id === from) && !!options.sound?.(phone),
        };
        void authenticate(current, host, allowed, signal, acoustic)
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
      const canRead = host ? stage === 'offer' : !peer;
      el('[data-read]').hidden = el('[data-paste]').hidden = !canRead;
      el('[data-mic]').hidden = !(sound || canRead) || !known.length;
      el('[data-sound]').textContent = sound ? 'Turn sound off' : 'Use sound';
      heard.hidden = bar.hidden = !sound;
      el('small').hidden = !!sound;
      const code = peer?.code ?? '';
      if (code && outgoing.value !== code) {
        outgoing.value = code;
        drawQr(canvas, code);
        sizeQr(canvas);
      }
      // Once a phone has answered by sound there is nothing left to scan.
      details.hidden = canvas.hidden = !code || acoustic;
      el('[data-retry]').hidden = !peer?.needCamera;
      if (sound && (acoustic || stage === 'failed')) {
        note.textContent = '';
        return;
      }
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
    function tell(text: string, progress: number) {
      if (text) heard.textContent = text;
      const percent = Math.round(progress * 100);
      bar.querySelector('i')!.style.width = percent + '%';
      bar.setAttribute('aria-valuenow', String(percent));
    }
    function start(camera = false, id?: string) {
      verifying = false;
      peer?.close();
      peer = new PeerSession(host ? 'host' : 'join', host ? null : incoming, draw, recordWifi);
      if (id) peer.id = id;
      return peer.start(camera);
    }
    async function read(mode: 'camera' | 'paste') {
      // The camera and the microphone get in each other's way on some phones.
      sound?.abort();
      const packet = await scan.openReader(host ? 'answer' : 'offer', mode, host ? peer?.id : undefined);
      if (!packet || finished) return;
      incoming = packet;
      if (host) await peer?.acceptAnswer(packet);
      else start();
    }
    // Back from another app: carry on without another tap.
    const back = () => {
      if (soundRecovery.state === 'ready') void listen(false);
    };
    async function listen(tapped: boolean) {
      if (sound || !known.length || finished || (host ? peer && peer.stage !== 'offer' : !!peer)) return;
      const attempt = (sound = new AbortController());
      let ear: Ear | undefined, limit: ReturnType<typeof setTimeout> | undefined;
      draw();
      tell('Starting the microphone…', 0.05);
      try {
        ear = await openMicrophone(attempt.signal, () => {
          attempt.abort(Error('Sound was interrupted.'));
          if (document.hidden) document.addEventListener('visibilitychange', back, { once: true });
        });
        if (tapped) soundWasAllowed();
        limit = setTimeout(() => attempt.abort(Error('No phone answered by sound.')), 180000);
        const me = (await deviceKey()).id;
        const talk: Talk = { turns: new Turns(ear.link, attempt.signal), me, known, older: friends.some((p) => !p.sound), newer: friends.some((p) => p.sound), show: tell };
        const prepared = () => {
          if (!peer?.code) throw Error(peer?.problem || 'Could not prepare the Wi-Fi link.');
          return { id: peer.id, code: peer.code, description: peer.pc.localDescription! };
        };
        if (!host)
          await answerBySound(talk, async (offer, from) => {
            incoming = offer;
            acoustic = true;
            caller = from;
            await start();
            return prepared();
          });
        for (;;) {
          // With the microphone open the browser gives plain addresses, which work on more networks.
          acoustic = false;
          await start(false, await markedId(me));
          await callBySound(talk, prepared(), (answer, from) => {
            acoustic = true;
            caller = from;
            void peer?.acceptAnswer(answer);
          });
          await sleep(10000, attempt.signal);
          tell('They hear each other but get no Wi-Fi link. Trying again…', 0.1);
        }
      } catch (error) {
        if (finished || verifying) return;
        const stopped = attempt.signal.aborted;
        const reason = stopped ? attempt.signal.reason : error;
        sound = undefined;
        recordWifi('Sound negotiation interrupted or unavailable');
        // A code that is on the screen stays good. Anything half done starts over.
        if (acoustic || (host && peer?.stage !== 'offer')) {
          acoustic = false;
          peer?.close();
          peer = undefined;
          incoming = null;
        }
        if (host && !peer) await start();
        else draw();
        if (finished || (stopped && !(reason instanceof Error && reason.name === 'Error'))) return;
        note.textContent =
          (reason instanceof Error && reason.name === 'Error' ? reason.message : 'Microphone unavailable.') +
          ' Use QR or try sound again.';
      } finally {
        clearTimeout(limit);
        await ear?.close();
      }
    }
    el('[data-sound]').onclick = () => {
      if (!sound) return void listen(true);
      soundRecovery.forbid();
      sound.abort();
    };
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
    if (known.length && soundRecovery.state === 'ready') void listen(false);
    else if (host) void start();
    else draw();
  });
}
