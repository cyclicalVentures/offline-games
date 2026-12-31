import { connectionCard, micNotice } from './connection-card';
import { DEFAULT_AUDIO } from '../../audio/audio-io';
import { loadRadioSettings, preferOfdm, saveRadioSettings, setPreferOfdm } from '../../settings';
import { Turns, answerBySound, callBySound, faintVolume, openMicrophone, sleep, type Ear, type Talk } from './acoustic';
import { markedId } from './acoustic-message';
import markup from './reader.html?raw';
import { PeerSession } from './peer';
import { drawQr, sizeQr, type PairCode } from './signaling';
import './pair.css';
import { authenticate, deviceKey, phones, trusted, type PairOptions } from './identity';
import { recordWifi } from './diagnostics';
import { soundRecovery, soundWasAllowed } from './recover';

const names = (all: string[]) => (all.length < 2 ? (all[0] ?? '') : all.slice(0, -1).join(', ') + ' and ' + all.at(-1));
/** What the player can do when the microphone does not open. */
function microphoneProblem(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError')
    return 'This phone does not let the app use the microphone. Allow it for this app or site in the phone’s settings, then tap again.';
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it, then tap again.';
  if (name === 'NotFoundError') return 'This phone offers no microphone.';
  return error instanceof Error && name === 'Error' && error.message ? error.message : 'The microphone did not open.';
}

// The reader owns its camera and keeps one dialog outside the game's rendering root.
async function reader() {
  if (!document.getElementById('reader')) document.body.insertAdjacentHTML('beforeend', markup);
  return import('./reader');
}
export async function pairWifi(
  host: boolean,
  signal: AbortSignal,
  options?: PairOptions,
  reconnect = false,
): Promise<PeerSession> {
  signal.throwIfAborted();
  if (!window.RTCPeerConnection) throw new Error('Local Wi-Fi pairing is unavailable in this browser.');
  const scan = await reader();
  signal.throwIfAborted();
  const d = document.createElement('dialog');
  d.className = 'll-pair ll-pairing';
  d.setAttribute('aria-labelledby', 'll-pair-title');
  d.innerHTML = connectionCard({
    title: reconnect ? 'Reconnect by code' : host ? 'Pair a phone' : 'Join over Wi-Fi',
    cancel: '<button data-cancel>Cancel</button>',
    body: `<div class="ll-pair-ways"><div data-mic hidden><p data-heard role="status" hidden></p>
    <div class="ll-pair-progress" role="progressbar" aria-label="Finding the other phone" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>
    <button data-sound></button><button data-louder hidden>Turn sound up</button>
    <label data-ofdm-choice><input data-ofdm type="checkbox"> Try clipped OFDM (experimental)</label>
    <small data-ofdm-note>May be audible. Uses PSK with older phones and on retries.</small>
    <div data-listening hidden></div><small data-why></small></div>
    <p data-note role="status"></p><canvas hidden aria-label="Wi-Fi pairing code"></canvas>
    <div class="ll-pair-actions"><button data-read>Scan code</button><button data-paste>Paste code</button></div>
    <details hidden><summary>Show pairing code</summary><textarea readonly aria-label="Outgoing pairing code"></textarea><button data-copy>Copy code</button></details>
    <button data-retry hidden>Try again with camera access</button></div>`,
  });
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
  /** The sound choice is there from the start, also on a phone that has met nobody yet. */
  const offered = !!options?.sound;
  const ofdm = el<HTMLInputElement>('[data-ofdm]');
  el('[data-ofdm-choice]').hidden = !offered;
  ofdm.checked = preferOfdm();
  el('[data-ofdm-note]').hidden = !offered || !ofdm.checked;
  ofdm.onchange = () => {
    setPreferOfdm(ofdm.checked);
    el('[data-ofdm-note]').hidden = !ofdm.checked;
  };
  let setUp = false,
    unheard = false,
    acoustic = false,
    listening = false,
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
      el('[data-mic]').hidden = !(sound || free());
      const button = el<HTMLButtonElement>('[data-sound]');
      button.hidden = !offered;
      button.textContent = sound ? 'Turn sound off' : known.length ? 'Use sound' : setUp ? 'Sound is set up' : 'Set up sound';
      button.disabled = setUp && !known.length;
      heard.hidden = bar.hidden = !sound;
      el('[data-listening]').hidden = !sound;
      if (sound) el('[data-listening]').innerHTML = micNotice(listening);
      const volume = loadRadioSettings().audio.volume;
      el('[data-louder]').hidden = !offered || !!sound || volume >= faintVolume;
      el('[data-why]').textContent = why(volume);
      el('[data-why]').hidden = !!sound && (!unheard || acoustic);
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
    /** Nothing is agreed with another phone yet, so this one may still choose the other way. */
    function free() {
      return !peer || (!acoustic && ['gathering', 'offer', 'answer', 'failed'].includes(peer.stage));
    }
    function why(volume: number) {
      if (reconnect) return 'Only a code from the same phone will reconnect this lobby.';
      if (!offered)
        return 'Here the phones need the code. By sound they pair on the Games page, in the Wi-Fi lobby.';
      if (sound)
        return 'Nothing heard yet. Tap Use sound on the other phone too. Phones that never met need the code once.';
      const met = known.length
        ? `For phones that have met before: ${names(friends.map((p) => p.name))}. The microphone is used now, and again when a link is lost. Nothing is recorded.`
        : setUp
          ? 'Pair with the code now. From then on these two phones find each other by sound.'
          : 'This phone has not met another one yet. Pair by code once. Nothing is recorded.';
      return volume < faintVolume
        ? `${volume ? `Sound is turned down to ${Math.round(volume * 100)}% in Audio check.` : 'Sound is turned off in Audio check.'} ${met}`
        : met;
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
      d.close();
      const packet = await scan.openReader(host ? 'answer' : 'offer', mode, host ? peer?.id : undefined);
      if (!finished) d.showModal();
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
      if (sound || !known.length || finished || !free()) return;
      const attempt = (sound = new AbortController());
      let ear: Ear | undefined, limit: ReturnType<typeof setTimeout> | undefined, quiet: typeof limit;
      unheard = false;
      if (!host && peer) {
        // The reply on the screen was for a code. This starts over.
        const old = peer;
        peer = undefined;
        incoming = null;
        old.close();
      }
      draw();
      tell('Starting the microphone…', 0.05);
      try {
        ear = await openMicrophone(attempt.signal, () => {
          attempt.abort(Error('Sound was interrupted.'));
          if (document.hidden) document.addEventListener('visibilitychange', back, { once: true });
        });
        listening = true;
        draw();
        if (tapped) soundWasAllowed();
        limit = setTimeout(() => attempt.abort(Error('No phone answered by sound.')), 180000);
        quiet = setTimeout(() => {
          unheard = !acoustic;
          draw();
        }, 20000);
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
        listening = false;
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
        note.textContent = microphoneProblem(reason) + ' You can also use the code.';
      } finally {
        clearTimeout(limit);
        clearTimeout(quiet);
        await ear?.close();
      }
    }
    /** Nobody to call yet. Asks for the microphone now, so that sound works right after the first meeting. */
    async function prepareSound() {
      const button = el<HTMLButtonElement>('[data-sound]');
      button.disabled = true;
      try {
        const life = new AbortController();
        await (await openMicrophone(life.signal, () => {})).close();
        soundWasAllowed();
        setUp = true;
        draw();
      } catch (error) {
        draw();
        if (!finished) note.textContent = microphoneProblem(error) + ' You can pair with the code without it.';
      }
    }
    el('[data-louder]').onclick = () => {
      // Only this one number. The channel and everything else stay as the player left them.
      const settings = loadRadioSettings();
      settings.audio.volume = DEFAULT_AUDIO.volume;
      saveRadioSettings(settings);
      draw();
    };
    el('[data-sound]').onclick = () => {
      if (!known.length) return void prepareSound();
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
