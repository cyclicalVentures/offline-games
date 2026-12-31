import { afterEach, describe, expect, it, vi } from 'vitest';
import { FABRICATED, GOOD_INFO, RECIPES, RECIPE_LIST, baseSeconds, batchSeconds, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { goBy } from '../../src/games/belt-foundry/core/bag';
import { withStaffing63 } from '../../src/games/belt-foundry/core/crew';
import { productionSeconds } from '../../src/games/belt-foundry/core/rivals/colony/program';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import * as picker from '../../src/games/belt-foundry/ui/picker';
import { roomInfo } from '../../src/games/belt-foundry/ui/inspection';
import { goodPage } from '../../src/games/belt-foundry/ui/goods';
import { capacityPanel } from '../../src/games/belt-foundry/ui/capacity';
import { Scene, UNARMED, at, g } from './scene';

afterEach(() => goBy({ project: { recipes: RECIPE_LIST } }));

it('keeps the cost, yield, reference values and first-machine cadence of recipe list 1', () => {
  goBy({ project: { recipes: 1 } });
  const before = RECIPES, prices = GOOD_INFO;
  for (const good of FABRICATED) expect(batchSeconds(before[good], 3)).toBe(before[good].seconds);
  goBy({ project: { recipes: RECIPE_LIST } });
  expect(RECIPES).toEqual(before);
  expect(GOOD_INFO).toEqual(prices);
  for (const good of FABRICATED) {
    const r = RECIPES[good];
    expect(baseSeconds(r)).toBe(before[good].seconds * 2 ** (r.tier - 1));
    expect(batchSeconds(r, r.tier)).toBe(before[good].seconds);
  }
});

it('bounds rival manufacturing time by the capacity of eligible machines', () => {
  expect(productionSeconds({ steel: 7 }, [1, 2, 3])).toBe(6);
  expect(productionSeconds({ steel: 1, motor: 1 }, [1, 2])).toBe(12);
  expect(productionSeconds({ motor: 1 }, [3])).toBe(6);
  expect(productionSeconds({ core: 1 }, [1, 2, 3])).toBe(60);
  expect(productionSeconds({ motor: 1 }, [1, 1])).toBe(Infinity);
  expect(productionSeconds({}, [])).toBe(0);
});

// Use the changeover test's working shop. Its own bots fetch the ingredients, staff the machine and put away the output.
function workshop(mode: GameMode, legacy: boolean) {
  // The recorded hash comes from a match that began with list 2.
  const scene = new Scene({ mode, recipes: legacy ? 2 : undefined });
  if (legacy) {
    scene.state.project.recipes = 1;
    scene.state.project.prices = mode === 'warp' ? 6 : 7;
  }
  goBy(scene.state);
  const ship = scene.ship([
    ...UNARMED.modules, at('quarters', -4, -4), ...[3, 4, 5].map(y => at('corridor', -5, y)),
    ...Array.from({ length: 9 }, (_, i) => at('corridor', -4 + i, 5)),
    at('fab3', -1, 6), at('storage', -4, 6), at('storage', 3, 6),
  ], { cargo: { carbon: 40, silica: 20 } });
  const part = scene.part(ship, 'fab3');
  scene.ok({ type: 'setRecipe', ship: ship.id, module: part.id, good: 'polymer', limit: null });
  return { scene, ship, part };
}

describe.each(['warp', 'colony'] as const)('%s fabricator', mode => {
  it('quotes the selected tier on the picker, resource page and working room', () => {
    const { scene, ship, part } = workshop(mode, false);
    const view = scene.view();
    const menu = vi.spyOn(picker, 'pick');
    const html = roomInfo(view, ship.id, part.id, scene.module(ship, part));
    const options = menu.mock.calls.find(([name]) => name === 'recipe')![2];
    menu.mockRestore();
    expect(html).toContain('1.75s');
    expect(html).toContain('140 energy on average');
    const panel = capacityPanel(ship.parts, new Map([[ship.parts.indexOf(part), 'polymer']]));
    expect(panel).toContain('140 energy over 1.75 s on average');
    expect(options.find(o => o.value === 'steel')!.say).toContain('make 6 in 1.5 seconds. Max per min · 240 steel');
    expect(goodPage(view, 'steel', 6)).toContain('II 3 s · III 1.5 s');
    expect(options.some(o => o.value === 'water')).toBe(mode === 'colony');
  });

  it('keeps a half tick for the same recipe only and preserves the normal setup delay', () => {
    const { scene, ship, part } = workshop(mode, false);
    scene.until(() => !!part.fab!.half, 1000);
    const order = { type: 'setRecipe', ship: ship.id, module: part.id, limit: null } as const;
    scene.ok({ ...order, good: 'polymer', limit: 100 });
    expect(part.fab!.half).toBe(true);
    scene.ok({ ...order, good: 'steel' });
    expect(part.fab!.half).toBeUndefined();
    expect(part.fab!.until).toBe(scene.state.tick + 300);
    scene.check();
  });

  it.each([false, true])('replays the journal with a live batch, legacy %s', async legacy => {
    const { scene, ship, part } = workshop(mode, legacy);
    const { state } = scene;
    // Generate a legacy journal and its reference state with the same
    // dispatcher used when that journal is reopened, including factory yards.
    const run = (play: () => void) => legacy ? withStaffing63(state, play) : play();
    run(() => scene.until(() => !!part.fab!.left && (legacy || !!part.fab!.half), 1000));
    const view = scene.module(ship, part).fab!;
    expect(view.batch!.pace).toBeCloseTo(1 / (legacy ? 70 : 17));
    expect(view.bestRate).toBeCloseTo(360 / (legacy ? 7 : 1.75));
    const checkpoint = {
      state: JSON.stringify(legacy ? { ...state, schema: 21 } : state), tick: state.tick, after: 0, seats: [{ last: 0, receipts: [] }],
      rules: legacy ? '21.44' : RULES,
    };
    run(() => scene.run(96));
    expect(state.ledger.produced[g('polymer')]).toBeGreaterThanOrEqual(legacy ? 6 : 12);
    const { tick, match } = state;
    const journal = [{ n: 1, tick, action: null }];
    expect(goesBack({ checkpoint, journal })).toBe(0);
    const store = new MemoryStore();
    await store.commit(match, {
      slot: { match, mode: 'solo', title: '', phase: 'playing', tick, updated: 0, names: ['P0'], devices: [] },
      checkpoint, journal,
    });
    goBy({ project: { recipes: legacy ? RECIPE_LIST : 1 } });
    const host = await Authority.restore(store, match);
    expect(host.state.tick).toBe(tick);
    expect(hashOf(host.state)).toEqual(hashOf(state));
    expect(problems(host.state)).toEqual([]);
    // The same fixture run on signed 0.22.19 (9781a287), including all bot jobs and production records.
    // Compare using the schema number the old host actually hashed.
    if (legacy) expect(hashOf({ ...host.state, schema: 21 })).toBe(mode === 'warp' ? '5a250e3980e60f70' : 'da50fa08bb47f522');
  });
});
