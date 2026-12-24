import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { FleetController } from '../src/games/naval/fleet/controller';
import { CAPTAINS, FLEET_RULES, HULLS, type Length } from '../src/games/naval/fleet/model';
import { FleetAdapter, encodeConfig, encodeOrder, FLEET_GAME_ID } from '../src/games/naval/fleet/orders';
import { HostSession, ClientSession } from '../src/net/session';
import { encodePacket, SRC_NONE, T } from '../src/net/packet';
import { ConnectionQuality } from '../src/net/connection-quality';
import { SimAir } from '../src/net/sim';
import { gameCarriers } from '../src/net/acoustic-channels';
import type { SaveStore } from '../src/play/room';
import { LocalRoom } from '../src/play/local-room';

beforeEach(() => {
  vi.useFakeTimers();
  let seed = 73;
  vi.spyOn(Math, 'random').mockImplementation(
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it.each([
  [2, 'short'],
  [3, 'standard'],
  [4, 'long'],
] as const)(
  '16. keeps %i independent phones in sync through a lossy %s match and a checkpoint replay',
  async (n, length: Length) => {
    const air = new SimAir({
      numChannels: gameCarriers(18500).length,
      lossRate: 0.08,
      overheadMs: 140,
      msPerByte: 7,
      rand: Math.random,
      hears: (a, b) => a.name === 'host' || b.name === 'host',
    });
    const games = Array.from({ length: n }, () => new FleetGame());
    const host = new HostSession(air.createLink('host'), new FleetAdapter(games[0]), {
      name: CAPTAINS[0],
      gameId: FLEET_GAME_ID,
      maxPlayers: 4,
    });
    host.openLobby();
    const clients: ClientSession[] = [];
    try {
      for (let i = 1; i < n; i++) {
        const cl = new ClientSession(air.createLink(CAPTAINS[i]), new FleetAdapter(games[i]), {
          name: CAPTAINS[i],
          gameId: FLEET_GAME_ID,
        });
        clients.push(cl);
        const joined = cl.join(100 + i);
        await vi.advanceTimersByTimeAsync(100000);
        expect(await joined).toBe(true);
      }
      const config = { seed: 547, length, hulls: HULLS.slice(0, n) };
      host.startGame(encodeConfig(config, n));
      await vi.advanceTimersByTimeAsync(180000);
      const ref = new FleetGame();
      ref.start(
        CAPTAINS.slice(0, n).map((name, slot) => ({ name, slot })),
        config,
      );
      while (!ref.done) {
        expect(ref.turn, 'First mates stalled in transport test').toBeLessThan(100);
        const orders = ref.ships.map((sh) => ref.suggest(sh.slot));
        // Exercise the hash-mismatch path as well as ordinary lost packets. A reveal
        // replay from the host must remove this invented ruby from the guest.
        if (ref.state.round === 5) games[1].ships[1].rubies += 1;
        expect(host.submit(encodeOrder(games[0], 0, orders[0]))).toBe(0);
        const pending = clients.map((cl, i) => cl.submit(encodeOrder(games[i + 1], i + 1, orders[i + 1])));
        await vi.advanceTimersByTimeAsync(440000);
        expect(await Promise.all(pending)).toEqual(clients.map(() => ({ ok: true })));
        expect(ref.reveal(orders)).toBe(true);
        for (const g of games) expect(g.hash()).toBe(ref.hash());
        expect(clients.every((c) => !c.status.includes('Out of sync'))).toBe(true);
      }
      const sendsBeforePanel = air.sent;
      expect(host.connections.map(p => p.name)).toEqual(CAPTAINS.slice(1, n));
      for (const p of host.connections) {
        expect(p.signal).toBeDefined();
        expect(p.attempts).toBeGreaterThan(0);
        expect(p.attempts).toBeLessThanOrEqual(8);
      }
      for (const client of clients) {
        expect(client.connections).toHaveLength(1);
        expect(client.connections[0]).toMatchObject({ name: CAPTAINS[0], slot: 0 });
        expect(client.connections[0].confirmed).toBeGreaterThan(0);
      }
      expect(air.sent).toBe(sendsBeforePanel);
      expect(air.lost).toBeGreaterThan(0);
      const fresh = new FleetGame();
      const restored = new HostSession(air.createLink('reload'), new FleetAdapter(fresh), {
        name: CAPTAINS[0],
        gameId: FLEET_GAME_ID,
        maxPlayers: 4,
        playerId: host.checkpoint().hostId,
      });
      restored.restore(host.checkpoint());
      expect(fresh.checkpoint()).toEqual(ref.checkpoint());
      restored.close();
    } finally {
      host.close();
      clients.forEach((c) => c.close());
    }
  },
  40000,
);
it('16. restores a sealed fleet order, its rubies and upgrade levels', async () => {
  const values = new Map<string, string>();
  const store: SaveStore = {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => {
      values.delete(k);
    },
  };
  const open = async () => {
    throw new Error('Unexpected microphone');
  };
  const c = new FleetController(open, store);
  c.local({ length: 'short', seed: 47 }, ['East', 'West'], 2);
  for (let i = 0; i < 6; i++)
    for (let slot = 0; slot < 2; slot++) {
      c.ready();
      await c.submit(c.game.suggest(slot));
    }
  c.ready();
  await c.submit(c.game.suggest(0));
  const expected = c.game.checkpoint();
  await c.close();
  const r = new FleetController(open, store);
  expect(r.state.locked).toEqual([0]);
  expect(r.game.checkpoint()).toEqual(expected);
  const bad = JSON.parse(values.get('last-light.fleet.local.' + FLEET_RULES)!);
  bad.gameState.ships[0].rubies += 1;
  const copy = new FleetGame();
  expect(
    LocalRoom.restore(new FleetAdapter(copy), { ...store, getItem: () => JSON.stringify(bad) }, 'bad'),
  ).toBeNull();
  await r.close();
});

it('attributes signal readings to the joined phone and ignores another table on the same carrier', () => {
  const link = new SimAir().createLink('host');
  const host = new HostSession(link, new FleetAdapter(new FleetGame()), { name: 'Bridge', gameId: FLEET_GAME_ID, maxPlayers: 4, playerId: 1 });
  try {
    host.openLobby();
    const join = (id: number) => encodePacket({ type: T.Join, src: SRC_NONE, session: 0, name: 'Reed', playerId: id, gameId: FLEET_GAME_ID });
    const signal = { snrDb: 14, baud: 300, carrierHz: 19700, bytes: 14, wireBytes: 13, coding: 'codebook' as const };
    link.onFrame!(join(2), 1, 'qpsk', signal);
    link.onFrame!(join(3), 2, 'bpsk-150', { ...signal, carrierHz: 17300, snrDb: 7, baud: 150 });
    const foreignAck = encodePacket({ type: T.Ack, session: host.sessionId % 4094 + 1, src: 1, have: 0, profile: 0 });
    link.onFrame!(foreignAck, 2, '8psk', { ...signal, snrDb: 55 });
    expect(host.connections.map(p => [p.slot, p.name, p.signal?.carrierHz, p.signal?.snrDb])).toEqual([
      [1, 'Reed', 19700, 14], [2, 'Reed', 17300, 7],
    ]);
  } finally { host.close(); }
});

it('counts only the last eight confirmation windows and keeps the last data size through a control frame', () => {
  const quality = new ConnectionQuality();
  for (const delivered of [false, false, true, true, true, true, true, true, false, false]) quality.receipt(1, delivered);
  quality.heard(1, 20, '8psk-600', { carrierHz: 19700, baud: 600, snrDb: 16.5, bytes: 15, wireBytes: 14, coding: 'codebook' }, 'order');
  quality.heard(1, 25, 'bpsk');
  expect(quality.read(1, 'Reed', 50, 'retrying')).toMatchObject({
    name: 'Reed', status: 'retrying', attempts: 8, confirmed: 6, signal: { ageMs: 25 },
    lastData: {kind: 'order', bytes: 15, wireBytes: 14, coding: 'codebook'},
  });
  expect(quality.read(2, 'Kelp', 50, 'heard')).toMatchObject({status: 'waiting', attempts: 0});
  quality.clear();
  expect(quality.read(1, 'Reed', 100, 'heard').signal).toBeUndefined();
});

it('keeps a game open when saving fails and writes the pending draft when storage is available again', async () => {
  const values = new Map<string,string>();
  let full = false;
  const store: SaveStore = {
    getItem:key => values.get(key) ?? null,
    setItem:(key,value) => { if (full) throw new Error('Quota exceeded'); values.set(key,value); },
    removeItem:key => { values.delete(key); },
  };
  const open = async () => { throw new Error('Unexpected microphone'); };
  const table = new FleetController(open,store);
  table.local({length:'short',seed:8},['A','B'],2);
  const order = table.game.suggest(0);
  full = true;
  table.saveDraft('8-1-1-0',order);
  expect(table.saveForLater()).toBe(false);
  expect(table.state.kind).toBe('local');
  full = false;
  expect(table.saveForLater()).toBe(true);
  await table.leave();
  table.resumeLocal();
  expect(table.readDraft('8-1-1-0',0)).toEqual(order);
  await table.close();
});
