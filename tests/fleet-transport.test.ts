import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { GameController } from '../src/games/naval/controller';
import { FleetController } from '../src/games/naval/fleet/controller';
import { CAPTAINS, FLEET_RULES, HULLS, PREVIEW_RULES, type Length } from '../src/games/naval/fleet/model';
import { FleetAdapter, encodeConfig, encodeOrder, FLEET_GAME_ID } from '../src/games/naval/fleet/orders';
import { HostSession, ClientSession } from '../src/net/session';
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
it('16. restores a sealed fleet order, its rubies and upgrade levels and preserves both editions’ saves', async () => {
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
  const earlier = new GameController(open, store);
  earlier.local({ seed: 31 }, ['Old A', 'Old B'], 2);
  const oldState = earlier.game.checkpoint();
  await earlier.close();
  const preview = new FleetController(open, store, PREVIEW_RULES);
  preview.local({ length: 'short', seed: 11 }, ['North', 'South'], 2);
  for (let slot = 0; slot < 2; slot++) {
    preview.ready();
    await preview.submit(preview.game.suggest(slot));
  }
  const previewState = preview.game.checkpoint();
  await preview.close();
  const c = new FleetController(open, store);
  expect(c.hasPreviewTable).toBe(true);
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
  const oldReload = new GameController(open, store);
  expect(oldReload.game.checkpoint()).toEqual(oldState);
  const previewReload = new FleetController(open, store, PREVIEW_RULES);
  expect(previewReload.game.checkpoint()).toEqual(previewState);
  await previewReload.close();
  await r.close();
  await oldReload.close();
});
