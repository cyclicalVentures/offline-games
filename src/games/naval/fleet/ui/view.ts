import { distances } from '../map';
import type { FleetController } from '../controller';
import type { Build, FleetEvent, Frame, Order, Path, Place, Preview, State, System, Vessel } from '../model';
import { ceasefire, craneAt, crewAt, isIsland, isOutpost, miningSite, ownVessels, rubyYield, siteOwner } from '../model';
import { production } from '../planning';
import { FLEET, travelEnergy, weight } from '../upgrades';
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
export const selectedOrder = (v: Play, draft = v.draft) =>
  v.ui.unit === null ? draft : draft.vessels[vesselIndex(v, v.ui.unit)];
export const spaces = (count: number) => count + (count === 1 ? ' space' : ' spaces');
export const selectedName = (v: Play) => {
  const unit = selectedVessel(v);
  return unit ? FLEET[unit.kind].name + ' ' + (unit.id % 6 + 1) : 'Flagship';
};
export function sailingCost(v: Play, count: number) {
  const unit = selectedVessel(v);
  return travelEnergy(unit ? FLEET[unit.kind].weight : weight(v.state.ships[v.slot]), count);
}
export function plotCourse(v: Play, draft: Order, path: number[]) {
  const order = selectedOrder(v, draft);
  if (order.path.at(-1) !== path.at(-1)) delete order.mine;
  order.path = path;
  const end = v.state.places[path.at(-1) ?? origin(v)];
  const capture = isOutpost(end) && end.owner !== v.slot && (!ceasefire(v.state) || end.owner === null);
  if ('capture' in order) {
    if (!capture) order.capture = false;
  } else if (order.crane !== craneAt(end, v.slot) || (ceasefire(v.state) && !capture)) {
    order.crane = 'off';
  }
}

// The course picker, map numbers and one-tap moves must agree about repairs,
// crew, purchases, and what the rest of the fleet has already spent.
export function sailingOptions(v: Play) {
  const routes = new Map<number, number[]>();
  if (v.replay || v.ui.aim) return routes;
  const active = course(v);
  for (const path of v.game.routes(v.slot, v.ui.unit ?? undefined)) {
    const id = path.at(-1) ?? origin(v);
    const previous = routes.get(id);
    if (previous && (previous.length < path.length || path[0] !== active[0])) continue;
    const draft = structuredClone(v.draft);
    plotCourse(v, draft, path);
    if (v.game.preview(v.slot, draft).legal) routes.set(id, path);
  }
  return routes;
}
export function canDeploy(v: Play) {
  if (v.replay || !miningSite(v.state.places[destination(v)])) return false;
  const draft = structuredClone(v.draft);
  selectedOrder(v, draft).mine = true;
  return v.game.preview(v.slot, draft).legal;
}

export function siteOutput(v: Play, place: Place) {
  const owner = siteOwner(v.state, place);
  const taking = v.preview.captures.includes(place.id) ||
    (place.kind === 'lighthouse' && v.draft.crane === 'lamp' && (v.draft.path.at(-1) ?? v.state.ships[v.slot].site) === place.id);
  const crew = taking && owner !== null && owner !== v.slot ? [] : crewAt(v.preview, 'place', place.id);
  const deploying = (v.draft.mine && (v.draft.path.at(-1) ?? v.state.ships[v.slot].site) === place.id) ||
    ownVessels(v.state, v.slot).some((b, i) => {
      const a = v.draft.vessels[i];
      return a?.mine && (a.path.at(-1) ?? b.site) === place.id;
    });
  const perBot = production(v.state, taking ? v.slot : owner ?? v.slot, place.id);
  const workers = crew.filter(b => b.job !== 'miner').length;
  const mining = crew.some(b => b.job === 'miner') || deploying;
  return {
    count: crew.length + Number(deploying && place.kind !== 'reef'),
    income: workers * perBot,
    perBot,
    ruby: mining ? rubyYield(place) : 0,
    material: place.kind === 'power' ? 'energy' : 'titanium',
    taking,
  } as const;
}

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

export function activeOrders(v: Play) {
  const { draft } = v;
  const total = Number(!!draft.path.length) + Number(!!draft.crew) + Number(!!draft.fire)
    + Number(draft.crane !== 'off') + Number(!!draft.mine) + Number(!!draft.upgrade);
  return total + draft.builds.length + draft.fixSystems.length + draft.fixVessels.length +
    draft.vessels.reduce((n, o) => n + Number(!!o.path.length) + Number(!!o.transfer) + Number(o.capture)
      + Number(o.weapons) + Number(!!o.mine) + Number(!!o.scrap), 0);
}

export function fireTarget(v: Play) {
  const t = v.draft.fire;
  if (!t) return null;
  const ship = 'slot' in t ? v.state.ships[t.slot] : v.state.vessels.find(b => b.id === t.vessel);
  if (!ship) return null;
  const what = 'kind' in ship ? FLEET[ship.kind].name.toLowerCase() : 'system' in t ? t.system : 'flagship';
  return { site: ship.site, slot: ship.slot, label: v.state.ships[ship.slot].name + '’s ' + what };
}
