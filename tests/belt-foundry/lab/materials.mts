/** A serial host profile with 330 bots, shared steel inputs and changing
 * reservations. Times include normal physics and the owner's view every
 * second tick. Run with node --import tsx tests/belt-foundry/lab/materials.mts */
import assert from 'node:assert/strict';
import { CELL, type OwnShipView, type Stock } from '../../../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../../../src/games/belt-foundry/core/audit';
import { indexOf } from '../../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import { step } from '../../../src/games/belt-foundry/core/step';
import { along, shipAt } from '../colony/people-ships';

const layout = along(['quarters', 'quarters', 'quarters', 'quarters', 'command', 'reactor', 'reactor',
  'largeStorage', 'largeStorage', 'fab1', 'fab1', 'fab1', 'fab1', 'smallStorage']);
const modules = layout.filter((m) => m.type !== 'smallStorage');
const room = layout.find((m) => m.type === 'smallStorage')!;
for (const mode of ['warp', 'colony'] as const) {
  const state = newMatch({ mode, seed: 3, match: 'profile', players: [{ name: 'Yard', human: true }] });
  const mine = state.corps[0];
  const station = state.world.stations[0];
  for (let i = 0; i < 8; i++) {
    const stock: Stock = i % 2 ? { iron: 240, carbon: 80 } : {};
    const hull = shipAt(state, 0, modules, stock);
    Object.assign(hull, { x: station.x + station.radius + 18 * CELL, y: station.y + (i - 3.5) * 12 * CELL });
    if (i % 2) continue;
    const old = hull.parts.map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
    const refit = perform(state, 0, { type: 'refit', ship: hull.id, modules: [...old, { ...room, id: null }] });
    assert(refit.ok, JSON.stringify(refit));
    const ship = viewFor(state, 0).ships[hull.id] as OwnShipView;
    const module = ship.materials!.machine!.module;
    assert(perform(state, 0, { type: 'queueParts', ship: hull.id, module, action: 'start' }).ok);
    for (const part of hull.parts) if (part.fab && part.id !== module)
      assert(perform(state, 0, { type: 'setRecipe', ship: hull.id, module: part.id, good: 'steel', limit: 150 }).ok);
  }
  const before = mine.tally!.made[indexOf.steel];
  const wall: number[] = [], cpu: number[] = [];
  let peak = 0;
  for (let i = 0; i < 600; i++) {
    const sample = process.threadCpuUsage?.();
    const start = performance.now();
    step(state);
    if (i % 2 === 0) viewFor(state, 0);
    wall.push(performance.now() - start);
    if (sample) {
      const used = process.threadCpuUsage(sample);
      cpu.push((used.user + used.system) / 1000);
    }
    peak = Math.max(peak, mine.bots.filter((bot) => bot.job?.shared).length);
    if (i % 50 === 49) assert.deepEqual([...problems(state), ...tallyProblems(state)], []);
  }
  const steel = mine.tally!.made[indexOf.steel] - before;
  const built = state.hulls.filter((h) => h.name === 'Test ship' && h.parts.some((p) => p.type === 'smallStorage')).length;
  const p95 = (a: number[]) => a.sort((a, b) => a - b)[Math.ceil(a.length * .95) - 1]?.toFixed(2);
  console.log({ mode, bots: mine.bots.length, peak, steel, built, wallP95: p95(wall), cpuP95: p95(cpu) });
  assert(peak > 0 && steel > 0 && built === 4);
}
