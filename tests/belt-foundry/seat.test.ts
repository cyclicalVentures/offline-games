import { describe, expect, it } from 'vitest';
import { CELL, STARTER, moduleId } from '../../src/games/belt-foundry/shared';
import { bag, indexOf } from '../../src/games/belt-foundry/core/bag';
import { planOf } from '../../src/games/belt-foundry/core/hull';
import { posesFor, viewFor } from '../../src/games/belt-foundry/core/seat';
import { table, walk } from './table';

describe('what a seat can see', () => {
  it('stays the same whatever changes out of its sight', () => {
    const t = table({ seats: 3 });
    t.run(100);
    const before = JSON.stringify(viewFor(t.state, 0));
    const { state } = t;
    // Everything a rival, the market's traders and the future keep to themselves.
    const rival = t.hull(1);
    state.accounts[1].cash += 7_654_321;
    state.accounts[1].cashHeld += 5;
    state.accounts[1].stock[indexOf.nav] += 9;
    state.corps[1].bot = { plan: 'hidden plan' };
    state.corps[1].notices.push({ id: 99, tick: 1, code: 'attacked', urgent: true });
    state.corps[1].nextHull = 40;
    rival.name = 'Hidden Name';
    rival.route.push({ kind: 'move', x: 1, y: 2, heading: 3, target: null });
    rival.parts[0].priority = 9;
    rival.parts.find((p) => p.hold)!.hold![indexOf.core] = 4;
    rival.x += 5 * CELL;
    state.streams.arrivals ^= 1234;
    state.seed ^= 99;
    state.arrivals[0].tick += 50;
    state.contracts.filter((c) => c.state === 'hidden').forEach((c) => (c.price += 100));
    state.deposits
      .filter((d) => !state.corps[0].finds.some((f) => f.deposit === d.id))
      .forEach((d) => (d.stock[0] += 3));
    state.accounts.at(-1)!.cash += 1;
    for (const account of state.accounts) if (account.kind !== 'corp') account.memory = { secret: 'anchor' };
    expect(JSON.stringify(viewFor(state, 0))).toBe(before);
  });

  it('hides what a rival plans until robots bring the first part', () => {
    const t = table({ seats: 2 });
    Object.assign(t.hull(0), { x: 150_000, y: 150_000 });
    Object.assign(t.hull(1), { x: 180_000, y: 150_000 });
    t.run(20);
    // Leave it nothing to build with.
    const spare = t.hull(1).parts.filter((p) => p.hold);
    for (const { hold } of spare) hold!.forEach((n, g) => (t.state.ledger.start[g] -= n));
    for (const { hold } of spare) hold!.fill(0);
    const before = JSON.stringify(viewFor(t.state, 0));
    t.order(1, { type: 'build', ship: 1, modules: walk(4, -12, 4) });
    t.order(1, { type: 'buildShip', parent: 1, airlock: moduleId(5, 0), blueprint: STARTER, connect: 7 });
    expect(JSON.stringify(viewFor(t.state, 0))).toBe(before);
    t.run(4);
    expect(Object.keys(t.view(0).ships)).toEqual(['1', '1001']);
    t.give(1, { steel: 6, polymer: 1 }, t.hull(1));
    t.until(() => Object.keys(t.view(0).ships).length > 2, 600);
    const site = t.view(0).ships[1002];
    expect(Object.values(site.modules)).toHaveLength(1);
    expect(site.radius).toBeLessThan(planOf(t.hull(1, 2)).radius);
  });

  it('never names seeds, plans, other orders or unseen ships anywhere in what is sent', () => {
    const t = table({ seats: 2 });
    t.give(1, { radar: 7 });
    t.order(1, {
      type: 'placeOrder',
      kind: 'stop',
      side: 'sell',
      good: 'radar',
      qty: 7,
      limit: 4321,
      stop: 4322,
      maxSpend: null,
    });
    t.order(1, { type: 'rename', ship: 1, name: 'CanaryShip' });
    t.state.corps[1].bot = 'CanaryPlan';
    t.run(50);
    const sent = JSON.stringify([viewFor(t.state, 0), posesFor(t.state, 0, 1)]);
    for (const secret of [
      'Canary',
      '4321',
      '4322',
      'streams',
      'seed',
      'arrivals',
      'sequence',
      'memory',
      'anchor',
      '"bot"',
    ])
      expect(sent).not.toContain(secret);
    const view = viewFor(t.state, 0);
    expect(Object.keys(view.ships)).toEqual(['1']);
    expect(view.contacts).toEqual({});
    expect(posesFor(t.state, 0, 1).poses).toHaveLength(1);
  });

  it('shows a rival only while it is in sight, under a number that gives nothing away', () => {
    const t = table({ seats: 2 });
    const mine = t.hull(0),
      theirs = t.hull(1);
    Object.assign(mine, { x: 150_000, y: 150_000 });
    Object.assign(theirs, { x: 190_000, y: 150_000 });
    t.give(1, { iron: 5 }, theirs);
    t.run(2);
    const ship = t.view(0).ships[1001];
    expect(ship).toMatchObject({ own: false, sighting: 1, owner: 1 });
    expect(Object.keys(ship).sort()).toEqual(
      [
        'at',
        'docked',
        'heading',
        'modules',
        'name',
        'own',
        'owner',
        'pivot',
        'radius',
        'sighting',
        'x',
        'y',
      ].sort(),
    );
    expect(Object.keys(Object.values(ship.modules)[0]).sort()).toEqual([
      'built',
      'health',
      'rot',
      'type',
      'x',
      'y',
    ]);

    // Looking away leaves a marker where the ship was last seen. It does not follow the ship.
    mine.x = 100_000;
    t.run(2);
    theirs.x = 250_000;
    t.run(20);
    expect(t.view(0).ships[1001]).toBeUndefined();
    expect(t.view(0).contacts[1001]).toMatchObject({ x: 190_000, y: 150_000, seen: 2 });
    expect(posesFor(t.state, 0, 1).poses.map(([id]) => id)).toEqual([1]);

    // Looking again shows an empty spot.
    mine.x = 150_000;
    t.run(2);
    expect(t.view(0).contacts[1001]).toBeUndefined();

    theirs.x = 170_000;
    t.run(2);
    expect(t.view(0).ships[1001].sighting).toBe(2);
  });

  it('keeps the last known amount of ore until a ship looks again', () => {
    const t = table({ seats: 2 });
    const mine = t.hull(0);
    const rock = t.state.deposits.find((d) => Math.hypot(d.x, d.y) > 200 * CELL && !d.vx)!;
    Object.assign(mine, { x: rock.x - 20_000, y: rock.y });
    t.run(2);
    const [id, seen] = Object.entries(t.view(0).deposits).find(([, d]) => d.x === rock.x && d.y === rock.y)!;
    expect(seen.live).toBe(true);
    Object.assign(mine, { x: 0, y: -22_000 });
    t.run(2);
    const good = rock.stock.findIndex((n) => n > 0);
    rock.stock[good] -= 3;
    t.state.ledger.departed[good] += 3;
    t.run(2);
    expect(t.view(0).deposits[Number(id)]).toMatchObject({ live: false, stock: seen.stock });
    Object.assign(mine, { x: rock.x - 20_000, y: rock.y });
    t.run(2);
    expect(t.view(0).deposits[Number(id)].stock).not.toEqual(seen.stock);
  });

  it('announces a drifting rock to everyone at the same moment and never before', () => {
    const t = table({ seats: 2 });
    const [next] = t.state.arrivals;
    const known = Object.keys(t.view(0).deposits).length;
    t.run(next.tick - 1 - t.state.tick);
    expect(Object.keys(t.view(0).deposits)).toHaveLength(known);
    t.run(1);
    for (const seat of [0, 1]) {
      const rocks = Object.values(t.view(seat).deposits).filter((d) => d.leaves !== null);
      expect(rocks).toHaveLength(1);
      expect(rocks[0]).toMatchObject({ vx: next.vx, vy: next.vy, live: false });
    }
    expect(bag(Object.values(t.view(0).deposits).at(-1)!.stock)[next.good]).toBe(next.n);
  });
});
