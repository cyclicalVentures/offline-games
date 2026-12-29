import { ROOM_PRICES, addStock, expand, type Stock } from './goods';
import { WEAPON_CATALOGUE, MODULES, PROJECT, isProject, type ModuleType, type ProjectModule } from './modules';

/** The same three bills for everyone in a match, revealed at the start. */
export interface ProjectSpec {
  /** Which entry of `BLUEPRINTS` the match seed picked. */
  variant: number;
  bom: Record<ProjectModule, Stock>;
  /** Which room catalogue (bills, mass and integrity) the match began with. Matches from before 0.16 have none and keep their old prices. */
  prices?: number;
  /** Which list of recipes. Earlier matches have none and keep theirs, see `playBy`. */
  recipes?: number;
}
/** First room bills with revised quarters and physical salvage. */
export const SALVAGE_PRICES = 4;
const THRUSTER_PRICES = 6;
const DENSE_PRICES = 8;
/** The price list of a new warp race: the one in the catalogue. */
export const PRICES = WEAPON_CATALOGUE;
/** The one of a colony match: some rooms have a quantum energy lattice built in as well. */
export const COLONY_PRICES = 11;
/** A saved game keeps the prices it started with, including any room still under construction. */
const COLONY_LISTS = [3, 5, 7, 9, COLONY_PRICES];
const EARLIER_DENSE: Stock = { steel: 32, motor: 6, control: 4, wire: 6 };
const EARLIER_QUARTERS: Stock = { steel: 16, polymer: 12, wire: 6 };
/** What rooms take in a colony match on top of what they take in the warp race. */
const EXTRA: Partial<Record<ModuleType, Stock>> = {
  bigReactor: { lattice: 6 },
  fab3: { lattice: 8 },
  largeThruster: { lattice: 6 },
  heavyBeam: { lattice: 4 },
  heavyShield: { lattice: 4 },
};
const COLONY_BOMS = Object.fromEntries(
  (Object.entries(EXTRA) as [ModuleType, Stock][]).map(([type, more]) => [type, addStock({ ...MODULES[type].bom }, more)]),
) as Partial<Record<ModuleType, Stock>>;
/** What rooms cost until 0.15, as far as that has changed. */
const FORMER: Partial<Record<ModuleType, Stock>> = {
  fab2: { steel: 20, wire: 10, polymer: 8, wafer: 8 },
  fab3: { steel: 12, truss: 12, control: 12, motor: 8 },
  largeThruster: { steel: 64, wire: 32, truss: 16, motor: 12 },
  heavyCannon: { steel: 40, truss: 8, motor: 12 },
  heavyBeam: { steel: 16, control: 12, battery: 20 },
  heavyShield: { steel: 18, coolant: 12, battery: 14 },
};

// Four versions of the same project. Each moves one or two assemblies between
// modules and stays within a narrow band of ore and machine time, which the
// tests check.
export const BLUEPRINTS: readonly ProjectSpec['bom'][] = [
  {
    warpCore: { core: 24, exchanger: 8, battery: 8, control: 10 },
    manifold: { truss: 32, core: 2, exchanger: 8, motor: 12, powerAssembly: 8 },
    warpGnc: { nav: 8, radar: 8, control: 12, battery: 8 },
  },
  {
    warpCore: { core: 24, exchanger: 6, battery: 12, control: 12 },
    manifold: { truss: 36, core: 2, exchanger: 8, motor: 10, powerAssembly: 8 },
    warpGnc: { nav: 8, radar: 8, control: 10, battery: 8 },
  },
  {
    warpCore: { core: 24, exchanger: 10, battery: 8, control: 8 },
    manifold: { truss: 32, core: 2, exchanger: 6, motor: 16, powerAssembly: 8 },
    warpGnc: { nav: 8, radar: 10, control: 10, battery: 8 },
  },
  {
    warpCore: { core: 24, exchanger: 8, battery: 10, control: 8 },
    manifold: { truss: 28, core: 2, exchanger: 8, motor: 18, powerAssembly: 8 },
    warpGnc: { nav: 8, radar: 10, control: 8, battery: 10 },
  },
];

export const projectTotal = (bom: ProjectSpec['bom']) =>
  PROJECT.reduce((total, part) => addStock(total, bom[part]), {} as Stock);

/**
 * Parts embedded in one finished module of this match. A match goes on with the prices it began with, so that no room
 * that stands or is half built suddenly lacks something. Without a match the catalogue counts.
 */
export function bomOf(type: ModuleType, project?: Pick<ProjectSpec, 'bom' | 'prices'>): Stock {
  if (isProject(type)) return project!.bom[type];
  if (!project) return MODULES[type].bom;
  if (type === 'quarters' && (project.prices ?? 0) < SALVAGE_PRICES) return EARLIER_QUARTERS;
  if (!project.prices && FORMER[type]) return FORMER[type]!;
  const prices = project.prices ?? 0;
  if (prices < DENSE_PRICES && type === 'denseStorage') return EARLIER_DENSE;
  const bill = (COLONY_LISTS.includes(prices) && COLONY_BOMS[type]) || MODULES[type].bom;
  if (prices < THRUSTER_PRICES && type === 'mediumThruster') return { ...bill, steel: 32 };
  if (prices < THRUSTER_PRICES && type === 'largeThruster') return { ...bill, steel: 64 };
  return bill;
}

/** Use the same frame weight as the bill, including in a restored match and its editor. */
export function massOf(type: ModuleType, prices = ROOM_PRICES ?? PRICES): number {
  return type === 'denseStorage' && prices < DENSE_PRICES ? 26 : MODULES[type].mass;
}

export const projectWork = (bom: ProjectSpec['bom']) => expand(projectTotal(bom));
