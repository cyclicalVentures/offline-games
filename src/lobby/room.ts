import { loadPlayerId, loadPlayerName } from '../settings';
import { onRevocation, trusted, type PairOptions } from '../transport/wifi/identity';
import { pairWifi } from '../transport/wifi/pair';
import type { PeerSession } from '../transport/wifi/peer';
import { recoverBySound, soundRecovery } from '../transport/wifi/recover';
import { linkState, linkStatus } from './state';
import { browserPage } from './page';
import { choosePlayer } from './choose';
import { Mender, type Known, type Mending } from './mend';
import { address, gameFrame, MatchPort, unpack, type GamePeer } from './session';
import { Updates } from './updates';
import { LobbyRestart, resumeLobby, type Member } from './restart';
import { allows, setLobby, titleOf, type Title } from './role';

const tag = 'lobby:1:';
const phones = new Map<string, Connection>();
const changes = new EventTarget();
const returning = new Map<string, Member & { problem?: string }>();
let restoring = false;
let selected: Title | undefined;
let activeMatch: string | undefined;
const launches = new EventTarget();

/** Selecting the card is just browsing. Only a started table calls its
 * lobby guests. No seat or game state is granted by this announcement. */
export function launchStratego(match: string, signal: AbortSignal) {
  if (selected !== 'stratego' || !address(match) || signal.aborted) return;
  activeMatch = match;
  for (const c of phones.values()) c.announce();
  signal.addEventListener('abort', () => {
    if (activeMatch === match) activeMatch = undefined;
  }, { once: true });
}
export function onStrategoLaunch(signal: AbortSignal, open: () => void) {
  launches.addEventListener('start', open, { signal });
}

function members() {
  const list = new Map<string, Member>();
  for (const { id, name, host } of returning.values()) list.set(id, { id, name, host });
  for (const c of phones.values()) {
    const { id, name } = c.identity;
    if (!farewell.has(id)) list.set(id, { id, name, host: c.peer.role === 'host' });
  }
  return [...list.values()];
}
function changed() {
  mender.look();
  const [member] = members();
  if (member) setLobby(member.host ? 'host' : 'guest', member.name, phones.get(member.id)?.game);
  else setLobby(restoring ? 'restoring' : undefined);
  document.documentElement.toggleAttribute('data-wifi-lobby', !!(member || pairing || restoring));
  restart.look();
  changes.dispatchEvent(new Event('change'));
}
export const updates = new Updates(changed);
const restart = new LobbyRestart(
  updates,
  members,
  () => pairing || restoring || [...phones.values()].some((c) => c.port.busy),
  (list) => {
    for (const member of list) {
      note(member.id, { ...member, at: Date.now() });
      phones.get(member.id)?.send({ type: 'restarting' });
    }
  },
  changed,
);
export const updateStatus = () => restart.status || updates.status;
export function selectGame(game: string | null) {
  selected = titleOf(game);
  for (const c of phones.values()) if (c.peer.role === 'host') c.send({ type: 'selected', game: selected });
}
export function requestRestart() {
  return restart.request();
}
let pairing = false,
  problem = '';
let lifetime: AbortController | undefined;

/** Phones that said they went to another app, and were not heard since. */
const asleep = new Set<string>();
/** Phones whose player ended the connection on purpose. Nobody calls them back. */
const farewell = new Set<string>();
export const canRejoin = (id: string) => !farewell.has(id) && trusted(id);
/** The last lobby: who was in it, and which side this phone had. */
const MEMORY = 'offline-games.lobby.last';
interface Memo extends Known {
  /** The other phone had joined this one. */
  host: boolean;
  at: number;
}
function memos(): Memo[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(MEMORY) ?? '[]');
    return Array.isArray(list)
      ? list.filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string')
      : [];
  } catch {
    return [];
  }
}
function note(id: string, memo?: Memo) {
  try {
    const others = memos().filter((m) => m.id !== id);
    // Whoever is with this phone now makes an older lobby on the other side out of date.
    const list = memo ? [memo, ...others.filter((m) => m.host === memo.host && memo.host)] : others;
    localStorage.setItem(MEMORY, JSON.stringify(list.slice(0, 3)));
  } catch {
    /* Then a reload needs a code. */
  }
}
const mender = new Mender(
  {
    links: () =>
      [...phones.values()].map((c) => ({
        id: c.identity.id,
        name: c.identity.name,
        host: c.peer.role === 'host',
        ready: c.ready,
        silent: c.silent,
      })),
    welcome: canRejoin,
    away: (id) => asleep.has(id),
    role: (id) => returning.get(id)?.host ?? memos().find((m) => m.id === id)?.host,
    idle: () => document.hidden || pairing || updates.manualTransfer,
    sound: () => soundRecovery.state,
    find: (request) => recoverBySound(request),
    options: () => introduction(ownName()),
    adopt: (peer) => settle(peer),
  },
  changed,
);
const ownName = () => loadPlayerName().trim() || 'Player';

class Connection {
  game?: Title;
  match?: string;
  readonly port: MatchPort;
  readonly identity;
  private channel?: RTCDataChannel;
  private restarting = false;
  private online = false;
  constructor(readonly peer: PeerSession) {
    this.identity = peer.identity!;
    this.port = new MatchPort(peer, (m) => this.send(m));
    peer.changed = () => this.refresh();
    this.port.idle = changed;
  }
  get ready() {
    return this.peer.ready && this.channel === this.peer.channel;
  }
  /**
   * Messages should get through and do not. While the other phone is in another
   * app that is normal, until the link below has given up.
   */
  get silent() {
    const { peer } = this;
    if (this.ready || peer.stopped || peer.hidden) return false;
    if (!peer.remoteAway) return true;
    if (this.channel?.readyState !== 'open') return true;
    const { pc } = peer;
    return !!pc && (['failed', 'closed'].includes(pc.connectionState) ||
      ['failed', 'closed'].includes(pc.iceConnectionState));
  }
  get status() {
    if (this.peer.remoteAway) return 'Away';
    const state = linkState(false, [{ up: this.ready }]);
    return linkStatus(state) + (this.ready && this.peer.standby?.ready ? ' · backup ready' : '');
  }
  get buffered() {
    return this.channel?.bufferedAmount ?? 0;
  }
  announce() {
    if (activeMatch && selected === 'stratego' && this.peer.role === 'host' && this.ready)
      this.send({ type: 'launch', game: selected, match: activeMatch });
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
        if (this.peer.role === 'join') {
          this.game = titleOf(m.game);
          if (this.game !== 'stratego') this.match = undefined;
          changed();
        }
        if (m.type === 'hello') {
          this.send({ type: 'present', route: this.port.route, game: selected });
          this.announce();
          updates.advertise(this);
        }
      } else if (m.type === 'selected' && this.peer.role === 'join') {
        this.game = titleOf(m.game);
        this.match = undefined;
        changed();
      } else if (m.type === 'launch' && this.peer.role === 'join' && this.ready &&
        this.game === 'stratego' && m.game === this.game && address(m.match) && this.match !== m.match) {
        this.match = m.match;
        changed();
        launches.dispatchEvent(new Event('start'));
      } else if (m.type === 'restarting') {
        this.restarting = true;
        asleep.delete(this.identity.id);
      } else if (m.type === 'leaving') farewell.add(this.identity.id);
      else if (m.type.startsWith('update-')) updates.control(this, m);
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
    const { id, name } = this.identity;
    if (peer.remoteAway && !this.restarting) asleep.add(id);
    this.port.refresh(replaced);
    if (peer.stopped) {
      updates.remove(this);
      // Another link to the same phone may have taken its place.
      if (phones.get(id) !== this) return;
      phones.delete(id);
      if (farewell.has(id) || !trusted(id)) {
        returning.delete(id);
        note(id);
      } else if (!this.left) {
        returning.set(id, {
          id, name, host: peer.role === 'host',
          problem: (peer.problem || 'Phone disconnected.') + ' Rejoin here with fresh codes or sound.',
        });
        mender.broke({ id, name });
      }
    } else if (this.online !== this.ready || replaced) {
      this.online = this.ready;
      if (this.online) {
        returning.delete(id);
        asleep.delete(id);
        note(id, { id, name, host: peer.role === 'host', at: Date.now() });
        this.send({ type: 'hello', route: this.port.route, game: selected });
        this.announce();
        updates.connect(this);
      } else updates.remove(this);
    }
    changed();
  }
  private left = false;
  /** This page goes away, or the player wants to end it. */
  leave(forGood = false) {
    this.left = true;
    if (forGood) {
      this.send({ type: 'leaving' });
      farewell.add(this.identity.id);
    } else {
      const { id, name } = this.identity;
      note(id, { id, name, host: this.peer.role === 'host', at: Date.now() });
    }
    this.peer.close(true);
    this.refresh();
  }
  /** A new link to the same phone takes over. */
  replace() {
    this.left = true;
    this.peer.close();
    this.refresh();
  }
}

const introduction = (name: string): PairOptions => ({
  local: { game: 'launcher-v1', client: String(loadPlayerId()), name, match: '', revision: 0 },
  check(phone) {
    if (phones.get(phone.id)?.ready) throw Error('This phone is already in the lobby.');
  },
  sound: (phone) => trusted(phone.id),
});
/** This phone proved who it is. It belongs to the lobby until one of the two leaves. */
function settle(peer: PeerSession) {
  start();
  const id = peer.identity!.id;
  farewell.delete(id);
  asleep.delete(id);
  const before = phones.get(id);
  if (!before && phones.size >= 3) return peer.close(true);
  const c = new Connection(peer);
  phones.set(id, c);
  problem = '';
  peer.visibility(browserPage.hidden);
  c.refresh();
  // The match on the old link ends only now, and finds the new one ready.
  before?.replace();
  return c;
}

function start() {
  if (lifetime) return;
  lifetime = new AbortController();
  const { signal } = lifetime;
  onRevocation(signal, (id) => {
    returning.delete(id);
    note(id);
    phones.get(id)?.leave(true);
    changed();
  });
  const visibility = (hidden: boolean) => {
    for (const c of phones.values()) {
      c.peer.visibility(hidden);
      c.refresh();
    }
    // Coming back is also a new reason to look for phones that are not there.
    if (hidden) mender.look();
    else mender.retry();
  };
  const stop = browserPage.watch(() => visibility(browserPage.hidden));
  signal.addEventListener('abort', stop);
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) for (const c of phones.values()) c.leave();
  }, { signal });
}
export async function pairLobby(host: boolean, name: string, signal: AbortSignal) {
  if (pairing || phones.size >= 3) return;
  await addPhone(host, name, signal).catch(() => {});
}
/** Shows the pairing screen for one more phone. It then stays in the lobby, whatever game is open. */
export async function addPhone(host: boolean, name: string, signal: AbortSignal, expected?: string[]) {
  await withPairing(async () => {
    problem = '';
    try {
      await connectPhone(host, name, signal, expected);
    } catch (error) {
      problem = error instanceof Error ? error.message : 'Could not pair this phone.';
      throw error;
    }
  });
}

async function withPairing<T>(open: () => Promise<T>) {
  if (pairing) throw Error('Pairing is already open.');
  pairing = true;
  changed();
  try {
    return await open();
  } finally {
    pairing = false;
    changed();
  }
}

// All games introduce the phone to the same persistent lobby. Game and seat
// claims travel only over its authenticated MatchPort, including on first use.
async function connectPhone(host: boolean, name: string, signal: AbortSignal, expected?: string[]) {
  signal.throwIfAborted();
  if (!allows(host) || (!host && [...phones.values()].some((c) => c.ready)))
    throw Error('Leave the Wi-Fi lobby in Games before switching roles.');
  if ([...phones.values()].filter((c) => c.ready).length >= 3)
    throw Error('Three phones are connected already.');
  start();
  // A guest returning while its host is away still belongs to that lobby.
  const centre = !host && members()[0]?.id;
  const options = introduction(name);
  const check = options.check;
  options.check = (phone) => {
    if ((centre && phone.id !== centre) || (expected && !expected.includes(phone.id)))
      throw Error('Use a code from the same phone to reconnect.');
    if (!phones.has(phone.id) && phones.size >= 3) throw Error('Three phones are connected already.');
    check(phone);
  };
  if (expected) options.sound = undefined;
  const peer = await pairWifi(host, signal, options, !!expected);
  if (signal.aborted || peer.stopped) {
    peer.close(true);
    throw Error('Pairing was interrupted. Try again.');
  }
  const connection = settle(peer);
  if (!connection) throw Error('Three phones are connected already.');
  return connection;
}

export function disconnect(id: string) {
  phones.get(id)?.leave(true);
  returning.delete(id);
  mender.forget(id);
  farewell.add(id);
  note(id);
  changed();
}
export const waiting = () => [...returning.values()].filter((m) => !phones.has(m.id));
/**
 * A match that needs these phones. Whenever one of them is not connected, this
 * phone looks for it by sound and shows both players what to do.
 */
export function keepTogether(host: boolean, who: () => readonly Known[], signal: AbortSignal) {
  start();
  mender.want({ host, phones: who }, signal);
}
/** Phones of the last lobby that are not connected now, if that was not long ago. */
export const lately = (): readonly Memo[] =>
  memos().filter(
    (m) => Date.now() - m.at < 12 * 3600e3 && !phones.has(m.id) && trusted(m.id) && !farewell.has(m.id),
  );
/** After a restart of this page the others are still looking for it. Joins in if the player ever allowed sound. */
let resumed = false;
export async function rejoin() {
  if (resumed) return;
  resumed = true;
  restoring = true;
  changed();
  const list = await resumeLobby(updates.scope, memos);
  restoring = false;
  if (list?.length) {
    start();
    for (const member of list) {
      if (phones.has(member.id) || farewell.has(member.id)) continue;
      returning.set(member.id, member);
      mender.broke(member);
    }
    mender.retry();
  } else if (soundRecovery.state !== 'off' && memos().some((m) => Date.now() - m.at < 5 * 60e3)) reunite();
  changed();
}
/** The player wants the last lobby back. */
export function reunite() {
  start();
  for (const phone of lately()) {
    if (!allows(phone.host)) continue;
    if (!returning.has(phone.id)) returning.set(phone.id, phone);
    mender.broke(phone);
  }
  mender.retry();
  changed();
}
export const mending = {
  get status(): Mending | null {
    return mender.status;
  },
  retry: () => mender.retry(),
  skip: () => {
    mender.skip();
    returning.clear();
    changed();
  },
  /** Call inside a tap, so that the browser may ask for the microphone. */
  allow: () => soundRecovery.allow().finally(() => mender.retry()),
};
export function watchMending(signal: AbortSignal, show: (status: Mending | null) => void) {
  const tell = () => show(mender.status);
  changes.addEventListener('change', tell, { signal });
  tell();
}
soundRecovery.subscribe(() => mender.look());
export function watchLobby(
  signal: AbortSignal,
  render: (rows: Connection[], pending: boolean, note: string) => void,
) {
  const show = () => {
    const lost = [...returning.values()].find((m) => m.problem);
    render([...phones.values()], pairing, problem || lost?.problem || '');
  };
  changes.addEventListener('change', show, { signal });
  show();
}

interface Meeting {
  /** Manual matches resume only the authenticated phones admitted earlier. */
  include?(id: string): boolean;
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
export function meetGame(meeting: Meeting) {
  const { host, signal, got, nearby, include } = meeting;
  let retry: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener('abort', () => clearTimeout(retry), { once: true });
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
      const peer = await c.port.open(host, meeting.options, signal, true);
      if (signal.aborted || peer.stopped || phones.get(c.identity.id) !== c || (include && !include(c.identity.id))) {
        asking.delete(c);
        peer.close();
        return;
      }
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
    clearTimeout(retry);
    if (signal.aborted || (include && pairing)) return;
    let soonest = Infinity;
    for (const c of phones.values()) {
      if (include && !include(c.identity.id)) continue;
      if (c.port.busy || asking.has(c) || !c.ready) continue;
      if (host !== (c.peer.role === 'host')) continue;
      const wait = (rests.get(c)?.until ?? 0) - Date.now();
      if (wait > 0) soonest = Math.min(soonest, wait);
      else void ask(c);
    }
    if (soonest < Infinity) retry = setTimeout(look, soonest + 10);
    nearby(
      [...phones.values()]
        .filter((c) => c.ready && !c.port.playing)
        .map((c) => ({ name: c.identity.name, centre: c.peer.role === 'join' })),
      trouble,
    );
  };
  changes.addEventListener('change', () => look(), { signal });
  look();
  return () => look();
}

// Manual update transfer has no game identity and must never take a game seat.
export function pairGame(host: boolean, signal: AbortSignal, options?: PairOptions): Promise<GamePeer> {
  return withPairing(async () => {
    signal.throwIfAborted();
    if (!options) return pairWifi(host, signal);
    if (!allows(host)) throw Error('Leave the Wi-Fi lobby in Games before switching roles.');
    const peers = [...phones.values()].filter(
      (c) => c.ready && !c.port.busy && (c.peer.role === 'host') === host,
    );
    const open = (c: Connection, attempt: AbortSignal) => {
      if (phones.get(c.identity.id) !== c || !c.ready) throw Error('Phone disconnected. Try again.');
      return c.port.open(host, options, attempt);
    };
    if (peers.length) {
      const peer = await choosePlayer(host, signal, peers, open, host && phones.size < 3);
      if (peer) return peer;
    }
    const added = await connectPhone(host, options.local.name, signal);
    return (await choosePlayer(host, signal, [added], open, false))!;
  });
}
