import { describe, expect, it } from 'vitest';
import { CELL, STARTER, coreBill, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { NO_WAY } from '../../src/games/belt-foundry/core/rules';
import type { Bot, Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, UNARMED, at } from './scene';

const project = { bom: {} as never };
const YARD = [...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
/** A new ship beside one that has exactly the goods for its core. `number` moves the numbers of both ships on. */
function lay(modules: readonly Placed[], number: number, collect: boolean, cargo: Stock = coreBill(modules, project)) {
  const scene = new Scene();
  const { state } = scene;
  state.nextBody += number;
  const near = scene.ship(YARD);
  Object.assign(near, { x: 0, y: 330 * CELL, heading: 0, collect });
  scene.give(near, cargo);
  scene.ok({ type: 'buildShip', near: near.id, x: 34 * CELL, y: near.y, heading: 0, blueprint: { name: 'New', modules: [...modules] } });
  return { scene, state, near, fresh: hullsOf(state, 0).at(-1)! };
}
const waiting = (state: State) => state.corps[0].bots.filter((b) => b.job?.noWay !== undefined);
/** One of these ships has a corridor that stands for a moment before the one that joins it to the ship. */
function caught() {
  for (let number = 0; number < 10; number++) {
    const made = lay(UNARMED.modules, number, false);
    while (made.fresh.foundation && made.state.tick < 1500) {
      step(made.state);
      if (waiting(made.state).length) return made;
    }
  }
  throw Error('No bot had to wait.');
}

/** The piece that would have joined it is given up. Other rooms of the ship are still planned. */
function neverComes(state: State, fresh: Hull, bot: Bot) {
  const target = bot.job!.to as { ghost: number };
  for (const link of fresh.ghosts.filter((h) => h.id !== target.ghost)) pour(state.ledger.consumed, link.made);
  fresh.ghosts = fresh.ghosts.filter((h) => h.id === target.ghost);
  fresh.revision++;
}

describe('a bot whose way is still being built', () => {
  it.each([
    ['first ship', 'off', UNARMED.modules],
    ['first ship', 'on', UNARMED.modules],
    ['starter', 'off', STARTER.modules],
    ['starter', 'on', STARTER.modules],
  ] as const)('keeps its load, so that every new ship gets finished: %s, collecting %s', (_, collect, modules) => {
    for (let number = 0; number < 10; number++) {
      const { state, fresh } = lay(modules, number, collect === 'on');
      while (fresh.foundation && state.tick < 3000) {
        step(state);
        // Nothing floats beside it at any time.
        expect(state.piles).toEqual([]);
      }
      expect([number, fresh.foundation ?? false]).toEqual([number, false]);
      expect(problems(state)).toEqual([]);
    }
  });

  it('goes on the same from a save made while it waits', () => {
    const { state, fresh } = caught();
    const saved = JSON.parse(JSON.stringify(state)) as State;
    for (let i = 0; i < 600; i++) {
      step(state);
      step(saved);
    }
    expect(hashOf(saved)).toBe(hashOf(state));
    expect(fresh.foundation).toBeFalsy();
    expect(waiting(state)).toEqual([]);
  });

  it('does not wait for ever when the way never comes, and nothing gets lost', () => {
    const { state, fresh } = caught();
    const [bot] = waiting(state);
    const { good, n } = bot;
    expect(n).toBeGreaterThan(0);
    const from = state.tick;
    neverComes(state, fresh, bot);
    while (state.tick - from < NO_WAY.most - 10) step(state);
    expect([bot.good, bot.n]).toEqual([good, n]);
    expect(problems(state)).toEqual([]);
    while (state.tick - from < NO_WAY.most + 2 * NO_WAY.again) step(state);
    expect(bot.job?.noWay).toBeUndefined();
    expect(state.piles.some((p) => p.good === good && p.n >= n) || bot.job?.task === 'store').toBe(true);
    expect(problems(state)).toEqual([]);
  });

  it.each(['its own ship', 'the new ship'])('does not wait while %s is in a fight', (which) => {
    const { state, near, fresh } = caught();
    const [bot] = waiting(state);
    const { good, n } = bot;
    neverComes(state, fresh, bot);
    const hull = which === 'the new ship' ? fresh : hullsOf(state, 0).find((h) => h.id === bot.home)!;
    // Somebody has just hit it.
    hull.provoked = { hull: near.id, tick: state.tick };
    for (let i = 0; i <= NO_WAY.again; i++) step(state);
    expect(waiting(state)).toEqual([]);
    // Its hands are free for a gun, or it brings the load to a store like any other bot in a fight.
    expect(state.piles.some((p) => p.good === good && p.n >= n) || bot.job?.task === 'store').toBe(true);
    // As long as the fight goes on nobody begins to wait again.
    for (let i = 0; i < 40; i++) {
      step(state);
      expect(waiting(state)).toEqual([]);
    }
    expect(problems(state)).toEqual([]);
  });

  it('turns round at once when nothing is being built there any more', () => {
    const { scene, state, fresh } = caught();
    const [bot] = waiting(state);
    scene.ok({ type: 'cancelRefit', ship: fresh.id });
    scene.run(NO_WAY.again + 1);
    expect(bot.job?.noWay).toBeUndefined();
    expect(bot.job?.task).not.toBe('build');
  });

  it('is not left standing when the way is shot away', () => {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.ship(UNARMED.modules, { dy: 60 });
    hull.collect = false;
    // The goods lie on a ship beside it, so that they have to be carried over.
    const store = scene.ship(UNARMED.modules, { dy: 60, dx: 34 });
    store.collect = false;
    scene.give(store, { steel: 60, wire: 30, wafer: 20 });
    scene.add(hull, ...[-3, -4, -5, -6].map((y) => at('corridor', -5, y)), at('radar', -4, -6));
    const hall = () => hull.parts.filter((p) => p.type === 'corridor' && p.y <= -3);
    const carries = () => state.corps[0].bots.find((b) => b.n && b.job?.task === 'build');
    scene.until(() => hall().length && carries());
    const bot = carries()!;
    // What stands of the hallway goes, and there is nothing left to build it with.
    scene.strip(store);
    for (const p of hall()) {
      pour(state.ledger.consumed, p.made);
      hull.parts.splice(hull.parts.indexOf(p), 1);
    }
    hull.revision++;
    for (let i = 0; i < NO_WAY.most + 100; i++) step(state);
    expect(bot.job?.noWay).toBeUndefined();
    expect(bot.job?.task === 'build' && bot.n > 0).toBe(false);
    expect(problems(state)).toEqual([]);
  });
});
