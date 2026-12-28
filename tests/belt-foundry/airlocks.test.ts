import { describe, expect, it, vi } from 'vitest';
import { BOT_RANGE, CELL, PACE, PACKET, inspect, type Good, type Placed } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { cellNumbers, defOf, doorstep, hullOf, sound } from '../../src/games/belt-foundry/core/hull';
import { calm, stand, timeTo, worldOf } from '../../src/games/belt-foundry/core/moves';
import { hallwaysOf } from '../../src/games/belt-foundry/shared/layout';
import { stepsBetween, walkTo } from '../../src/games/belt-foundry/core/floor';
import { FLIGHT } from '../../src/games/belt-foundry/core/rules';
import { crewOf, piloted } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { stored } from '../../src/games/belt-foundry/core/store';
import { Scene, at, g } from './scene';
import { SHIP, column, hallAt, row, shoot, side } from './two-halves';

vi.setConfig({ testTimeout: 30_000 });

const WEST = 0, EAST = 2;
const nth = (hull: Hull, type: Part['type'], n = 0) => hull.parts.filter((p) => p.type === type)[n];
/** Everything wrong with a design. These ships have storage rooms of 3 by 2, which saved ships keep and nobody builds any more. */
const faults = (modules: readonly Placed[]) => inspect(modules).issues.filter((i) => !(i.code === 'oldRoom' && modules[i.at!].type === 'storage'));
const lockOf = (hull: Hull, side: 'west' | 'east') => hull.parts.find((p) => p.type === 'airlock' && p.x < 0 === (side === 'west'))!;

function scene(modules: readonly Placed[] = SHIP, goods: [room: number, good: Good, n: number][] = []) {
  const s = new Scene();
  const { state } = s;
  const hull = s.ship(modules);
  Object.assign(hull, { x: 0, y: 330 * CELL, heading: 700, collect: false });
  s.strip(hull);
  for (const [room, good, n] of goods) {
    const { store } = nth(hull, 'storage', room);
    for (let left = n, i = store!.indexOf(null); left > 0; left -= 20, i++) store![i] = [g(good), Math.min(20, left)];
    state.ledger.start[g(good)] += n;
  }
  s.check();
  return { s, state, hull };
}
/** With the middle corridor gone and nothing aboard to build it again. */
function cut(goods: [room: number, good: Good, n: number][] = [], modules: readonly Placed[] = SHIP) {
  const all = scene(modules, goods);
  shoot(all.state, all.hull, hallAt(all.hull, 0)!);
  return all;
}
/** Goods lie only where the player lets them: this one moves out of a room. */
function clear(hull: Hull, room: number) {
  nth(hull, 'storage', room).allow = [];
  hull.revision++;
}
const outside = (state: State, hull: Hull) => crewOf(state, hull).filter((b) => b.at.on === 'space');

/**
 * Goes on for a while and follows every bot of the ship. Nobody jumps: outside they fly no faster than bots do, and they
 * come and go only at an airlock that is whole. Returns how often somebody went out.
 */
function follow({ s, state, hull }: ReturnType<typeof scene>, ticks: number, done = () => false) {
  let trips = 0;
  const was = new Map(crewOf(state, hull).map((b) => [b.id, { on: b.at.on, at: worldOf(state, b), hands: b.n }]));
  for (let i = 0; i < ticks && !done(); i++) {
    step(state);
    if (i % 20 === 0) s.check();
    for (const bot of crewOf(state, hull)) {
      const old = was.get(bot.id)!,
        at = worldOf(state, bot);
      if (bot.at.on === 'space' || old.on === 'space') {
        const speed = (FLIGHT + Math.sqrt(hull.vx ** 2 + hull.vy ** 2)) / 10;
        // A step in or out is no longer than to the cell in front of the door and a half.
        expect(Math.hypot(at.x - old.at.x, at.y - old.at.y), `bot ${bot.id} at ${state.tick}`).toBeLessThanOrEqual(speed + (bot.at.on === old.on ? 2 : 1.7 * CELL));
      }
      if (bot.at.on !== old.on) {
        const door = bot.at.on === 'space' ? bot.at.from : old.at;
        expect(hull.parts.some((p) => p.type === 'airlock' && p.hp * 10 >= defOf(p).integrity * 3 && Math.hypot(doorstep(hull, p).x - door.x, doorstep(hull, p).y - door.y) < 1.7 * CELL), 'at an airlock').toBe(true);
        if (bot.at.on === 'space') trips++;
      }
      was.set(bot.id, { on: bot.at.on, at, hands: bot.n });
    }
  }
  return trips;
}

describe('a way inside, however long', () => {
  /** A horseshoe. Its ends have airlocks that face each other, three cells apart. The way inside is long. */
  const HORSESHOE: Placed[] = [
    ...row(0, -3, 3), ...column(-3, -16, -1), ...column(3, -16, -1),
    at('quarters', -5, 1), at('command', -2, 1), at('reactor', 0, 1),
    at('storage', -6, -16), at('storage', 4, -16), at('airlock', -2, -16), at('airlock', 2, -16, 2),
  ];
  it('is taken although the way outside is much shorter', () => {
    expect(faults(HORSESHOE)).toEqual([]);
    const all = scene(HORSESHOE, [[0, 'copper', 60]]);
    const { state, hull } = all;
    const [from, to] = [nth(hull, 'storage', 0), nth(hull, 'storage', 1)];
    const [a, b] = hull.parts.filter((p) => p.type === 'airlock').map((p) => doorstep(hull, p));
    const inside = stepsBetween(hull, from, to) * PACE,
      flight = (stepsBetween(hull, from, nth(hull, 'airlock', 0)) + stepsBetween(hull, nth(hull, 'airlock', 1), to)) * PACE + Math.hypot(a.x - b.x, a.y - b.y) / (FLIGHT / 10);
    expect(inside).toBeGreaterThan(100);
    expect(flight).toBeLessThan(inside / 4);
    // What the plan says is what happens.
    const [cell] = cellNumbers(from);
    const spot = { on: 'hull' as const, hull: hull.id, path: [[(cell % 64) - 32 + 0.5, Math.floor(cell / 64) - 32 + 0.5]] as [number, number][], start: state.tick };
    expect(timeTo(state, spot, { hull: hull.id, part: to.id })).toBe(walkTo(hull, to)[cell] * PACE);
    clear(hull, 0);
    expect(follow(all, 2500, () => stored(to, g('copper')) === 60 && crewOf(state, hull).every((o) => !o.job || o.job.task === 'operate'))).toBe(0);
    expect(stored(to, g('copper'))).toBe(60);
  });
  it('brings everything of a whole ship, and no bot goes out for that', () => {
    const all = scene(SHIP, [[WEST, 'copper', 60], [WEST, 'steel', 20]]);
    clear(all.hull, WEST);
    clear(all.hull, WEST + 1);
    expect(follow(all, 1500)).toBe(0);
    expect(stored(nth(all.hull, 'storage', EAST), g('copper')) + stored(nth(all.hull, 'storage', EAST + 1), g('copper'))).toBe(60);
  });
  it('is taken again as soon as the corridor is back', () => {
    const all = cut([[EAST, 'steel', 20], [WEST, 'copper', 200]]);
    const { s, state, hull } = all;
    // Steel for it lies across the gap, so somebody has to go out.
    s.until(() => outside(state, hull).length, 300);
    s.until(() => hallAt(hull, 0), 900);
    s.until(() => !outside(state, hull).length, 200);
    clear(hull, WEST);
    clear(hull, WEST + 1);
    expect(follow(all, 1500)).toBe(0);
    expect(stored(nth(hull, 'storage', EAST), g('copper')) + stored(nth(hull, 'storage', EAST + 1), g('copper'))).toBe(200);
  });
});

describe('a ship in two pieces with an airlock in each', () => {
  it('has goods carried across, whole and once, and everybody home again', () => {
    const all = cut([[WEST, 'copper', 60]]);
    const { state, hull } = all;
    clear(hull, WEST);
    clear(hull, WEST + 1);
    const trips = follow(all, 2500, () => state.tick > 60 && crewOf(state, hull).every((b) => b.job?.task === 'operate' || (!b.job && side(b, hull) === 'west')) && !stored(nth(hull, 'storage', WEST), g('copper')));
    expect(trips).toBeGreaterThan(10);
    expect(stored(nth(hull, 'storage', EAST), g('copper')) + stored(nth(hull, 'storage', EAST + 1), g('copper'))).toBe(60);
    // Whoever is over there now runs the radar or brings it energy. Without it everybody goes home.
    for (const b of crewOf(state, hull)) if (side(b, hull) !== 'west') expect(['operate', 'energy']).toContain(b.job?.task);
    nth(hull, 'radar').on = false;
    hull.revision++;
    all.s.run(400);
    expect(crewOf(state, hull).map((b) => side(b, hull))).toEqual(crewOf(state, hull).map(() => 'west'));
    expect(crewOf(state, hull).every((b) => b.home === hull.id)).toBe(true);
    expect(state.piles).toEqual([]);
  });
  it('gets energy and an operator to a module that is cut off', () => {
    const all = cut();
    const { s, state, hull } = all;
    const radar = nth(hull, 'radar');
    s.drain(radar);
    s.until(() => radar.energy >= PACKET / 2 && s.module(hull, radar).staff!.have === 1, 900);
    expect(s.module(hull, radar).status.blockers).toEqual([]);
    expect(state.corps[0].bots.some((b) => b.job?.task === 'operate' && side(b, hull) === 'east')).toBe(true);
  });
  it('is joined again with steel that lies on the side where nobody lives', () => {
    const { s, state, hull } = cut([[EAST, 'steel', 20]]);
    expect(s.until(() => hallAt(hull, 0), 900)).toBeLessThan(600);
    s.until(() => !hull.ghosts.length && !outside(state, hull).length, 600);
  });
  it('uses what corridors lead to before anything across the gap', () => {
    // Steel on both sides. The gap is mended from the near side.
    const all = cut([[WEST, 'steel', 20], [EAST, 'steel', 20]]);
    const { state, hull } = all;
    nth(hull, 'radar').on = false;
    hull.revision++;
    expect(follow(all, 600, () => !!hallAt(hull, 0))).toBe(0);
    expect(stored(nth(hull, 'storage', EAST), g('steel'))).toBe(20);
    // A room with space on this side comes before one across the gap that suits better.
    const store = cut([[WEST, 'copper', 40], [EAST, 'copper', 20]]);
    nth(store.hull, 'radar').on = false;
    clear(store.hull, WEST);
    expect(follow(store, 900)).toBe(0);
    expect(stored(nth(store.hull, 'storage', WEST + 1), g('copper'))).toBe(40);
    expect(state.piles).toEqual([]);
  });
  it('takes energy from a reactor down the corridor before a battery room across the gap', () => {
    const modules = [...SHIP, at('batteryRoom', 4, 1)];
    expect(faults(modules)).toEqual([]);
    const all = cut([], modules);
    const { s, state, hull } = all;
    const battery = nth(hull, 'batteryRoom'),
      reactor = nth(hull, 'reactor'),
      command = nth(hull, 'command');
    nth(hull, 'radar').on = false;
    battery.on = true;
    const full = defOf(battery).battery!.store;
    state.ledger.energyMade += full - battery.energy;
    battery.energy = full;
    reactor.energy = Math.max(reactor.energy, 3 * PACKET);
    s.drain(command);
    hull.revision++;
    const trips = follow(all, 200, () => command.energy > 0);
    expect(command.energy).toBeGreaterThan(0);
    expect(trips).toBe(0);
    expect(battery.energy).toBe(full);
  });
});

describe('no way across', () => {
  /** Nobody goes out, and the room says that no bot gets there. */
  const stays = (all: ReturnType<typeof scene>, ticks = 400) => {
    const { s, hull } = all;
    expect(follow(all, ticks)).toBe(0);
    expect(s.module(hull, nth(hull, 'radar')).status.blockers[0]).toEqual({ code: 'unreachable' });
  };
  it('without an airlock on the other side', () => {
    stays(cut([[EAST, 'steel', 20]], SHIP.filter((m) => !(m.type === 'airlock' && m.x > 0))));
  });
  it('through an airlock that is broken, on either side, until it is mended', () => {
    for (const which of ['west', 'east'] as const) {
      const all = cut();
      const lock = lockOf(all.hull, which);
      lock.hp = 20;
      all.hull.revision++;
      // The bots mend the one on their own side, and use it from then on. They do not get to the other one.
      for (let i = 0; i < 400 && !sound(lock); i++) {
        const trips = follow(all, 1);
        if (!sound(lock)) expect(trips, which).toBe(0);
      }
      expect(sound(lock), which).toBe(which === 'west');
      lock.hp = defOf(lock).integrity;
      all.hull.revision++;
      expect(follow(all, 600), which).toBeGreaterThan(0);
    }
  });
  it('farther than bots fly', () => {
    const long = (n: number): Placed[] => [
      ...row(0, -n, n),
      at('quarters', -7, -2), at('command', -4, -2), at('reactor', -2, -2), at('airlock', -n - 1, 0, 2), at('storage', -7, 1), at('storage', -4, 1),
      at('plating', -1, 1), at('plating', 0, 1), at('storage', 1, -2), at('radar', 5, -1), at('storage', 1, 1), at('airlock', n + 1, 0),
    ];
    // The points in front of the doors are 2n + 4 cells apart.
    expect(follow(cut([], long(20)), 600)).toBeGreaterThan(0);
    expect((2 * 21 + 4) * CELL).toBeGreaterThan(BOT_RANGE);
    stays(cut([], long(21)));
  });
  it('to the seat of the pilot while the ship drifts fast, but soon after, because it slows down by itself', () => {
    const { command, others } = { command: SHIP.find((m) => m.type === 'command')!, others: SHIP.filter((m) => m.type !== 'command') };
    const modules = [...others, { ...command, x: 5, y: 1 }];
    expect(faults(modules)).toEqual([]);
    const all = scene(modules);
    const { s, state, hull } = all;
    s.until(() => piloted(state, hull), 300);
    shoot(state, hull, hallAt(hull, 0)!);
    // Everybody is at home when it breaks.
    for (const bot of crewOf(state, hull)) {
      bot.job = null;
      stand(state, bot, hull, cellNumbers(nth(hull, 'quarters'))[0]);
    }
    Object.assign(hull, { vx: 12 * CELL, vy: 0 });
    s.run(10);
    expect(piloted(state, hull)).toBe(false);
    expect(outside(state, hull)).toEqual([]);
    // With 0.22.9 drag, coasting from 12 to 2.5 cells/s takes about 103 seconds.
    // Nobody may go out early. Bound crew response separately from the coast.
    const coast = s.until(() => {
      if (calm(hull)) return true;
      expect(outside(state, hull)).toEqual([]);
      expect(piloted(state, hull)).toBe(false);
      return false;
    }, 1100);
    expect(10 + coast).toBeGreaterThan(1000);
    expect(10 + coast).toBeLessThan(1070);
    expect(s.until(() => piloted(state, hull), 300)).toBeLessThan(250);
  });
  it('from a ship that flies, but once it is slow again', () => {
    const all = cut();
    const { s, state, hull } = all;
    const push = () => Object.assign(hull, { vx: 4 * CELL, vy: 0 });
    for (let i = 0; i < 200; i++) {
      push();
      s.run(1);
      expect(outside(state, hull)).toEqual([]);
    }
    push();
    expect(s.module(hull, nth(hull, 'radar')).status.blockers[0]).toEqual({ code: 'unreachable' });
    Object.assign(hull, { vx: 0, vy: 0 });
    s.until(() => outside(state, hull).length, 100);
  });
});

describe('when something happens on the way', () => {
  /** A bot outside with copper for the other half. */
  function halfway() {
    const all = cut([[WEST, 'copper', 60]]);
    const { s, state, hull } = all;
    nth(hull, 'radar').on = false;
    clear(hull, WEST);
    clear(hull, WEST + 1);
    s.until(() => outside(state, hull).some((b) => b.n), 600);
    return { ...all, bot: outside(state, hull).find((b) => b.n)! };
  }
  it('brings its load back when the airlock it flies to is shot', () => {
    const all = halfway();
    const { s, state, hull, bot } = all;
    shoot(state, hull, lockOf(hull, 'east'));
    s.until(() => bot.at.on === 'hull' && !bot.n, 600);
    expect(side(bot, hull)).toBe('west');
    s.run(300);
    expect(outside(state, hull)).toEqual([]);
    s.check();
  });
  it('gets in on the other side when the airlock it came from is shot, and home when that is back', () => {
    const { s, state, hull, bot } = halfway();
    shoot(state, hull, lockOf(hull, 'west'));
    s.until(() => bot.at.on === 'hull' && !bot.n, 600);
    expect(side(bot, hull)).toBe('east');
    s.run(300);
    expect(side(bot, hull)).toBe('east');
    s.give(hull, { steel: 20, polymer: 10 });
    s.until(() => crewOf(state, hull).every((b) => b.job?.task === 'operate' || side(b, hull) === 'west'), 3000);
  });
  it('catches up when the ship starts to fly', () => {
    const { s, hull, bot } = halfway();
    for (let i = 0; i < 300 && bot.at.on === 'space'; i++) {
      Object.assign(hull, { vx: 6 * CELL, vy: 2 * CELL });
      s.run(1);
    }
    expect(side(bot, hull)).not.toBe('out');
  });
  it('goes on the same when it is saved while somebody is outside', () => {
    const { s, state } = halfway();
    for (const wait of [0, 7, 40]) {
      s.run(wait);
      const [saved, copy] = [0, 1].map(() => JSON.parse(JSON.stringify(state)) as State);
      for (let i = 0; i < 400; i++) step(saved);
      for (let i = 0; i < 400; i++) step(copy);
      expect(hashOf(saved)).toBe(hashOf(copy));
    }
  });
});

describe('two ships', () => {
  it('of one player still trade through their airlocks, and bots go home', () => {
    const { s, state, hull } = scene(SHIP, [[WEST, 'copper', 40]]);
    const other = s.ship(SHIP);
    Object.assign(other, { x: 0, y: 350 * CELL, heading: 0, collect: false });
    s.strip(other);
    s.ok({ type: 'transfer', from: hull.id, to: other.id, goods: { copper: 40 } } as never);
    s.until(() => s.stock(other, 'copper') === 40, 1500);
    s.until(() => crewOf(state, hull).every((b) => b.at.on === 'hull' && b.at.hull === hull.id), 600);
  });
  it('of one player: goods also get into and out of a part that is cut off', () => {
    const { s, state, hull } = cut([[EAST, 'copper', 20]]);
    nth(hull, 'radar').on = false;
    const other = s.ship(SHIP);
    Object.assign(other, { x: 0, y: 350 * CELL, heading: 0, collect: false });
    s.strip(other);
    s.ok({ type: 'transfer', from: hull.id, to: other.id, goods: { copper: 20 } } as never);
    s.until(() => s.stock(other, 'copper') === 20, 1500);
    s.until(() => crewOf(state, hull).every((b) => side(b, hull) === 'west'), 900);
  });
  it('of two players: nobody ever boards the other one', () => {
    const s = new Scene({ players: 2 });
    const { state } = s;
    const ships = [0, 1].map((seat) => {
      const hull = s.ship(SHIP, { seat });
      Object.assign(hull, { x: 0, y: (330 + 12 * seat) * CELL, heading: 0 });
      return hull;
    });
    for (const hull of ships) shoot(state, hull, hallAt(hull, 0)!);
    let out = 0;
    for (let i = 0; i < 900; i++) {
      s.run(1);
      for (const corp of state.corps)
        for (const { at } of corp.bots) {
          if (at.on === 'hull') expect(hullOf(state, at.hull)!.owner).toBe(corp.seat);
          out += Number(at.on === 'space');
        }
    }
    expect(out).toBeGreaterThan(0);
  });
});

it('the builder says how bots get to a part without a corridor', () => {
  const codes = (modules: Placed[]) => new Set(faults(modules).map((i) => i.code));
  const gap = SHIP.filter((m) => !(m.type === 'corridor' && m.x === 0));
  expect(codes(gap)).toEqual(new Set(['byAirlock']));
  // With storage rooms of today it can be built like that.
  const today = gap.map((m) => (m.type === 'storage' ? { ...m, type: 'smallStorage' as const } : m));
  expect(codes(today)).toEqual(new Set(['byAirlock']));
  expect(inspect(today).buildable).toBe(true);
  expect(hallwaysOf(gap).map((h) => [h.main, h.outside])).toEqual([[true, false], [false, true]]);
  expect(codes(gap.filter((m) => !(m.type === 'airlock' && m.x > 0)))).toEqual(new Set(['cutOff']));
});
