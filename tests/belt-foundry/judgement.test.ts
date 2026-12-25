import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CELL,
  GOODS,
  PROJECT,
  STARTER,
  bomOf,
  distance,
  type ModuleType,
  type Placed,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { bag, indexOf, pour } from '../../src/games/belt-foundry/core/bag';
import { decide } from '../../src/games/belt-foundry/core/bots';
import { errand, ordersFor } from '../../src/games/belt-foundry/core/bots/foreman';
import { fit } from '../../src/games/belt-foundry/core/bots/fit';
import { forecast } from '../../src/games/belt-foundry/core/bots/forecast';
import { newMind, type Mind } from '../../src/games/belt-foundry/core/bots/mind';
import { searchTimes } from '../../src/games/belt-foundry/core/bots/fog';
import { revive } from '../../src/games/belt-foundry/core/bots/revive';
import { charted, dearth, scout } from '../../src/games/belt-foundry/core/bots/scout';
import { STYLE_NAMES } from '../../src/games/belt-foundry/core/bots/styles';
import { outlookOf, survey } from '../../src/games/belt-foundry/core/bots/survey';
import { trace, type Thought } from '../../src/games/belt-foundry/core/bots/trace';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { hasCommand, partCentre, planOf, working } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { inReach } from '../../src/games/belt-foundry/core/paths';
import { roll } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Deposit, Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { table } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

type Table = ReturnType<typeof table>;

/**
 * Seat 0 is a rival with a ship of its own making, seat 1 a player who does
 * nothing. The only rocks are the ones a test puts there.
 */
function scene(extra: ModuleType[], { x = 0, y = 200 * CELL } = {}) {
  const state = newMatch({
    match: 'scene',
    seed: 5,
    skill: 'normal',
    players: [
      { name: 'Rival', human: false, style: 'mixed' },
      { name: 'Ann', human: true },
    ],
  });
  for (const { stock } of state.deposits) stock.forEach((n, g) => (state.ledger.departed[g] += n));
  state.deposits = [];
  state.arrivals = [];
  for (const corp of state.corps) corp.finds = [];
  const t = table({ state });
  const modules: Placed[] = [...STARTER.modules];
  const { pivot } = state.hulls[0];
  for (const type of extra)
    modules.push(...(fit({ modules: { ...modules } as never, pivot }, type, state.project) ?? []));
  const hull = t.spawn(0, { name: 'Works', modules }, x, y);
  const mind = newMind();
  mind.ship = 2;
  state.corps[0].bot = mind;
  const look = () => survey(viewFor(state, 0), mind)!;
  return { t, state, hull, mind, look };
}
/** Puts a rock somewhere, with its ore in the ledger. */
function rock(t: Table, stock: Stock, x: number, y: number): Deposit {
  const { state } = t;
  const goods = bag(stock);
  goods.forEach((n, g) => (state.ledger.arrived[g] += n));
  const deposit: Deposit = {
    ...structuredClone(SAMPLE),
    id: Math.max(0, ...state.deposits.map((d) => d.id)) + 1,
    x,
    y,
    stock: goods,
  };
  state.deposits.push(deposit);
  return deposit;
}
const SAMPLE = newMatch({
  match: 'sample',
  seed: 5,
  skill: 'normal',
  players: [{ name: 'A', human: true }],
}).deposits.find((d) => d.leaves === null)!;
const built = (hull: Hull, type: ModuleType) =>
  hull.parts.some((p) => p.type === type && p.phase === 'built');
const projectParts = (state: State) => {
  const parts = bag();
  for (const type of PROJECT) pour(parts, bag(bomOf(type, state.project)));
  return parts;
};
const stockOf = (goods: readonly number[]): Stock =>
  Object.fromEntries(goods.flatMap((n, g): [string, number][] => (n ? [[GOODS[g], n]] : [])));

describe('a rival that lost its only', () => {
  const FLEET: ModuleType[] = ['largeHold', 'metalworks', 'electronics', 'mechanical', 'lightCannon'];
  const smash = ({ t, hull }: ReturnType<typeof scene>, type: ModuleType, far: number) => {
    const part = hull.parts.find((p) => p.type === type)!;
    const { x, y } = partCentre(hull, part);
    hurt(t.state, hull, part, 9999, { x, y: y - far * CELL });
  };

  it.each(['cabin', 'reactor', 'thruster'] as const)(
    '%s gets the parts for a new one out of modules it can do without',
    (type) => {
      const s = scene(FLEET);
      const { t, state, hull } = s;
      // Nothing on board has the exchanger that a reactor takes.
      if (type === 'reactor') t.give(0, { exchanger: 1 }, hull);
      // What is left of it floats too far away for any arm.
      smash(s, type, 120);
      const kinds: ModuleType[] = type === 'thruster' ? ['thruster', 'smallThruster'] : [type];
      const goes = () =>
        type === 'cabin' ? hasCommand(hull) : hull.parts.some((p) => kinds.includes(p.type) && working(p));
      expect(goes()).toBe(false);
      t.until(goes, 3000);
      expect(built(hull, 'lightCannon')).toBe(false);
      for (const kept of ['quarters', 'miner', 'largeHold'] as const) expect(built(hull, kept)).toBe(true);
      // It takes no more apart than it has to.
      t.run(300);
      expect(hull.parts.filter((p) => p.phase === 'removing')).toEqual([]);
      expect(state.corps[0].conceded).toBe(false);
    },
    30_000,
  );

  it('cabin digs up its wreck when an arm reaches that, and keeps all of its modules', () => {
    const s = scene(FLEET);
    const { x, y } = planOf(s.hull).miners.map((m) => partCentre(s.hull, m))[0];
    const cabin = s.hull.parts.find((p) => p.type === 'cabin')!;
    hurt(s.state, s.hull, cabin, 9999, { x: x + 6 * CELL, y });
    const modules = s.hull.parts.length;
    s.t.until(() => hasCommand(s.hull), 3000);
    expect(s.hull.parts).toHaveLength(modules);
    expect(built(s.hull, 'lightCannon')).toBe(true);
  }, 30_000);
});

it('a rival takes nothing apart for parts that are on board, whoever has them', () => {
  const { t, state, hull, mind, look } = scene(['largeHold', 'lightCannon']);
  const cabin = hull.parts.find((p) => p.type === 'cabin')!;
  hurt(state, hull, cabin, 9999, { x: hull.x, y: hull.y - 120 * CELL });
  state.corps[0].human = true;
  // The steel is still in an arm. Robots fetch the rest from a hold.
  hull.parts.find((p) => p.type === 'miner')!.output![indexOf.steel] = 2;
  state.ledger.start[indexOf.steel] += 2;
  t.give(0, { control: 1, wire: 1 }, hull);
  t.until(() => {
    mind.wait.vital = 0;
    expect(revive(look(), mind)?.commands ?? []).toEqual([]);
    return built(hull, 'cabin');
  }, 600);
});

describe('a rival that looks for ore', () => {
  it('goes by what its ship can see right now, not by a radar without energy', () => {
    // It thinks about flying to this very spot, too.
    const { t, state, hull, mind, look } = scene(['smallRadar'], { x: 15 * CELL, y: 255 * CELL });
    expect(look().sight).toBe(110);
    const radar = hull.parts.find((p) => p.type === 'smallRadar')!;
    state.ledger.energyLost += radar.energy;
    radar.energy = 0;
    state.corps[0].human = true;
    // Long enough to lift the fog around the ship.
    t.run(10);
    const s = look();
    expect(s.sight).toBe(45);
    expect(scout(s, mind, ordersFor(s, mind))).toHaveLength(1);
    const { x, y } = mind.errand as Extract<Mind['errand'], { kind: 'scout' }>;
    expect(distance(hull.x, hull.y, x, y) / CELL).toBeGreaterThan(20);
  });

  it('expects little from a belt that it has seen almost all of', () => {
    const { state } = scene([]);
    const view = structuredClone(viewFor(state, 0));
    const before = searchTimes(view, 45, 6);
    view.map.fog.seen = view.map.fog.seen.map((row, i) => (i ? row.replace(/0/g, '1') : row));
    const after = searchTimes(view, 45, 6);
    before.forEach((time, g) => expect(after[g]).toBeGreaterThan(time * 2));
  });
});

describe('close to the end, a rival', () => {
  const YARD: ModuleType[] = ['largeHold', 'reactor', 'quarters', 'metalworks', 'lightCannon'];

  it('takes something apart when only the steel for a walkway is missing', () => {
    const { t, state, hull } = scene(YARD);
    t.give(0, stockOf(projectParts(state)), hull);
    t.until(() => PROJECT.every((type) => built(hull, type)), 4000);
    expect(built(hull, 'lightCannon')).toBe(false);
    // Everything that works for the project is still there.
    for (const type of ['cabin', 'reactor', 'quarters', 'thruster'] as const)
      expect(built(hull, type)).toBe(true);
  }, 30_000);

  /** Every part of the project is on board. Only the steel for a walkway is missing, and so is the ore for that. */
  const lacking = (options?: Parameters<typeof scene>[1]) => {
    const s = scene(['largeHold', 'reactor', 'quarters', 'metalworks'], options);
    s.t.give(0, stockOf(projectParts(s.state)), s.hull);
    return s;
  };

  it('looks for more ore when the last bit it knew of must be gone by now', () => {
    const { t, state, mind, look } = lacking();
    const [far, near] = [rock(t, { iron: 2 }, 0, 165 * CELL), rock(t, { iron: 2 }, 0, 235 * CELL)];
    t.run(4);
    // It has seen both. One of them was a moment ago, the other one long before that.
    const find = (d: Deposit) => state.corps[0].finds.find((f) => f.deposit === d.id)!;
    state.deposits = [];
    state.ledger.departed[indexOf.iron] += 4;
    const orders = () => ordersFor(look(), mind);
    const age = (seconds: number, ...finds: Deposit[]) => {
      for (const d of finds) Object.assign(find(d), { live: false, seen: state.tick - seconds * 10 });
    };
    age(10, near);
    age(5000, far);
    expect(charted(look(), mind)[indexOf.iron]).toBeGreaterThan(0.5);
    age(5000, near);
    expect(charted(look(), mind)[indexOf.iron]).toBe(0);
    expect(dearth(look(), mind, orders())[indexOf.iron]).toBeGreaterThan(0);
    // It neither waits for that rock nor flies there.
    mind.errand = { kind: 'idle', since: 0 };
    const [command] = errand(look(), mind, orders());
    expect(command).toMatchObject({ type: 'move' });
    expect(mind.errand).toMatchObject({ kind: 'scout' });
  });

  it('flies to every bit of ore it counts on, however little that is', () => {
    const { t, state, mind, look } = lacking();
    // One more iron makes a batch of steel.
    t.give(0, { carbon: 20, iron: 2 }, t.hull(0, 2));
    rock(t, { iron: 1 }, 0, 165 * CELL);
    t.run(4);
    const [find] = state.corps[0].finds;
    for (let seconds = 0; seconds < 1500; seconds += 25) {
      Object.assign(find, { live: seconds === 0, seen: state.tick - seconds * 10 });
      const s = look();
      const orders = ordersFor(s, mind);
      mind.errand = { kind: 'idle', since: 0 };
      const [command] = errand(s, mind, orders);
      const counts = charted(s, mind)[indexOf.iron] > 0;
      expect(command.type, `after ${seconds} s`).toBe(counts ? 'mine' : 'move');
      s.ship.route.length = 0;
    }
  });

  it('reckons in whole batches, so a single missing part is as much work as the two that come out', () => {
    const { mind, look } = scene(['largeHold', 'mechanical', 'metalworks', 'chemical']);
    const outlook = outlookOf(look(), mind);
    const finish = (n: number) => forecast({ ...outlook, project: bag({ exchanger: n }) }, []).finish;
    expect(finish(1)).toBeCloseTo(finish(2));
    expect(finish(3)).toBeGreaterThan(finish(2) + 1);
  });

  it('is not lured to the exchange by money that comes too late', () => {
    const { t, mind, look } = lacking();
    t.give(0, { wafer: 40, carbon: 10 }, t.hull(0, 2));
    rock(t, { iron: 30 }, 0, 165 * CELL);
    t.order(1, {
      type: 'placeOrder',
      kind: 'limit',
      side: 'buy',
      good: 'wafer',
      qty: 40,
      limit: 850,
      stop: null,
      maxSpend: null,
    });
    t.run(4);
    const choice = (finish: number) => {
      mind.finish = finish;
      mind.errand = { kind: 'idle', since: 0 };
      return errand(look(), mind, ordersFor(look(), mind))[0].type;
    };
    expect(choice(20)).toBe('mine');
    // With half an hour to go, forty wafers are worth the way.
    expect(choice(1800)).toBe('visitDepot');
  });

  it('stays on its way to the exchange, however slow its ship is', () => {
    const { t, state, hull, mind } = scene(['largeHold', 'reactor'], { y: 100 * CELL });
    t.give(0, { core: 1 });
    // As if it had set out more than three minutes ago.
    mind.errand = { kind: 'depot', since: -2000, loading: false };
    t.order(0, { type: 'visitDepot', ship: 2, queue: false });
    t.until(() => {
      if (!inReach(state, hull)) expect(mind.errand.kind).toBe('depot');
      return !state.accounts[0].stock[indexOf.core];
    }, 3000);
  }, 30_000);
});

describe('a rival does not waver', () => {
  const later = (state: State) => {
    for (let i = 0; i < 1800; i++) step(state);
    return state;
  };
  let state: State;
  beforeAll(() => {
    state = later(
      newMatch({ match: 'steady', seed: 9, skill: 'normal', players: [{ name: 'Rival', human: false }] }),
    );
  });

  it('between two plans while nothing changes', () => {
    const mind = structuredClone(state.corps[0].bot as Mind);
    const { crew } = structuredClone(mind);
    const view = viewFor(state, 0);
    const dice = { d: 7 };
    const plans: string[] = [];
    for (let i = 0; i < 120; i++) {
      decide(view, mind, () => roll(dice, 'd'), 'normal');
      // Its robots stand still in this view, and it should not hold that against them.
      mind.crew = structuredClone(crew);
      plans.push(mind.plan.join(' '));
    }
    expect(new Set(plans.slice(60)).size).toBe(1);
  });

  it('nor turns back from a rock because its plan has changed', () => {
    const { t, hull, mind, look } = scene(['smallHold', 'electronics', 'metalworks']);
    // Enough copper for some plans and too little for others, while the project needs far more.
    t.give(0, { iron: 12, copper: 8, silica: 8, ice: 6, carbon: 8, stellium: 2 }, hull);
    mind.finish = 3600;
    const [copper] = [rock(t, { copper: 30 }, 0, 165 * CELL), rock(t, { ice: 30 }, 0, 240 * CELL)];
    t.run(4);
    const find = t.state.corps[0].finds.find((f) => f.deposit === copper.id)!;
    mind.plan = ['chemical', 'mechanical'];
    mind.errand = { kind: 'mine', deposit: find.id, since: 0 };
    t.order(0, { type: 'mine', ship: 2, deposit: find.id, queue: false });
    t.state.corps[0].human = true;
    t.run(5);
    for (const plan of [['chemical'], ['smallRadar'], ['largeElectronics'], ['smallHold', 'largeHold']]) {
      mind.plan = plan as ModuleType[];
      const s = look();
      expect(errand(s, mind, ordersFor(s, mind)), plan.join(' ')).toEqual([]);
    }
    expect(mind.errand).toMatchObject({ kind: 'mine', deposit: find.id });
  });
});

it('a rival from a save without such opinions goes on playing', () => {
  const state = newMatch({
    match: 'old',
    seed: 9,
    skill: 'normal',
    players: [{ name: 'Rival', human: false }],
  });
  for (let i = 0; i < 50; i++) step(state);
  const old = JSON.parse(JSON.stringify(state)) as State;
  delete (old.corps[0].bot as Mind).mood;
  for (let i = 0; i < 50; i++) step(old);
  expect((old.corps[0].bot as Mind).mood).toMatchObject({ until: expect.any(Number) });
});

describe('a style', () => {
  const start = (seed: number) =>
    newMatch({
      match: 'styles',
      seed,
      skill: 'normal',
      players: Array.from({ length: 5 }, (_, i) => ({ name: 'Rival ' + i, human: false })),
    });
  const styles = (state: State) => state.corps.map((c) => (c.bot as Mind).style);

  it('is dealt to every rival at the start, by the seed alone', () => {
    const dealt = Array.from({ length: 12 }, (_, seed) => styles(start(seed + 1)));
    expect(dealt).toEqual(Array.from({ length: 12 }, (_, seed) => styles(start(seed + 1))));
    expect(new Set(dealt.flat())).toEqual(new Set(STYLE_NAMES));
    expect(new Set(dealt.map((d) => d.join())).size).toBeGreaterThan(8);
  });

  it('is nobody else’s business and gives nothing away for free', () => {
    const state = start(3);
    for (let i = 0; i < 20; i++) step(state);
    const sent = JSON.stringify(state.corps.map((c) => viewFor(state, c.seat)));
    for (const name of [...STYLE_NAMES, 'mood', 'plan"']) expect(sent).not.toContain(name);
    // Everyone starts with the same ship, cargo and cash, whatever the style.
    const { hulls, accounts, corps } = start(3);
    const ships = hulls.map((h) => JSON.stringify(h.parts.map((p) => [p.type, p.x, p.y, p.hold])));
    expect(new Set(ships).size).toBe(1);
    expect(new Set(corps.map((c) => accounts[c.seat].cash)).size).toBe(1);
  });
});

describe('in a match with others, rivals', () => {
  const thoughts: Thought[] = [];
  const deals: { seat: number; good: number; from: number; to: number; ends: number; sold: number }[] = [];
  let state: State;
  const start = () =>
    newMatch({
      match: 'market',
      seed: 12,
      skill: 'normal',
      players: STYLE_NAMES.slice(0, 3).map((style) => ({ name: style, human: false, style })),
    });
  beforeAll(() => {
    state = start();
    const open = new Map<number, (typeof deals)[number]>();
    trace.listen = (thought) => thoughts.push(thought);
    try {
      while (state.tick < 9000 && !state.result) {
        step(state);
        for (const { seat, bot } of state.corps) {
          const { deal } = bot as Mind;
          const now = open.get(seat);
          if (now && now.ends !== deal?.ends) {
            now.to = state.tick;
            open.delete(seat);
          }
          if (deal && !open.has(seat)) {
            const { good, ends } = deal;
            const entry = { seat, good, from: state.tick, to: Infinity, ends, sold: 0 };
            open.set(seat, entry);
            deals.push(entry);
          }
        }
      }
    } finally {
      trace.listen = null;
    }
    for (const d of deals)
      d.sold = state.accounts[d.seat].fills
        .filter((f) => f.side === 'sell' && f.good === d.good && f.tick >= d.from && f.tick <= d.to)
        .reduce((sum, f) => sum + f.qty, 0);
  }, 60_000);

  it('make goods for buyers and get them sold, or give the deal up in time', () => {
    const done = deals.filter((d) => d.to < Infinity);
    expect(done.length).toBeGreaterThan(2);
    expect(done.some((d) => d.sold)).toBe(true);
    for (const { to, ends } of done) expect(to).toBeLessThanOrEqual(ends + 10);
  });

  it('write down what they weighed, without that changing a thing', () => {
    expect(new Set(thoughts.map((t) => t.about))).toEqual(new Set(['plan', 'errand', 'deal', 'trade']));
    for (const { about, options, choice } of thoughts)
      if (about === 'errand' && choice?.startsWith('mine'))
        expect(options.map((o) => o.name)).toContain(choice);
    const quiet = start(),
      loud = start();
    trace.listen = () => {};
    while (loud.tick < 600) step(loud);
    trace.listen = null;
    while (quiet.tick < 600) step(quiet);
    expect(loud).toEqual(quiet);
  }, 20_000);
});
