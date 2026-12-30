import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PeerSession } from '../src/transport/wifi/peer';
import type { PairOptions } from '../src/transport/wifi/identity';
import { MatchPort, type GamePeer, unpack } from '../src/lobby/session';

vi.mock('../src/transport/wifi/pair', () => ({ pairWifi: vi.fn() }));
vi.mock('../src/transport/wifi/recover', () => ({ soundRecovery: { state: 'off', subscribe() {} } }));

class Dialog {
  dataset = {};
  buttons = new Map<string, { onclick?: () => void; replaceChildren(): void }>();
  innerHTML = '';
  open = false;
  setAttribute() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  remove() {}
  querySelector(key: string) {
    if (!this.buttons.has(key)) this.buttons.set(key, { replaceChildren() {} });
    return this.buttons.get(key)!;
  }
}

const signal = new AbortController().signal;
const claim = (game: string, client = '1'): PairOptions => ({
  local: { game, client, match: '', revision: 0, name: 'Player ' + client }, check() {},
});
let dialog: Dialog;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, setInterval }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    hidden: false, documentElement: { toggleAttribute() {} }, body: { append() {} },
    createElement: () => dialog = new Dialog(),
  }));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => k.startsWith('offline-games.phone.') ? '{}' : k === 'player.id' ? '1' : null,
    setItem() {},
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Only the physical handshake is stubbed. The two MatchPorts exchange real
// invitations, validated claims, addressed binary data and close messages.
async function setup(host: boolean) {
  const room = await import('../src/lobby/room');
  const { pairWifi } = await import('../src/transport/wifi/pair');
  vi.spyOn(room.updates, 'connect').mockImplementation(() => {});
  const phone = (id = 'a'.repeat(64)) => {
    const deliver = (data: unknown) => Promise.resolve().then(() =>
      channel.dispatchEvent(new MessageEvent('message', { data })));
    const channel = Object.assign(new EventTarget(), {
      readyState: 'open', bufferedAmount: 0,
      send(data: string | Uint8Array) {
        if (typeof data === 'string') void Promise.resolve().then(() => other.control(JSON.parse(data.slice(8))));
        else {
          const msg = unpack(data.slice().buffer)!;
          void Promise.resolve().then(() => other.data(msg.to, msg.body));
        }
      },
    });
    const root = {
      identity: { ...claim('launcher-v1', '2').local, id }, role: host ? 'host' : 'join',
      stage: 'linked', ready: true, channel, visibility() {}, close(this: { stopped: boolean }) { this.stopped = true; }, stopped: false,
    } as unknown as PeerSession;
    const remote = {
      ...root, identity: { ...claim('launcher-v1').local, id: 'b'.repeat(64) },
      channel: { readyState: 'open', send: (data: Uint8Array) => deliver(data.slice().buffer) },
    } as unknown as PeerSession;
    const other = new MatchPort(remote, (m) => void deliver('lobby:1:' + JSON.stringify(m)));
    vi.mocked(pairWifi).mockResolvedValueOnce(root);
    const join = (game: string, client = '2') => other.open(!host, claim(game, client), signal);
    return { root, join };
  };
  return { room, pairWifi: vi.mocked(pairWifi), phone };
}

for (const host of [true, false]) {
  it('uses one authenticated phone across games as ' + (host ? 'host' : 'guest'), async () => {
    const { room, phone, pairWifi } = await setup(host);
    const { root, join } = phone();
    for (const game of ['session-52', 'catan-web-v2', 'session-1']) {
      const [local, other] = await Promise.all([room.pairGame(host, signal, claim(game)), join(game)]);
      expect(local.identity).toMatchObject({ game, client: '2', id: root.identity!.id });
      expect(dialog.open).toBe(false);
      const got = vi.fn();
      other.channel!.addEventListener('message', got);
      local.channel!.send(Uint8Array.of(1, 2));
      local.close();
      await vi.advanceTimersByTimeAsync(1);
      expect(got).toHaveBeenCalledOnce();
      expect(other.stopped).toBe(true);
      expect(root.stopped).toBe(false);
    }
    expect(pairWifi).toHaveBeenCalledOnce();
    const options = pairWifi.mock.calls[0][2]!;
    expect(options.local.game).toBe('launcher-v1');
    expect(options.sound?.(root.identity!)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
}

it('declines a mismatched game seat without discarding the lobby or re-pairing', async () => {
  const { room, phone, pairWifi } = await setup(true);
  const { root, join } = phone();
  await room.addPhone(true, 'Ana', signal);
  const options = { ...claim('catan-web-v2'), check() { throw Error('Wrong save'); } };
  const results = await Promise.allSettled([room.pairGame(true, signal, options), join(options.local.game)]);
  expect(results.map(r => r.status)).toEqual(['rejected', 'rejected']);
  expect(root.stopped).toBe(false);
  expect(pairWifi).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('cancels the invitation when leaving a game, keeping the lobby for the next title', async () => {
  const { room, phone, pairWifi } = await setup(false);
  const { root } = phone();
  await room.addPhone(false, 'Bo', signal);
  const life = new AbortController();
  const opening = room.pairGame(false, life.signal, claim('session-52'));
  expect(dialog.open).toBe(true);
  life.abort();
  await expect(opening).rejects.toThrow('cancelled');
  expect(dialog.open || root.stopped).toBe(false);
  expect(pairWifi).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps manual update transfer independent of authenticated game seats', async () => {
  const { room, phone, pairWifi } = await setup(true);
  phone();
  await room.addPhone(true, 'Ana', signal);
  const { root } = phone('c'.repeat(64));
  const update: GamePeer = await room.pairGame(true, signal);
  expect(update).toBe(root);
  expect(pairWifi.mock.calls[1][2]).toBeUndefined();
});

for (const host of [true, false]) {
  it('recovers the same seat once and ignores retired routes as ' + (host ? 'host' : 'guest'), async () => {
    const { room, phone, pairWifi } = await setup(host);
    const { WifiLink } = await import('../src/transport/wifi/link');
    const link = new WifiLink(host, () => {}, claim('session-1').local);
    const recovered = link.onRecovered = vi.fn();
    const first = phone();
    await Promise.all([link.pair(), first.join('session-1')]);
    const change = (ready: boolean, stopped = false) => {
      Object.assign(first.root, { ready, stopped, stage: ready ? 'linked' : 'reconnecting' });
      first.root.changed();
    };
    for (let i = 0; i < 3; i++) {
      change(false);
      expect(link.state).toBe('reconnecting');
      change(true);
      change(true);
      expect(link.state).toBe('connected');
      expect(recovered).toHaveBeenCalledTimes(i + 1);
    }
    change(false, true);
    expect(link.state).toBe('reconnecting');
    const second = phone();
    await room.addPhone(host, 'Player', signal, [first.root.identity!.id]);
    expect(link.connected).toBe(0);
    await second.join('session-1');
    await vi.advanceTimersByTimeAsync(10);
    expect(link.state).toBe('connected');
    expect(link.connected).toBe(1);
    expect(recovered).toHaveBeenCalledTimes(4);
    first.root.changed();
    expect(link.problem).toBe('');
    expect(link.state).toBe('connected');
    link.close();
    expect(second.root.stopped).toBe(false);
    expect(pairWifi).toHaveBeenCalledTimes(2);
  });
}

// Load two independent launcher instances. Deliver the same strings and bytes
// an ordered channel would deliver, with no RTC-specific features available.
async function twoPhones() {
  const channel = () => Object.assign(new EventTarget(), {
    readyState: 'open', bufferedAmount: 0, send: (_data: string | Uint8Array) => {},
  });
  const channels = [channel(), channel()];
  const load = async (i: number) => {
    vi.resetModules();
    const room = await import('../src/lobby/room');
    const { pairWifi } = await import('../src/transport/wifi/pair');
    vi.spyOn(room.updates, 'connect').mockImplementation(() => {});
    channels[i].send = (data) => {
      const bytes = typeof data === 'string' ? data : data.slice().buffer;
      setTimeout(() => channels[1 - i].dispatchEvent(new MessageEvent('message', { data: bytes })), 1);
    };
    const peer = {
      identity: { ...claim('launcher-v1', String(2 - i)).local, id: (i ? 'a' : 'b').repeat(64) },
      role: i ? 'join' : 'host', ready: true, channel: channels[i], visibility() {}, close() {},
    } as unknown as PeerSession;
    vi.mocked(pairWifi).mockResolvedValueOnce(peer);
    await room.addPhone(!i, 'Player ' + (1 + i), signal);
    return {
      room, peer, pairWifi,
      open: (await import('../src/net/wifi-room')).openWifiRoom,
      TableLink: (await import('../src/library/table-link')).TableLink,
      belt: await import('../src/games/belt-foundry/net/phone'),
    };
  };
  return [await load(0), await load(1)];
}

for (const game of ['four', 'last-light']) {
  it(game + ' opens both game rooms and admits the guest without another QR', async () => {
    const [a, b] = await twoPhones();
    const { FourGame, GAME_ID_FOUR } = await import('../src/games/four/rules');
    const { FleetGame } = await import('../src/games/naval/fleet/game');
    const { FleetAdapter, FLEET_GAME_ID } = await import('../src/games/naval/fleet/orders');
    const create = () => game === 'four' ? new FourGame() : new FleetAdapter(new FleetGame());
    const options = { gameId: game === 'four' ? GAME_ID_FOUR : FLEET_GAME_ID, maxPlayers: 2 };
    const host = await a.open('host', 'Ana', create(), options, () => {});
    const original = localStorage.getItem;
    vi.spyOn(localStorage, 'getItem').mockImplementation(k => k === 'player.id' ? '2' : original(k));
    const opening = Promise.all([host.pair!(), b.open('crew', 'Bo', create(), options, () => {})]);
    await vi.advanceTimersByTimeAsync(3000);
    const [, guest] = await opening;
    expect(host.players.map(p => p.name)).toEqual(['Ana', 'Bo']);
    expect(guest.seat).toBe(1);
    if (game === 'four') {
      host.start(new Uint8Array());
      await vi.advanceTimersByTimeAsync(1000);
      expect(guest.started).toBe(true);
    }
    await host.close();
    await guest.close();
    expect(a.pairWifi).toHaveBeenCalledTimes(2);
  });
}

it('Catan checks the seat, then Belt discovers the same lobby and exchanges messages without RTC', async () => {
  const [a, b] = await twoPhones();
  const { newTable } = await import('../src/library/saves');
  const t = newTable('host', 'Ana', 'a');
  t.channel = 'catan-web-bc-ABC123';
  const guest = newTable('guest', 'Bo', 'b');
  guest.version = 'test';
  const hostLink = new a.TableLink(t);
  const guestLink = new b.TableLink(guest);
  const opened = guestLink.onChannel = vi.fn();
  const joining = Promise.all([hostLink.pair(), guestLink.pair()]);
  await vi.advanceTimersByTimeAsync(100);
  await joining;
  expect(opened).toHaveBeenCalledOnce();
  expect(guest.id).toBe(t.id);
  expect(guest.channel).toBe(t.channel);
  expect(guestLink.state).toBe('syncing');
  guestLink.close();
  hostLink.close();
  await vi.advanceTimersByTimeAsync(10);
  const lines: import('../src/games/belt-foundry/net/device').Line[] = [];
  const stops = [a, b].map(({ belt }, i) => belt.meetPhones({
    host: !i, name: i ? 'Bo' : 'Ana', match: 'save', check() {}, nearby() {},
    got: line => { lines[i] = line; },
  }));
  await vi.advanceTimersByTimeAsync(50);
  expect(lines.map(l => [l.up, l.fast])).toEqual([[true, false], [true, false]]);
  const got = lines[1].receive = vi.fn();
  lines[0].send(Uint8Array.of(5, 7));
  await vi.advanceTimersByTimeAsync(10);
  expect(got).toHaveBeenCalledWith(Uint8Array.of(5, 7), false);
  stops.forEach(stop => stop());
  const closed = lines.map(line => line.close());
  await vi.advanceTimersByTimeAsync(200);
  await Promise.all(closed);
  expect(a.pairWifi).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps an away guest on the same host when the ordered transport has no RTC object', async () => {
  const { room, phone, pairWifi } = await setup(false);
  const { root } = phone();
  await room.addPhone(false, 'Bo', signal);
  let status = '';
  room.watchLobby(signal, rows => { status = rows[0]?.status; });
  Object.assign(root, { ready: false, remoteAway: true });
  root.changed();
  expect(status).toBe('Away');
  expect(room.mending.status).toBeNull();
  pairWifi.mockImplementationOnce(async (_, _signal, options) => {
    options!.check({ ...claim('launcher-v1').local, id: 'd'.repeat(64) });
    throw Error('Wrong host was accepted');
  });
  await expect(room.addPhone(false, 'Bo', signal)).rejects.toThrow('same phone');
  Object.assign(root, { ready: true, remoteAway: false });
  root.changed();
  expect(status).toBe('Connected');
});
