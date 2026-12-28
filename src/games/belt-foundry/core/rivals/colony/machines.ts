import { RECIPES, isShut, stackSize, type Command, type OwnShipView } from '../../../shared';
import { recipes } from '../factory';
import { bills, type Program } from './program';
import { OLD_PANTRY, PANTRY, type ColonySurvey } from './survey';

/** It does not begin again for a barrel or two. */
const LOW = 0.6;

/** What its fabricators make: parts for its rooms, water for its passengers, and what sells best. `sells` is how many barrels the colony will take. */
export function machines({ ship, id, stock, steps, mind, replay35, replay38 }: ColonySurvey, makes: Program, sells = 0): Command[] {
  const list = { steps: bills(steps, makes), stock, id };
  const beds = steps.some(({ step }) => step.name === 'supplies') ? Object.values(ship.modules).filter((m) => m.type === 'cabin').length * 2 : 0;
  // On the way to the colony it also makes what is sold there, as much as goes in.
  const act = mind.colony.job?.act;
  const ships = sells && (act?.do === 'land' || (act?.do === 'load' && act.goods.ice)) ? ship.cargo.slots * stackSize('water') : 0;
  const wants = Math.max(beds * (replay35 ? OLD_PANTRY : PANTRY).water, ships);
  const fabs = Object.entries(ship.modules)
    .flatMap(([key, m]) => (m.fab ? [{ module: Number(key), fab: m.fab }] : []))
    .sort((a, b) => a.fab.tier - b.fab.tier || a.module - b.module);
  const brewing = fabs.find(({ fab }) => fab.good === 'water');
  const thirsty = wants > 0 && stock.ice > 0 && stock.water < (ships ? sells : brewing ? wants : wants * LOW);
  // The smallest one does it, for nothing takes less than water.
  const pot = thirsty ? (brewing ?? fabs.find(({ fab }) => !fab.batch && !fab.changing)) : undefined;
  // Shut in it has nobody to brew for but who is aboard already, and may need the machine for its airlock.
  if (!pot || (!replay38 && isShut(ship) && !ship.life?.taken)) return recipes({ ...list, ship });
  const rest: OwnShipView = { ...ship, modules: Object.fromEntries(Object.entries(ship.modules).filter(([key]) => Number(key) !== pot.module)) };
  const limit = Math.ceil(wants / RECIPES.water.output) * RECIPES.water.output;
  const order: Command[] = pot.fab.good === 'water' && pot.fab.limit === limit ? [] : [{ type: 'setRecipe', ship: id, module: pot.module, good: 'water', limit }];
  return [...order, ...recipes({ ...list, ship: rest })];
}
