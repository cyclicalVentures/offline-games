import { describe, expect, it } from 'vitest';
import { MODULES, type Command, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { decide, newMind, type Mind } from '../../src/games/belt-foundry/core/rivals';
import { shipWith } from '../../src/games/belt-foundry/core/rivals/design';
import { stations } from '../../src/games/belt-foundry/core/rivals/war';
import { PACE, give, left, newPurse, refill } from '../../src/games/belt-foundry/core/rivals/purse';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import type { State } from '../../src/games/belt-foundry/core/state';
import { Scene } from './scene';

const orders = (n: number): Command[] => Array.from({ length: n }, (_, i) => ({ type: 'stop', ship: i }));
const match = (seats: number, seed = 10001) => newMatch({ match: 'purse', seed, players: Array.from({ length: seats }, (_, i) => ({ name: 'R' + i, human: true })) });
/** Two companies led from here, with every order written down. */
function led(state: State, minds: Mind[], until: number, note: (seat: number, tick: number, list: Command[]) => void) {
  while (state.tick < until && !state.result) {
    step(state);
    for (const { seat } of state.corps) {
      if ((state.tick + seat * 7) % 20) continue;
      const list = decide(viewFor(state, seat), minds[seat]);
      for (const c of list) perform(state, seat, c);
      if (list.length) note(seat, state.tick, list);
    }
  }
}

describe('the orders a rival can give', () => {
  it('are 15 a minute and four at once, in whole ticks', () => {
    expect([600 / PACE.each, PACE.room]).toEqual([15, 4]);
    const mind = newMind();
    expect(left(mind)).toBe(4);
    expect(give(mind, () => orders(4))).toHaveLength(4);
    expect(left(mind)).toBe(0);
    refill(mind, 39);
    expect(left(mind)).toBe(0);
    refill(mind, 40);
    expect(left(mind)).toBe(1);
    // It never saves up more than four, however long nothing happens.
    refill(mind, 100_000);
    expect(left(mind)).toBe(4);
    expect(mind.purse).toEqual({ have: 160, tick: 100_000, late: 0 });
  });

  it('bring nothing while a match rests, and are full for a rival from before there were any', () => {
    const mind = newMind();
    give(mind, () => orders(4));
    for (let i = 0; i < 50; i++) refill(mind, 0);
    expect(left(mind)).toBe(0);
    const old = JSON.parse(JSON.stringify(mind)) as Mind;
    delete (old as Partial<Mind>).purse;
    refill(old, 7000);
    expect(old.purse).toEqual(newPurse(7000));
    expect(left(old)).toBe(4);
  });

  it('leave no trace in its memory when there are not enough left', () => {
    const mind = newMind();
    give(mind, () => orders(3));
    const before = JSON.stringify(mind);
    const work = () => {
      mind.errand = { kind: 'depot', target: 0, since: 5 };
      mind.offered = true;
      mind.refuse.push('ice');
      return orders(2);
    };
    expect(give(mind, work)).toEqual([]);
    expect(JSON.stringify(mind)).toBe(before);
    refill(mind, 40);
    expect(give(mind, work)).toHaveLength(2);
    expect(mind).toMatchObject({ errand: { kind: 'depot' }, offered: true, refuse: ['ice'] });
    // Those that have nothing to do with each other go one by one, and some are kept back for what is urgent.
    refill(mind, 160);
    expect(give(mind, () => orders(9), 1)).toHaveLength(2);
    expect(left(mind)).toBe(1);
  });

  it('are never more than that in a match, and what waits is not forgotten', () => {
    const state = match(2);
    const minds = state.corps.map(() => newMind());
    const given = state.corps.map(() => [] as number[]);
    led(state, minds, 6000, (seat, tick, list) => given[seat].push(...list.map(() => tick)));
    for (const list of given) {
      expect(list.length).toBeGreaterThan(20);
      list.forEach((tick, i) => {
        // In any stretch of time: what it had saved up, and one more for every 4 seconds.
        for (let k = i; k < list.length; k++) expect(k - i + 1).toBeLessThanOrEqual(4 + Math.ceil((list[k] - tick) / 40));
      });
    }
    // With so few orders it still digs, builds and makes things.
    for (const hull of state.hulls.filter((h) => !h.foundation)) expect(hull.parts.length).toBeGreaterThan(35);
  }, 120_000);

  it('do not let it believe that it is on its way when it could not say so', () => {
    const state = match(1);
    const [mind] = [newMind()];
    while (state.tick < 20) step(state);
    mind.purse = { have: 0, tick: 20, late: 0 };
    expect(decide(viewFor(state, 0), mind)).toEqual([]);
    expect(mind.errand.kind).toBe('idle');
    // Two looks later there is one order, and that is the most important one: where to go.
    while (state.tick < 60) step(state);
    const list = decide(viewFor(state, 0), mind);
    expect(list).toHaveLength(1);
    const [order] = list;
    // With enough steel for its first rooms it may look for other ore first.
    if (order.type === 'mine') expect(mind.errand).toMatchObject({ kind: 'mine', target: order.rock });
    else expect([order.type, mind.errand.kind]).toEqual(['move', 'scout']);
  });

  it('do not let anything wait for ever, also when there are never more than two left', () => {
    const state = match(1);
    const mind = newMind();
    const [hull] = state.hulls;
    const rooms = hull.parts.filter((p) => p.store).map((p) => p.id);
    // Its storage rooms turn away the ore it needs most, as they do when it had plenty of that a moment ago.
    for (const module of rooms) expect(perform(state, 0, { type: 'setStorage', ship: hull.id, module, allow: ['ice'] }).ok).toBe(true);
    const shut = () => Object.values((viewFor(state, 0).ships[hull.id] as OwnShipView).modules).filter((m) => m.storage?.allow);
    expect(shut()).toHaveLength(rooms.length);
    while (state.tick < 400 && shut().length) {
      step(state);
      if (state.tick % 20) continue;
      if (mind.purse.have > 80) mind.purse.have = 80;
      for (const c of decide(viewFor(state, 0), mind)) perform(state, 0, c);
    }
    expect(shut()).toEqual([]);
    expect(state.tick).toBeGreaterThan(100);
    expect(mind.purse.late).toBe(0);
  });

  it('go to shields and guns first in a fight, and to machines first after it', () => {
    const scene = new Scene();
    const hull = scene.ship(shipWith(1));
    const seen = () => {
      const ship = scene.view().ships[hull.id] as OwnShipView;
      const say = (fights: boolean) => stations({ id: hull.id, ship }, fights) as { type: string; module: number }[];
      return { say, kinds: (list: { module: number }[]) => list.map((c) => ship.modules[c.module].type) };
    };
    const { say, kinds } = seen();
    const before = say(true);
    const guns = kinds(before).filter((t) => 'shield' in MODULES[t] || 'weapon' in MODULES[t]);
    expect(guns).toContain('shield');
    expect(guns.length).toBeGreaterThan(1);
    expect(kinds(before).slice(0, guns.length)).toEqual(guns);
    // The same orders as ever, only in another order, and none of them twice.
    expect(new Set(before.map((c) => c.type + c.module)).size).toBe(before.length);
    for (const c of before) scene.ok(c as Command, 0);
    const later = seen();
    expect(later.say(true)).toEqual([]);
    const after = later.say(false);
    expect(after).toHaveLength(before.length);
    const machines = after.filter((c) => c.type === 'setActive');
    expect(machines.length).toBeGreaterThan(1);
    expect(after.slice(0, machines.length)).toEqual(machines);
  });

  it('are not full again only because it lost its ship', () => {
    const state = match(1);
    const mind = newMind();
    while (state.tick < 20) step(state);
    mind.purse = { have: 30, tick: 20, late: 0 };
    mind.ship = 999;
    decide(viewFor(state, 0), mind);
    expect(mind.ship).not.toBe(999);
    expect(mind.purse).toMatchObject({ have: 30, tick: 20 });
  });

  it('are enough for a visit to the station, one after the other', () => {
    const scene = new Scene({ players: 1 });
    const { state } = scene;
    const [hull] = state.hulls;
    const { x, y } = state.world.stations[0];
    Object.assign(hull, { x: x + 90_000, y, route: [], vx: 0, vy: 0 });
    scene.strip(hull);
    scene.give(hull, { steel: 40, wire: 20, polymer: 10, wafer: 8, ice: 110 });
    scene.ok({ type: 'visitDepot', ship: hull.id, station: null, queue: false }, 0);
    const mind = newMind();
    Object.assign(mind, { ship: hull.id, errand: { kind: 'depot', target: 0, since: state.tick }, purse: { have: 40, tick: state.tick, late: 0 } });
    const seen: string[] = [];
    let offered = 0;
    while (state.tick < 2500 && mind.errand.kind === 'depot') {
      scene.run(1);
      if (state.tick % 20) continue;
      const was = mind.offered;
      const list = decide(viewFor(state, 0), mind);
      expect(list.length).toBeLessThanOrEqual(4);
      if (mind.offered && !was) offered += list.filter((c) => c.type === 'transfer' && c.to === 'depot').length;
      for (const c of list) {
        seen.push(c.type + ('side' in c ? ' ' + c.side : ''));
        expect(perform(state, 0, c).ok).toBe(true);
      }
    }
    // It says that it offered its goods exactly when it did.
    expect(offered).toBe(1);
    expect(seen).toContain('placeOrder sell');
  });
});
