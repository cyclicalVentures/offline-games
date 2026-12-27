import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  BLUEPRINTS,
  CELL,
  GOODS,
  GOOD_INFO,
  MODULES,
  RAW,
  TURN,
  addStock,
  bomOf,
  distance,
  expand,
  isProtected,
  projectTotal,
  type Good,
  type ModuleDef,
  type ModuleType,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { rockShape, runPhysics } from '../../src/games/belt-foundry/core/physics';
import { EMPTY, STONE, makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { FIRST_MAP, MAP, START_CARGO } from '../../src/games/belt-foundry/core/rules';
import type { Rock, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { problems } from '../../src/games/belt-foundry/core/audit';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { runWorld } from '../../src/games/belt-foundry/core/world';
import { ONE_STATION, Scene, UNARMED, at } from './scene';

vi.setConfig({ testTimeout: 180_000 });

const setup = (seed: number, people: number, rivals: number, practice = false) => ({
  match: 'm',
  seed,
  practice,
  players: Array.from({ length: people + rivals }, (_, i) => ({ name: 'C' + i, human: i < people })),
});
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y) / CELL;
const ore = (rocks: readonly Rock[]) => {
  const sum: Stock = {};
  for (const rock of rocks) oreIn(rock).forEach((n, g) => n && (sum[GOODS[g]] = (sum[GOODS[g]] ?? 0) + n));
  return sum;
};
const home = (s: State, seat: number) => s.rocks.filter((r) => apart(r, s.world.zones[seat]) <= s.world.zones[seat].radius / CELL);
const units = (goods: readonly number[]) => goods.reduce((a, b) => a + b, 0);
/** Reference value of the ore in some rocks. */
const price = (rocks: readonly Rock[]) => rocks.reduce((sum, r) => sum + oreIn(r).reduce((n, q, g) => n + q * GOOD_INFO[GOODS[g]].reference, 0), 0);
const MIDDLE = { x: 0, y: 0 };
const shared = (s: State) => s.rocks.filter((r) => r.kind === 'asteroid' && s.world.zones.every((z) => apart(r, z) > z.radius / CELL));
const tables: [people: number, rivals: number][] = [[1, 0], [2, 0], [1, 2], [4, 0], [2, 3], [3, 3], [4, 3], [4, 4]];

describe.each(tables)('the map for %i people and %i rivals', (people, rivals) => {
  const seats = people + rivals;
  const matches = [20001, 20002, 20003].map((seed) => newMatch(setup(seed, people, rivals)));

  it('is a quarter smaller, with zones that touch neither each other nor a station', () => {
    for (const { world } of matches) {
      expect(world.radius).toBe(0.75 * FIRST_MAP.radius);
      world.zones.forEach((zone, i) => {
        expect(zone.radius).toBe(MAP.zone);
        expect(apart(zone, MIDDLE)).toBeCloseTo(MAP.ring / CELL, 0);
        for (const station of world.stations) expect(apart(zone, station)).toBeGreaterThan((zone.radius + station.safe) / CELL + 140);
        for (const other of world.zones.slice(0, i)) expect(apart(zone, other)).toBeGreaterThan((2 * zone.radius) / CELL + 180);
      });
    }
  });

  it('has two stations opposite each other, and nobody has to go through the middle to get to one', () => {
    for (const { world } of matches) {
      const { stations, zones } = world;
      expect(stations).toHaveLength(2);
      expect(apart(stations[0], stations[1])).toBeCloseTo((2 * MAP.stations!.ring) / CELL, 0);
      expect(apart({ x: stations[0].x + stations[1].x, y: stations[0].y + stations[1].y }, MIDDLE)).toBeLessThan(0.01);
      expect(MAP.stations!.ring - MAP.stations!.safe).toBeGreaterThan(MAP.middle!.reach + 50 * CELL);
      for (const zone of zones) {
        const [near] = [...stations].sort((a, b) => apart(zone, a) - apart(zone, b));
        // Straight from the start to its nearest station, nothing comes near the bolts.
        for (let k = 0; k <= 20; k++) {
          const on = { x: zone.x + ((near.x - zone.x) * k) / 20, y: zone.y + ((near.y - zone.y) * k) / 20 };
          expect(apart(on, MIDDLE)).toBeGreaterThan(MAP.quasar!.reach / CELL + 30);
        }
      }
    }
  });

  it('has a station as near to one start as to the next, as far as two of them allow', () => {
    // From the least to the most, in cells, by the number of companies.
    const ways = [[], [468, 468], [604, 604], [270, 468], [398, 398], [270, 524], [270, 468], [270, 547], [308, 503]];
    for (const { world } of matches) {
      const near = world.zones.map((zone) => Math.min(...world.stations.map((s) => apart(zone, s))));
      expect([Math.min(...near), Math.max(...near)].map(Math.round)).toEqual(ways[seats]);
      // Turned any other way, it would be more uneven, or for one or two companies no better.
      const uneven = (turn: number) => {
        const [first] = world.zones;
        const base = Math.atan2(first.y, first.x) + turn;
        const spots = [0, Math.PI].map((side) => ({ x: Math.cos(base + side) * MAP.stations!.ring, y: Math.sin(base + side) * MAP.stations!.ring }));
        const far = world.zones.map((zone) => Math.min(...spots.map((s) => apart(zone, s))));
        return Math.max(...far) - Math.min(...far);
      };
      for (let k = 0; k < 90; k++) expect(uneven((k * Math.PI) / 90)).toBeGreaterThan(Math.max(...near) - Math.min(...near) - 0.1);
    }
  });

  it('has the same with the traders as with a single station, half of it at each', () => {
    const one = newMatch(setup(20001, people, rivals), ONE_STATION);
    const contracts = (s: State) => s.contracts.map(({ good, qty, price, announced, opens, closes }) => [good, qty, price, announced, opens, closes]);
    expect(one.contracts.length).toBeGreaterThan(0);
    // Not the factories, which come only with the map of today.
    const [then, now] = [one, matches[0]].map(({ accounts }) => accounts.filter((a) => a.kind !== 'firm'));
    expect(now).toHaveLength(then.length);
    now.forEach((account, i) => {
      expect(account.cash).toBe(then[i].cash);
      GOODS.forEach((_, k) => {
        const [here, there] = account.stock.map((stock) => stock[k]);
        expect(here + there).toBe(then[i].stock[0][k]);
        expect(Math.abs(here - there)).toBeLessThanOrEqual(1);
      });
    });
    expect(contracts(matches[0])).toEqual(contracts(one));
  });

  it('keeps every rock in the belt, off the stations and on one side of each zone, with room to fly between them', () => {
    for (const { world, rocks } of matches)
      for (const [i, rock] of rocks.entries()) {
        const { radius } = rockShape(rock);
        expect(distance(rock.x, rock.y, 0, 0) + radius).toBeLessThan(world.radius);
        for (const station of world.stations) expect(distance(rock.x, rock.y, station.x, station.y) - radius).toBeGreaterThan(station.safe);
        for (const zone of world.zones) expect(Math.abs(distance(rock.x, rock.y, zone.x, zone.y) - zone.radius)).toBeGreaterThan(radius);
        for (const other of rocks.slice(0, i))
          expect(distance(rock.x, rock.y, other.x, other.y) - radius - rockShape(other).radius, `${rock.id} and ${other.id}`).toBeGreaterThan(4 * CELL);
      }
  });

  it('has the best ore in the middle, behind the thickest rock, and more stellium there than anywhere else', () => {
    for (const s of matches) {
      const inside = s.rocks.filter((r) => r.kind === 'asteroid' && apart(r, MIDDLE) < MAP.middle!.reach / CELL);
      const outside = shared(s).filter((r) => !inside.includes(r));
      const value = (rocks: Rock[]) => price(rocks) / rocks.reduce((n, r) => n + units(oreIn(r)), 0);
      expect(value(inside)).toBeGreaterThan(1.2 * value(outside));
      const stellium = (rocks: Rock[]) => rocks.filter((r) => oreIn(r)[GOODS.indexOf('stellium')]).length;
      expect(stellium(inside)).toBeGreaterThan(stellium(outside));
      // Nobody has to go there: the project needs far less than lies outside.
      expect(stellium(outside)).toBeGreaterThanOrEqual(2);
      const most = Math.max(...BLUEPRINTS.map((bom) => expand(projectTotal(bom)).raw.stellium!));
      expect(ore(outside).stellium!).toBeGreaterThan(2 * most);
    }
  });

  it('gives every start the same at home: enough to begin with, too little for the project, and no stellium', () => {
    const list = (types: ModuleType[]) => types.reduce((sum, t) => addStock(sum, bomOf(t, { bom: BLUEPRINTS[0] })), {} as Stock);
    const begin = list(['fab1', 'reactor', 'command', 'airlock', 'radar', 'fab2']);
    const ship = list(['quarters', 'storage', 'drill', 'thruster', 'thruster', 'corridor', 'corridor', 'corridor', 'corridor', 'corridor', 'corridor']);
    const first = expand(begin, START_CARGO).raw,
      both = expand(addStock({ ...begin }, ship), START_CARGO).raw;
    for (const s of matches) {
      const [mine, ...others] = s.world.zones.map((_, seat) => ore(home(s, seat)));
      for (const other of others) expect(other).toEqual(mine);
      expect(mine.stellium).toBeUndefined();
      for (const g of RAW) {
        if (first[g]) expect(mine[g], 'to begin: ' + g).toBeGreaterThanOrEqual(3 * first[g]!);
        if (both[g]) expect(mine[g], 'with a second ship: ' + g).toBeGreaterThanOrEqual(1.4 * both[g]!);
        for (const bom of BLUEPRINTS) expect(mine[g] ?? 0, 'for the project: ' + g).toBeLessThan(expand(projectTotal(bom)).raw[g]!);
      }
    }
  });

  it('has some ore on the way from each start to a station, as far for one start as for the next', () => {
    matches.forEach((s) => {
      const free = shared(s);
      const sight = MODULES.command.sight! / CELL;
      // The ground between the starts: the same rocks once for each of them, at the same distances.
      const between = free.filter((r) => free.filter((o) => o.rows.join() === r.rows.join()).length === seats);
      if (seats > 1) expect(between).toHaveLength(4 * seats);
      const far = s.world.zones.map((zone) => {
        const station = [...s.world.stations].sort((a, b) => apart(zone, a) - apart(zone, b))[0];
        // Straight to the station with nothing but a command module.
        const [dx, dy] = [station.x - zone.x, station.y - zone.y];
        const seen = free.filter((r) => {
          const along = Math.max(0, Math.min(1, ((r.x - zone.x) * dx + (r.y - zone.y) * dy) / (dx ** 2 + dy ** 2)));
          return apart(r, { x: zone.x + dx * along, y: zone.y + dy * along }) <= sight;
        });
        expect(seen.length).toBeGreaterThan(0);
        return between.map((r) => apart(r, zone)).sort((a, b) => a - b);
      });
      for (const other of far) other.forEach((d, k) => expect(d).toBeCloseTo(far[0][k], 1));
    });
  });

  it('comes out the same from the same seed', () => {
    expect(newMatch(setup(20001, people, rivals))).toEqual(matches[0]);
  });
});

describe('the edge of a protected zone', () => {
  it.each([
    [-1, false],
    [1, true],
  ])('%i cells beyond it a ship can be shot at: %s', (beyond, open) => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    const zone = state.world.zones[1];
    expect(zone.radius).toBe(75 * CELL);
    // Both on the same circle around the zone, beside each other.
    const front = [...UNARMED.modules.filter((m) => m.type !== 'drill'), at('corridor', 2, 0), at('corridor', 2, -1), at('cannon', 3, 0)];
    const gunner = scene.ship(front, { seat: 0, cargo: { steel: 40 } }),
      target = scene.ship(UNARMED.modules, { seat: 1 });
    const far = zone.radius + beyond * CELL;
    Object.assign(target, { x: zone.x + far, y: zone.y, heading: TURN / 4 });
    Object.assign(gunner, { x: zone.x + zone.radius + 20 * CELL, y: zone.y + 22 * CELL, heading: 0 });
    for (const hull of state.hulls) hull.stance = 'hold';
    scene.run(80);
    expect([isProtected(state.world, target), isProtected(state.world, gunner)]).toEqual([!open, false]);
    const order = { type: 'attack', ship: gunner.id, target: target.id, module: target.parts.find((p) => p.type === 'smallStorage')!.id } as const;
    expect(scene.do(order)).toMatchObject(open ? { ok: true } : { ok: false, code: 'protected' });
    // And nobody fires out of a zone either.
    Object.assign(gunner, { x: zone.x + zone.radius - 3 * CELL, y: zone.y, route: [], target: null, vx: 0, vy: 0 });
    Object.assign(target, { x: zone.x + zone.radius + 24 * CELL, y: zone.y, vx: 0, vy: 0 });
    scene.run(4);
    const { fired } = structuredClone(state.ledger);
    scene.do(order);
    for (let i = 0; i < 60 && isProtected(state.world, gunner); i++) {
      scene.run(1);
      if (isProtected(state.world, gunner)) expect(state.ledger.fired).toEqual(fired);
    }
  });
});

describe('a match from before the belt got smaller', () => {
  /** Written the way it was then, with one depot. */
  const hash = ({ world: { radius, stations, zones }, rocks }: State) => {
    const old = [{ radius, depot: stations[0], zones }, rocks];
    return createHash('sha256').update(JSON.stringify(old)).digest('hex').slice(0, 16);
  };
  it('would be laid out as 0.15.0 did, and the practice game still is', () => {
    // Worked out with the code of 0.15.0 (e37830b).
    expect(hash(newMatch(setup(20001, 1, 0), FIRST_MAP))).toBe('61373eac24ae1a01');
    expect(hash(newMatch(setup(20002, 2, 1), FIRST_MAP))).toBe('2a29dbebcedd9f8d');
    expect(hash(newMatch(setup(20003, 4, 4), FIRST_MAP))).toBe('e59c1319b4adef44');
    expect(hash(newMatch(setup(1, 1, 0, true)))).toBe('26dafc6c80491d71');
    expect(hash(newMatch(setup(20001, 1, 0, true)))).toBe('1d4f133c8090ca99');
  });

  it('keeps its size, zones, rocks and explored places, also for a guest, and rocks still come in at its own edge', async () => {
    const table = openTable();
    await table.start({ seed: 20002, rivals: 1 }, (state) => {
      const { match } = state;
      // There were no factories then.
      delete state.firms;
      Object.assign(state, newMatch({ ...setup(20002, 2, 1), match }, FIRST_MAP), { match });
    });
    const state = () => (table.host as unknown as { authority: Authority }).authority.state;
    await table.advance(600);
    await table.host.close();
    const { store } = table.phones.host;
    const saved = (await store.load('table'))!;
    await store.remove('table');
    await store.commit('table', { slot: { ...saved.slot, rules: '10.20' }, checkpoint: { ...saved.checkpoint!, rules: '10.20' }, journal: saved.journal });
    const old = JSON.parse(saved.checkpoint!.state) as State;
    // It did not know yet for what a fabricator is set up. That is what it makes.
    for (const { parts } of old.hulls) for (const { fab } of parts) if (fab) fab.set = fab.good;
    expect(old.world.radius).toBe(1000 * CELL);
    expect(old.corps[0].fog).toHaveLength(40);
    await table.reopenHost();
    expect(state()).toEqual(old);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await Promise.all([table.host.pair(), table.guest.pair(), table.advance(400)]);
    for (const view of [table.host.view!, table.guest.view!]) {
      expect(view.map).toMatchObject({ radius: 1000 * CELL, zones: { ...old.world.zones } });
      expect(view.map.fog.seen).toHaveLength(40);
      expect(view.map.fog.tile * view.map.fog.seen.length).toBe(2 * view.map.radius);
    }
    const s = state();
    s.arrivals = [{ tick: s.tick + 1, good: 0 }, ...s.arrivals];
    step(s);
    expect(apart(s.rocks.at(-1)!, { x: 0, y: 0 })).toBeGreaterThan(950);
    for (let i = 0; i < 1500; i++) step(s);
    expect(problems(s)).toEqual([]);
    expect(s.world).toEqual(old.world);
    const lost = old.rocks.filter((r) => !s.rocks.some((k) => k.id === r.id));
    expect(lost).toEqual([]);
    s.corps.forEach((corp, i) =>
      corp.fog.forEach((row, y) => [...row].forEach((v, x) => expect(+v).toBeGreaterThanOrEqual(+old.corps[i].fog[y][x]))),
    );
    const now = JSON.stringify(s);
    await table.host.close();
    await table.reopenHost();
    expect(JSON.stringify(state())).toBe(now);
  });
});

/** From the nearest edge of a rock to the nearest border of a protected area, in cells. */
const room = (s: State, rock: Rock) => {
  const { zones, stations } = s.world;
  const borders = [...stations.map((p) => apart(rock, p) - p.safe / CELL), ...zones.map((z) => apart(rock, z) - z.radius / CELL)];
  return Math.min(...borders) - rockShape(rock).radius / CELL;
};
/** The longest reach of any drill there is, and half of a large ship. */
const REACH = Math.max(...Object.values(MODULES).map((m) => (m as ModuleDef).drill?.range ?? 0)) / CELL + 16;

describe('ore from outside, seen from under protection', () => {
  it.each([1, 2, 3, 4, 5, 6, 8])('is out of reach of every drill at the start, with %i companies', (seats) => {
    for (let seed = 20001; seed <= 20012; seed++) {
      const s = newMatch(setup(seed, 1, seats - 1));
      const own = new Set(s.world.zones.flatMap((_, seat) => home(s, seat)));
      expect(own.size).toBe(MAP.home.length * seats);
      for (const rock of s.rocks) if (!own.has(rock)) expect(room(s, rock), `seed ${seed}, rock ${rock.id}`).toBeGreaterThan(REACH);
    }
  });

  it.each([1, 2, 3, 4, 6, 8])('stays so when it drifts in and is pushed at a start or a station, with %i companies', (seats) => {
    for (let seed = 20001; seed <= 20004; seed++) {
      const s = newMatch(setup(seed, 1, seats - 1));
      const own = new Set(s.rocks.filter((r) => !r.roams));
      for (let i = 0; i < 6; i++) {
        s.arrivals = [{ tick: s.tick, good: i }];
        runWorld(s);
        const rock = s.rocks.at(-1)!;
        // Straight at a start or at a station, from wherever it is by then.
        const aim = i % 2 ? s.world.zones[i % seats] : s.world.stations[i % s.world.stations.length];
        let t = 0;
        for (; t < 300 || rock.vx || rock.vy; t++) {
          s.tick++;
          if (t === 300 && i > 1) {
            const far = distance(rock.x, rock.y, aim.x, aim.y);
            rock.vx = ((aim.x - rock.x) / far) * 24 * CELL;
            rock.vy = ((aim.y - rock.y) / far) * 24 * CELL;
          }
          runPhysics(s);
          if (t % 50 === 0) for (const r of s.rocks) if (!own.has(r)) expect(room(s, r)).toBeGreaterThan(REACH - 1);
          expect(t).toBeLessThan(4000);
        }
      }
    }
  });

  it('comes to rest where the mark says, also when it has to slide off a start', () => {
    for (let seed = 20001; seed <= 20040; seed++) {
      const s = newMatch(setup(seed, 1, 3));
      s.rocks = [];
      s.arrivals = [{ tick: 0, good: 0 }];
      runWorld(s);
      const [rock] = s.rocks,
        find = s.corps[0].finds.at(-1)!;
      expect(find.rock).toBe(rock.id);
      while (rock.vx || rock.vy) runPhysics(s);
      // Still on the rock itself, which is larger than that.
      expect(rockShape(rock).radius / CELL).toBeGreaterThan(5);
      expect(apart(rock, find)).toBeLessThan(5);
    }
  });

  it('in a match from before, a rock already on its way keeps its course, and the next one stays out', () => {
    const s = newMatch(setup(20005, 1, 1), FIRST_MAP);
    const zone = s.world.zones[0];
    const old = s.rocks.at(-1)!;
    expect(old.roams).toBeUndefined();
    s.rocks = [old];
    Object.assign(old, { x: zone.x, y: zone.y + zone.radius + 20 * CELL, vx: 0, vy: -5 * CELL });
    const next = structuredClone(old);
    for (let t = 0; t < 1500; t++) runPhysics(s);
    expect(isProtected(s.world, old)).toBe(true);
    s.rocks = [Object.assign(next, { roams: true })];
    for (let t = 0; t < 1500; t++) runPhysics(s);
    expect(isProtected(s.world, next)).toBe(false);
  });
});

describe('bare rock around the ore', () => {
  const rock = (seed: number, shell: number) => makeAsteroid({ map: seed }, 'map', 1, 0, 0, 7, 0.4, { carbon: 3, silica: 2 }, shell);
  it('is as thick on every side as it should be, and the ore stays the same', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const bare = rock(seed, 0);
      for (const shell of [1, 2, 3, 4]) {
        const thick = rock(seed, shell);
        expect(oreIn(thick)).toEqual(oreIn(bare));
        const at = (x: number, y: number) => thick.rows[y]?.[x] ?? EMPTY;
        thick.rows.forEach((row, y) =>
          [...row].forEach((c, x) => {
            if (c === EMPTY || c === STONE) return;
            for (let dy = -shell; dy <= shell; dy++)
              for (let dx = -shell; dx <= shell; dx++) if (dx * dx + dy * dy <= shell * shell) expect(at(x + dx, y + dy)).not.toBe(EMPTY);
          }),
        );
      }
    }
  });

  it('is also around stellium that drifts in, on a map that has it, and around nothing else', () => {
    const cells = (rock: Rock) => rock.rows.join('').replaceAll(EMPTY, '').length;
    const comes = (good: Good, shells?: { rare: number }) => {
      const state = newMatch(setup(20001, 2, 0), { ...MAP, shells });
      state.rocks = [];
      state.arrivals = [{ tick: 0, good: GOODS.indexOf(good) }];
      runWorld(state);
      return state.rocks[0];
    };
    expect(oreIn(comes('stellium', { rare: 4 }))).toEqual(oreIn(comes('stellium')));
    expect(cells(comes('stellium', { rare: 4 }))).toBeGreaterThan(1.5 * cells(comes('stellium')));
    expect(cells(comes('copper', { rare: 4 }))).toBe(cells(comes('copper')));
    expect(newMatch(setup(20001, 2, 0), FIRST_MAP).world).not.toHaveProperty('shell');
    expect(newMatch(setup(20001, 2, 0)).world.shell).toBe(MAP.shells!.rare);
  });
});

describe('other ore outside each start', () => {
  const mixes = [
    [{ iron: 1 }, { silica: 1 }, { copper: 1 }, { ice: 1 }],
    [{ copper: 2, silica: 1 }, { iron: 1 }, { carbon: 1 }, { silica: 1 }],
  ];
  const plan = { ...MAP, between: { ...MAP.between!, mixes } };

  it('is worth the same and lies at the same places, and nothing else on the map changes', () => {
    for (const seed of [20001, 20002, 20003]) {
      const same = newMatch(setup(seed, 4, 0)).rocks,
        other = newMatch(setup(seed, 4, 0), plan).rocks;
      expect(other.map(({ x, y, heading }) => [x, y, heading])).toEqual(same.map(({ x, y, heading }) => [x, y, heading]));
      const changed = other.filter((r, i) => r.rows.join() !== same[i].rows.join());
      expect(changed).toHaveLength(4 * 4);
      for (const rock of changed) expect(Math.abs(price([rock]) / price([same.find((r) => r.id === rock.id)!]) - 1)).toBeLessThan(0.15);
      expect(price(other) / price(same)).toBeCloseTo(1, 1);
    }
  });

  it('differs between starts beside each other', () => {
    const state = newMatch(setup(20001, 4, 0), plan);
    const plain = newMatch(setup(20001, 4, 0));
    const changed = state.rocks.filter((r, i) => r.rows.join() !== plain.rocks[i].rows.join());
    const round = [0, 1, 2, 3].sort((a, b) => turnOf(state, a) - turnOf(state, b));
    const sorts = round.map((seat) => {
      const near = changed.filter((r) => round.every((o) => apart(r, state.world.zones[seat]) <= apart(r, state.world.zones[o]) + 1));
      return Object.keys(ore(near)).sort().join();
    });
    expect(sorts[0]).toBe(sorts[2]);
    expect(sorts[1]).toBe(sorts[3]);
    expect(sorts[0]).not.toBe(sorts[1]);
  });
});
const turnOf = (state: State, seat: number) => Math.atan2(state.world.zones[seat].y, state.world.zones[seat].x);
