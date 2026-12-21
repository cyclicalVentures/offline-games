import { afterEach, expect, it, vi } from 'vitest';
import { OpeningController } from '../src/games/naval/controller';
import { CAPTAINS, OpeningWatch, type Action, type Order } from '../src/games/naval/opening';
import { decodeOrder, encodeOrder, OpeningAdapter } from '../src/games/naval/orders';
import { openSessionRoom } from '../src/net/session-room';
import { SimAir } from '../src/net/sim';
import type { OpenRoom, SaveStore } from '../src/play/room';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const players = (n: number) => CAPTAINS.slice(0, n).map((name, slot) => ({ name, slot }));
const order = (round: number, dest: number, action: Action, leave = 2, post = 2): Order => ({ round, dest, action, leave, post });

it('captures first, then assigns the two distinct recruited bots and scores after a full shift', () => {
  const game = new OpeningWatch();
  game.start(players(2));
  const bots = game.ashore(1).map(b => b.id);
  expect(game.lock(0, order(1, 1, 1, 0, 1))).toBe(true);
  expect(game.sites[1].owner).toBeNull();
  expect(game.lock(0, order(1, 2, 1))).toBe(false);
  game.lock(1, order(1, 5, 1, 0, 1));
  expect(game.round).toBe(2);
  expect(game.sites[1].owner).toBe(0);
  expect(game.ashore(1).map(b => b.id)).toEqual(bots.slice(0, 1));
  expect(game.onShip(0).map(b => b.id)).toContain(bots[1]);
  expect(game.ships[0]).toMatchObject({ vp: 0, titanium: 2, energy: 1 });
  expect(game.reports[0].shifts[0].slice(0, 4).map(s => s.split(' · ')[0])).toEqual(['Beat 1', 'Beat 2', 'Beat 3', 'Beat 4']);
  game.lock(1, order(2, 6, 2, 1));
  game.lock(0, order(2, 1, 0, 1, 1));
  expect(game.done).toBe(true);
  expect(game.ships.map(s => s.vp)).toEqual([2, 7]);
  expect(game.ships[0].titanium).toBe(3);
  expect(game.sites[5].energy).toBe(1);
  expect(new Set(game.bots.map(b => b.id)).size).toBe(game.bots.length);
});

it('simultaneous tied hoists award nobody the beacon, independently of submission order', () => {
  const results = [false, true].map(reverse => {
    const game = new OpeningWatch();
    game.start(players(2));
    for (const seat of reverse ? [1, 0] : [0, 1]) game.lock(seat, order(1, 3 * seat + 2, 1, 0, 1));
    for (const seat of reverse ? [1, 0] : [0, 1]) game.lock(seat, order(2, 6, 2, 1));
    expect(game.ships.map(s => s.vp)).toEqual([2, 2]);
    expect(game.reports[1].events.join(' ')).toContain('no points');
    return game.hash();
  });
  expect(results[0]).toBe(results[1]);
});

it('rejects an illegal or stale order without changing the game', () => {
  const game = new OpeningWatch(), adapter = new OpeningAdapter(game);
  adapter.start(players(3));
  const before = game.hash();
  expect(encodeOrder(order(1, 1, 1))).toHaveLength(3);
  for (const bytes of [Uint8Array.of(1, 1), Uint8Array.of(1, 1, 65), encodeOrder(order(1, 9, 2)), encodeOrder(order(2, 1, 1))]) {
    expect(adapter.validate(0, bytes)).not.toBe(0);
    adapter.apply(0, bytes);
  }
  expect(game.hash()).toBe(before);
  expect(decodeOrder(encodeOrder(order(1, 1, 1, 2, 1)))).toEqual(order(1, 1, 1, 2, 1));
});

const noRadio: OpenRoom = async () => { throw new Error('Local play opened a microphone.'); };

it('replays a half-planned pass-and-play round and keeps the next order behind the handoff', async () => {
  const saved = new Map<string, string>();
  const store: SaveStore = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => { saved.set(k, v); }, removeItem: k => { saved.delete(k); } };
  const first = new OpeningController(noRadio, store);
  first.local(3);
  first.ready(); await first.submit(order(1, 1, 1));
  await first.close();
  const restored = new OpeningController(noRadio, store);
  expect(restored.state).toMatchObject({ restored: true, seat: 1, handoff: true });
  await restored.submit(order(1, 5, 1));
  expect(restored.game.orders.filter(Boolean)).toHaveLength(1);
  restored.ready(); await restored.submit(order(1, 5, 1));
  restored.ready(); await restored.submit(order(1, 7, 1));
  expect(restored.game.round).toBe(2);
  await restored.restart();
  expect(saved.size).toBe(0);
});

it.each([3, 4, 5, 6])('%i captains using the shared carrier and pass-and-play finish with identical games', async count => {
  vi.useFakeTimers();
  // Reproducible contention, join delays and propagation losses.
  let seed = 123;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  vi.spyOn(Math, 'random').mockImplementation(random);
  const air = new SimAir({ numChannels: 1, lossRate: 0.08, rand: random, overheadMs: 110, msPerByte: 5 });
  const open: OpenRoom = async (role, name, game, options, changed) =>
    openSessionRoom(air.createLink(name), role, name, game, options, changed, async () => {});
  const captains = players(count).map(() => new OpeningController(open));
  const local = new OpeningController(noRadio);
  local.local(count);
  const host = captains[0];
  await host.host(CAPTAINS[0]);
  for (let seat = 1; seat < count; seat++) {
    await captains[seat].join(CAPTAINS[seat]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(captains[seat].state.seat).toBe(seat);
  }
  host.start();
  await vi.advanceTimersByTimeAsync(60_000);
  for (const round of [1, 2]) {
    const orders = captains.map((_, seat) => round === 1 ? order(1, 3 * seat + (seat ? 1 : 2), 1, 0, 1)
      : order(2, seat ? 3 * seat + 1 : 3 * count, seat ? 0 : 2, 1, 1));
    for (const o of orders) { local.ready(); await local.submit(o); }
    const shared = captains.map((captain, seat) => captain.submit(orders[seat]));
    await vi.advanceTimersByTimeAsync(300_000);
    await Promise.all(shared);
    for (const captain of captains) expect(captain.game.hash()).toBe(local.game.hash());
  }
  expect(local.game.done).toBe(true);
  expect(local.game.ships[0].vp).toBe(7);
  await Promise.all(captains.map(captain => captain.close()));
});
