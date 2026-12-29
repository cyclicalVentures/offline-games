import { describe, expect, it } from 'vitest';
import { CELL, goodsIn, parseCommand, type AutomationPlan, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { movementView, runMovement, stopMovement, validateMovement } from '../../src/games/belt-foundry/core/automation-movement';
import { bag, indexOf } from '../../src/games/belt-foundry/core/bag';
import { cargoOf, hullsOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { AutomationJob } from '../../src/games/belt-foundry/core/state';
import { intended } from '../../src/games/belt-foundry/ui/plan';
import { at } from './scene';

const setup = (mode: GameMode, seats = 1) => {
  const s = newMatch({ mode, seed: 7, match: 'jobs',
    players: Array.from({ length: seats }, (_, i) => ({ name: 'Company ' + i, human: true })) });
  const [miner, courier] = hullsOf(s, 0);
  const mine = { kind: 'mine', region: 0, ore: 'iron', to: { station: 2 } } as const;
  const carry = { kind: 'freight', good: 'polymer', from: { ship: miner.id }, to: { station: 2 },
    minStock: 4, minCargo: 5 } as const;
  return { s, miner, courier, mine, carry };
};
const job = (plan: AutomationPlan): AutomationJob => ({ id: 1, plan });

for (const mode of ['warp', 'colony'] as const) describe(mode + ' movement decisions', () => {
  it('restricts stops to other owned ships and real exchanges, and limits the mine to charted ore', () => {
    const { s, miner, courier, mine, carry } = setup(mode, 2);
    const rival = hullsOf(s, 1)[0];
    expect(validateMovement(s, miner, { ...mine, to: { ship: courier.id } })).toBeNull();
    expect(validateMovement(s, miner, { ...mine, to: { ship: rival.id } })).toBe('noTarget');
    expect(validateMovement(s, miner, { ...mine, to: { ship: miner.id } })).toBe('noTarget');
    expect(validateMovement(s, miner, { ...mine, to: { station: 3 } })).toBe('noTarget');
    expect(validateMovement(s, miner, { ...mine, region: 10000 })).toBe('noTarget');
    expect(validateMovement(s, miner, { ...mine, region: 1 })).toBeNull();
    expect(validateMovement(s, courier, { ...carry, from: carry.to })).toBe('nothingToDo');
    expect(validateMovement(s, courier, { ...carry, minCargo: 0 })).toBe('malformed');
    for (const good of goodsIn(mode)) expect(validateMovement(s, courier, { ...carry, good })).toBeNull();
    expect(validateMovement(s, courier, { ...carry, good: 'water' })).toBe(mode === 'warp' ? 'notInMode' : null);
    const j = job(mine);
    const hash = hashOf(s);
    expect(movementView(s, miner, j).runnable).toBe(true);
    expect(movementView(s, courier, j).status).toBe('noDrill');
    expect(hashOf(s)).toBe(hash);
    const known = s.corps[0].finds;
    s.corps[0].finds = [];
    expect(movementView(s, miner, j).status).toBe('noOre');
    expect(s.rocks.length).toBeGreaterThan(0);
    expect(movementView(s, miner, { ...j, movement: { rock: known[0].rock } }).status).toBe('depleted');
    s.corps[0].finds = known;
    expect(movementView(s, miner, job({ ...mine, region: 1 })).status).toBe('noOre');
    runMovement(s, miner, j);
    expect(known.some(f => f.rock === miner.route[0].target && f.ores.includes(indexOf.iron))).toBe(true);
  });

  it('subtracts the reserve and committed construction before withdrawing the first unit', () => {
    const { s, miner, courier, carry } = setup(mode);
    const status = (plan: AutomationPlan) => movementView(s, courier, job(plan)).status;
    expect(status({ ...carry, minStock: 10 })).toBe('sourceLow');
    expect(status({ ...carry, minStock: 6 })).toBe('minCargo');
    expect(status({ ...carry, minCargo: 400 })).toBe('storage');
    const steel = { ...carry, good: 'steel', minCargo: 66, minStock: 0 } as const;
    expect(status(steel)).toBe('loading');
    expect(status({ ...steel, from: { station: 0 }, minCargo: 1 })).toBe('sourceLow');
    expect(movementView(s, courier, job(steel), new Map([[miner.id, bag({ steel: 4 })]])).status).toBe('minCargo');
    const modules = [...intended(viewFor(s, 0).ships[miner.id] as OwnShipView), { ...at('fab1', -2, 1), id: null }];
    expect(perform(s, 0, parseCommand({ type: 'refit', ship: miner.id, modules })!).ok).toBe(true);
    expect(status(steel)).toBe('minCargo');
    const j = job(carry);
    runMovement(s, courier, j);
    expect(s.corps[0].transfers[0].left[indexOf.polymer]).toBe(6);
    expect(cargoOf(courier)[indexOf.polymer]).toBe(0);
    expect(cargoOf(miner)[indexOf.polymer]).toBe(10);
    stopMovement(s, courier, j);
    expect(s.corps[0].transfers).toHaveLength(0);
    expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
  });

  it('honors destination filters and a prior manual transfer, without changing either', () => {
    const { s, miner, courier, mine, carry } = setup(mode);
    const target = job({ ...mine, to: { ship: courier.id } });
    for (const p of courier.parts.filter(p => p.store))
      expect(perform(s, 0, { type: 'setStorage', ship: courier.id, module: p.id, allow: ['wire', 'steel'] }).ok).toBe(true);
    expect(movementView(s, miner, target).status).toBe('destinationFull');
    const pending = perform(s, 0, { type: 'transfer', from: miner.id, to: courier.id, goods: { steel: 1 } });
    expect(pending.ok).toBe(true);
    const hash = hashOf(s);
    const j = job(carry);
    expect(movementView(s, courier, j).status).toBe('busy');
    runMovement(s, courier, j);
    stopMovement(s, courier, j);
    expect(hashOf(s)).toBe(hash);
  });

  it('stops only its own leg on a real manual order or engagement, retaining the new waypoint', () => {
    const { s, miner, mine } = setup(mode, 2);
    const j = job(mine);
    miner.automation = { next: 2, jobs: [j] };
    j.active = true;
    runMovement(s, miner, j);
    expect(miner.route[0].kind).toBe('mine');
    const order = { type: 'move', ship: miner.id, queue: true, heading: null, x: miner.x, y: miner.y + 30 * CELL } as const;
    expect(perform(s, 1, order).ok).toBe(false);
    expect(perform(s, 0, { ...order, x: 100000 * CELL }).ok).toBe(false);
    expect(j.paused).toBeUndefined();
    expect(perform(s, 0, order).ok).toBe(true);
    expect(j.paused).toBe(true);
    expect(miner.route.map(p => p.kind)).toEqual(['move']);
    expect(perform(s, 0, { type: 'stop', ship: miner.id }).ok).toBe(true);
    expect(movementView(s, miner, j).status).toBe('manualRoute');
    delete j.paused;
    j.active = true;
    runMovement(s, miner, j);
    miner.provoked = { hull: hullsOf(s, 1)[0].id, tick: s.tick };
    expect(movementView(s, miner, j)).toMatchObject({ status: 'threat', runnable: false });
    stopMovement(s, miner, j);
    expect(miner.route).toHaveLength(0);
    expect(j.paused).toBe(true);
    expect(miner.provoked).toBeTruthy();
  });
});
