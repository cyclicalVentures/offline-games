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
    for (const game of ['session-4', 'catan-web-v2', 'session-1']) {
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
  const opening = room.pairGame(false, life.signal, claim('session-4'));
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
