import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  RAW,
  STARTER,
  bomOf,
  distance,
  moduleId,
  ticks,
  type Blueprint,
  type Command,
  type Placed,
} from '../../src/games/belt-foundry/shared';
import { bag, indexOf, pour, total, type Bag } from '../../src/games/belt-foundry/core/bag';
import { fit } from '../../src/games/belt-foundry/core/bots/fit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import {
  cargoOf,
  hasCommand,
  hullsOf,
  linksOf,
  partCentre,
  partOf,
} from '../../src/games/belt-foundry/core/hull';
import { MAX_SHIPS, TRUCE } from '../../src/games/belt-foundry/core/rules';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { put, table, walk } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

/** Beyond every protected zone. */
const SPACE = 220 * CELL;
const plus = (name: string, ...extra: Placed[]): Blueprint => ({
  name,
  modules: [...STARTER.modules, ...extra],
});
/** Two halves on one corridor. The front has the cabin, the quarters and the airlocks, the back has the engine. */
const long = (...extra: Placed[]): Blueprint => ({
  name: 'Long',
  modules: [
    ...STARTER.modules.filter((m) => m.type !== 'thruster'),
    ...walk(1, -4, 0),
    put('smallHold', -4, 0),
    put('reactor', -4, 2),
    put('thruster', -5, 1, 2),
    ...extra,
  ],
});
const NECK = moduleId(-1, 1);
const SPARE = put('cabin', 6, 2),
  REAR_CABIN = put('cabin', -2, 2),
  REAR_LOCK = put('airlock', -2, 0, 3);

type Table = ReturnType<typeof table>;
const standing = (hull: Hull, type: Part['type']) =>
  hull.parts.filter((p) => p.type === type && p.phase === 'built');
/** Breaks a module at once. What is left of it floats a little below the ship. */
function smash(t: Table, hull: Hull, part: Part) {
  const { x, y } = partCentre(hull, part);
  hurt(t.state, hull, part, 9999, { x, y: y + 4 * CELL });
}
const cut = (t: Table, hull: Hull) => smash(t, hull, partOf(hull, NECK)!);
const go = (ship: number, x: number, y: number): Command => ({
  type: 'move',
  moves: [{ ship, x, y, heading: null }],
  queue: false,
});
/** Every made good in the match, with what parts are made of. New rocks bring only ore. */
function everything(state: State): Bag {
  const sum = bag();
  for (const hull of state.hulls)
    for (const part of hull.parts)
      for (const bin of [part.made, part.hold, part.input, part.output]) if (bin) pour(sum, bin);
  for (const { stock } of state.deposits) pour(sum, stock);
  for (const { stock } of state.accounts) pour(sum, stock);
  for (const corp of state.corps) for (const w of corp.workers) if (w.n) sum[w.good!] += w.n;
  return sum.slice(RAW.length);
}
const notices = (t: Table, seat = 0) => Object.values(t.view(seat).feed);

describe('a ship', () => {
  it('takes orders as long as one of its command modules works, however many it has', () => {
    const t = table();
    const ship = t.spawn(0, plus('Twin', SPARE), 0, SPACE);
    t.give(0, { steel: 2, control: 1, wire: 1 }, ship);
    const only = t.hull(0);
    // Its only other ship is out of action, so everything hangs on the twin.
    smash(t, only, standing(only, 'cabin')[0]);
    t.order(0, go(2, 40 * CELL, SPACE));
    t.until(() => ship.x > 10 * CELL);
    const [first] = standing(ship, 'cabin');
    smash(t, ship, first);
    t.run(5);
    expect(t.ship(0, 2).activity).toBe('moving');
    expect(t.view(0).corps[0].truce).toBeNull();
    t.until(() => !ship.route.length);
    expect(distance(ship.x, ship.y, 40 * CELL, SPACE)).toBeLessThan(CELL);
    // The crew has long put the other one back. Taking either apart changes nothing.
    t.until(() => standing(ship, 'cabin').length === 2);
    t.order(0, { type: 'remove', ship: 2, modules: [first.id] });
    t.until(() => !partOf(ship, first.id));
    expect(t.refuse(0, go(2, 0, SPACE))).toBe('accepted');
  });

  it('stays where it is as a derelict without one, with its crew at work and its owner in the race', () => {
    const t = table();
    const ship = t.hull(0);
    const works = put('metalworks', 6, 2);
    t.give(0, { steel: 2, motor: 1, control: 1, iron: 4, carbon: 2 }, ship);
    t.order(0, { type: 'build', ship: 1, modules: [works] });
    t.until(() => standing(ship, 'metalworks').length);
    const made = () => t.state.ledger.produced[indexOf.steel];
    // Without wire on board there is no new cabin.
    t.order(0, { type: 'jettison', ship: 1, stock: { wire: cargoOf(ship)[indexOf.wire] } });
    const crew = t.crew(0).length,
      before = everything(t.state);
    smash(t, ship, standing(ship, 'cabin')[0]);
    expect(everything(t.state)).toEqual(before);
    expect([t.hull(0), ship.name, t.crew(0).length]).toEqual([ship, 'Prospector', crew]);
    expect(t.ship(0).activity).toBe('noCommand');
    for (const order of [
      go(1, 0, SPACE),
      { type: 'visitDepot', ship: 1, queue: false },
      { type: 'follow', ship: 1, target: 1 },
    ] as Command[])
      expect(t.refuse(0, order)).toBe('noCommand');
    // Everything that needs no pilot goes on.
    const steel = made();
    t.order(0, { type: 'setRecipe', ship: 1, module: moduleId(6, 2), good: 'steel', limit: null });
    t.order(0, { type: 'rename', ship: 1, name: 'Hulk' });
    t.until(() => made() > steel, ticks(90));
    const bid = { side: 'buy', good: 'wire', qty: 1, limit: 100, stop: null, maxSpend: null } as const;
    t.order(0, { type: 'placeOrder', kind: 'limit', ...bid });
    expect(Object.keys(t.view(0).me.orders)).toHaveLength(1);
    expect([t.state.result, t.view(0).corps[0].conceded, hasCommand(ship)]).toEqual([null, false, false]);
    // One wire is all it takes, and it is the same ship again.
    t.give(0, { wire: 1 }, ship);
    t.until(() => hasCommand(ship), ticks(60));
    expect(t.refuse(0, go(1, ship.x, ship.y + 9 * CELL))).toBe('accepted');
  });

  it('is spared when others break its last one, but not when its owner takes that apart', () => {
    const t = table();
    const ship = t.hull(1);
    Object.assign(ship, { x: 12 * CELL, y: SPACE });
    t.spawn(0, plus('Hunter', put('lightCannon', 6, 2)), -12 * CELL, SPACE);
    t.run(2);
    const cabin = () => standing(ship, 'cabin')[0];
    const attack: Command = { type: 'attack', ships: [2], target: 1001, module: moduleId(0, 1) };
    t.order(1, { type: 'remove', ship: 1, modules: [cabin().id] });
    t.run(ticks(20));
    expect(standing(ship, 'cabin')).toEqual([]);
    expect(t.view(0).corps[1].truce).toBeNull();
    expect(t.refuse(0, attack)).toBe('accepted');
    t.order(0, { type: 'stop', ship: 2 });
    // Its parts are back in the hold, so it can have the cabin again. That buys no peace either.
    t.order(1, { type: 'build', ship: 1, modules: [put('cabin', 6, 0)] });
    t.until(() => hasCommand(ship), ticks(60));
    t.run(2);
    expect(t.refuse(0, attack)).toBe('accepted');
    t.order(0, { type: 'stop', ship: 2 });
    // Now it is shot, and that does.
    smash(t, ship, cabin());
    t.run(1);
    expect(t.view(0).corps[1].truce).toBe(t.state.tick + TRUCE);
    expect(t.refuse(0, attack)).toBe('truce');
    // Giving up on it does not end the truce, nor does it make it last.
    t.until(() => hasCommand(ship), ticks(60));
    t.order(1, { type: 'remove', ship: 1, modules: [cabin().id] });
    t.run(TRUCE + 1);
    expect(t.refuse(0, attack)).toBe('accepted');
  });

  it('digs what its arms reach without a pilot, even the wreck of its own cabin', () => {
    const t = table();
    const ship = t.hull(0);
    Object.assign(ship, { x: 0, y: SPACE });
    const gone = cargoOf(ship);
    t.order(0, { type: 'jettison', ship: 1, stock: { control: gone[indexOf.control], wire: 1 } });
    // Carried off by someone else.
    const pile = t.state.deposits.at(-1)!;
    pile.stock.forEach((n, g) => (t.state.ledger.start[g] -= n));
    t.state.deposits = t.state.deposits.filter((d) => d !== pile);
    smash(t, ship, standing(ship, 'cabin')[0]);
    t.run(4);
    const near = Object.entries(t.view(0).deposits).find(
      ([, d]) => d.kind === 'wreck' && distance(d.x, d.y, ship.x, ship.y) < 14 * CELL,
    )!;
    const mine = (deposit: number, queue = false): Command => ({ type: 'mine', ship: 1, deposit, queue });
    const far = Number(Object.keys(t.view(0).deposits).find((id) => id !== near[0])!);
    expect([t.refuse(0, mine(far)), t.refuse(0, mine(Number(near[0]), true))]).toEqual([
      'noCommand',
      'noCommand',
    ]);
    t.order(0, mine(Number(near[0])));
    t.until(() => hasCommand(ship), ticks(120));
    expect([ship.x, ship.y]).toEqual([0, SPACE]);
  });

  it('puts what an arm digs up into its lost cabin before a factory gets any of it', () => {
    const t = table();
    const { pivot } = t.hull(0);
    const works = fit({ modules: { ...STARTER.modules } as never, pivot }, 'mechanical', t.state.project)!;
    const ship = t.spawn(0, plus('Works', ...works), 0, SPACE);
    t.give(0, { polymer: 12 }, ship);
    const [factory] = standing(ship, 'mechanical');
    t.order(0, { type: 'setRecipe', ship: 2, module: factory.id, good: 'truss', limit: null });
    t.until(() => factory.input![indexOf.polymer], ticks(60));
    smash(t, ship, standing(ship, 'cabin')[0]);
    t.run(4);
    const [wreck] = Object.entries(t.view(0).deposits).find(([, d]) => d.kind === 'wreck')!;
    t.order(0, { type: 'mine', ship: 2, deposit: Number(wreck), queue: false });
    t.until(() => {
      expect(factory.input![indexOf.steel]).toBe(0);
      return hasCommand(ship);
    }, ticks(60));
  });

  it('digs beside a rock without engines, as a station', () => {
    const t = table();
    const station: Blueprint = {
      name: 'Station',
      modules: STARTER.modules.filter((m) => m.type !== 'thruster'),
    };
    const rock = t.state.deposits.find((d) => d.kind === 'asteroid' && !d.vx && !d.vy && total(d.stock) > 9)!;
    const base = t.spawn(0, station, rock.x + rock.radius + 6 * CELL, rock.y);
    t.run(4);
    const id = Number(
      Object.entries(t.view(0).deposits).find(([, d]) => d.x === rock.x && d.y === rock.y)![0],
    );
    const before = total(cargoOf(base));
    t.order(0, { type: 'mine', ship: 2, deposit: id, queue: false });
    expect(t.ship(0, 2).activity).toBe('mining');
    t.until(() => total(cargoOf(base)) > before + 4, ticks(120));
    t.order(0, { type: 'stop', ship: 2 });
    expect(t.ship(0, 2).activity).toBe('holding');
    Object.assign(base, { x: rock.x + 40 * CELL });
    expect(t.refuse(0, { type: 'mine', ship: 2, deposit: id, queue: false })).toBe('noThrust');
  });

  it('takes orders once all of its plan stands, even without quarters', () => {
    const t = table();
    t.give(0, { wire: 6, coolant: 1 }, t.hull(0));
    const pod: Blueprint = {
      name: 'Pod',
      modules: [
        put('airlock', 0, 0, 3),
        ...walk(1, 0, 1),
        put('cabin', 1, 0),
        put('reactor', 0, 2),
        put('thruster', -1, 1, 2),
      ],
    };
    t.order(0, { type: 'buildShip', parent: 1, airlock: moduleId(5, 3), blueprint: pod, connect: 0 });
    const hull = t.hull(0, 2);
    t.until(() => hasCommand(hull), ticks(240));
    if (hull.parts.some((p) => p.phase !== 'built')) expect(t.refuse(0, go(2, 0, 0))).toBe('unfinished');
    t.until(() => !hull.building, ticks(240));
    expect(hull.parts.every((p) => p.phase === 'built')).toBe(true);
    expect(t.refuse(0, go(2, hull.x, hull.y + 12 * CELL))).toBe('accepted');
  });
});

describe('a derelict', () => {
  /** A ship without command in open space and a healthy one docked with it. */
  function beside(modules: Placed[] = []) {
    const t = table();
    const derelict = t.spawn(0, plus('Derelict', ...modules), 0, SPACE);
    const tug = t.spawn(0, plus('Tug', put('largeHold', 6, 2)), 0, SPACE + 24 * CELL);
    t.run(2);
    // Nothing on board to mend it with.
    smash(t, derelict, standing(derelict, 'cabin')[0]);
    t.order(0, { type: 'dock', ship: 3, target: 2, queue: false });
    t.until(() => linksOf(t.state, tug).length, ticks(120));
    return { ...t, derelict, tug };
  }

  it('gets a new command module from the hold of a ship that docks with it', () => {
    const t = beside();
    t.run(ticks(20));
    expect(hasCommand(t.derelict)).toBe(false);
    t.give(0, { steel: 2, control: 1, wire: 1 }, t.tug);
    t.until(() => hasCommand(t.derelict), ticks(60));
    t.order(0, go(2, 0, SPACE - 20 * CELL));
    t.until(() => !t.derelict.route.length, ticks(120));
    expect(distance(t.derelict.x, t.derelict.y, 0, SPACE - 20 * CELL)).toBeLessThan(CELL);
  });

  it('hands over its cargo and can be taken apart down to the last piece', () => {
    const t = beside();
    t.give(0, { iron: 20 }, t.derelict);
    t.order(0, { type: 'transfer', ship: 2, with: 3, load: {}, unload: { iron: 20 } });
    t.until(() => cargoOf(t.tug)[indexOf.iron] === 20, ticks(120));
    const before = everything(t.state);
    const plan = t.derelict.parts.filter((p) => p.phase === 'planned').map((p) => p.id);
    t.order(0, { type: 'cancelBuild', ship: 2, modules: plan });
    const all = t.derelict.parts.map((p) => p.id);
    const [link] = linksOf(t.state, t.derelict);
    const lock = link.a.hull === t.derelict.id ? link.a.part : link.b.part;
    // The airlock between them goes last, or together with all the rest.
    expect(t.refuse(0, { type: 'remove', ship: 2, modules: [lock] })).toBe('docked');
    t.order(0, { type: 'remove', ship: 2, modules: all.filter((id) => id !== lock) });
    t.order(0, { type: 'remove', ship: 2, modules: [lock] });
    t.until(() => !t.hull(0, 2), ticks(300));
    t.until(() => t.crew(0).every((w) => !w.job && !w.n), ticks(60));
    expect(everything(t.state)).toEqual(before);
    // Its robots go with their quarters. The tug and the first ship keep theirs.
    expect(t.crew(0).map((w) => w.home % 1000)).toEqual([1, 1, 1, 1, 3, 3, 3, 3]);
    expect(notices(t).map((n) => n.code)).not.toContain('shipLost');
  });

  it('keeps the last quarters of its company, and gives them up when there are others', () => {
    const t = beside();
    const beds = (ship: number) => ({
      type: 'remove' as const,
      ship,
      modules: [moduleId(3, 2)],
    });
    t.order(0, beds(1));
    t.order(0, beds(3));
    t.until(() => t.crew(0).length === 4, ticks(120));
    expect(t.refuse(0, beds(2))).toBe('lastQuarters');
    expect(t.crew(0).map((w) => w.home)).toEqual(Array(4).fill(t.derelict.id));
    t.order(0, { type: 'build', ship: 3, modules: [put('smallQuarters', 3, 2)] });
    t.give(0, { steel: 4, polymer: 2, motor: 2, control: 2, battery: 2 }, t.tug);
    t.until(() => standing(t.tug, 'smallQuarters').length, ticks(120));
    t.order(0, beds(2));
    t.until(() => t.crew(0).length === 2, ticks(120));
    expect(t.crew(0).map((w) => w.home)).toEqual(Array(2).fill(t.tug.id));
  });

  it('stays in one piece while its crew is aboard, who can make a new way in and out', () => {
    const t = table();
    const hull = t.spawn(0, plus('Sealed'), 0, SPACE);
    t.run(2);
    for (const type of ['airlock', 'airlock', 'cabin'] as const) smash(t, hull, standing(hull, type)[0]);
    t.run(ticks(60));
    expect([t.hull(0, 2), t.crew(0).filter((w) => w.hull === hull.id).length]).toEqual([hull, 4]);
    t.give(0, { steel: 4, polymer: 1, control: 1, wire: 1 }, hull);
    t.until(() => hasCommand(hull) && standing(hull, 'airlock').length, ticks(60));
  });

  it('falls apart when nobody is aboard and nobody could get in, and arms collect all of it', () => {
    const t = table();
    const pod: Blueprint = {
      name: 'Pod',
      modules: [...walk(1, 0, 2), put('cabin', 0, 0), put('smallHold', 0, 2), put('airlock', 2, 0, 3)],
    };
    const hull = t.spawn(0, pod, 0, SPACE);
    const tug = t.spawn(0, STARTER, 0, SPACE + 12 * CELL);
    t.give(0, { core: 2 }, hull);
    t.run(5);
    const before = everything(t.state);
    smash(t, hull, standing(hull, 'airlock')[0]);
    // It still takes orders, so it is still a ship. Without a reactor that will not last.
    t.run(ticks(60));
    expect([t.hull(0, 2), t.refuse(0, go(2, 0, 0))]).toEqual([hull, 'noThrust']);
    t.until(() => !t.hull(0, 2), ticks(300));
    expect(everything(t.state)).toEqual(before);
    expect(notices(t)).toContainEqual(expect.objectContaining({ code: 'shipLost', ship: 2, urgent: true }));
    const piles = () =>
      Object.entries(t.view(0).deposits).filter(([, d]) => distance(d.x, d.y, 0, SPACE) < 12 * CELL);
    t.run(2);
    for (const kind of ['debris', 'wreck'] as const)
      while (piles().some(([, d]) => d.kind === kind)) {
        const [id] = piles().find(([, d]) => d.kind === kind)!;
        t.order(0, { type: 'mine', ship: 3, deposit: Number(id), queue: false });
        t.until(() => !piles().some(([other]) => other === id), ticks(240));
      }
    // Two cores, and every last unit the pod was made of.
    const made = bag({ core: 2 });
    for (const { type } of pod.modules) pour(made, bag(bomOf(type, t.state.project)));
    t.until(() => total(cargoOf(tug)) >= total(made), ticks(60));
    expect(cargoOf(tug)).toEqual(made);
  });
});

describe('a ship cut in two', () => {
  it('is two ships when both halves have a command module, and each goes its own way', () => {
    const t = table();
    const hull = t.spawn(0, long(REAR_CABIN, REAR_LOCK, put('thruster', 0, -1, 2)), 0, SPACE);
    t.run(20);
    const crew = t.crew(0).length;
    cut(t, hull);
    const piece = t.hull(0, 3);
    expect([hasCommand(hull), hasCommand(piece)]).toEqual([true, true]);
    expect(notices(t)).toContainEqual(expect.objectContaining({ code: 'brokeOff', ship: 2, n: 4 }));
    t.order(0, {
      type: 'move',
      moves: [
        { ship: 2, x: 20 * CELL, y: SPACE, heading: null },
        { ship: 3, x: -30 * CELL, y: SPACE, heading: null },
      ],
      queue: false,
    });
    t.until(() => !hull.route.length && !piece.route.length, ticks(200));
    expect(distance(hull.x, hull.y, 20 * CELL, SPACE)).toBeLessThan(CELL);
    expect(distance(piece.x, piece.y, -30 * CELL, SPACE)).toBeLessThan(CELL);
    expect(t.crew(0)).toHaveLength(crew);
  });

  it('leaves a derelict where another ship could dock, and that can fly again', () => {
    const t = table();
    const hull = t.spawn(0, long(REAR_LOCK), 0, SPACE);
    const tug = t.spawn(0, { ...STARTER, name: 'Tug' }, -10 * CELL, SPACE - 25 * CELL);
    t.run(20);
    const crew = t.crew(0).length;
    cut(t, hull);
    const piece = t.hull(0, 4);
    expect([piece.name, hasCommand(piece), hasCommand(hull)]).toEqual(['Long piece', false, true]);
    expect(t.ship(0, 4).activity).toBe('noCommand');
    expect(t.refuse(0, go(4, 0, 0))).toBe('noCommand');
    t.order(0, { type: 'dock', ship: 3, target: 4, queue: false });
    t.until(() => linksOf(t.state, tug).length, ticks(120));
    t.give(0, { steel: 2, control: 1, wire: 1 }, tug);
    t.order(0, { type: 'build', ship: 4, modules: [REAR_CABIN] });
    t.until(() => hasCommand(piece), ticks(120));
    t.order(0, go(4, piece.x - 20 * CELL, piece.y));
    t.until(() => !piece.route.length && !linksOf(t.state, piece).length, ticks(120));
    expect(t.crew(0)).toHaveLength(crew);
  });

  it('leaves a wreck where nobody could get in, with all of its materials, and sends the crew back', () => {
    const t = table();
    const hull = t.spawn(0, long(), 0, SPACE);
    t.give(0, { steel: 40 }, hull);
    t.run(20);
    const crew = t.crew(0).filter((w) => w.home === hull.id);
    // One robot stands in the back when the neck breaks.
    const [inside] = crew;
    Object.assign(inside, { job: null, step: 0, n: 0, good: null, packet: 0 });
    Object.assign(inside, { cell: moduleId(-3, 1), toCell: moduleId(-3, 1) });
    t.state.ledger.energyLost = 0;
    const before = everything(t.state);
    cut(t, hull);
    expect(everything(t.state)).toEqual(before);
    expect(hullsOf(t.state, 0).map((h) => h.name)).toEqual(['Prospector', 'Long']);
    expect(hull.parts.some((p) => p.type === 'thruster' && p.phase === 'built')).toBe(false);
    expect(notices(t)).toContainEqual(expect.objectContaining({ code: 'brokeOff', urgent: true, ship: 2 }));
    t.until(() => crew.every((w) => w.hull === hull.id), ticks(60));
    expect(t.crew(0)).toHaveLength(8);
  });

  it('is two derelicts when neither half has command, and nothing is gained or lost', () => {
    const t = table();
    const hull = t.spawn(0, long(REAR_LOCK), 0, SPACE);
    t.run(20);
    const crew = t.crew(0).length,
      before = everything(t.state);
    smash(t, hull, standing(hull, 'cabin')[0]);
    cut(t, hull);
    const piece = t.hull(0, 3);
    expect([hasCommand(hull), hasCommand(piece)]).toEqual([false, false]);
    expect(everything(t.state)).toEqual(before);
    // The front keeps the name, the plan for a cabin and the crew. There is no fuss about the rest.
    expect([hull.name, piece.name]).toEqual(['Long', 'Long piece']);
    expect(hull.parts.filter((p) => p.phase === 'planned').map((p) => p.type)).toContain('cabin');
    t.run(ticks(30));
    expect([t.hull(0, 2), t.hull(0, 3)]).toEqual([hull, piece]);
    expect(t.crew(0)).toHaveLength(crew);
  });

  it('gives a piece that takes orders its own place, however many ships there are', () => {
    const t = table();
    for (let i = hullsOf(t.state, 0).length; i < MAX_SHIPS - 2; i++)
      t.spawn(0, STARTER, (i * 16 - 190) * CELL, -SPACE);
    const twin = t.spawn(0, long(REAR_CABIN, REAR_LOCK), 0, SPACE);
    const plain = t.spawn(0, long(REAR_LOCK), 0, SPACE + 40 * CELL);
    t.run(1);
    cut(t, twin);
    expect(hullsOf(t.state, 0)).toHaveLength(MAX_SHIPS + 1);
    cut(t, plain);
    expect(hullsOf(t.state, 0)).toHaveLength(MAX_SHIPS + 1);
    t.run(1);
  });
});

it('a derelict and its robots go on the same after the match was saved', () => {
  const t = table();
  const ship = t.spawn(0, long(REAR_LOCK, SPARE), 0, SPACE);
  t.order(0, go(2, 30 * CELL, SPACE));
  t.run(ticks(4));
  for (const cabin of standing(ship, 'cabin')) smash(t, ship, cabin);
  cut(t, ship);
  t.order(0, { type: 'remove', ship: 1, modules: [moduleId(6, 0)] });
  t.run(7);
  const saved = table({ state: JSON.parse(JSON.stringify(t.state)) as State });
  for (const at of [t, saved]) at.run(ticks(40));
  expect(JSON.stringify(saved.state)).toBe(JSON.stringify(t.state));
  expect(t.state.corps[0].exposed).toBe(true);
});
