import { describe, expect, it, vi } from 'vitest';
import { CELL, distance, type Command } from '../../src/games/belt-foundry/shared';
import { bag, indexOf } from '../../src/games/belt-foundry/core/bag';
import { decide } from '../../src/games/belt-foundry/core/bots';
import { recipes, type Orders, ordersFor } from '../../src/games/belt-foundry/core/bots/foreman';
import { fit } from '../../src/games/belt-foundry/core/bots/fit';
import { newMind, type Mind } from '../../src/games/belt-foundry/core/bots/mind';
import { survey } from '../../src/games/belt-foundry/core/bots/survey';
import { inRange } from '../../src/games/belt-foundry/core/industry';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { inReach } from '../../src/games/belt-foundry/core/paths';
import { berth, besideDeposit } from '../../src/games/belt-foundry/core/places';
import { roll } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Deposit, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { rockRadius } from '../../src/games/belt-foundry/core/world';
import { put, table, walk } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const rivals = (seed: number, seats = 2, human = false) =>
  newMatch({
    match: 'rivals',
    seed,
    skill: 'normal',
    players: Array.from({ length: seats }, (_, i) => ({ name: 'Rival ' + i, human: human && !i })),
  });
const play = (state: State, ticks: number) => {
  for (let i = 0; i < ticks && !state.result; i++) step(state);
  return state;
};
/** One seat's next decision, from its own view and memory and fixed dice, without acting on it. */
function choice(state: State, seat: number, looks = 1): Command[] {
  const mind = structuredClone(state.corps[seat].bot as Mind);
  const view = viewFor(state, seat);
  return Array.from({ length: looks }, () => decide(view, mind, () => 0.37, 'normal')).flat();
}

describe('a rival decides from what it can see', () => {
  /** Changes everything about seat 1 and the unknown belt that seat 0 has no way to know. */
  function hide(state: State) {
    const theirs = state.hulls.find((h) => h.owner === 1)!;
    state.accounts[1].cash += 90_000;
    state.accounts[1].stock[indexOf.core] += 5;
    state.accounts[1].stock[indexOf.nav] += 5;
    state.corps[1].bot = newMind();
    theirs.parts.find((p) => p.hold)!.hold![indexOf.stellium] += 6;
    theirs.x += 9 * CELL;
    theirs.route = [{ kind: 'move', x: 0, y: 0, heading: 0, target: null }];
    state.seed ^= 77;
    state.streams.arrivals ^= 5;
    state.streams.bot1 ^= 5;
    state.arrivals.forEach((a) => (a.tick += 100));
    const known = new Set(state.corps[0].finds.map((f) => f.deposit));
    for (const d of state.deposits) if (!known.has(d.id)) d.stock = d.stock.map((n) => n * 2);
  }

  it('and the same view gives the same decision, whatever is hidden from it', () => {
    const state = rivals(3);
    let compared = 0;
    for (let minute = 1; minute <= 8; minute++) {
      play(state, minute * 600 - state.tick);
      const other = structuredClone(state);
      // Only while the two are apart. Beside the depot everyone sees everyone.
      if (Object.values(viewFor(state, 0).ships).some((s) => !s.own)) continue;
      hide(other);
      expect(JSON.stringify(viewFor(other, 0))).toBe(JSON.stringify(viewFor(state, 0)));
      expect(choice(other, 0, 5)).toEqual(choice(state, 0, 5));
      compared++;
    }
    expect(compared).toBeGreaterThan(4);
  }, 20_000);

  it('so it flies to a rock someone else has emptied, and thinks again once it sees', () => {
    const state = rivals(4);
    const target = () => {
      const errand = (state.corps[0].bot as Mind | null)?.errand;
      if (errand?.kind !== 'mine') return null;
      const find = state.corps[0].finds.find((f) => f.id === errand.deposit);
      const hull = state.hulls.find((h) => h.owner === 0)!;
      return find && !find.live && distance(find.x, find.y, hull.x, hull.y) > 60 * CELL ? find : null;
    };
    // Wait until it heads for a rock it remembers but cannot see right now.
    while (!target() && state.tick < 20_000) step(state);
    const find = target()!;
    expect(find).toBeTruthy();
    const taken = structuredClone(state);
    const rock = taken.deposits.find((d) => d.id === find.deposit)!;
    rock.stock.forEach((n, g) => (taken.ledger.departed[g] += n));
    taken.deposits = taken.deposits.filter((d) => d !== rock);
    // Side by side, both ships do exactly the same until one of them sees that the rock is gone.
    const sees = () => !taken.corps[0].finds.some((f) => f.deposit === find.deposit);
    const errand = (s: State) => (s.corps[0].bot as Mind).errand;
    let together = 0;
    while (!sees()) {
      step(state);
      step(taken);
      if (sees()) break;
      expect(errand(taken)).toEqual(errand(state));
      expect(together++).toBeLessThan(3000);
    }
    expect(together).toBeGreaterThan(20);
    play(taken, 30);
    expect(errand(taken)).not.toMatchObject({ kind: 'mine', deposit: find.id });
  }, 20_000);

  it('and more ideas a look is all that skill changes', () => {
    const state = play(rivals(5, 1), 600);
    const view = viewFor(state, 0);
    const mind = structuredClone(state.corps[0].bot as Mind);
    for (const skill of ['easy', 'normal', 'hard'] as const) {
      const other = newMatch({ match: 'x', seed: 5, skill, players: [{ name: 'Rival 0', human: false }] });
      const start = newMatch({
        match: 'x',
        seed: 5,
        skill: 'normal',
        players: [{ name: 'Rival 0', human: false }],
      });
      expect({ ...other, skill: 'normal' }).toEqual(start);
      expect(decide(structuredClone(view), structuredClone(mind), () => 0.5, skill)).toBeInstanceOf(Array);
    }
  });
});

describe('a rival gets out of a jam', () => {
  const works = {
    name: 'Works',
    modules: [
      ...walk(1, 0, 12),
      put('cabin', 0, 0),
      put('airlock', 13, 1),
      put('reactor', 0, 2),
      put('quarters', 2, 2),
      put('advancedElectronics', 4, 2),
      put('electronics', 7, 2),
      put('systems', 9, 2),
      put('largeHold', 3, -1),
      put('miner', 11, 0, 3),
    ],
  };
  const bench = () => {
    const t = table({ seats: 1 });
    const hull = t.spawn(0, works, 200_000, 0);
    const mind = newMind();
    mind.ship = 2;
    const part = (type: string) => hull.parts.find((p) => p.type === type)!;
    /** Asks for recipes with a bill of our choice, as if the rest of the works were done. */
    const look = (bill: Parameters<typeof bag>[0]) => {
      const s = survey(viewFor(t.state, 0), mind)!;
      s.project = bag(bill);
      s.sites = [];
      const orders: Orders = ordersFor(s, mind);
      return recipes(s, mind, orders);
    };
    return { t, hull, mind, part, look };
  };

  it('when two factories each hold what the other one lacks', () => {
    const { t, hull, mind, part, look } = bench();
    const [batteries, controls] = [part('advancedElectronics'), part('electronics')];
    const fill = (bin: number[], stock: Parameters<typeof bag>[0]) => {
      const goods = bag(stock);
      goods.forEach((n, g) => {
        bin[g] += n;
        t.state.ledger.start[g] += n;
      });
    };
    // Enough for one battery batch and one control batch, but split the wrong way.
    batteries.factory!.good = indexOf.battery;
    fill(batteries.input!, { wire: 4, coolant: 1, polymer: 1, wafer: 2 });
    controls.factory!.good = indexOf.control;
    fill(controls.input!, { polymer: 2, wafer: 1 });
    const bill = { control: 2, battery: 1 };
    let resting: number | null = null;
    for (let i = 0; i < 30 && resting === null; i++) {
      for (const command of look(bill)) {
        expect(perform(t.state, 0, command)).toMatchObject({ ok: true });
        if (command.type === 'setRecipe' && !command.good) resting = command.module;
      }
      t.run(10);
    }
    expect(resting).not.toBeNull();
    // Robots carry the goods back, and the other factory gets to work.
    t.until(() => {
      if (t.state.tick % 10 === 0) for (const command of look(bill)) perform(t.state, 0, command);
      return batteries.factory!.left || controls.factory!.left;
    }, 900);
    expect(mind.jam).toBeNull();
    expect(hull.parts.length).toBe(works.modules.length);
  });

  it('when a stock limit is one batch short of what it needs', () => {
    const { t, part, look } = bench();
    const { factory } = part('systems');
    factory!.good = indexOf.core;
    factory!.limit = 3;
    t.give(0, { core: 3, steel: 6, control: 4, exchanger: 4, battery: 2, stellium: 2 }, t.hull(0, 2));
    const order = look({ core: 4 }).find((c) => c.type === 'setRecipe' && c.good === 'core');
    expect(order).toMatchObject({ limit: 4 });
  });

  it('and never builds so far out that an arm cannot reach a rock or an airlock the depot', () => {
    const t = table({ seats: 1 });
    const { state } = t;
    const starter = state.hulls[0];
    const dice = { grow: 1 };
    const menu = [
      'smallHold',
      'miner',
      'reactor',
      'quarters',
      'thruster',
      'largeHold',
      'electronics',
    ] as const;
    for (let ship = 0; ship < 3; ship++) {
      const modules = starter.parts.map(({ type, x, y, rot }) => put(type, x, y, rot));
      for (let i = 0; i < 60; i++) {
        const type = menu[Math.floor(roll(dice, 'grow') * menu.length)];
        const { pivot } = starter;
        modules.push(...(fit({ modules: { ...modules } as never, pivot }, type, state.project) ?? []));
      }
      const hull = t.spawn(0, { name: 'Grown', modules }, 0, 0);
      const arms = hull.parts.filter((p) => p.type === 'miner');
      for (const units of [6, 25, 45, 72, 280]) {
        const rock = { x: 90_000, y: -120_000, radius: rockRadius(units) };
        Object.assign(hull, besideDeposit(hull, rock, { x: 0, y: 150_000 }));
        for (const arm of arms) expect(inRange(hull, arm, { ...rock } as Deposit)).toBe(true);
      }
      Object.assign(hull, berth(state, hull));
      state.topology++;
      expect(inReach(state, hull)).toBe(true);
      state.hulls = [starter];
    }
  }, 20_000);
});
