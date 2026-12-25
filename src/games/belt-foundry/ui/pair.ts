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
  const game = 'belt-foundry/' + build;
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
