import { UNARMED } from './unarmed';
import { expect, it, vi } from 'vitest';
import { BLUEPRINTS, GOODS, MADE, RECIPES, inspect, projectWork, units, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { decide, newMind } from '../../src/games/belt-foundry/core/rivals';
import { GROWTH, SECOND_GUN } from '../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/guard';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

// These play minutes of a match, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

const race = (seed: number, humans = [false, false]) =>
  newMatch({ match: 'race', seed, players: humans.map((human, i) => ({ name: 'R' + i, human })) });

it('gives every version of the project about the same amount of work, much of it for a Fabricator III', () => {
  const work = BLUEPRINTS.map(projectWork);
  const minutes = ({ batches }: (typeof work)[number], from: number) =>
    MADE.reduce((sum, good) => sum + (RECIPES[good].tier >= from ? (batches[good] ?? 0) * RECIPES[good].seconds : 0), 0) / 60;
  const within = (all: number[], least: number, most: number) => {
    expect(Math.min(...all)).toBeGreaterThanOrEqual(least);
    expect(Math.max(...all)).toBeLessThanOrEqual(most);
    expect(Math.max(...all) / Math.min(...all)).toBeLessThan(1.05);
  };
  within(work.map((w) => units(w.raw)), 1070, 1120);
  within(work.map((w) => w.machineSeconds / 60), 64, 67);
  within(work.map((w) => minutes(w, 3)), 27, 29);
  for (const { raw } of work) expect(raw.stellium).toBe(72);
  // At the very best, with two Fabricators I and one II beside them. In play fetching, power and ore come on top.
  const best = (w: (typeof work)[number], third: number) => Math.max(minutes(w, 3) / third, minutes(w, 2) / (third + 1), minutes(w, 1) / (third + 3));
  const at = [1, 2, 3, 4].map((n) => Math.max(...work.map((w) => best(w, n))));
  expect(at[0]).toBeGreaterThan(25);
  expect(at[2]).toBeLessThan(12);
  // The second saves more than ten minutes, the third a few, the fourth two and the fifth hardly any.
  expect(at[0] - at[1]).toBeGreaterThan(10);
  expect(at[1] - at[2]).toBeGreaterThan(3);
  expect(at[2] - at[3]).toBeGreaterThan(1.5);
});

it('starts a rival with exactly what a player gets', () => {
  const state = race(4, [true, false]);
  const [player, rival] = [0, 1].map((seat) => {
    const { cargo, modules, crew } = Object.values(viewFor(state, seat).ships).find((s) => s.own) as OwnShipView;
    return {
      cargo: cargo.stock,
      bots: crew.bots,
      modules: Object.values(modules).map(({ type, x, y, rot, health }) => ({ type, x, y, rot, health })),
      cash: state.accounts[seat].cash,
      known: Object.values(viewFor(state, seat).rocks).map((r) => r.ores.join() + ' ' + units(r.stock ?? {})).sort(),
    };
  });
  expect(rival).toEqual(player);
});

it('decides from its own view alone, and leaves that view as it was', () => {
  const state = race(5);
  while (state.tick < 1200) step(state);
  const view = JSON.parse(JSON.stringify(viewFor(state, 0))) as ReturnType<typeof viewFor>;
  const mind = JSON.stringify(state.corps[0].mind ?? newMind());
  const before = JSON.stringify(view);
  const first = decide(view, JSON.parse(mind));
  expect(JSON.stringify(view)).toBe(before);
  // What the other side does out of its sight makes no difference.
  const hidden = JSON.parse(JSON.stringify(state)) as State;
  hidden.accounts[1].cash = 1;
  hidden.corps[1].bots = [];
  const other = JSON.parse(JSON.stringify(viewFor(hidden, 0))) as ReturnType<typeof viewFor>;
  expect(decide(other, JSON.parse(mind))).toEqual(first);
});

it('plans a ship that stays valid at every step', () => {
  const project = { variant: 0, bom: BLUEPRINTS[0], prices: 2 };
  // The second ship may have to go on as the main one, with its extra gun and shield.
  for (const start of [UNARMED.modules, GUARD.modules]) {
    let modules = [...start];
    const armed = modules.some((m) => m.type === 'cannon');
    for (const { name, modules: more } of armed ? GROWTH : [...GROWTH.slice(0, 13), SECOND_GUN, ...GROWTH.slice(13)]) {
      // Like the rival itself, which never builds what is there already.
      modules = [...modules, ...more.filter((m) => !modules.some((o) => o.type === m.type && o.x === m.x && o.y === m.y))];
      const design = inspect(modules, project);
      expect([name, design.buildable, design.issues]).toEqual([name, true, []]);
    }
  }
});

it('builds up with what it mined itself, and goes on the same way after saving', () => {
  const a = race(6);
  let b = race(6);
  const size = (s: State) => s.hulls.filter((h) => h.owner === 0).reduce((n, h) => n + h.parts.length, 0);
  const before = size(a);
  while (a.tick < 3000) {
    step(a);
    if (b.tick % 311 === 310) b = JSON.parse(JSON.stringify(b)) as State;
    step(b);
    if (a.tick % 500 === 0) expect(problems(a)).toEqual([]);
  }
  expect(hashOf(b)).toBe(hashOf(a));
  expect(size(a)).toBeGreaterThan(before + 6);
  expect(a.ledger.produced[GOODS.indexOf('steel')]).toBeGreaterThan(40);
});
