import { expect, it } from 'vitest';
import { CELL, type Command, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { along, shipAt } from './colony/people-ships';
import { g } from './scene';

// Integration coverage for the real movement hooks, including the case where
// the courier is planned before the machine using the last copper.
for (const mode of ['warp', 'colony'] as const) for (const first of [true, false]) {
  it(mode + ' protects ingredients from the courier, carrier first = ' + first, () => {
    const state = newMatch({ mode, seed: 7, match: 'shared', players: [{ name: 'Test', human: true }] });
    const rooms = along(['command', 'quarters', 'automationCore', 'reactor', 'fab1', 'fab1', 'largeStorage']);
    const h = [0, 1].map(i => shipAt(state, 0, rooms, i === Number(first) ?
      { copper: 4 } : { iron: 6, carbon: 2, ice: 4 }));
    const courier = h[Number(!first)], source = h[Number(first)];
    courier.y += 25 * CELL;
    const ok = (c: Command) => expect(perform(state, 0, c), JSON.stringify(c)).toMatchObject({ ok: true });
    const jobs = () => (viewFor(state, 0).ships[courier.id] as OwnShipView).automation!;
    const make = (ship: number, good: 'steel' | 'wire' | 'coolant', qty: number) =>
      ok({ type: 'automate', ship, plan: { kind: 'industry', target: 'make', good, qty } });
    make(source.id, 'wire', 8);
    ok({ type: 'automate', ship: courier.id, plan: { kind: 'freight', good: 'copper',
      from: { ship: source.id }, to: { station: 1 }, minStock: 0, minCargo: 1 } });
    make(courier.id, 'steel', 6);
    make(courier.id, 'coolant', 6);
    step(state);
    expect(state.corps[0].transfers).toHaveLength(0);
    expect(courier.route).toHaveLength(0);
    expect(jobs().jobs[0]).toMatchObject({ status: 'sourceLow', active: false });
    for (let i = 0; i < 10; i++) step(state);
    expect(jobs().jobs.map(j => j.active)).toEqual([false, true, true]);
    expect(jobs().used).toBe(2);
    ok({ type: 'automationJob', ship: source.id, job: 1, action: 'cancel' });
    ok({ type: 'automationJob', ship: courier.id, job: 3, action: 'pause' });
    for (let i = 0; i < 250 && !state.corps[0].transfers.length; i++) step(state);
    expect(state.corps[0].transfers).toHaveLength(1);
    expect(jobs().jobs[0]).toMatchObject({ status: 'loading', active: true });
    expect(jobs().used).toBeLessThanOrEqual(2);
    ok({ type: 'automationJob', ship: courier.id, job: 1, action: 'cancel' });
    for (let i = 0; i < 90; i++) step(state);
    expect(cargoOf(source)[g('copper')] + cargoOf(courier)[g('copper')]).toBe(4);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
}
