import { REFERENCE, goBy } from '../../src/games/belt-foundry/core/bag';
import { CONTRACTS } from '../../src/games/belt-foundry/core/rules';
import type { State } from '../../src/games/belt-foundry/core/state';
import { contractFor } from '../../src/games/belt-foundry/core/traders';
import { GOODS } from '../../src/games/belt-foundry/shared';

/** Makes a match that has just begun what it would have been before matches had a list of recipes: with the old motor, and with the values that traders and contracts went by. */
export function former(state: State): State {
  if (state.tick) throw Error('It has begun already.');
  delete state.project.recipes;
  goBy(state);
  for (const { memory } of state.accounts)
    for (const key of ['anchor', 'fair']) {
      const values = (memory as Record<string, unknown> | null)?.[key];
      if (values) (memory as unknown as Record<string, number[]>)[key] = [...REFERENCE];
    }
  state.contracts.forEach((contract, i) => {
    const { announced, opens, closes, good, qty } = contract;
    contract.price = contractFor(state, GOODS[good], qty, CONTRACTS.opening[i].over, announced, opens, closes).price;
  });
  return state;
}
