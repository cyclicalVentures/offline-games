import { describe, expect, it } from 'vitest';
import { PRICES, CELL, TURN, addStock, bomOf, inspect, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { portsOf, withPorts45 } from '../../src/games/belt-foundry/core/ports';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { hullsOf } from '../../src/games/belt-foundry/core/hull';
import { lockGap } from '../../src/games/belt-foundry/core/moves';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/first/growth';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { renew } from '../../src/games/belt-foundry/ui/plan';
import { Scene, UNARMED, at } from './scene';

const halls = (cells: [number, number][]) => cells.map(([x, y]) => at('corridor', x, y));
/** Its airlock is at the bow, and the way there from the quarters leads round the command module or the reactor. */
const BOW: Placed[] = [
  ...halls([0, 1, 2, 3, 4, 5, 6].map((y) => [2, y])),
  ...halls([3, 4, 5, 6, 7, 8].map((x) => [x, 3])),
  ...halls([1, 2, 4, 5].map((y) => [8, y])),
  at('thruster', 0, 0, 2),
  at('thruster', 0, 6, 2),
  at('quarters', 3, 1),
  at('command', 6, 1),
  at('smallStorage', 3, 4),
  ...halls([[5, 4], [5, 5]]),
  at('reactor', 6, 4),
  at('airlock', 9, 4),
  at('cannon', 9, 1),
  at('beam', 9, 2),
  at('shield', 9, 3),
  at('drill', 9, 5),
];
const BLUEPRINTS = { bow: BOW, 'first ship': renew(UNARMED.modules) } as const;
/** The first ship with one more storage room. Its ten bots bring the parts one after the other, so gaps stay open for long. */
const yardOf = [...UNARMED.modules, ...GROWTH.find((s) => s.name === 'more storage')!.modules];
function yard(cargo: Stock, mode: 'warp' | 'colony') {
  const scene = new Scene({ mode });
  const near = scene.ship(yardOf);
  Object.assign(near, { x: 0, y: 330 * CELL, heading: 0, collect: false });
  scene.give(near, addStock({ steel: 60, wire: 20 }, cargo));
  return { scene, state: scene.state, near };
}
const billOf = (modules: readonly Placed[]) => modules.reduce((sum, m) => addStock(sum, bomOf(m.type, { bom: {} as never, prices: PRICES })), {} as Stock);
function lay(modules: readonly Placed[], far: number, heading = 0, mode: 'warp' | 'colony' = 'warp') {
  expect(inspect(modules).operational).toBe(true);
  const { state, near } = yard(billOf(modules), mode);
  expect(perform(state, 0, { type: 'buildShip', near: near.id, x: far * CELL, y: 330 * CELL, heading, blueprint: { name: 'New', modules: [...modules] } })).toMatchObject({ ok: true });
  return { state, near, fresh: hullsOf(state, 0).at(-1)! };
}
function build(state: State, done: () => boolean, most = 4000) {
  for (let i = 0; i < most && !done(); i++) step(state);
  expect(problems(state)).toEqual([]);
  return done();
}

describe('a new ship beside one that has everything for it', () => {
  // The way of the bots decides what stands first, so a few distances give a few sequences.
  it.each(Object.entries(BLUEPRINTS).flatMap(([name, modules]) => [30, 36, 40, 42].map((far) => ({ name, far, modules }))))(
    'gets finished: $name, $far cells away',
    ({ far, modules }) => {
      const { state, fresh } = lay(modules, far);
      expect(build(state, () => !fresh.ghosts.length)).toBe(true);
      expect(fresh.foundation).toBe(false);
      expect(fresh.parts).toHaveLength(modules.length);
    },
  );
  it.each([0, TURN / 4, TURN / 2])('gets finished when its airlock ends up out of reach, heading %i', (heading) => {
    const { state, near, fresh } = lay(BOW, 44, heading);
    const middle = { x: fresh.x, y: fresh.y };
    expect(lockGap(near, middle)).toBeLessThanOrEqual(45 * CELL);
    expect(build(state, () => !fresh.ghosts.length)).toBe(true);
  });
  it('goes on when its bots are shut in, as in matches saved before', () => {
    // What stood when bots of its own moved in: no way from the quarters to the airlock.
    const { state, fresh } = lay(BOW, 36);
    const early = ['command', 'quarters', 'reactor', 'smallStorage', 'airlock'];
    expect(build(state, () => fresh.parts.some((p) => p.type === 'quarters'))).toBe(true);
    expect(fresh.parts.every((p) => early.includes(p.type) || p.type === 'corridor')).toBe(true);
    const saved = JSON.parse(JSON.stringify(state)) as State;
    const again = saved.hulls.find((h) => h.id === fresh.id)!;
    expect(saved.corps[0].bots.some((b) => b.home === again.id)).toBe(true);
    expect(build(saved, () => !again.ghosts.length)).toBe(true);
  });
});

describe.each(['warp', 'colony'] as const)('%s exterior work on a new foundation', (mode) => {
  // Fast construction smoke: run just this test in both modes with -t 'delivers at the planned room'.
  it('delivers at the planned room before there is an airlock without entering Command', () => {
    const { state, fresh } = lay(BOW, 36, 0, mode);
    const started = state.tick;
    let hatch = false;
    while (state.tick < 900 && !fresh.parts.some((p) => p.type === 'airlock')) {
      step(state);
      hatch ||= portsOf(fresh, state).some((p) => p.part.type === 'command');
      if (fresh.commandReady) throw Error('Crossed Command during exterior work at tick ' + state.tick);
    }
    expect(hatch).toBe(true);
    expect(portsOf(fresh, state).map((p) => p.part.type)).toContain('airlock');
    expect(build(state, () => !fresh.ghosts.length)).toBe(true);
    expect(fresh.foundation).toBe(false);
    // Same 36-cell site on signed 0.22.21 (cd8582a). Catch another queue
    // slowdown before it reaches the old 4,000-tick limit. Allow one hatch cycle.
    const released = mode === 'warp' ? 1635 : 1636;
    const elapsed = state.tick - started;
    expect(elapsed, `${mode} foundation took ${elapsed} ticks vs ${released} on .21`).toBeLessThanOrEqual(released + 50);
  });

  it('replays the 22.45 queue, then uses exterior deliveries after the last recorded tick', async () => {
    const { state, fresh } = lay(BOW, 36, 0, mode);
    const store = new MemoryStore();
    const { match } = state;
    withPorts45(() => {
      while (state.tick < 300) step(state);
    });
    const tick = state.tick;
    const checkpoint = JSON.stringify(state);
    withPorts45(() => {
      while (state.tick < tick + 120) step(state);
    });
    expect(fresh.commandReady).toBeGreaterThan(tick);
    await store.commit(match, {
      slot: { match, tick: state.tick, mode: 'solo', phase: 'playing', title: '', names: ['P0'], devices: [], updated: 0 },
      checkpoint: { rules: '22.45', tick, state: checkpoint, after: 0, seats: [{ last: 0, receipts: [] }] },
      journal: [{ n: 1, action: null, tick: state.tick }],
    });
    const host = await Authority.restore(store, match);
    expect(hashOf(host.state)).toBe(hashOf(state));
    const resumed = host.state.hulls.find((h) => h.id === fresh.id)!;
    expect(build(host.state, () => !resumed.ghosts.length)).toBe(true);
    expect(resumed.foundation).toBe(false);
    await host.flush(true);
    expect(hashOf((await Authority.restore(store, match)).state)).toBe(hashOf(host.state));
  });
});
