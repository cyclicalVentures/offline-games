import { RECIPES, type Command, type OwnShipView } from '../../../shared';
import { recipes } from '../factory';
import { bills, type Program } from './program';
import type { ColonySurvey } from './survey';

/** Water aboard for every bed. A trip of some minutes takes that much, and it is cheap to make. */
const WATER_EACH = 7;
/** It does not begin again for a barrel or two. */
const LOW = 0.6;

/** What its fabricators make: parts for its rooms, water for its passengers, and what sells best. */
export function machines({ ship, id, stock, steps }: ColonySurvey, makes: Program): Command[] {
  const list = { steps: bills(steps, makes), stock, id };
  const beds = Object.values(ship.modules).filter((m) => m.type === 'cabin').length * 2;
  const wants = beds * WATER_EACH;
  const fabs = Object.entries(ship.modules)
    .flatMap(([key, m]) => (m.fab ? [{ module: Number(key), fab: m.fab }] : []))
    .sort((a, b) => a.fab.tier - b.fab.tier || a.module - b.module);
  const brewing = fabs.find(({ fab }) => fab.good === 'water');
  const thirsty = beds > 0 && stock.ice > 0 && stock.water < (brewing ? wants : wants * LOW);
  // The smallest one does it, for nothing takes less than water.
  const pot = thirsty ? (brewing ?? fabs.find(({ fab }) => !fab.batch && !fab.changing)) : undefined;
  if (!pot) return recipes({ ...list, ship });
  const rest: OwnShipView = { ...ship, modules: Object.fromEntries(Object.entries(ship.modules).filter(([key]) => Number(key) !== pot.module)) };
  const limit = Math.ceil(wants / RECIPES.water.output) * RECIPES.water.output;
  const order: Command[] = pot.fab.good === 'water' && pot.fab.limit === limit ? [] : [{ type: 'setRecipe', ship: id, module: pot.module, good: 'water', limit }];
  return [...order, ...recipes({ ...list, ship: rest })];
}
