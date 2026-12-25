import { addStock, expand, type Stock } from './goods';
import { MODULES, PROJECT, isProject, type ModuleType, type ProjectModule } from './modules';

/** The same three bills for everyone in a match, revealed at the start. */
export interface ProjectSpec {
  /** Which entry of `BLUEPRINTS` the match seed picked. */
  variant: number;
  bom: Record<ProjectModule, Stock>;
}

// The first entry is the 219-raw project from the v0.4 study. The others move
// one or two assemblies between modules and stay within a narrow band of raw
// material and machine time, which the tests check.
export const BLUEPRINTS: readonly ProjectSpec['bom'][] = [
  {
    warpCore: { core: 3, exchanger: 2, battery: 2, control: 2 },
    manifold: { truss: 6, core: 1, exchanger: 2, motor: 3 },
    warpGnc: { nav: 3, radar: 2, control: 3, battery: 2 },
  },
  {
    warpCore: { core: 3, exchanger: 1, battery: 3, control: 3 },
    manifold: { truss: 8, core: 1, exchanger: 2, motor: 2 },
    warpGnc: { nav: 3, radar: 2, control: 2, battery: 3 },
  },
  {
    warpCore: { core: 2, exchanger: 3, battery: 4, control: 2 },
    manifold: { truss: 8, core: 1, exchanger: 2, motor: 4 },
    warpGnc: { nav: 3, radar: 3, control: 4, battery: 2 },
  },
  {
    warpCore: { core: 4, exchanger: 2, battery: 2, control: 1 },
    manifold: { truss: 6, core: 1, exchanger: 1, motor: 4 },
    warpGnc: { nav: 2, radar: 3, control: 4, battery: 3 },
  },
];

export const projectTotal = (bom: ProjectSpec['bom']) =>
  PROJECT.reduce((total, part) => addStock(total, bom[part]), {} as Stock);

/** Parts embedded in one finished module of this match. */
export const bomOf = (type: ModuleType, project: Pick<ProjectSpec, 'bom'>): Stock =>
  isProject(type) ? project.bom[type] : MODULES[type].bom;

export const projectWork = (bom: ProjectSpec['bom']) => expand(projectTotal(bom));
