import { expect, it } from 'vitest';
import { NavalGame } from '../src/games/naval/game';
import { cardOrder, isPort, isStrait, productionPerBot } from '../src/games/naval/chart';
import { CAPTAINS } from '../src/games/naval/model';
import { encodeOrder, decodeOrder, NavalAdapter } from '../src/games/naval/orders';
export function reaches(n: number, seed = 5) {
  const game = new NavalGame();
  game.start(
    CAPTAINS.slice(0, n).map((name, slot) => ({ name, slot })),
    { seed },
  );
  return game;
}
it.each([2, 3, 4])('generates and resolves the full Reaches chart for %i captains', (n) => {
  const g = reaches(n),
    adapter = new NavalAdapter(g);
  expect(g.chartId).toBe('reaches');
  expect(g.rounds).toBe(10);
  expect(g.sites).toHaveLength(9 * n + 1);
  expect(g.edges).toHaveLength(16 * n - (n === 2 ? 1 : 0));
  expect(g.sites.filter(isPort)).toHaveLength(8 * n);
  expect(g.edges.filter(([a, b]) => isStrait(g.sites, a, b))).toHaveLength(n);
  expect(new Set(g.sites.filter(isPort).map((s) => s.regionId)).size).toBe(2 * n + 1);
  for (const ship of g.ships) {
    expect(g.distancesTo(ship.slot, g.sites.length - 1)[ship.site]).toBe(4);
    expect(g.berths(ship.site + 1)).toHaveLength(2);
    expect(g.berths(ship.site + 2)).toHaveLength(2);
    expect(g.berths(ship.site + 3)).toHaveLength(1);
    for (const k of [4, 5, 6, 7, 8]) {
      expect(g.berths(ship.site + k)).toHaveLength(0);
      expect(productionPerBot(g.sites[ship.site + k])).toBe(k === 4 ? 1 : 2);
    }
  }
  for (const [a, b] of g.edges) {
    const o = { ...g.idle(0), path: [a, b] };
    expect(decodeOrder(encodeOrder(o, g.chartId))).toEqual(o);
  }
  const deck = cardOrder(5, 1, 'reaches');
  expect(deck.filter((id) => id === 'beacon')).toHaveLength(2);
  expect(deck).toHaveLength(9);
  while (!g.done) {
    const orders = g.ships.map((s) => g.suggest(s.slot));
    if (g.round === 10) expect(g.objective()?.vp).toBe(12);
    adapter.simultaneous.reveal(orders.map((o) => encodeOrder(o, g.chartId)));
  }
  expect(g.reports).toHaveLength(10);
});
it('scores a full rival region and excludes the home bay', () => {
  const g = reaches(3);
  while (g.objective()?.id !== 'region') g.reveal(g.ships.map((s) => g.idle(s.slot)));
  for (const s of g.sites.filter(isPort))
    s.owner = s.regionId === 'bay0' ? 0 : s.regionId === 'bay2' ? 1 : null;
  g.reveal(g.ships.map((s) => g.idle(s.slot)));
  expect(g.reports.at(-1)?.scored).toEqual([1]);
});

it('ferries real bots, merges friendly capture attempts and launches a second tender only at an owned site', () => {
  const g = reaches(2);
  const play = (a: Partial<import('../src/games/naval/model').Order>) =>
    g.reveal([{ ...g.idle(0), ...a }, g.idle(1)]);
  const t = { route: 3, lift: true, transfer: { with: 'flagship' as const, count: 2 } };
  expect(play({ path: [3], lift: true, tenders: [t], build: 'tender' })).toBe(true);
  expect(g.sites[3].owner).toBe(0);
  expect(g.tenders.filter((b) => b.slot === 0)).toEqual([
    { id: 0, slot: 0, site: 3 },
    { id: 1, slot: 0, site: 3 },
  ]);
  expect(g.fleet(0)).toHaveLength(2);
  expect(g.bots.filter((b) => b.boat === 0)).toHaveLength(2);
  expect(g.preview(0, { ...g.idle(0), build: 'tender' }).legal).toBe(false);
  const unload = { route: 0, lift: false, transfer: { with: 'berths' as const, count: -2 } };
  expect(play({ tenders: [unload] })).toBe(true);
  expect(g.berths(3)).toHaveLength(3);
  const load = { ...unload, transfer: { with: 'berths' as const, count: 2 } };
  const before = g.hash();
  expect(play({ tenders: [load, load] })).toBe(false);
  expect(g.hash()).toBe(before);
  expect(play({ tenders: [load] })).toBe(true);
  expect(g.checkpoint().bots.filter((b) => b.boat === 0)).toHaveLength(2);
  expect(play({ tenders: [{ ...load, transfer: { with: 'flagship', count: -2 } }] })).toBe(true);
  expect(g.fleet(0)).toHaveLength(4);
});
it('disables a tender before its beat-three lift and tows it with its cargo without Broadside or return fire', () => {
  const g = reaches(2);
  const tender = g.tenders[0],
    enemy = g.ships[1];
  tender.site = enemy.site = 5;
  const bot = g.fleet(0)[0];
  bot.ship = null;
  bot.boat = tender.id;
  const shot = { target: 0, room: 'tender' as const, tender: 0 };
  const orders = [
    { ...g.idle(0), tenders: [{ route: 0, lift: true, transfer: null }] },
    { ...g.idle(1), fire: shot },
  ];
  for (const o of orders) expect(decodeOrder(encodeOrder(o, 'reaches'))).toEqual(o);
  expect(g.reveal(orders)).toBe(true);
  expect(tender.site).toBe(0);
  expect(bot.boat).toBe(0);
  expect(g.sites[5].owner).toBeNull();
  expect(g.reports[0].events.some((e) => e.kind === 'return' || e.kind === 'damage')).toBe(false);
});
it('allows an early completed lift to stand and protects guarded sites and the Lighthouse', () => {
  const g = reaches(2),
    t = g.tenders[0];
  t.site = 5;
  g.ships[1].site = 5;
  // One bot aboard delays the stationary flagship to beat four.
  for (const b of g.fleet(1).slice(1)) {
    b.ship = null;
    b.shore = 10;
  }
  expect(
    g.reveal([
      { ...g.idle(0), tenders: [{ route: 0, lift: true, transfer: null }] },
      { ...g.idle(1), fire: { target: 0, room: 'tender', tender: 0 } },
    ]),
  ).toBe(true);
  expect(g.sites[5].owner).toBe(0);
  expect(t.site).toBe(0);
  t.site = g.sites.length - 1;
  expect(g.preview(0, { ...g.idle(0), tenders: [{ route: 0, lift: true, transfer: null }] }).legal).toBe(
    false,
  );
  t.site = 10;
  expect(g.reveal([{ ...g.idle(0), tenders: [{ route: 0, lift: true, transfer: null }] }, g.idle(1)])).toBe(
    true,
  );
  expect(g.sites[10].owner).toBe(1);
});

it('suggests distinct opening captures, crews an empty outpost and routes around guarded targets',()=>{
  const g=reaches(2), opening=g.suggest(0);
  expect(opening.path).toEqual([2]);
  expect(opening.tenders?.[0]).toMatchObject({route:3,lift:true});
  expect(g.reveal([opening,g.suggest(1)])).toBe(true);
  expect(g.sites[2].owner).toBe(0);expect(g.sites[3].owner).toBe(0);
  const tender=g.tenders[0];tender.site=4;g.sites[4].owner=0;
  expect(g.suggest(0).tenders?.[0].transfer).toEqual({with:'berths',count:-1});
  tender.site=5;g.sites[5].owner=1;
  for(const b of g.berths(10))b.shore=5;
  const next=g.suggest(0);
  expect(next.tenders?.[0].route).toBeGreaterThan(0);
  expect(g.preview(0,next).legal).toBe(true);
});

it('charges paired audit purchases after income and limits the live game to its sealed build', () => {
  const run = (trial: boolean) => {
    const g = reaches(2);
    g.ships[0].titanium = 5;
    const orders = [{ ...g.idle(0), build: 'tender' as const }, g.idle(1)];
    expect(g.reveal(orders, trial ? ['bot', 'none'] : undefined)).toBe(true);
    return [g.reports[0].events.filter(e => e.kind === 'build').length, g.ships[0].titanium, g.fleet(0).length];
  };
  expect(run(false)).toEqual([1, 4, 4]);
  expect(run(true)).toEqual([2, 1, 5]);
});
