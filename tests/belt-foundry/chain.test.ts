import { describe, expect, it } from 'vitest';
import {
  GOODS,
  MADE,
  MODULES,
  MODULE_TYPES,
  RAW,
  RECIPES,
  STARTER,
  bomOf,
  buildableIn,
  goodsIn,
  isOld,
  isProject,
  isRaw,
  type Good,
  type MadeGood,
  type ModuleDef,
  type ModuleType,
  type Stock,
} from '../../src/games/belt-foundry/shared';
import { bag } from '../../src/games/belt-foundry/core/bag';
import { lacks } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { MAP, START_CARGO } from '../../src/games/belt-foundry/core/rules';
import { Scene, UNARMED, at } from './scene';

const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const kinds = (stock: Stock) => (Object.keys(stock) as Good[]).filter((g) => stock[g]);
/** Steps of work between ore and a good. */
const stages = (g: Good): number => (isRaw(g) ? 0 : 1 + Math.max(...kinds(RECIPES[g as MadeGood].inputs).map(stages)));
/** What a warp race knows. The rest of both lists is for a colony match. A room that is no longer built can still stand in an old match. */
const KNOWN = goodsIn('warp');
const ROOMS = MODULE_TYPES.filter((t) => isOld(t) || buildableIn('warp').includes(t));
const fabs = ROOMS.filter((t) => def(t).fab);

/**
 * What can be made and built, in this order, by somebody who has the first ship and what is aboard, digs every ore and never
 * deals with the depot. `without` a good, nobody ever digs or makes that.
 */
function reach(without?: Good) {
  const project = new Scene().state.project;
  const goods = new Set<Good>(RAW.filter((good) => good !== without));
  const rooms = new Set<ModuleType>();
  const order: string[] = [];
  let tier = 0;
  for (let more = true; more; ) {
    more = false;
    for (const good of MADE)
      if (good !== without && !goods.has(good) && RECIPES[good].tier <= tier && kinds(RECIPES[good].inputs).every((g) => goods.has(g))) {
        goods.add(good);
        order.push(good);
        more = true;
      }
    for (const type of ROOMS) {
      if (rooms.has(type)) continue;
      const bill = bomOf(type, project);
      // Before there is a fabricator, only what is aboard counts, and only as much as there is.
      const paid = tier ? kinds(bill).every((g) => goods.has(g)) : kinds(bill).every((g) => bill[g]! <= (START_CARGO[g] ?? 0));
      if (!paid) continue;
      rooms.add(type);
      order.push(type);
      if (tier && !def(type).fab) continue;
      // The first round is only about the first fabricator. Everything else has to be made.
      if (def(type).fab) tier = Math.max(tier, def(type).fab!.tier);
      more = true;
    }
  }
  return { goods, rooms, order };
}

describe('the way from the first ship to everything else', () => {
  it('leads to every good and every room without the depot, and nothing is needed to get to itself', () => {
    const { goods, rooms, order } = reach();
    expect(KNOWN.filter((g) => !goods.has(g))).toEqual([]);
    expect(ROOMS.filter((t) => !rooms.has(t))).toEqual([]);
    expect(order.indexOf('fab1')).toBeLessThan(order.indexOf('steel'));
    expect(order.indexOf('fab2')).toBeGreaterThan(order.indexOf('wafer'));
    expect(order.indexOf('fab3')).toBeGreaterThan(order.indexOf('exchanger'));
  });

  it('runs in no circle, whichever recipe or bill it begins with', () => {
    const project = new Scene().state.project;
    // A good needs its ingredients and the simplest room that makes it. A room needs its parts.
    const needs = (what: Good | ModuleType): (Good | ModuleType)[] => {
      if (what in MODULES) return kinds(bomOf(what as ModuleType, project));
      if (isRaw(what as Good)) return [];
      const { inputs, tier } = RECIPES[what as MadeGood];
      return [...kinds(inputs), fabs.find((t) => t === 'fab' + tier)!];
    };
    const fine = new Set<string>();
    const walk = (what: Good | ModuleType, above: string[]) => {
      // The one circle there has to be: a Fabricator I takes steel and wire. That is why both are aboard at the start.
      if (fine.has(what) || (above.length && what === 'fab1')) return;
      expect(above, [...above, what].join(' needs ')).not.toContain(what);
      needs(what).forEach((next) => walk(next, [...above, what]));
      fine.add(what);
    };
    [...ROOMS, ...KNOWN].forEach((what) => walk(what, []));
  });

  it('asks for a power assembly only in heavy rooms, and never on the way to the first one or after a loss', () => {
    const { project } = new Scene().state;
    const users = ROOMS.filter((t) => bomOf(t, project).powerAssembly);
    expect(users).toEqual(['bigReactor', 'largeThruster', 'heavyCannon', 'heavyBeam', 'heavyShield', 'manifold']);
    expect(RECIPES.powerAssembly.tier).toBe(3);
    for (const good of MADE) expect(RECIPES[good].inputs.powerAssembly).toBeUndefined();
    const { goods, rooms } = reach('powerAssembly');
    expect(KNOWN.filter((g) => !goods.has(g))).toEqual(['powerAssembly']);
    expect(ROOMS.filter((t) => !rooms.has(t))).toEqual(users);
    // The ship somebody gets after losing the last one is like the first.
    for (const { type } of STARTER.modules) expect(users).not.toContain(type);
  });

  it('needs no stellium for anything on the way to stellium', () => {
    const { goods, rooms } = reach('stellium');
    // Only a Fabricator III uses it up, and only for these.
    expect(MADE.filter((good) => !goods.has(good))).toEqual(['core', 'nav', 'powerAssembly']);
    const lacking = ROOMS.filter((t) => !rooms.has(t));
    // A ship that gets there digs, sees, keeps ore, houses bots and makes things, all of that in every size there is.
    for (const type of lacking) {
      const { drill, sight, storage, bots, fab, floor } = def(type);
      expect([drill, sight, storage, bots, fab].some(Boolean), type).toBe(false);
      expect(floor === 'room', type).toBe(false);
    }
    // What else it needs, power, push and arms, comes in at least one size without. Only the warp drive does not.
    for (const type of lacking.filter((t) => !isProject(t))) {
      const { family } = def(type);
      expect(family, type).toBeDefined();
      expect([...rooms].some((t) => def(t).family === family), type).toBe(true);
    }
    expect(lacking.filter(isProject)).toHaveLength(3);
  });

  it('needs only what the fabricators before it make', () => {
    for (const type of fabs) {
      const { tier } = def(type).fab!;
      for (const good of kinds(def(type).bom)) if (tier > 1) expect(RECIPES[good as MadeGood].tier, `${good} in ${type}`).toBeLessThan(tier);
    }
    for (const good of MADE) for (const input of kinds(RECIPES[good].inputs)) if (!isRaw(input)) expect(RECIPES[input as MadeGood].tier).toBeLessThanOrEqual(RECIPES[good].tier);
  });

  it('begins with a Fabricator I out of what is aboard, and Fabricator II takes a good deal more than that', () => {
    for (const good of kinds(def('fab1').bom)) expect(START_CARGO[good]).toBeGreaterThanOrEqual(def('fab1').bom[good]! + (good === 'steel' ? 4 : 0));
    // The steel for both is aboard. The rest of the second one has to be made first.
    expect(START_CARGO.steel).toBeGreaterThanOrEqual(def('fab1').bom.steel! + def('fab2').bom.steel!);
    for (const good of kinds(def('fab2').bom)) if (good !== 'steel') expect(def('fab2').bom[good], good).toBeGreaterThan(START_CARGO[good]! * 1.4);
  });

  it('finds every ore for Fabricator II in its own zone', () => {
    const near = new Set(MAP.home.flatMap(({ ore }) => kinds(ore)));
    const ores = new Set<Good>();
    const down = (good: Good): void => void (isRaw(good) ? ores.add(good) : kinds(RECIPES[good as MadeGood].inputs).forEach(down));
    kinds(def('fab2').bom).forEach(down);
    kinds(def('fab3').bom).forEach(down);
    expect([...ores].filter((g) => !near.has(g))).toEqual([]);
  });
});

describe('what goods are good for', () => {
  it('is never more than five steps of work away from ore', () => {
    for (const good of MADE) expect(stages(good), good).toBeLessThanOrEqual(5);
  });
  it('is at least two rooms outside of the warp drive, but for the two that take stellium', () => {
    const uses = (good: Good) => ROOMS.filter((t) => !isProject(t) && def(t).bom[good]);
    for (const good of MADE)
      if (RECIPES[good].tier > 1 && !kinds(RECIPES[good].inputs).includes('stellium')) expect(uses(good).length, good).toBeGreaterThanOrEqual(2);
    for (const good of ['core', 'nav'] as const) expect(uses(good)).toEqual([]);
  });
});

describe('a match from before the prices changed', () => {
  const old = () => {
    const scene = new Scene();
    delete scene.state.project.prices;
    return scene;
  };
  const design = [...UNARMED.modules, at('corridor', -5, 3), at('fab2', -4, 3)];

  it('goes on with the prices it began with', () => {
    const { state } = old();
    expect(bomOf('fab2', state.project)).toEqual({ steel: 20, wire: 10, polymer: 8, wafer: 8 });
    expect(bomOf('fab3', state.project)).toEqual({ steel: 12, truss: 12, control: 12, motor: 8 });
    expect(bomOf('fab1', state.project)).toEqual(def('fab1').bom);
    expect(bomOf('fab2', new Scene().state.project)).toEqual(def('fab2').bom);
    expect(bomOf('fab2')).toEqual(def('fab2').bom);
  });

  it('lacks nothing in a room that stands, and repairs it with what was in it', () => {
    const scene = old();
    const hull = scene.ship(design);
    const part = scene.part(hull, 'fab2');
    expect(lacks(scene.state, part)).toEqual(bag());
    hurt(scene.state, hull, part, 100, { x: hull.x, y: hull.y });
    scene.ok({ type: 'setCollect', ship: hull.id, on: true });
    scene.until(() => part.hp === def('fab2').integrity, 3000);
    expect(part.made).toEqual(bag({ steel: 20, wire: 10, polymer: 8, wafer: 8 }));
  });

  it('finishes a room that is half built with the rest of the old price', () => {
    const scene = old();
    const hull = scene.ship(UNARMED.modules, { cargo: { steel: 14, wire: 4 }, dy: 300 });
    expect(scene.add(hull, at('corridor', -5, 3), at('fab2', -4, 3)).ok).toBe(true);
    const ghost = hull.ghosts.find((g) => g.type === 'fab2')!;
    ghost.made = bag({ steel: 10, wire: 6, polymer: 8 });
    [scene.state.ledger.start[GOODS.indexOf('steel')], scene.state.ledger.start[GOODS.indexOf('wire')], scene.state.ledger.start[GOODS.indexOf('polymer')]] = [
      scene.state.ledger.start[GOODS.indexOf('steel')] + 10,
      scene.state.ledger.start[GOODS.indexOf('wire')] + 6,
      scene.state.ledger.start[GOODS.indexOf('polymer')] + 8,
    ];
    scene.run(200);
    expect(hull.parts.some((p) => p.type === 'fab2')).toBe(false);
    scene.give(hull, { wafer: 8 });
    scene.until(() => hull.parts.some((p) => p.type === 'fab2'), 600);
  });
});
