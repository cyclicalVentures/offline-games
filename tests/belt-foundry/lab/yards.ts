import { GOODS, type MadeGood, type Placed, type Stock } from '../../../src/games/belt-foundry/shared';
import { bag, pour } from '../../../src/games/belt-foundry/core/bag';
import { addFirm, belongings, yardOf } from '../../../src/games/belt-foundry/core/firms';
import { planOf } from '../../../src/games/belt-foundry/core/hull';
import { assemble } from '../../../src/games/belt-foundry/core/match';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { Scene } from '../scene';

/** One factory: its rooms, and what its fabricators make in turn. */
export interface Works {
  modules: readonly Placed[];
  recipes: readonly MadeGood[];
}
export interface Shift extends Works {
  owner: 'player' | 'firm';
  /** What lies at the station for it. The same foreman brings it aboard bit by bit. */
  stock: Stock;
  ticks: number;
}

/**
 * The same factory, at the same place, with the same goods and the same orders, once for a player and once for a neutral
 * firm. Both begin from the same moment of the same match, so whatever differs comes from whose it is. Returns the units
 * that arrived at the station, by good, and those that were made.
 */
export function shift({ owner, modules, recipes, stock, ticks }: Shift): { made: Stock; brought: Stock; state: State } {
  const { state } = new Scene();
  const { ledger, accounts } = state;
  // No other firm, and nobody who trades with this one.
  state.contracts = [];
  const plan = { name: 'Works', modules, recipes: [], makes: [], cargo: {}, stock: {}, cash: 0, capacity: 10_000 };
  // The place a firm gets. The player's ship lies down on the very same.
  const firm = addFirm(state, plan, 0);
  firm.decides = false;
  const { x, y, heading } = firm.hull;
  let hull = firm.hull,
    yard: State = state,
    goods = accounts[firm.account].stock[0];
  if (owner === 'player') {
    const { nextBody, nextModule, nextBot } = firm.hull.parts.reduce(
      (n, p) => ({ ...n, nextModule: Math.min(n.nextModule, p.id) }),
      { nextBody: firm.hull.id, nextModule: Infinity, nextBot: Math.min(...firm.corp.bots.map((b) => b.id)) },
    );
    for (const part of firm.hull.parts) ledger.energyMade -= part.energy;
    accounts.pop();
    state.firms = [];
    // The same numbers as well: machines and bots take turns by them.
    Object.assign(state, { nextBody, nextModule, nextBot });
    const first = state.hulls.find((h) => h.owner === 0)!;
    first.x += 400_000;
    hull = assemble(state, 0, plan.name, modules);
    Object.assign(hull, { x, y, heading });
    accounts[0].capacity = plan.capacity;
    goods = accounts[0].stock[0];
    for (const part of hull.parts) pour(ledger.start, part.made);
  } else {
    pour(ledger.start, belongings(state));
    yard = yardOf(state, firm);
  }
  pour(goods, bag(stock));
  pour(ledger.start, bag(stock));
  pour(ledger.stations[0].start, bag(stock));
  const order = (command: Parameters<typeof perform>[2]) => perform(owner === 'firm' ? yardOf(state, firm) : yard, 0, command);
  planOf(hull).fabs.forEach((part, i) => order({ type: 'setRecipe', ship: hull.id, module: part.id, good: recipes[i] ?? null, limit: null }));
  const before = [...ledger.produced];
  const corp = () => (owner === 'firm' ? firm.corp : state.corps[0]);
  const wares = new Set<string>(recipes);
  for (let i = 0; i < ticks; i++) {
    if (i % 100 === 0) {
      // The foreman: 20 of each kind on the way in while there is less than 60 aboard, and everything finished out.
      const aboard = bag();
      for (const part of hull.parts) for (const s of part.store ?? []) if (s) aboard[s[0]] += s[1];
      for (const [good, n] of Object.entries(stock) as [keyof Stock, number][]) {
        const g = GOODS.indexOf(good);
        if (n && aboard[g] < 60 && !corp().transfers.some((t) => t.from === 'depot' && t.left[g]))
          order({ type: 'transfer', from: 'depot', to: hull.id, goods: { [good]: Math.min(20, goods[g]) } });
      }
      if (!corp().transfers.some((t) => t.to === 'depot'))
        for (const good of wares) {
          const n = aboard[GOODS.indexOf(good as MadeGood)];
          if (n) order({ type: 'transfer', from: hull.id, to: 'depot', goods: { [good]: n } });
        }
    }
    step(state);
  }
  const made: Stock = {},
    brought: Stock = {};
  for (const good of new Set(recipes)) {
    const g = GOODS.indexOf(good);
    made[good] = ledger.produced[g] - before[g];
    brought[good] = goods[g];
  }
  return { made, brought, state };
}
