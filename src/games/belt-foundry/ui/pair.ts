import { pairWifi } from '../../../transport/wifi/pair';
import { loadPlayerId } from '../../../settings';
import { trusted, type PairOptions } from '../../../transport/wifi/identity';
import type { PeerSession } from '../../../transport/wifi/peer';

// Fenix's shared launcher adds pairGame with a deliberately narrower per-match
// channel. Closing this stream must never close the launcher's physical session.
type Stream = Pick<RTCDataChannel, 'readyState' | 'binaryType' | 'bufferedAmount'> & {
  send(bytes: Uint8Array<ArrayBuffer>): void;
  addEventListener(type: 'message', cb: (e: MessageEvent) => void): void;
  close(): void;
};
export type Phone = Pick<
  PeerSession,
  'identity' | 'stage' | 'stopped' | 'problem' | 'remoteAway' | 'changed' | 'visibility' | 'close'
> & { channel: Stream | null };
const lobby = import.meta.glob<{
  pairGame: (host: boolean, signal: AbortSignal, options: PairOptions) => Promise<Phone>;
}>('../../../lobby/room.ts');
export async function pair(
  host: boolean,
  name: string,
  match: string,
  expected: string,
  signal: AbortSignal,
) {
  const load = Object.values(lobby)[0];
  const connect = load ? (await load()).pairGame : pairWifi;
  const build = document.querySelector<HTMLMetaElement>('meta[name=last-light-build]')?.content ?? 'local';
  const game = 'belt-foundry-school/' + build;
  const peer = await connect(host, signal, {
    local: { game, name, match, revision: 0, client: String(loadPlayerId()) },
    check(remote) {
      if (remote.game !== game) throw Error('Open Belt Foundry on the same installed build.');
      if (expected && expected !== remote.id) throw Error('Choose the original phone for this save.');
      if (remote.match && remote.match !== match && (host || match))
        throw Error('Choose the same match on both phones.');
    },
    sound: (remote) => trusted(remote.id),
  });
  if (!peer.identity || signal.aborted) {
    peer.close();
    throw Error('Pairing interrupted.');
  }
  return peer;
}

// Flight school only. The partner can see six checkmarks but never receives
// drafts, orders or state. Use a separate game id from any real match.
export function schoolPartner(
  peer: Phone,
  signal: AbortSignal,
  update: (label: string, checks: number) => void,
) {
  let stream: Phone['channel'] = null;
  let mine = 0,
    checks = 0,
    connected = false;
  function send() {
    if (!connected || signal.aborted || stream?.readyState !== 'open' || stream.bufferedAmount > 1024) return;
    try {
      stream.send(Uint8Array.of(mine));
    } catch {
      /* Refresh on the next channel. */
    }
  }
  function refresh() {
    if (signal.aborted) return;
    const next = peer.channel;
    const active =
      !peer.stopped && !peer.remoteAway && peer.stage === 'linked' && next?.readyState === 'open';
    const changed = next !== stream || active !== connected;
    connected = active;
    if (next && next !== stream) {
      stream = next;
      next.binaryType = 'arraybuffer';
      next.addEventListener('message', (e) => {
        if (
          signal.aborted ||
          next !== peer.channel ||
          !(e.data instanceof ArrayBuffer) ||
          e.data.byteLength !== 1
        )
          return;
        const n = new Uint8Array(e.data)[0];
        if (n < 64 && n !== checks) {
          checks = n;
          update('Wi-Fi demo', checks);
        }
      });
    }
    update(
      connected ? 'Wi-Fi demo' : peer.stopped ? 'Offline' : peer.remoteAway ? 'Away' : 'Link lost',
      checks,
    );
    if (changed) send();
  }
  peer.changed = refresh;
  document.addEventListener('visibilitychange', () => peer.visibility(document.hidden), { signal });
  const timer = setInterval(send, 2000);
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer);
      peer.changed = () => {};
    },
    { once: true },
  );
  refresh();
  return (n: number) => {
    mine = n;
    send();
  };
}
