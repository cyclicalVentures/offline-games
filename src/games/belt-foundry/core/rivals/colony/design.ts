import { bomOf, addStock, type Stock } from '../../../shared';
import { FRONTS } from '../design';
import { GROWTH, type Step } from '../growth';

/**
 * How the ship of a colony rival can grow. It is the hull of every rival, with the same corridors, and each step says which
 * others have to stand first. In which order they come, and whether at all, is worked out in `yard.ts` from what they earn.
 */
export interface Option extends Step {
  needs: readonly string[];
}
const from = (name: string) => GROWTH.find((s) => s.name === name)!;
const option = (step: Step, ...needs: string[]): Option => ({ ...step, needs });

export const FIRST = from('the first ship');
const [, SHIELD, ARMOR] = FRONTS[1].steps;
export const OPTIONS: readonly Option[] = [
  option(from('first fabricator')),
  option(from('more storage')),
  option(from('second fabricator'), 'first fabricator'),
  option(from('fabricator II'), 'more storage'),
  option(from('more thrust')),
  option(from('second reactor')),
  option(from('more bunks'), 'second reactor'),
  option(from('second drill'), 'more bunks'),
  option(from('third storage'), 'more bunks'),
  option(FRONTS[1].steps[0], 'second reactor'),
  option(SHIELD, FRONTS[1].steps[0].name),
  option(ARMOR, SHIELD.name),
];
export const optionBy = (name: string) => OPTIONS.find((o) => o.name === name);
/** The whole plan, in an order in which every step finds what it needs. */
export const PLAN: readonly Step[] = [FIRST, ...OPTIONS];
export const billOf = (step: Pick<Step, 'modules'>): Stock => step.modules.reduce((sum, m) => addStock(sum, bomOf(m.type)), {} as Stock);
