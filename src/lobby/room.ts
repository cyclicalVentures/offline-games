import { loadPlayerId } from '../settings';
import { onRevocation, trusted, type PairOptions } from '../transport/wifi/identity';
import { pairWifi } from '../transport/wifi/pair';
import type { PeerSession } from '../transport/wifi/peer';
import { gameFrame, MatchPort, unpack, type GamePeer } from './session';
import { Updates } from './updates';

const tag = 'lobby:1:';
const phones = new Map<string, Connection>();
const changes = new EventTarget();
function changed() {
  document.documentElement.toggleAttribute('data-wifi-lobby', !!(phones.size || pairing));
  changes.dispatchEvent(new Event('change'));
}
export const updates = new Updates(changed);
let pairing = false,
  problem = '';
let lifetime: AbortController | undefined;

class Connection {
  readonly port: MatchPort;
  readonly identity;
  private channel?: RTCDataChannel;
  private online = false;
  constructor(readonly peer: PeerSession) {
    this.identity = peer.identity!;
    this.port = new MatchPort(peer, (m) => this.send(m));
    peer.changed = () => this.refresh();
    this.port.idle = changed;
  }
  get ready() {
    return (
      !this.peer.stopped &&
      this.peer.stage === 'linked' &&
      !this.peer.remoteAway &&
      !this.peer.hidden &&
      this.channel?.readyState === 'open'
    );
  }
  get status() {
    return this.peer.remoteAway
      ? 'Away'
      : !this.ready
        ? 'Reconnecting'
        : this.peer.standby?.ready
          ? 'Connected · backup ready'
          : 'Connected';
  }
  get buffered() {
    return this.channel?.bufferedAmount ?? 0;
  }
  send(value: object) {
    if (this.channel?.readyState !== 'open') return;
    try {
      this.channel.send(tag + JSON.stringify(value));
    } catch {
      /* Next probe will retry on the backup. */
    }
  }
  binary(data: Uint8Array<ArrayBuffer>) {
    if (!this.ready) throw Error('Wi-Fi interrupted.');
    this.channel!.send(data);
  }
  private receive(data: unknown) {
    if (data instanceof ArrayBuffer) {
      const msg = unpack(data);
      if (!msg) return;
      if (msg.kind === gameFrame) this.port.data(msg.to, msg.body);
      else updates.data(this, msg);
    } else if (typeof data === 'string' && data.startsWith(tag) && data.length <= 2048) {
      let m;
      try {
        m = JSON.parse(data.slice(tag.length));
      } catch {
        return;
      }
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'hello' || m.type === 'present') {
        this.port.reconcile(m.route);
        if (m.type === 'hello') {
          this.send({ type: 'present', route: this.port.route });
          updates.advertise(this);
        }
      } else if (m.type.startsWith('update-')) updates.control(this, m);
      else this.port.control(m);
    }
  }
  refresh() {
    const { peer } = this;
    const replaced = !!peer.channel && peer.channel !== this.channel;
    if (replaced) {
      const dc = (this.channel = peer.channel!);
      dc.binaryType = 'arraybuffer';
      dc.addEventListener('message', (e) => {
        if (peer.channel === dc && !peer.stopped) this.receive(e.data);
      });
    }
    this.port.refresh(replaced);
    if (peer.stopped) {
      phones.delete(this.identity.id);
      problem = (peer.problem || 'Phone disconnected.') + ' Rejoin here with fresh codes or sound.';
      updates.remove(this);
    } else if (this.online !== this.ready || replaced) {
      this.online = this.ready;
      if (this.online) {
        this.send({ type: 'hello', route: this.port.route });
        updates.connect(this);
      } else updates.remove(this);
    }
    changed();
  }
  leave() {
    this.peer.close(true);
    this.refresh();
  }
}

function start() {
  if (lifetime) return;
  lifetime = new AbortController();
  const { signal } = lifetime;
  onRevocation(signal, (id) => phones.get(id)?.leave());
  const visibility = (hidden: boolean) => {
    for (const c of phones.values()) {
      c.peer.visibility(hidden);
      c.refresh();
    }
  };
  document.addEventListener('visibilitychange', () => visibility(document.hidden), { signal });
  window.addEventListener('pageshow', () => visibility(document.hidden), { signal });
  window.addEventListener(
    'pagehide',
    (event) => {
      if (event.persisted) visibility(true);
      else for (const c of phones.values()) c.leave();
    },
    { signal },
  );
}
export async function pairLobby(host: boolean, name: string, signal: AbortSignal) {
  if (pairing || phones.size >= 3) return;
  await addPhone(host, name, signal).catch(() => {});
}
/** Shows the pairing screen for one more phone. It then stays in the lobby, whatever game is open. */
export async function addPhone(host: boolean, name: string, signal: AbortSignal) {
  if (pairing) throw Error('Pairing is already open.');
  if (phones.size >= 3) throw Error('Three phones are connected already.');
  start();
  pairing = true;
  problem = '';
  changed();
  try {
    const peer = await pairWifi(host, signal, {
      local: { game: 'launcher-v1', client: String(loadPlayerId()), name, match: '', revision: 0 },
      check(phone) {
        if (phones.has(phone.id)) throw Error('This phone is already in the lobby.');
      },
      sound: (phone) => trusted(phone.id),
    });
    if (signal.aborted || peer.stopped) {
      peer.close(true);
      throw Error('Pairing was interrupted. Try again.');
    }
    const c = new Connection(peer);
    phones.set(c.identity.id, c);
    peer.visibility(document.hidden);
    c.refresh();
  } catch (error) {
    problem = error instanceof Error ? error.message : 'Could not pair this phone.';
    throw error;
  } finally {
    pairing = false;
    changed();
  }
}

export function disconnect(id: string) {
  phones.get(id)?.leave();
}
export function watchLobby(
  signal: AbortSignal,
  render: (rows: Connection[], pending: boolean, note: string) => void,
) {
  const show = () => render([...phones.values()], pairing, problem);
  changes.addEventListener('change', show, { signal });
  show();
}

interface Meeting {
  host: boolean;
  options: PairOptions;
  signal: AbortSignal;
  got(peer: GamePeer): void;
  /** Linked phones that have not opened the same match, and the last thing that went wrong with one. */
  nearby(phones: { name: string; centre: boolean }[], problem: string): void;
}
/** Two phones that turned each other down try again after this long, then after longer. */
const AGAIN = 1500,
  LONGEST = 12000;
/**
 * Brings phones that are already in the lobby to the same match, without a
 * screen and without anybody tapping Pair. Goes on until the signal ends it.
 */
export function meetGame({ host, options, signal, got, nearby }: Meeting) {
  const asking = new Set<Connection>();
  /** How often in a row it did not work out with a phone, and when to try it again. */
  const rests = new WeakMap<Connection, { times: number; until: number }>();
  const failed = (c: Connection) => {
    const times = (rests.get(c)?.times ?? 0) + 1;
    rests.set(c, { times, until: Date.now() + Math.min(LONGEST, AGAIN * 2 ** (times - 1)) });
  };
  const ask = async (c: Connection) => {
    asking.add(c);
    let trouble = '';
    try {
      const peer = await c.port.open(host, options, signal, true);
      const since = Date.now();
      const { close } = peer;
      // Somebody who only looked in for a moment is not called back at once.
      peer.close = () => {
        if (peer.stopped) return;
        if (Date.now() - since < 4000) failed(c);
        else rests.delete(c);
        close.call(peer);
      };
      got(peer);
    } catch (error) {
      failed(c);
      if (!c.peer.stopped && error instanceof Error)
        trouble = error.message.replace(/^The other phone/, c.identity.name);
    }
    asking.delete(c);
    look(trouble);
  };
  const look = (trouble = '') => {
    if (signal.aborted) return;
    for (const c of phones.values()) {
      if (c.port.busy || asking.has(c) || c.peer.stopped) continue;
      const wait = (rests.get(c)?.until ?? 0) - Date.now();
      if (wait > 0) setTimeout(look, wait + 10);
      else void ask(c);
    }
    nearby(
      [...phones.values()]
        .filter((c) => !c.port.playing)
        .map((c) => ({ name: c.identity.name, centre: c.peer.role === 'join' })),
      trouble,
    );
  };
  changes.addEventListener('change', () => look(), { signal });
  look();
}

// Preserve the direct QR/sound workflow, including the independent manual updater.
// When several phones are present, never broadcast a match invitation or claim.
export async function pairGame(host: boolean, signal: AbortSignal, options?: PairOptions): Promise<GamePeer> {
  signal.throwIfAborted();
  const peers = [...phones.values()].filter((c) => !c.port.busy);
  if (!options || !peers.length) return pairWifi(host, signal, options);
  const d = document.createElement('dialog');
  d.className = 'll-pair';
  d.innerHTML =
    '<h2>Wi-Fi lobby</h2><p role="status">Choose a phone for this game.</p><div></div><button data-direct>Use QR instead</button><button data-cancel>Cancel</button>';
  document.body.append(d);
  d.showModal();
  const attempt = new AbortController();
  let direct = false;
  try {
    const connected = await new Promise<GamePeer | undefined>((resolve, reject) => {
      const cancel = () => {
        attempt.abort();
        reject(Error('Pairing cancelled.'));
      };
      signal.addEventListener('abort', cancel, { signal: attempt.signal });
      d.oncancel = cancel;
      d.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = cancel;
      d.querySelector<HTMLButtonElement>('[data-direct]')!.onclick = () => {
        direct = true;
        resolve(undefined);
      };
      const list = d.querySelector('div')!;
      const select = async (c: Connection) => {
        list.replaceChildren();
        d.querySelector('p')!.textContent =
          'Waiting for ' +
          c.identity.name +
          '… ' +
          (host
            ? 'Choose Join or Resume on their phone.'
            : 'Choose Pair a phone in the same game on their phone.');
        try {
          if (c.peer.stopped) throw Error('Lobby disconnected. Pair again.');
          const peer = await c.port.open(host, options, attempt.signal);
          if (signal.aborted || direct) peer.close();
          else resolve(peer);
        } catch (e) {
          reject(e);
        }
      };
      if (peers.length === 1) void select(peers[0]);
      else
        for (const c of peers) {
          const b = document.createElement('button');
          b.textContent = c.identity.name + ' · ' + c.identity.id.slice(0, 8) + ' · ' + c.status;
          b.onclick = () => void select(c);
          list.append(b);
        }
    });
    if (connected) return connected;
  } finally {
    attempt.abort();
    d.close();
    d.remove();
  }
  return pairWifi(host, signal, options);
}
