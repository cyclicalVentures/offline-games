/** node --import tsx scripts/belt-foundry-pirate-chase.ts
 * Matched first-wave encounters. Damage is cumulative hull damage, including
 * any repaired during the trial. Compare runs using the same seeds and poses. */
import assert from 'node:assert/strict';
import { inventory, problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { bag, indexOf, pour, total } from '../src/games/belt-foundry/core/bag';
import { hurt } from '../src/games/belt-foundry/core/damage';
import { partCentre } from '../src/games/belt-foundry/core/hull';
import { perform } from '../src/games/belt-foundry/core/orders';
import { step } from '../src/games/belt-foundry/core/step';
import { contents } from '../src/games/belt-foundry/core/store';
import { CELL, CREDIT, GOODS, GOOD_INFO, PIRATE_LEVELS, TURN, distance, isProtected, ticks } from '../src/games/belt-foundry/shared';
import { encounter } from '../tests/belt-foundry/pirate-encounter';

const seeds = [7, 37, 321, 42, 99, 2026];
for (const mode of ['warp', 'colony'] as const) for (const level of PIRATE_LEVELS) {
  // Measure an intact hold separately. Destroy only Command and verify the
  // non-ammunition goods have actually fallen, without a duplicate in a wreck.
  const { state, pirate } = encounter(mode, level, seeds[0]);
  const cargo = contents(pirate.parts.find(p => p.store)!);
  const before = inventory(state);
  const piles = () => state.piles.reduce((a, p) => { a[p.good] += p.n; return a; }, bag());
  const loose = piles();
  const command = pirate.parts.find(p => p.type === 'command')!;
  hurt(state, pirate, command, command.hp, partCentre(pirate, command), 0);
  assert(!state.hulls.includes(pirate));
  assert.deepEqual(inventory(state), before);
  const dropped = pour(piles(), loose, -1);
  cargo[indexOf.steel] = 0;
  const reward = GOODS.reduce((v, g, i) => {
    assert(dropped[i] >= cargo[i]);
    return v + cargo[i] * GOOD_INFO[g].reference;
  }, 0) / CREDIT;

  for (const wait of [null, 10, 12]) {
    let damage = 0, escapes = 0, raids = 0;
    for (const [i, seed] of seeds.entries()) {
      const { state: s, miner, pirate: enemy } = encounter(mode, level, seed, [30, 44, 54][i % 3]);
      assert(!isProtected(s.world, miner) && !isProtected(s.world, enemy));
      const holds = miner.parts.filter(p => p.store);
      let lost = false;
      for (let t = 0; t < ticks(36); t++) {
        if (wait !== null && t === ticks(wait)) {
          const order = perform(s, 0, { type: 'move', ship: miner.id, x: 320 * CELL, y: 500 * CELL, heading: TURN / 2, queue: false });
          assert(order.ok);
        }
        step(s);
        if (!holds.every(p => miner.parts.includes(p))) lost = true;
      }
      assert.deepEqual([...problems(s), ...tallyProblems(s)], []);
      damage += s.corps[0].tally!.taken;
      // Beyond both guns with both original holds. Ignore loose repair scraps
      // when counting a raid. Require a hold breach and ten units gathered.
      if (wait !== null && !lost && distance(miner.x, miner.y, enemy.x, enemy.y) >= 65 * CELL) escapes++;
      if (lost && total(s.corps[enemy.owner].tally!.gathered) >= 10) raids++;
    }
    console.log(JSON.stringify({ mode, level, wait, trials: seeds.length, meanDamage: +(damage / seeds.length).toFixed(1),
      escapes: wait === null ? null : escapes, raids, ship: pirate.name, rewardUnits: total(cargo), referenceCredits: reward }));
  }
}
