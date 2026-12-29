/** node --import tsx scripts/belt-foundry-pirate-balance.ts
 * Compare an opening Prospector trip against the bids visible at the same tick.
 * Prices are previews, before hauling, damage, stolen goods or ammunition use. */
import assert from 'node:assert/strict';
import {
  CREDIT, GOODS, RAW, distance, isProtected, quote, sellBook, ticks, type Stock,
} from '../src/games/belt-foundry/shared';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import { raidCargo } from '../src/games/belt-foundry/core/colony/raiders';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { step } from '../src/games/belt-foundry/core/step';

for (const mode of ['warp', 'colony'] as const) {
  if (process.argv.includes('--idle')) {
    const idle = newMatch({ mode, pirates: 'hard', seed: 7, match: 'idle', players: [{ name: 'Idle', human: true }] });
    const cash = idle.accounts[0].cash;
    const seen = new Set<number>();
    for (let i = 0; i < 7300; i++) {
      step(idle);
      for (const ship of idle.hulls) {
        if (ship.owner === 0) assert(isProtected(idle.world, ship));
        else if (!seen.has(ship.id)) {
          seen.add(ship.id);
          assert(!isProtected(idle.world, ship));
        }
      }
      if (idle.tick % 600 === 0) assert.deepEqual([...problems(idle), ...tallyProblems(idle)], []);
    }
    assert.equal(seen.size, 2);
    assert.equal(idle.accounts[0].cash, cash);
    assert.equal(idle.corps[0].tally!.taken, 0);
    assert(!idle.rocks.some(r => r.ship?.owner === 1));
    assert.deepEqual([...problems(idle), ...tallyProblems(idle)], []);
    console.log('PASS', mode, 'idle protected starter through two waves, 7300 ticks, no cash or free wrecks');
  }
  for (const seed of [7, 37, 321]) {
    const state = newMatch({ mode, pirates: 'standard', seed, match: 'survey', players: [{ name: 'Miner', human: true }] });
    const miner = state.hulls[0];
    const opening = viewFor(state, 0);
    const rock = Object.entries(opening.rocks).filter(([, r]) => r.kind === 'asteroid' && r.ores.length)
      .sort(([, a], [, b]) => distance(miner.x, miner.y, a.x, a.y) - distance(miner.x, miner.y, b.x, b.y))[0];
    assert(rock);
    assert(perform(state, 0, { type: 'mine', ship: miner.id, rock: +rock[0], queue: false }).ok);
    for (let i = 0; i < ticks(120); i++) step(state);
    assert.deepEqual(problems(state), []);
    assert.deepEqual(tallyProblems(state), []);
    const view = viewFor(state, 0);
    const ship = view.ships[miner.id];
    assert(ship.own);
    const ore = Object.fromEntries(RAW.map(g => [g, ship.cargo.stock[g] ?? 0]));
    const bid = (stock: Stock) => GOODS.reduce((v, g) => v +
      (stock[g] ? quote(sellBook(view, g), 'sell', 0, stock[g]!).cash : 0), 0) / CREDIT;
    // Sell only the incremental cargo, since the original 30 steel is also ammunition.
    const sale = ([0, 1, 2] as const).map(tier => bid({ ...raidCargo(tier, seed, tier), steel: 0 }));
    const trader = quote(view.market.iron, 'buy', 0, 40);
    const resell = bid({ iron: trader.filled });
    assert(sale[0] > 0 && sale[0] < sale[1] && sale[1] < sale[2]);
    assert(trader.filled === 40 && resell <= trader.cash / CREDIT);
    assert(sale[2] < bid(ore), 'The extra cargo alone should not outpay the starting mining trip');
    console.log(JSON.stringify({ mode, seed, ore: RAW.reduce((sum, g) => sum + ore[g], 0), oreBid: bid(ore),
      skiff: sale[0], cutter: sale[1], marauder: sale[2], ironUnits: trader.filled, buy: trader.cash / CREDIT, resell }));
  }
}
