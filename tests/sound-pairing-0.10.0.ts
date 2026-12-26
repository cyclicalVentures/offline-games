// Copied from version 0.10.0. Only the imports differ. Phones update from each
// other over this link, so the new code is tested against one that never did.
import { AcousticLink, Radio } from './sound-radio-0.10.0';
import { fromBase32, toBase32, readCode, type PairCode } from '../src/transport/wifi/signaling';

// The existing modem supplies error detection and coding. Carry the same
// short-lived compressed descriptions as QR, with a stop-and-wait receipt.
// No names, game state, keys or credentials for resuming a seat travel here.
const header = 13,
  size = 192,
  limit = 8;
const offer = 1,
  answer = 2,
  receipt = 128;
const mode = 'qpsk-600';
export function fragments(code: string, id: string, kind: number) {
  const raw = fromBase32(code.slice(4));
  const count = Math.ceil(raw.length / size);
  if (!count || count > limit) throw Error('Too many Wi-Fi addresses for sound. Use QR.');
  return Array.from({ length: count }, (_, i) => {
    const data = raw.subarray(i * size, (i + 1) * size);
    const frame = new Uint8Array(header + data.length);
    frame.set([0x44, 0x31, kind, i, count, ...id.match(/../g)!.map((x) => parseInt(x, 16))]);
    frame.set(data, header);
    return frame;
  });
}
export function parseFragment(b: Uint8Array) {
  const kind = b[2],
    index = b[3],
    total = b[4];
  if (
    b[0] !== 0x44 ||
    b[1] !== 0x31 ||
    ![offer, answer, offer | receipt, answer | receipt].includes(kind) ||
    total > limit ||
    index >= total ||
    b.length < header ||
    b.length > header + size ||
    (kind & receipt
      ? b.length !== header
      : b.length === header || (index !== total - 1 && b.length !== header + size))
  )
    return;
  const id = Array.from(b.slice(5, header), (v) => v.toString(16).padStart(2, '0')).join('');
  return { kind, index, total, id };
}

export async function signalBySound(
  host: { id: string; code: string } | undefined,
  controller: AbortController,
  answerOffer: (offer: PairCode) => Promise<string>,
  status: (text: string) => void,
) {
  const { signal } = controller;
  const radio = new Radio();
  let link: AcousticLink | undefined;
  const interrupted = () => controller.abort(Error('Sound was interrupted.'));
  const deadline = setTimeout(() => controller.abort(Error('Sound timed out.')), 90000);
  const stop = () => {
    link?.close();
    void radio.stop();
  };
  signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', interrupted, { once: true });
  window.addEventListener('pagehide', interrupted, { once: true });
  radio.onInterrupted = interrupted;
  const wait = async (ms: number) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    signal.throwIfAborted();
  };
  try {
    // Called synchronously from the Sound button so mobile browsers can
    // unlock playback and ask for microphone permission in this gesture.
    await radio.start();
    signal.throwIfAborted();
    const modem = (link = new AcousticLink(radio));
    const incoming: Uint8Array[] = [];
    modem.onFrame = (b) => {
      if (incoming.length < 8 && parseFragment(b)) incoming.push(b);
    };
    modem.listen([0]);
    let id = host?.id;
    const send = async (code: string, kind: number) => {
      for (const data of fragments(code, id!, kind)) {
        let received = false;
        for (let n = 1; n <= 3 && !received; n++) {
          status(
            'Sending ' +
              (host ? 'offer' : 'reply') +
              ' ' +
              (data[3] + 1) +
              ' of ' +
              data[4] +
              (n > 1 ? ' · retry ' + (n - 1) : '') +
              '…',
          );
          await wait(520);
          await modem.send(data, 0, undefined, mode);
          const lastOffer = kind === offer && data[3] === data[4] - 1;
          const until =
            Date.now() +
            modem.airtimeMs(header, mode) +
            2400 +
            (lastOffer ? modem.airtimeMs(header + size, mode) + 1000 : 0);
          while (Date.now() < until && !received) {
            await wait(60);
            const b = incoming.shift();
            if (!b) continue;
            const m = parseFragment(b)!;
            // The first answer also proves receipt of our last offer part.
            if (lastOffer && m.kind === answer && m.id === id && m.index === 0) {
              incoming.unshift(b);
              return;
            }
            received =
              m.kind === (kind | receipt) && m.id === id && m.index === data[3] && m.total === data[4];
          }
        }
        if (!received) throw Error('No sound receipt. Keep the phones close with speakers on.');
      }
    };
    const receive = async (kind: number) => {
      const parts: number[] = [];
      let next = 0,
        count = 0;
      status(host ? 'Listening for the guest’s reply…' : 'Listening. Tap Use sound on the host now.');
      while (!count || next < count) {
        await wait(60);
        const b = incoming.shift();
        if (!b) continue;
        const m = parseFragment(b)!;
        if (m.kind !== kind || (id && m.id !== id) || (count && count !== m.total) || m.index > next)
          continue;
        count = m.total;
        id = m.id;
        if (m.index === next) {
          parts.push(...b.subarray(header));
          ++next;
        }
        status('Received ' + next + ' of ' + count + '…');
        const ack = b.slice(0, header);
        ack[2] |= receipt;
        await wait(520);
        await modem.send(ack, 0, undefined, mode);
      }
      return readCode('DL1-' + toBase32(Uint8Array.from(parts)), host ? 'answer' : 'offer', id);
    };
    if (host) {
      await send(host.code, offer);
      return await receive(answer);
    }
    const packet = await receive(offer);
    const code = await answerOffer(packet);
    signal.throwIfAborted();
    await send(code, answer);
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener('abort', stop);
    document.removeEventListener('visibilitychange', interrupted);
    window.removeEventListener('pagehide', interrupted);
    stop();
  }
}
