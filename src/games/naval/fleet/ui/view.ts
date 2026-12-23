import { distances } from '../map';
import type { FleetController } from '../controller';
import type { Build, FleetEvent, Frame, Order, Path, Preview, State, System, Vessel } from '../model';
import { ceasefire, isIsland, isOutpost, ownVessels } from '../model';
export type Game = NonNullable<FleetController['game']>;
export type Panel =
  | 'ship'
  | 'courses'
  | 'refit'
  | 'build'
  | 'crew'
  | 'aim'
  | 'intel'
  | 'repair'
  | 'place'
  | 'vessel';
export interface Settings {
  unit: number | null;
  panel: Panel;
  place: number | null;
  groupSite: number | null;
  rival: number | null;
  enemyVessel: number | null;
  system: System | null;
  path: Path;
  level: number;
  page: number;
  build: Build;
  crewFrom: 'flagship' | 'place' | 'vessel';
  browse: boolean;
  aim: boolean;
  warning: string;
  mark?: number;
  tutorial: number | null;
  guide: number;
  scores: boolean;
  camera: { x: number; y: number; zoom: number };
}
export interface Play {
  game: Game;
  state: State;
  slot: number;
  draft: Order;
  preview: Preview;
  ui: Settings;
  frame?: Frame;
  previous?: Frame;
  events?: FleetEvent[];
  replay: boolean;
  shared?: boolean;
}
export const freshSettings = (): Settings => ({
  unit: null,
  panel: 'ship',
  place: null,
  groupSite: null,
  rival: null,
  enemyVessel: null,
  system: null,
  path: 'gunnery',
  level: 1,
  build: 'bot',
  crewFrom: 'flagship',
  browse: false,
  page: 0,
  aim: false,
  warning: '',
  tutorial: null,
  guide: 0,
  scores: false,
  camera: { x: 50, y: 50, zoom: 1 },
});
export const selectedVessel = (v: Play): Vessel | undefined =>
  v.state.vessels.find((b) => b.id === v.ui.unit && b.slot === v.slot);
export const vesselIndex = (v: Play, id: number) => ownVessels(v.state, v.slot).findIndex((b) => b.id === id);
export const course = (v: Play) =>
  v.ui.unit === null ? v.draft.path : (v.draft.vessels[vesselIndex(v, v.ui.unit)]?.path ?? []);
export const origin = (v: Play) => selectedVessel(v)?.site ?? v.state.ships[v.slot].site;
export const destination = (v: Play) => course(v).at(-1) ?? origin(v);

export function canCapture(v: Play) {
  const p = v.state.places[destination(v)],
    unit = selectedVessel(v);
  if (unit && unit.kind !== 'landing') return false;
  return (
    (!unit && (p.kind === 'lighthouse' || (p.kind === 'home' && p.owner !== v.slot && !ceasefire(v.state)))) ||
    (isOutpost(p) && p.owner !== v.slot && (!ceasefire(v.state) || p.owner === null))
  );
}

export const craneLabel = (v: Play) => {
  const p = v.state.places[destination(v)];
  return p.kind === 'lighthouse' ? 'Light the lamp' : p.kind === 'home' && p.owner !== v.slot ? 'Raid the vault' : 'Capture';
};

export function firstIsland(v: Play) {
  const ship = v.state.ships[v.slot], legs = distances(v.state, ship.site, v.slot);
  return v.state.places.filter(isIsland).sort((a,b) => legs[a.id]-legs[b.id] || a.id-b.id)[0];
}
