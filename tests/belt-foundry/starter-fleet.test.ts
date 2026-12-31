import { describe, expect, it } from 'vitest';
import {
  CELL, COURIER, CREDIT, MODULES, MODULE_TYPES, PROSPECTOR, STARTER, TURN,
  bomOf, bunkSpots, coreOf, cosine, distance, inspect, parseCommand, sine, turnBetween, wrapHeading,
  type GameMode, type OwnShipView, type Placed,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour, toStock } from '../../src/games/belt-foundry/core/bag';
import { emptyTrip } from '../../src/games/belt-foundry/core/empty-trip';
import { bunkSpot, stepsBetween } from '../../src/games/belt-foundry/core/floor';
import { cargoOf, defOf, hullsOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { blockedAt, shapeOf } from '../../src/games/belt-foundry/core/physics';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { intended, Plan } from '../../src/games/belt-foundry/ui/plan';
import { at } from './scene';

const start = (mode: GameMode, seed = 11, seats = 1, practice = false) => newMatch({
  match: 'fleet', mode, seed, practice,
  players: Array.from({ length: seats }, (_, seat) => ({ name: 'Player ' + seat, human: seat % 2 === 0 })),
});
const audit = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const stock = (h: Hull) => toStock(cargoOf(h));
const draft = (s: State, h: Hull, extra: Placed[]) => {
  const v = viewFor(s, h.owner);
  const plan = new Plan(v, h.id, 'refit', intended(v.ships[h.id] as OwnShipView));
  plan.edit([...plan.pieces, ...extra]);
  expect(plan.change).toEqual({ add: extra, remove: [], move: [] });
  expect(inspect(plan.pieces, v.project).issues).toEqual([]);
  const order = parseCommand({ type: 'refit', ship: h.id, modules: plan.pieces.map(m => ({ ...m, id: m.id ?? null })) });
  expect(order).toBeTruthy();
  return order!;
};
const mine = [at('fab1', -2, 1), at('largeStorage', -4, -4)];
const ferry = [at('largeStorage', -2, 3), at('cabin', -2, -4), at('oxygen', -5, 1)];

it('appends the four physical berths and retains the standard quarters and original room numbers', () => {
  // Saved reports know rooms by their place. The retired core keeps its own after them.
  expect(MODULE_TYPES.slice(-3)).toEqual(['latticeBattery', 'smallBotBay', 'automationCore']);
  expect(MODULES.smallBotBay).toMatchObject({
    w: 2, h: 2, mass: 7, bots: 4, floor: 'room', group: 'bots',
    bom: { steel: 10, polymer: 2, wire: 3, motor: 2, control: 2 },
  });
  expect(MODULES.quarters).toMatchObject({ w: 3, h: 2, bots: 10, mass: 16 });
  expect(bunkSpots('quarters')).toHaveLength(10);
  expect(new Set(bunkSpots('smallBotBay').map(p => [p.x, p.y].join())).size).toBe(4);
  const old = inspect(STARTER.modules), now = inspect(PROSPECTOR.modules);
  expect(now.bom).toEqual({ ...old.bom, steel: old.bom.steel! + 2 });
  expect(now.mass).toBe(old.mass + 2);
  expect(now.bots).toBe(10);
  for (const ship of [PROSPECTOR, COURIER]) {
    const r = inspect(ship.modules);
    expect(r).toMatchObject({ issues: [], mobile: true, storage: 320, output: 90 });
    expect(r.handling.astern).toBeGreaterThan(0);
    expect(r.handling.turn).toBeGreaterThan(0);
    expect(r.posts).toBeLessThanOrEqual(r.bots);
    expect(r.demand).toBeLessThanOrEqual(r.output);
    expect(coreOf(ship.modules)).not.toBeNull();
    expect(emptyTrip(ship.modules)).toMatchObject({ ticks: expect.any(Number) });
  }
}, 15000);

describe.each(['warp', 'colony'] as const)('%s opening fleet', mode => {
  it('issues one paid-in stock per company at a clear, protected berth for humans and rivals', () => {
    for (const [seats, seed] of [[1, 2], [4, 11], [8, 23]]) {
      const s = start(mode, seed, seats);
      expect(s.hulls).toHaveLength(seats * 2);
      const all = new Set(s.hulls.map(h => h.id));
      expect(all.size).toBe(2 * seats);
      for (const [seat, zone] of s.world.zones.entries()) {
        const [a, b] = hullsOf(s, seat);
        expect(s.hulls[seat]).toBe(a);
        expect(a.name).toBe('Prospector');
        expect([a.x, a.y]).toEqual([zone.x, zone.y]);
        expect(b).toMatchObject({ name: 'Courier', courier: true, collect: false });
        expect(b.parts.some(p => defOf(p).drill || defOf(p).weapon)).toBe(false);
        expect(distance(a.x, a.y, b.x, b.y)).toBeGreaterThan(shapeOf(a).radius + shapeOf(b).radius + 8 * CELL);
        for (const h of [a, b]) {
          expect(blockedAt(s, h, shapeOf(h))).toBe(false);
          expect(distance(h.x, h.y, zone.x, zone.y) + shapeOf(h).radius).toBeLessThan(zone.radius);
          const plan = planOf(h);
          expect(plan.choked).toEqual([]);
          expect(plan.airlocks).toHaveLength(1);
          const [bay] = plan.quarters;
          const crew = s.corps[seat].bots.filter(bot => bot.home === h.id);
          expect(crew).toHaveLength(h === b ? 4 : 10);
          for (const bot of crew) {
            expect(bot.bed).toBe(bay.id);
            if (h === b) {
              const spot = bunkSpot(bay, bot.bunk);
              expect(bot.at).toMatchObject({ on: 'hull', hull: h.id, path: [[spot.x, spot.y]] });
            }
          }
          for (const p of h.parts.filter(p => defOf(p).floor || defOf(p).energy))
            expect(stepsBetween(h, bay, p)).toBeLessThanOrEqual(6);
          for (const p of h.parts.filter(p => defOf(p).energy))
            expect(stepsBetween(h, plan.reactors[0], p)).toBeLessThanOrEqual(7);
        }
        expect(s.accounts[seat].cash).toBe(1000 * CREDIT);
        expect(s.accounts[seat].stock.every(a => a.every(n => !n))).toBe(true);
        expect(stock(b)).toEqual(bomOf('drill', s.project));
        expect(toStock(pour(cargoOf(a), cargoOf(b)))).toEqual({ steel: 80, wire: 20, polymer: 10, wafer: 8 });
        expect(s.corps[seat].bots).toHaveLength(14);
      }
      for (const c of s.corps.filter(c => c.raider)) expect([s.accounts[c.seat].cash, c.bots.length]).toEqual([0, 0]);
      audit(s);
    }
  }, 30000);

  it('keeps lessons on the solo miner or passenger shuttle and their original funds', () => {
    const s = start(mode, 7, 1, true);
    expect(hullsOf(s, 0)).toHaveLength(1);
    expect(s.hulls.some(h => h.courier)).toBe(false);
    expect(s.accounts[0].cash).toBe(mode === 'warp' ? 600 * CREDIT : 0);
    audit(s);
  });

  it('builds expansions without moving a module, with physical hauls and a reload in transit', async () => {
    const s = start(mode);
    const [a, b] = s.hulls;
    // Keep the miner home, so that the stock below is exactly what the two ships came with.
    expect(perform(s, 0, { type: 'stop', ship: a.id })).toMatchObject({ ok: true });
    for (let i = 0; i < 30; i++) step(s);
    draft(s, a, [...mine, at('fab2', -4, 3)]);
    expect(perform(s, 0, draft(s, a, mine))).toMatchObject({ ok: true });
    // This hull cannot pay for a 4×2 hold from its own starting stock.
    const extra = mode === 'colony' ? ferry : ferry.slice(0, 1);
    expect(perform(s, 0, draft(s, b, extra))).toMatchObject({ ok: true });
    expect(b.ghosts.length).toBeGreaterThan(0);
    const crossing = () => s.corps[0].bots.some(bot => bot.n && bot.at.on === 'space' && bot.job?.task === 'build');
    for (let t = 0; t < 300 && !crossing(); t++) step(s);
    expect(crossing()).toBe(true);
    const store = new MemoryStore();
    const { match, tick } = s;
    await store.commit(match, {
      slot: { match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['Player'], updated: 0, tick },
      checkpoint: { rules: RULES, state: JSON.stringify(s), after: 0, seats: [{ last: 0, receipts: [] }], tick },
      journal: [{ n: 1, tick: tick + 50, action: null }],
    });
    expect(goesBack((await store.load(match))!)).toBe(0);
    const resumed = await Authority.restore(store, match);
    for (let n = 0; n < 50; n++) step(s);
    expect(hashOf(resumed.state)).toBe(hashOf(s));
    for (let n = 0; n < 1400 && b.ghosts.length; n++) step(s);
    expect(b.ghosts).toEqual([]);
    expect(b.parts).toHaveLength(COURIER.modules.length + extra.length);
    expect(inspect(b.parts).storage).toBe(640);
    expect(inspect(a.parts).storage).toBe(640);
    expect(s.accounts[0].cash).toBe(100_000);
    expect(toStock(pour(cargoOf(a), cargoOf(b)))).toEqual(mode === 'colony'
      ? { steel: 12, wire: 2, polymer: 2, wafer: 6 }
      : { steel: 32, wire: 12, polymer: 10, wafer: 8 });
    audit(s);
  }, 30000);

  it('allows the Courier to mount a drill from its own stores and rejects a free third ship', () => {
    const s = start(mode);
    const [a, b] = s.hulls;
    expect(perform(s, 0, { type: 'setSharing', ship: a.id, on: false })).toMatchObject({ ok: true });
    const before = hashOf(s);
    const order = { type: 'buildShip', near: a.id, x: 2 * a.x - b.x, y: 2 * a.y - b.y, heading: 0, blueprint: COURIER } as const;
    expect(perform(s, 0, order)).toMatchObject({ ok: false, code: 'coreShort' });
    expect(hashOf(s)).toBe(before);
    expect(perform(s, 0, { type: 'mine', ship: b.id, rock: s.rocks[0].id, queue: false })).toMatchObject({ ok: false, code: 'noDrill' });
    expect(perform(s, 0, draft(s, b, [at('drill', -2, -4)]))).toMatchObject({ ok: true });
    expect(planOf(b).drills).toHaveLength(1);
    expect(cargoOf(b)).toEqual(bag());
    expect(stock(a)).toEqual({ steel: 68, wire: 14, polymer: 10, wafer: 8 });
    audit(s);
  });

  it('backs the loaded Courier away and settles on a pinned heading without moving the miner', () => {
    const s = start(mode);
    const [a, b] = s.hulls;
    // It has set off for its first rock. Here it has to lie still beside the Courier.
    expect(perform(s, 0, { type: 'stop', ship: a.id })).toMatchObject({ ok: true });
    const stay = [a.x, a.y], cargo = stock(b);
    const x = b.x - Math.round(12 * CELL * cosine(b.heading));
    const y = b.y - Math.round(12 * CELL * sine(b.heading));
    const heading = wrapHeading(b.heading + TURN / 4);
    expect(perform(s, 0, { type: 'move', ship: b.id, x, y, heading, queue: false })).toMatchObject({ ok: true });
    expect(b.route).toHaveLength(1);
    for (let t = 0; t < 800 && b.route.length; t++) step(s);
    expect(b.route).toHaveLength(0);
    for (let t = 0; t < 50; t++) step(s);
    expect(distance(b.x, b.y, x, y)).toBeLessThan(CELL);
    expect(Math.abs(turnBetween(b.heading, heading))).toBeLessThan(TURN / 72);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThan(0.1 * CELL);
    expect([a.x, a.y]).toEqual(stay);
    expect(stock(b)).toEqual(cargo);
    audit(s);
  });

  it('accepts guest orders for its own marked ship only and preserves ownership on rename', async () => {
    const table = openTable();
    let s!: State;
    await table.start({ seed: 9, rivals: 0, mode }, match => { s = match; });
    const [a, b] = hullsOf(s, 1);
    const host = hullsOf(s, 0)[1];
    expect((table.guest.view!.ships[b.id] as OwnShipView).courier).toBe(true);
    expect((table.guest.view!.ships[a.id] as OwnShipView).courier).toBeUndefined();
    const denied = table.guest.send({ type: 'rename', ship: host.id, name: 'Other' });
    await table.advance(10);
    expect(await denied).toMatchObject({ ok: false });
    const request = table.guest.send({ type: 'rename', ship: b.id, name: 'South' });
    await table.advance(12);
    expect(await request).toMatchObject({ ok: true });
    expect(b).toMatchObject({ owner: 1, name: 'South', courier: true });
    expect(host.name).toBe('Courier');
    expect(s.corps[1].bots.filter(bot => bot.home === b.id)).toHaveLength(4);
    expect(table.guest.view!.me.cash).toBe(100000);
    audit(s);
  });
});


it('recycles the ten-bot quarters into two four-bot bays, then retires only the removed crew', () => {
  const s = start('warp');
  const [a, b] = s.hulls;
  const refit = (remove: number, add: Placed[]) => {
    const retained = a.parts.filter(m => m.id !== remove).map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
    const modules = [...retained, ...add.map(m => ({ ...m, id: null }))];
    expect(inspect(modules, s.project).issues).toEqual([]);
    expect(perform(s, 0, { type: 'refit', ship: a.id, modules })).toMatchObject({ ok: true });
    expect(a.ghosts).toEqual([]);
    expect(s.corps[0].bots.filter(bot => bot.home === b.id)).toHaveLength(4);
    audit(s);
  };
  const [old] = planOf(a).quarters;
  refit(old.id, [at('smallBotBay', -4, -2), at('smallBotBay', -4, 3, 1)]);
  const bays = planOf(a).quarters;
  expect(bays).toHaveLength(2);
  for (const bay of bays) {
    const bots = s.corps[0].bots.filter(bot => bot.bed === bay.id);
    expect(bots).toHaveLength(4);
    for (const bot of bots) {
      const spot = bunkSpot(bay, bot.bunk);
      expect(bot.at).toMatchObject({ on: 'hull', hull: a.id, path: [[spot.x, spot.y]] });
    }
  }
  expect(s.corps[0].bots).toHaveLength(12);
  refit(bays[1].id, []);
  expect(s.corps[0].bots).toHaveLength(8);
  expect(s.corps[0].bots.filter(bot => bot.home === a.id).every(bot => bot.bed === bays[0].id)).toBe(true);
});
