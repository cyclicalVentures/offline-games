import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CHANGE, GOODS, MODULES, changeTime, ticks, type DesignPart, type MadeGood, type ModuleType, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { newMind } from '../../src/games/belt-foundry/core/rivals';
import { recipes } from '../../src/games/belt-foundry/core/rivals/factory';
import { survey } from '../../src/games/belt-foundry/core/rivals/survey';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, UNARMED, at } from './scene';

vi.setConfig({ testTimeout: 60_000 });

const g = (good: MadeGood) => GOODS.indexOf(good);
/** A ship with a hall below its rooms, a fabricator there and plenty of everything for the goods below. */
function works(type: ModuleType = 'fab3') {
  const scene = new Scene();
  const ship = scene.ship([...UNARMED.modules, at('quarters', -4, -4), ...[3, 4, 5].map((y) => at('corridor', -5, y)), ...Array.from({ length: 9 }, (_, i) => at('corridor', -4 + i, 5)), at(type, -1, 6), at('storage', -4, 6), at('storage', 3, 6)], {
    cargo: { steel: 60, wire: 60, polymer: 40, wafer: 60, control: 60, motor: 40, truss: 40 },
  });
  const fab = scene.part(ship, type);
  const make = (good: MadeGood | null, part: { id: number } = fab, limit: number | null = null) => scene.ok({ type: 'setRecipe', ship: ship.id, module: part.id, good, limit });
  const view = (part: Part = fab) => scene.module(ship, part).fab!;
  /** Seconds until the next batch begins, from now. */
  const begins = (part: () => Part | undefined = () => fab) => {
    const from = scene.state.tick;
    scene.until(() => (part()?.fab!.left ?? 0) > 0, 900);
    return (scene.state.tick - from) / 10;
  };
  return { scene, ship, fab, make, view, begins };
}

describe('another recipe', () => {
  it('takes no time in a Fabricator I, 10 seconds in a II and 30 in a III', () => {
    expect(CHANGE).toEqual({ 1: 0, 2: 10, 3: 30 });
    for (const [type, from, to, wait] of [['fab1', 'steel', 'wire', 0], ['fab2', 'control', 'motor', 10], ['fab3', 'control', 'radar', 30], ['oldFab3', 'control', 'radar', 30]] as const) {
      const { scene, ship, fab, make, view, begins } = works(type);
      scene.give(ship, { iron: 12, carbon: 4, copper: 20 });
      // The first choice is free, and it can be told before choosing.
      expect(changeTime(view(), from)).toBe(0);
      make(from);
      expect(view()).toMatchObject({ good: from, set: from, changing: null, tier: MODULES[type].fab!.tier });
      // Only bots have to bring what goes into it.
      expect(begins()).toBeLessThan(25);
      expect(changeTime(view(), from)).toBe(0);
      expect(changeTime(view(), to)).toBe(ticks(wait));
      const { tick } = scene.state;
      make(to);
      // The batch stops at once and gives back what was in it.
      expect(fab.fab!.left).toBe(0);
      expect(problems(scene.state)).toEqual([]);
      expect(view()).toMatchObject({ good: to, set: to, batch: null, changing: wait ? { until: tick + ticks(wait) } : null });
      const took = begins();
      expect(took).toBeGreaterThanOrEqual(wait);
      expect(took).toBeLessThan(wait + 25);
      expect(view().changing).toBeNull();
      scene.check();
    }
  });

  it('says that it gets ready, and not that something is missing', () => {
    const { scene, ship, fab, make } = works();
    make('radar');
    scene.run(20);
    make('exchanger');
    scene.run(5);
    expect(scene.module(ship, fab).status).toMatchObject({ state: 'ready', blockers: [] });
    scene.run(ticks(30));
    expect(scene.module(ship, fab).status.blockers).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'noMaterial', good: 'coolant' })]));
  });

  it('costs nothing when it is the one it is still set up for, also after a time without any', () => {
    const { scene, make, view, begins } = works();
    make('radar');
    begins();
    make(null);
    expect(view()).toMatchObject({ good: null, set: 'radar', changing: null });
    scene.run(50);
    expect(changeTime(view(), 'radar')).toBe(0);
    make('radar');
    expect(view().changing).toBeNull();
    expect(begins()).toBeLessThan(25);
  });
});

describe('the wait for another recipe', () => {
  /** Set up for radars, and after two seconds of the change to control assemblies. */
  function changing() {
    const all = works();
    all.make('radar');
    all.begins();
    const { tick } = all.scene.state;
    all.make('control');
    all.scene.run(20);
    return { ...all, until: tick + ticks(30) };
  }
  const left = (all: ReturnType<typeof changing>) => (all.until - all.scene.state.tick) / 10;

  it('is not shorter for a new limit, none, the same again, or off and on', () => {
    for (const trick of ['limit', 'same', 'none', 'off'] as const) {
      const all = changing();
      const { scene, ship, fab, make, view } = all;
      if (trick === 'limit') [30, null].forEach((n) => make('control', fab, n));
      if (trick === 'same') make('control');
      if (trick === 'none') {
        make(null);
        scene.run(30);
        expect(view()).toMatchObject({ good: null, set: 'control', changing: { until: all.until } });
        make('control');
      }
      if (trick === 'off')
        for (const on of [false, true]) {
          scene.ok({ type: 'setActive', ship: ship.id, module: fab.id, on });
          scene.run(10);
        }
      expect(view().changing, trick).toEqual({ until: all.until });
      expect(all.begins(), trick).toBeGreaterThanOrEqual(all.until / 10 - scene.state.tick / 10);
      expect(scene.state.tick).toBeGreaterThanOrEqual(all.until);
    }
  });

  it('begins anew for a third one and for the one before', () => {
    for (const good of ['motor', 'radar'] as const) {
      const { scene, make, view, begins } = changing();
      make(good);
      expect(view().changing).toEqual({ until: scene.state.tick + ticks(30) });
      expect(begins()).toBeGreaterThanOrEqual(30);
    }
  });

  it('stays when the room is moved', () => {
    const all = changing();
    const { scene, ship, fab } = all;
    expect(scene.refit(ship, (d) => d.map((m) => (m.id === fab.id ? { ...m, y: 1, x: 5 } : m)).concat([{ ...at('corridor', 5, 5), id: null }, { ...at('corridor', 5, 4), id: null }]))).toMatchObject({ ok: true });
    scene.until(() => fab.x === 5, 200);
    expect(all.view().changing).toEqual({ until: all.until });
    expect(left(all)).toBeGreaterThan(20);
    all.begins();
    expect(scene.state.tick).toBeGreaterThanOrEqual(all.until);
  });

  const others = (d: DesignPart[]) => d.filter((m) => m.type !== 'fab3');
  it('stays when it is taken apart and built again at once', () => {
    for (const next of ['control', 'motor', 'radar'] as const) {
      const all = changing();
      const { scene, ship, make } = all;
      const answer = scene.refit(ship, (d) => [...others(d), { ...at('fab3', -1, 6), id: null }]);
      expect(answer).toMatchObject({ ok: true });
      // All of it was aboard, so it stands there already. Only the time is not won.
      const again = scene.part(ship, 'fab3');
      expect(again.id).not.toBe(all.fab.id);
      const { tick } = scene.state;
      make(next, again);
      const until = next === 'control' ? all.until : tick + ticks(30);
      expect(all.view(again).changing, next).toEqual({ until });
      all.begins(() => again);
      expect(scene.state.tick).toBeGreaterThanOrEqual(until);
      scene.check();
    }
  });

  it('is there as well when a fabricator at work is taken apart for another recipe, on this ship or the next', () => {
    const { scene, ship, make, begins } = works();
    make('radar');
    begins();
    const beside = scene.ship([...UNARMED.modules, ...[3, 4, 5].map((y) => at('corridor', -5, y)), ...[-4, -3, -2, -1].map((x) => at('corridor', x, 5))], { dy: 90, cargo: { ...MODULES.fab3.bom } });
    scene.refit(ship, others);
    expect(scene.part(ship, 'fab3')).toBeUndefined();
    scene.run(100);
    // A plan may name its recipe beforehand. Whatever it names, the ten seconds that passed are all that is won.
    expect(scene.add(beside, at('fab3', -1, 6))).toMatchObject({ ok: true });
    const again = scene.part(beside, 'fab3');
    const { tick } = scene.state;
    scene.ok({ type: 'setRecipe', ship: beside.id, module: again.id, good: 'motor', limit: null });
    expect(again.fab).toMatchObject({ set: g('motor'), until: tick + ticks(30) });
    // Once it would have been ready anyway, a new one is a new one.
    const third = works();
    third.make('radar');
    third.begins();
    third.scene.refit(third.ship, others);
    third.scene.run(ticks(30));
    third.scene.add(third.ship, at('fab3', -1, 6));
    const new3 = third.scene.part(third.ship, 'fab3');
    third.make('motor', new3);
    expect(third.view(new3).changing).toBeNull();
    expect(third.scene.state.corps[0].apart).toBeUndefined();
  });

  it('stays when it is shot away and the bots build it again, or its plan is dropped for a new one', () => {
    for (const drop of [false, true]) {
      const all = changing();
      const { scene, ship, make } = all;
      hurt(scene.state, ship, all.fab, 9999, partCentre(ship, all.fab));
      const plan = ship.ghosts.find((x) => x.type === 'fab3')!;
      expect(plan.fab).toMatchObject({ good: g('control'), set: g('control'), until: all.until });
      if (drop) {
        scene.give(ship, MODULES.fab3.bom);
        expect(scene.refit(ship, (d) => [...others(d), { ...at('fab3', -1, 6), id: null }])).toMatchObject({ ok: true });
        make('control', scene.part(ship, 'fab3'));
      } else scene.give(ship, MODULES.fab3.bom);
      const again = () => ship.parts.find((p) => p.type === 'fab3');
      all.begins(again);
      expect(scene.state.tick).toBeGreaterThanOrEqual(all.until);
      expect(again()!.fab!.set).toBe(g('control'));
      scene.check();
    }
  });

  it('is counted in ticks of the match, and goes on where it was after saving', () => {
    const all = changing();
    const copy = JSON.parse(JSON.stringify(all.scene.state)) as State;
    expect(hashOf(copy)).toBe(hashOf(all.scene.state));
    for (let i = 0; i < 800; i++) {
      step(copy);
      step(all.scene.state);
    }
    expect(hashOf(copy)).toBe(hashOf(all.scene.state));
    expect(copy.ledger.produced[g('control')]).toBeGreaterThan(0);
  });
});

describe('a rival', () => {
  /** What it would tell its fabricators, with two Fabricators I, one II and one III. */
  function ask(cargo: Partial<Record<(typeof GOODS)[number], number>>, set: Partial<Record<ModuleType, MadeGood>>) {
    const scene = new Scene();
    const ship: Hull = scene.ship([...UNARMED.modules, ...[3, 4, 5].map((y) => at('corridor', -5, y)), ...Array.from({ length: 9 }, (_, i) => at('corridor', -4 + i, 5)), at('fab3', -1, 6), at('storage', -4, 6), at('fab2', 3, 6), at('fab1', 3, 3), at('fab1', 1, 3)], { cargo });
    for (const [type, good] of Object.entries(set)) scene.ok({ type: 'setRecipe', ship: ship.id, module: scene.part(ship, type as ModuleType).id, good, limit: null });
    const view = scene.view();
    const mind = newMind();
    const s = survey(view, mind)!;
    const own = { ...s, ship: scene.own(ship) as OwnShipView, id: ship.id };
    return { own, said: (stock = own.stock, steps = own.steps) => recipes({ ...own, stock, steps }).map((c) => c as { module: number; good: MadeGood | null }), of: (type: ModuleType) => scene.part(ship, type).id };
  }
  const all = (goods: Partial<Record<(typeof GOODS)[number], number>>) => ({ ...Object.fromEntries(GOODS.map((x) => [x, 0])), ...goods }) as Record<(typeof GOODS)[number], number>;
  const want = (bill: Partial<Record<MadeGood, number>>) => [{ step: { name: 'test', modules: [] }, bill }] as never;

  it('stays with a recipe as long as it has a use for it, and changes for what only that machine can make', () => {
    const { said, of } = ask({}, { fab2: 'control', fab3: 'control' });
    // Both kinds are wanted and could begin. The second keeps its own instead of changing back and forth.
    const first = said(all({ wire: 40, wafer: 40, polymer: 20, steel: 40, control: 8 }), want({ control: 40, motor: 20 }));
    expect(first.find((c) => c.module === of('fab2'))?.good ?? 'control').toBe('control');
    // Radars can only come from the third one, so that is worth half a minute.
    const second = said(all({ wire: 40, wafer: 40, polymer: 20, steel: 40, control: 20, motor: 10 }), want({ radar: 16, control: 60 }));
    expect(second.find((c) => c.module === of('fab3'))?.good).toBe('radar');
  });

  it('leaves one alone that is getting ready, also a rival of a match from before', () => {
    const { own, of } = ask({}, { fab3: 'control' });
    const module = of('fab3');
    const fab = own.ship.modules[module].fab!;
    const stock = all({ wire: 40, wafer: 40, polymer: 20, control: 20, motor: 10 });
    const steps = want({ radar: 8, control: 60 });
    const told = (changing: { until: number } | null) => {
      const ship = { ...own.ship, modules: { ...own.ship.modules, [module]: { ...own.ship.modules[module], fab: { ...fab, changing } } } };
      return recipes({ ...own, ship, stock, steps }).filter((c) => 'module' in c && c.module === module);
    };
    expect(told(null)).toMatchObject([{ good: 'radar' }]);
    expect(told({ until: own.view.tick + 100 })).toEqual([]);
    expect(readFileSync(new URL('../../src/games/belt-foundry/core/rivals/first/index.ts', import.meta.url), 'utf8')).toContain("import { recipes } from '../factory';");
  });

  it('does not spend half a minute on six seconds of work that a smaller one does as well', () => {
    const { said, of } = ask({}, { fab3: 'control' });
    const list = said(all({ iron: 6, carbon: 2 }), want({ steel: 6 }));
    expect(list.find((c) => c.module === of('fab3'))?.good ?? null).toBeNull();
    expect(list.some((c) => c.good === 'steel')).toBe(true);
  });
});
