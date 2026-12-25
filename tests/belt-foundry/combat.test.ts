import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  MODULES,
  STARTER,
  TURN,
  cosine,
  distance,
  headingTo,
  moduleId,
  sine,
  ticks,
  type Blueprint,
  type Command,
  type OwnShipView,
  type Placed,
  type Stance,
} from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { STEEL, bag, indexOf, total } from '../../src/games/belt-foundry/core/bag';
import { runCombat } from '../../src/games/belt-foundry/core/combat';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, defOf, hasCommand, partCentre, partOf } from '../../src/games/belt-foundry/core/hull';
import { below, streamSeed } from '../../src/games/belt-foundry/core/random';
import type { Hull, Part, Shot } from '../../src/games/belt-foundry/core/state';
import { put, table, walk } from './table';

// These scenes play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

/** Beyond every protected zone. */
const SPACE = 220 * CELL;
const armed = (name: string, ...extra: Placed[]): Blueprint => ({
  name,
  modules: [...STARTER.modules.filter((m) => m.type !== 'miner'), ...extra],
});
const CANNON = put('lightCannon', 7, 1);
const BEAM = put('heavyBeam', 7, 1);
const find = (hull: Hull, type: Part['type']) => hull.parts.find((p) => p.type === type)!;

/** Two ships facing each other in open space. Each is number 2 of its company. */
function duel({ mine = [], theirs = [], gap = 30 }: { mine?: Placed[]; theirs?: Placed[]; gap?: number }) {
  const t = table();
  const a = t.spawn(0, armed('Hunter', ...mine), (-gap / 2) * CELL, SPACE, 0);
  const b = t.spawn(1, armed('Freighter', ...theirs), (gap / 2) * CELL, SPACE, TURN / 2);
  t.run(2);
  const shots = new Map<number, Shot>();
  const note = () => t.state.shots.forEach((s) => shots.set(s.id, s));
  return {
    ...t,
    a,
    b,
    note,
    /** Every shot since the start, each with its latest result. */
    fired: (hull: Hull) =>
      [...shots.values()].filter((s) => s.from.hull === hull.id && s.weapon !== 'interceptor'),
    results: () => [...shots.values()].filter((s) => s.weapon !== 'interceptor').map((s) => s.result),
    /** Lets only guns, shields and interceptors work, so robots change nothing. */
    volley(n: number, each?: () => void) {
      for (let i = 0; i < n; i++) {
        t.state.tick++;
        each?.();
        runCombat(t.state);
        note();
      }
      expect(problems(t.state)).toEqual([]);
    },
    stance: (seat: number, stance: Stance) => t.order(seat, { type: 'setStance', ships: [2], stance }),
    /** Puts steel straight into a gun. */
    load(part: Part, steel: number) {
      part.input![STEEL] += steel;
      t.state.ledger.start[STEEL] += steel;
    },
  };
}
const away = (hull: Hull, part: Part) => {
  const { x, y } = partCentre(hull, part);
  return { x, y: y + 6 * CELL };
};

describe('guns', () => {
  it('fire at anyone, only in return, or never, as the ship was told', () => {
    const t = duel({ mine: [CANNON], theirs: [CANNON] });
    t.load(find(t.a, 'lightCannon'), 12);
    t.load(find(t.b, 'lightCannon'), 12);
    t.run(ticks(10), t.note);
    expect(t.results()).toEqual([]);

    t.stance(0, 'attack');
    t.stance(1, 'hold');
    t.run(ticks(10), t.note);
    expect(t.fired(t.a).length).toBeGreaterThan(2);
    expect(t.fired(t.b)).toEqual([]);
    expect((t.ship(0, 2) as OwnShipView).activity).toBe('fighting');

    t.stance(1, 'defend');
    t.run(ticks(10), t.note);
    expect(t.fired(t.b).length).toBeGreaterThan(2);
    expect(Object.values(t.view(1).feed)).toContainEqual(
      expect.objectContaining({ code: 'attacked', urgent: true, ship: 2, seat: 0 }),
    );
  });

  it('use steel or energy for every shot, and fall silent when it runs out', () => {
    const t = duel({ mine: [CANNON] });
    const gun = find(t.a, 'lightCannon');
    t.give(0, { steel: 5 }, t.a);
    t.stance(0, 'attack');
    t.run(ticks(40), t.note);
    expect(t.fired(t.a)).toHaveLength(5);
    expect(t.state.ledger.fired[STEEL]).toBe(5);
    expect(total(cargoOf(t.a)) + gun.input![STEEL]).toBe(0);
    expect(t.ship(0, 2).modules[gun.id].status).toBe('noInput');
    // One shot every three seconds.
    const times = t.fired(t.a).map((s) => s.fired);
    expect(Math.min(...times.slice(1).map((tick, i) => tick - times[i]))).toBe(ticks(3));

    const beams = duel({ mine: [BEAM] });
    const beam = find(beams.a, 'heavyBeam');
    beams.stance(0, 'attack');
    const before = beam.energy;
    beams.volley(ticks(200));
    expect(beams.fired(beams.a)).toHaveLength(Math.floor(before / 180));
    expect(beam.energy).toBeLessThan(180);
    expect(beams.state.ledger.fired[STEEL]).toBe(0);
  });

  it('ignore a foundation without a finished part, so it cannot serve as a decoy', () => {
    const t = duel({ mine: [CANNON] });
    t.load(find(t.a, 'lightCannon'), 12);
    const site = t.spawn(1, STARTER, 0, SPACE);
    for (const part of site.parts) Object.assign(part, { phase: 'planned', hp: 0 });
    site.revision++;
    t.stance(0, 'attack');
    t.run(ticks(6), t.note);
    expect(t.view(0).ships[1002]).toBeDefined();
    const [{ id: module }] = site.parts;
    expect(t.refuse(0, { type: 'attack', ships: [2], target: 1002, module })).toBe('noModule');
    expect(t.results()).toEqual(['hit', 'hit']);
    expect(t.a.target?.hull).toBe(t.b.id);
  });

  it('are useless into a protected zone, inside it and out of it', () => {
    const t = duel({ mine: [CANNON], theirs: [CANNON] });
    t.load(find(t.a, 'lightCannon'), 12);
    t.stance(0, 'attack');
    const zone = t.state.world.zones[1];
    const out = headingTo(zone.x, zone.y);
    const place = (hull: Hull, far: number) =>
      Object.assign(hull, {
        x: Math.round(zone.x + cosine(out) * far * CELL),
        y: Math.round(zone.y + sine(out) * far * CELL),
      });
    const inside = zone.radius / CELL - 1;
    const attack: Command = { type: 'attack', ships: [2], target: 1001, module: find(t.b, 'cabin').id };
    for (const [mine, theirs] of [
      [inside + 20, inside],
      [inside, inside - 20],
      [inside, inside + 20],
    ]) {
      place(t.a, mine);
      place(t.b, theirs);
      t.run(ticks(8), t.note);
      expect(t.results()).toEqual([]);
      expect(t.a.target).toBeNull();
      if (theirs <= inside) expect(t.refuse(0, attack)).toBe('protected');
    }
    place(t.a, inside + 25);
    place(t.b, inside + 5);
    t.run(ticks(8), t.note);
    expect(t.results().length).toBeGreaterThan(1);

    // Ordered to attack from inside a zone, it comes out before it fires.
    const from = duel({ mine: [CANNON] });
    from.load(find(from.a, 'lightCannon'), 12);
    place(from.a, inside - 5);
    place(from.b, inside + 25);
    from.run(2);
    from.order(0, attack);
    from.until(() => {
      from.note();
      return from.fired(from.a).length;
    }, ticks(30));
    expect(distance(from.a.x, from.a.y, zone.x, zone.y)).toBeGreaterThan(zone.radius);
  });

  it('do no harm to a ship that reached a protected zone before the shot did', () => {
    for (const escapes of [false, true]) {
      const t = duel({ mine: [CANNON] });
      const zone = t.state.world.zones[1];
      const gun = find(t.a, 'lightCannon');
      t.load(gun, 1);
      const x = zone.x + (zone.x < 0 ? -1 : 1) * (zone.radius + CELL);
      Object.assign(t.b, { x, y: zone.y });
      Object.assign(t.a, { x: x + (zone.x < 0 ? -1 : 1) * 30 * CELL, y: zone.y });
      t.run(2);
      const strength = () => t.b.parts.reduce((sum, p) => sum + p.hp, 0);
      const before = strength();
      t.stance(0, 'attack');
      t.volley(ticks(3), () => {
        if (escapes && t.state.shots.length) t.b.x = zone.x;
      });
      expect(t.results()).toEqual([escapes ? 'missed' : 'hit']);
      expect(strength() < before).toBe(!escapes);
      expect(t.b.provoked === null).toBe(escapes);
    }
  });

  it('hit the first part in the way, so armor protects what is behind it', () => {
    const plates = [put('armor', 8, 0), put('armor', 8, 1), put('armor', 7, 1)];
    const t = duel({ mine: [CANNON], theirs: plates });
    t.load(find(t.a, 'lightCannon'), 12);
    const cabin = find(t.b, 'cabin'),
      plate = partOf(t.b, moduleId(8, 0))!;
    t.order(0, { type: 'attack', ships: [2], target: 1001, module: cabin.id });
    t.volley(ticks(17));
    expect(t.results().filter((r) => r === 'hit')).toHaveLength(6);
    expect(plate.hp).toBe(MODULES.armor.integrity - 6 * MODULES.lightCannon.weapon!.damage);
    expect(cabin.hp).toBe(MODULES.cabin.integrity);
    t.volley(ticks(10));
    expect(partOf(t.b, plate.id)?.phase).toBe('planned');
    expect(cabin.hp).toBeLessThan(MODULES.cabin.integrity);
  });

  it('miss a ship that changes course while the shot is on its way', () => {
    for (const dodges of [false, true]) {
      const t = duel({ mine: [CANNON], gap: 40 });
      t.load(find(t.a, 'lightCannon'), 1);
      t.b.vy = 6 * CELL;
      t.stance(0, 'attack');
      t.volley(ticks(3), () => {
        if (dodges && t.state.shots.length) t.b.vy = -6 * CELL;
        t.b.y += t.b.vy / 10;
      });
      expect(t.results()).toEqual([dodges ? 'missed' : 'hit']);
    }
  });
});

describe('protection', () => {
  it('from a shield costs stored energy and ends when that runs out', () => {
    const t = duel({ mine: [BEAM], theirs: [put('lightShield', 7, 1)] });
    const shield = find(t.b, 'lightShield');
    const strength = () => t.b.parts.reduce((sum, p) => sum + p.hp, 0);
    const before = strength();
    const { energyPerDamage } = MODULES.lightShield.shield!;
    expect(shield.energy / energyPerDamage).toBe(240);
    t.stance(0, 'attack');
    t.volley(ticks(9));
    expect(t.results()).toEqual(['shielded', 'shielded', 'shielded']);
    expect(strength()).toBe(before);
    expect(shield.energy).toBe(MODULES.lightShield.energy!.store - 210 * energyPerDamage);
    // The last 30 are absorbed, the rest of the fourth shot is not.
    t.volley(ticks(4));
    expect(t.results().at(-1)).toBe('hit');
    expect(strength()).toBe(before - 40);
    expect(shield.energy).toBe(0);
    t.volley(ticks(4));
    expect(strength()).toBeLessThan(before - 40);
  });

  it('from an interceptor costs one steel a projectile, is no use against beams and can be too slow', () => {
    const cover = put('interceptor', 7, 1);
    const one = duel({ mine: [CANNON], theirs: [cover] });
    one.load(find(one.a, 'lightCannon'), 12);
    one.load(find(one.b, 'interceptor'), 2);
    one.stance(0, 'attack');
    one.volley(ticks(14));
    expect(one.results().slice(0, 4)).toEqual(['intercepted', 'intercepted', 'hit', 'hit']);
    expect(find(one.b, 'interceptor').input![STEEL]).toBe(0);

    const beams = duel({ mine: [BEAM], theirs: [cover] });
    beams.load(find(beams.b, 'interceptor'), 12);
    beams.stance(0, 'attack');
    beams.volley(ticks(3));
    expect(beams.results()).toEqual(['hit']);
    expect(find(beams.b, 'interceptor').input![STEEL]).toBe(12);

    const battery = [
      put('corridor', 7, 1),
      put('corridor', 8, 1),
      put('corridor', 9, 1),
      put('lightCannon', 8, 0),
      put('lightCannon', 10, 1),
      put('lightCannon', 8, 2),
    ];
    const many = duel({ mine: battery, theirs: [cover] });
    for (const part of many.a.parts) if (part.type === 'lightCannon') many.load(part, 12);
    many.load(find(many.b, 'interceptor'), 12);
    many.stance(0, 'attack');
    many.volley(ticks(5));
    const results = many.results();
    // Three shots arrive together, and it needs two seconds between two of its own.
    expect(results).toHaveLength(6);
    expect(results.filter((r) => r === 'intercepted')).toHaveLength(2);
  });
});

describe('damage', () => {
  /** A project module that costs exactly 20 steel, as in the design's example. */
  const scene = () => {
    const t = table();
    t.state.project.bom.warpCore = { steel: 20 };
    const hull = t.spawn(0, armed('Builder', put('warpCore', 7, 1)), 0, SPACE);
    const core = find(hull, 'warpCore');
    const at = away(hull, core);
    const loose = (kind: string) =>
      t.state.deposits.filter((d) => d.kind === kind).reduce((sum, d) => sum + d.stock[STEEL], 0);
    const start = { wreck: loose('wreck'), debris: loose('debris') };
    return {
      t,
      hull,
      core,
      at,
      wreck: () => loose('wreck') - start.wreck,
      debris: () => loose('debris') - start.debris,
    };
  };

  it('releases materials, repair uses new ones, and twenty steel plus five stay twenty-five', () => {
    const { t, hull, core, at, wreck, debris } = scene();
    hurt(t.state, hull, core, 300, at);
    expect([core.made[STEEL], debris(), wreck()]).toEqual([15, 5, 0]);

    // Someone else picks up three of the five.
    const tug = t.spawn(1, STARTER, at.x, at.y + 9 * CELL, TURN / 4);
    t.run(4);
    const [pile] = Object.entries(t.view(1).deposits).find(([, d]) => d.kind === 'debris')!;
    t.order(1, { type: 'mine', ship: 2, deposit: Number(pile), queue: false });
    t.until(() => debris() === 2, 600);
    t.order(1, { type: 'stop', ship: 2 });
    const taken = () =>
      tug.parts.reduce((n, p) => n + (p.hold?.[STEEL] ?? 0) + (p.output?.[STEEL] ?? 0), 0) +
      t.crew(1).reduce((n, w) => n + (w.good === STEEL ? w.n : 0), 0);
    t.run(50);
    expect([core.made[STEEL], debris(), taken()]).toEqual([15, 2, 3]);
    expect(core.hp).toBe(300);

    // The crew mends it as soon as it has five more.
    t.give(0, { steel: 5 }, hull);
    t.until(() => core.hp === MODULES.warpCore.integrity);
    expect([core.made[STEEL], total(cargoOf(hull))]).toEqual([20, 0]);

    hurt(t.state, hull, core, 600, at);
    expect([wreck(), debris(), taken()]).toEqual([20, 2, 3]);
    expect(problems(t.state)).toEqual([]);
  });

  it('leaves fifteen in the wreck and five loose when nobody mends it in between', () => {
    const { t, hull, core, at, wreck, debris } = scene();
    hurt(t.state, hull, core, 300, at);
    hurt(t.state, hull, core, 300, at);
    expect([wreck(), debris()]).toEqual([15, 5]);
    expect(problems(t.state)).toEqual([]);
  });

  it('releases the same amount in one blow or in many', () => {
    const loose = [1, 7, 43, 299].map((blow) => {
      const { t, hull, core, at, debris } = scene();
      for (let left = 299; left > 0; left -= blow) hurt(t.state, hull, core, Math.min(blow, left), at);
      expect(core.made[STEEL] + debris()).toBe(20);
      return debris();
    });
    expect(new Set(loose).size).toBe(1);
  });

  it('loses nothing and adds nothing, whatever breaks and in whatever order', () => {
    const streams = { blows: streamSeed(11, 'blows') };
    const works = [
      ...walk(1, 7, 12),
      put('metalworks', 7, 2),
      put('largeHold', 9, 2),
      put('capacitor', 8, 0),
      put('lightCannon', 13, 1),
      put('lightShield', 9, 0),
      put('smallQuarters', 10, 0),
    ];
    for (let round = 0; round < 6; round++) {
      const t = table({ seed: 20 + round });
      const hull = t.spawn(0, armed('Works', ...works), 0, SPACE);
      t.give(0, { steel: 9, iron: 18, carbon: 6, control: 5, wire: 4, motor: 2 }, hull);
      t.order(0, {
        type: 'setRecipe',
        ship: 2,
        module: find(hull, 'metalworks').id,
        good: 'steel',
        limit: null,
      });
      t.run(120);
      const own = () => t.state.hulls.filter((h) => h.owner === 0 && h !== t.hull(0));
      for (let blow = 0; blow < 60 && own().length; blow++) {
        const at = own()[below(streams, 'blows', own().length)];
        const solid = at.parts.filter((p) => p.phase !== 'planned');
        const part = solid[below(streams, 'blows', solid.length)];
        hurt(t.state, at, part, 1 + below(streams, 'blows', defOf(part).integrity), away(at, part));
        expect(problems(t.state)).toEqual([]);
        t.run(1 + below(streams, 'blows', 12));
      }
      expect(t.crew(0).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('spills what a broken hold carried, and anyone may take it', () => {
    const t = duel({ mine: [BEAM] });
    const hold = find(t.b, 'smallHold');
    t.give(1, { motor: 6, core: 1 }, t.b);
    hurt(t.state, t.b, hold, 999, away(t.b, hold));
    const pile = t.state.deposits.find((d) => d.kind === 'debris')!;
    expect(pile.stock).toEqual(bag({ motor: 6, core: 1 }));
    const tug = t.spawn(0, STARTER, pile.x, pile.y + 9 * CELL, TURN / 4);
    t.run(4);
    const [id] = Object.entries(t.view(0).deposits).find(([, d]) => d.kind === 'debris')!;
    t.order(0, { type: 'mine', ship: 3, deposit: Number(id), queue: false });
    t.until(() => cargoOf(tug)[indexOf.core] === 1 && cargoOf(tug)[indexOf.motor] === 6, 1200);
    expect(t.state.deposits).not.toContain(pile);
  });

  it('cuts a ship in two where nothing joins its halves any more', () => {
    const t = table();
    const long: Blueprint = {
      name: 'Long',
      modules: [
        ...STARTER.modules.filter((m) => m.type !== 'thruster'),
        ...walk(1, -4, 0),
        put('smallHold', -4, 0),
        put('reactor', -4, 2),
        put('airlock', -2, 0, 3),
        put('thruster', -5, 1, 2),
      ],
    };
    const hull = t.spawn(0, long, 0, SPACE);
    t.give(0, { steel: 8 }, hull);
    t.run(40);
    const crew = t.crew(0).length;
    const neck = partOf(hull, moduleId(-1, 1))!;
    hurt(t.state, hull, neck, 999, away(hull, neck));
    const piece = t.hull(0, 3);
    expect([hull.name, piece.name]).toEqual(['Long', 'Long piece']);
    expect(piece.parts.map((p) => p.type).sort()).toEqual([
      'airlock',
      'corridor',
      'corridor',
      'corridor',
      'reactor',
      'smallHold',
      'thruster',
    ]);
    expect([hasCommand(hull), hasCommand(piece)]).toEqual([true, false]);
    expect(hull.parts.some((p) => p.type === 'thruster')).toBe(false);
    t.run(ticks(60));
    // The piece drifted off. Nobody was lost, and the crew put the corridor back.
    expect(distance(hull.x, hull.y, piece.x, piece.y)).toBeGreaterThan(5 * CELL);
    expect(t.crew(0)).toHaveLength(crew);
    expect(partOf(hull, neck.id)?.phase).toBe('built');
  });
});

describe('recovery', () => {
  it('starts with a new cabin made from cargo, and nobody may fire until the ship had time to leave', () => {
    const t = table();
    const ship = t.hull(1);
    Object.assign(ship, { x: 15 * CELL, y: SPACE, heading: TURN / 2 });
    const hunter = t.spawn(0, armed('Hunter', BEAM), -15 * CELL, SPACE, 0);
    t.run(2);
    const cabin = find(ship, 'cabin');
    const attack: Command = { type: 'attack', ships: [2], target: 1001, module: cabin.id };
    t.order(0, attack);
    t.until(() => !hasCommand(ship), 300);
    t.run(5);
    expect(t.ship(1).activity).toBe('noCommand');
    expect(t.refuse(1, { type: 'visitDepot', ship: 1, queue: false })).toBe('noCommand');
    expect(t.refuse(0, attack)).toBe('truce');
    expect(t.view(0).corps[1].truce).toBeGreaterThan(t.state.tick);
    const strength = () => ship.parts.reduce((sum, p) => sum + p.hp, 0);
    const hurtTo = strength();
    t.order(0, { type: 'setStance', ships: [2], stance: 'attack' });
    t.until(() => hasCommand(ship), ticks(60));
    const back = t.state.tick;
    t.order(1, {
      type: 'move',
      moves: [{ ship: 1, x: 15 * CELL, y: 212 * CELL, heading: null }],
      queue: false,
    });
    t.run(ticks(58));
    expect(strength()).toBeGreaterThanOrEqual(hurtTo);
    expect(hunter.target).toBeNull();
    // It stayed where the hunter can see it, so the fight goes on.
    t.until(() => hunter.target, ticks(5));
    expect(t.state.tick - back).toBeGreaterThanOrEqual(ticks(59));
    expect(t.view(0).corps[1].truce).toBeNull();
  });

  it('lets the robots of a lost ship board another one nearby and work there', () => {
    const t = table();
    const lost = t.spawn(0, armed('Lost'), 0, SPACE);
    const near = t.spawn(0, STARTER, 0, SPACE + 14 * CELL);
    const crew = t.crew(0).filter((w) => w.home === lost.id);
    expect(crew).toHaveLength(4);
    const wrecked = () => t.state.hulls.find((h) => h.name.startsWith(lost.name) && h.owner === 0);
    for (let hull = wrecked(); hull; hull = wrecked()) {
      const part = hull.parts.find((p) => p.phase !== 'planned')!;
      hurt(t.state, hull, part, 9999, away(hull, part));
    }
    expect(problems(t.state)).toEqual([]);
    expect(Object.keys(t.view(0).me.outside)).toHaveLength(4);
    t.until(() => crew.every((w) => w.hull === near.id), ticks(30));
    expect(t.crew(0)).toHaveLength(12);
    expect(Object.values(t.view(0).feed)).toContainEqual(
      expect.objectContaining({ code: 'shipLost', urgent: true, ship: 2 }),
    );
    // New quarters take them in, and no robots appear out of nothing.
    t.give(0, { steel: 4, polymer: 2, motor: 2, control: 2, battery: 2 }, near);
    t.order(0, { type: 'build', ship: 3, modules: [put('smallQuarters', 6, 2)] });
    t.until(() => crew.filter((w) => w.home === near.id).length === MODULES.smallQuarters.robots);
    expect(t.crew(0)).toHaveLength(12);
  });
});

describe('attack orders', () => {
  it('keep a fleeing ship in range until it reaches its zone', () => {
    const t = duel({ mine: [put('lightBeam', 7, 1)] });
    const home = t.state.world.zones[1];
    const out = headingTo(home.x, home.y);
    for (const [hull, far] of [
      [t.a, 125],
      [t.b, 100],
    ] as const)
      Object.assign(hull, {
        x: Math.round(home.x + cosine(out) * far * CELL),
        y: Math.round(home.y + sine(out) * far * CELL),
      });
    t.run(2);
    const start = { x: t.a.x, y: t.a.y };
    t.order(0, { type: 'attack', ships: [2], target: 1001, module: find(t.b, 'quarters').id });
    t.order(1, { type: 'move', moves: [{ ship: 2, x: home.x, y: home.y, heading: null }], queue: false });
    const { range } = MODULES.lightBeam.weapon!;
    t.until(() => {
      t.note();
      expect(distance(t.a.x, t.a.y, t.b.x, t.b.y)).toBeLessThan(range + 10 * CELL);
      return !t.a.route.length;
    }, ticks(40));
    expect(t.fired(t.a).length).toBeGreaterThan(2);
    expect(distance(start.x, start.y, t.a.x, t.a.y)).toBeGreaterThan(20 * CELL);
    expect(distance(t.b.x, t.b.y, home.x, home.y)).toBeLessThanOrEqual(home.radius);
    t.run(5);
    expect(t.a.target).toBeNull();
  });

  it('let a faster ship get away and hold on to a slower one', () => {
    const ballast = [...walk(2, -8, -3), put('largeHold', -8, 3), put('largeHold', -8, -2)];
    const gap = (mine: Placed[], theirs: Placed[]) => {
      const t = duel({ mine: [put('lightBeam', 7, 1), ...mine], theirs, gap: 40 });
      t.order(0, { type: 'attack', ships: [2], target: 1001, module: find(t.b, 'quarters').id });
      // Straight away from the hunter, along the outer belt.
      t.order(1, {
        type: 'move',
        moves: [{ ship: 2, x: 230 * CELL, y: SPACE, heading: null }],
        queue: false,
      });
      const gaps: number[] = [];
      t.run(ticks(25), () => {
        const { speed } = t.ship(0, 2).motion;
        expect(distance(0, 0, t.a.vx, t.a.vy)).toBeLessThanOrEqual(speed + 2);
        gaps.push(distance(t.a.x, t.a.y, t.b.x, t.b.y) / CELL);
      });
      return gaps.at(-1)!;
    };
    expect(gap(ballast, [])).toBeGreaterThan(80);
    expect(gap([], ballast)).toBeLessThan(45);
  });

  it('end with a look at the place where the target was last seen', () => {
    // At this distance it sees the hull's edge, but not the spot where its middle is.
    const t = duel({ mine: [CANNON], gap: 48 });
    t.order(0, { type: 'attack', ships: [2], target: 1001, module: find(t.b, 'cabin').id });
    const seen = { x: t.b.x, y: t.b.y };
    Object.assign(t.b, { x: 0, y: -SPACE });
    t.run(4);
    expect(t.view(0).contacts[1001]).toMatchObject(seen);
    t.until(() => !t.a.route.length, ticks(30));
    expect(t.view(0).contacts[1001]).toBeUndefined();
  });

  it('are refused with a reason', () => {
    const t = duel({ mine: [CANNON] });
    const attack = (ships: number[], target: number, module = find(t.b, 'cabin').id) =>
      t.refuse(0, { type: 'attack', ships, target, module });
    expect(attack([9], 1001)).toBe('noShip');
    expect(attack([1], 1001)).toBe('noWeapon');
    expect(attack([2], 1)).toBe('ownShip');
    expect(attack([2], 1009)).toBe('noTarget');
    expect(attack([2], 1001, moduleId(20, 20))).toBe('noModule');
    expect(attack([2, 1], 1001)).toBe('noWeapon');
    expect(t.a.route).toEqual([]);
    expect(t.refuse(0, { type: 'setStance', ships: [2, 9], stance: 'hold' })).toBe('noShip');
    expect(t.a.stance).toBe('defend');
  });
});

it('shows shots to both sides and to witnesses, and to nobody else', () => {
  const t = table({ seats: 4 });
  const ship = (seat: number, x: number, y: number, ...extra: Placed[]) =>
    t.spawn(seat, armed('Ship ' + seat, ...extra), x * CELL, y * CELL, seat ? TURN / 2 : 0);
  ship(0, -15, 220, BEAM);
  ship(1, 15, 220);
  ship(2, 0, 250);
  ship(3, 0, -220);
  t.run(2);
  t.order(0, { type: 'setStance', ships: [2], stance: 'attack' });
  t.until(() => t.state.shots.length, 50);
  const seen = [0, 1, 2, 3].map((seat) => Object.keys(t.view(seat).shots).length > 0);
  expect(seen).toEqual([true, true, true, false]);
  const [shot] = Object.values(t.view(2).shots);
  expect(Object.keys(shot).sort()).toEqual(['fired', 'from', 'lands', 'result', 'to', 'weapon']);
});
