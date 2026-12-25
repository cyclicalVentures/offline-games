import { addStock, expand, type Stock } from './goods';
import { MODULES, PROJECT, isProject, type ModuleType, type ProjectModule } from './modules';

/** The same three bills for everyone in a match, revealed at the start. */
export interface ProjectSpec {
  /** Which entry of `BLUEPRINTS` the match seed picked. */
  variant: number;
  bom: Record<ProjectModule, Stock>;
}

// Four versions of the same project. Each moves one or two assemblies between
// modules and stays within a narrow band of ore and machine time, which the
// tests check.
export const BLUEPRINTS: readonly ProjectSpec['bom'][] = [
  {
    warpCore: { core: 8, exchanger: 8, battery: 8, control: 10 },
    manifold: { truss: 32, core: 2, exchanger: 8, motor: 12 },
    warpGnc: { nav: 8, radar: 8, control: 12, battery: 8 },
  },
  {
    warpCore: { core: 8, exchanger: 6, battery: 12, control: 12 },
    manifold: { truss: 36, core: 2, exchanger: 8, motor: 10 },
    warpGnc: { nav: 8, radar: 8, control: 10, battery: 8 },
  },
  {
    warpCore: { core: 8, exchanger: 10, battery: 8, control: 8 },
    manifold: { truss: 32, core: 2, exchanger: 6, motor: 16 },
    warpGnc: { nav: 8, radar: 10, control: 10, battery: 8 },
  },
  {
    warpCore: { core: 8, exchanger: 8, battery: 10, control: 8 },
    manifold: { truss: 28, core: 2, exchanger: 8, motor: 18 },
    warpGnc: { nav: 8, radar: 10, control: 8, battery: 10 },
  },
];

export const projectTotal = (bom: ProjectSpec['bom']) =>
  PROJECT.reduce((total, part) => addStock(total, bom[part]), {} as Stock);

/** Parts embedded in one finished module of this match. */
export const bomOf = (type: ModuleType, project: Pick<ProjectSpec, 'bom'>): Stock =>
  isProject(type) ? project.bom[type] : MODULES[type].bom;

export const projectWork = (bom: ProjectSpec['bom']) => expand(projectTotal(bom));
