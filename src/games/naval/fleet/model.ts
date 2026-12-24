import type { Player } from '../../contract';
export const HULLS = ['gunboat', 'cutter', 'tug', 'trader'] as const;
export type Hull = (typeof HULLS)[number];
export const CAPTAINS = ['Blue', 'Gold', 'Coral', 'Jade'];
export const FLEET_RULES = 18;
export const FLAGSHIP_BERTHS = 6;
export const HOME_BERTHS = 6;
export const LANDING_BERTHS = 2;

export const LENGTHS = {
  short: { cap: 16, target: 12, ceasefire: 2 },
  standard: { cap: 20, target: 14, ceasefire: 3 },
  long: { cap: 24, target: 16, ceasefire: 4 },
} as const;
export type Length = keyof typeof LENGTHS;
export const PATHS = [
  'gunnery',
  'engineering',
  'armor',
  'marines',
  'industry',
  'sonar',
  'submarines',
] as const;
export type Path = (typeof PATHS)[number];
export const SYSTEMS = ['engine', 'crane', 'guns', 'sonar'] as const;
export type System = (typeof SYSTEMS)[number];
export const VESSELS = ['landing', 'patrol', 'sub'] as const;
export type VesselKind = (typeof VESSELS)[number];
export type Build = VesselKind | 'bot';
export type PlaceKind = 'home' | 'scrapyard' | 'power' | 'reef' | 'lighthouse';
export interface Place {
  id: number;
  name: string;
  kind: PlaceKind;
  x: number;
  y: number;
  region: string | null;
  owner: number | null;
  double: boolean;
  pile: number | null; // Islands and the lighthouse have piles, even when empty.
}
export interface Damage {
  worth: number;
  due: number;
}
export interface Ship extends Player {
  hull: Hull;
  site: number;
  home: number;
  titanium: number;
  energy: number;
  rubies: number;
  vault: number;
  account: { mined: number; taken: number; lost: number; spent: number; delivered: number };
  levels: Record<Path, number>;
  damage: Partial<Record<System, Damage>>;
  hits: number;
  received: number;
  subHits: number;
}
export interface Vessel {
  id: number;
  slot: number;
  kind: VesselKind;
  site: number;
  damage: Damage | null;
  rubies: number;
}
export interface Bot {
  id: number;
  name: string;
  at: 'flagship' | 'vessel' | 'place';
  idAt: number;
  job?: 'miner' | 'rov';
}
export interface Options {
  length?: Length;
  seed?: number;
  hulls?: Hull[];
  campaign?: boolean;
}
export interface VesselOrder {
  mine?: true;
  scrap?: true;
  path: number[];
  capture: boolean;
  weapons: boolean;
  transfer: { with: 'place' | 'flagship'; count: number } | null;
}
export type Target = { slot: number; system: System } | { vessel: number };
export const CRANE = ['off', 'capture', 'lamp', 'raid'] as const;
export type Crane = (typeof CRANE)[number];
export interface Order {
  mine?: true;
  turn: number;
  path: number[];
  crane: Crane;
  fire: Target | null;
  crew: number;
  vessels: VesselOrder[];
  fixSystems: System[];
  fixVessels: number[];
  builds: Build[];
  upgrade: Path | null;
}
export interface Reading {
  round: number;
  ship: Ship;
  aboard: number;
}
export interface State {
  seed: number;
  length: Length;
  round: number;
  voyage: number;
  campaign: boolean;
  done: boolean;
  ships: Ship[];
  vessels: Vessel[];
  bots: Bot[];
  places: Place[];
  edges: [number, number][];
  keeper: number | null;
  history: number[][];
  previous: { rounds: number; winners: number[]; delivered: number[] }[];
  readings: (Reading | null)[][];
}
export type EventKind =
  | 'sail'
  | 'fix'
  | 'shot'
  | 'return'
  | 'hit'
  | 'armor'
  | 'sink'
  | 'miss'
  | 'capture'
  | 'failed'
  | 'lamp'
  | 'take'
  | 'load'
  | 'dock'
  | 'raid'
  | 'shore'
  | 'income'
  | 'mine'
  | 'deploy'
  | 'salvage'
  | 'repair'
  | 'build'
  | 'upgrade'
  | 'win'
  | 'spot';
export interface FleetEvent {
  kind: EventKind;
  turn: number;
  text: string;
  slot?: number;
  target?: number;
  vessel?: number;
  targetVessel?: number;
  system?: System;
  from?: number;
  site?: number;
  amount?: number;
  resource?: 'titanium' | 'energy' | 'rubies';
  rubyCost?: number;
  previousOwner?: number | null;
  viewers: number;
  shotId?: number;
  weapon?: 'guns' | 'laser' | 'patrol' | 'torpedo' | 'return' | 'shore';
  path?: number[];
}
export interface Frame {
  ships: { slot: number; site: number; damage: Ship['damage']; rubies: number; vault: number }[];
  vessels: (Vessel & { viewers: number })[];
  owners: (number | null)[];
  piles: (number | null)[];
  keeper: number | null;
}
export interface Report {
  round: number;
  voyage: number;
  events: FleetEvent[];
  frames: Frame[];
  before: Frame;
  shore?: Frame;
  production?: Frame;
  loaded?: Frame;
  docked?: Frame;
  endOfVoyage: boolean;
}
export interface Preview {
  scrap: number;
  bots: Bot[];
  captures: number[];
  income: { titanium: number; energy: number; rubies: number };
  legal: boolean;
  error: string;
  warnings: string[];
  cost: number;
  turn: number;
  gunTurn: number;
  captureTurn: number;
  canRefit: boolean;
  titanium: number;
  rubies: number;
  aboard: number;
}

export const blankVessel = (): VesselOrder => ({ path: [], capture: false, weapons: false, transfer: null });
export const crewAt = (s: Pick<State, 'bots'>, at: Bot['at'], id: number) =>
  s.bots.filter((b) => b.at === at && b.idAt === id);
export const ownVessels = (s: Pick<State, 'vessels'>, slot: number) =>
  s.vessels.filter((v) => v.slot === slot);
export const isOutpost = (p: Place | undefined) => p?.kind === 'scrapyard' || p?.kind === 'power';
export const orderTurn = (s: State) => s.previous.reduce((n, v) => n + v.rounds, s.round);
export const ceasefire = (s: State) => s.round <= LENGTHS[s.length].ceasefire;
export const ordinal = (turn: number) => ['', '1st', '2nd', '3rd', '4th'][turn] ?? 'Too late';
export const allViewers = (s: State) => (1 << s.ships.length) - 1;

export const rubyText = (n: number) => n + (n === 1 ? ' ruby' : ' rubies');
export const isIsland = (p: Place) => p.pile !== null && isOutpost(p);
export const rubyYield = (p: Place) => isIsland(p) ? 2 : 1;
export const miningSite = (p: Place) => isIsland(p) || p.kind === 'lighthouse' || p.kind === 'reef';
export const siteOwner = (s: State, p: Place) => p.kind === 'lighthouse' ? s.keeper : p.owner;
export const hasMiner = (s: Pick<State,'bots'>, id: number) => crewAt(s, 'place', id).some(bot => bot.job === 'miner');
export const shoreCapacity = (p: Place, ship: Ship) =>
  p.kind === 'home' ? HOME_BERTHS : p.kind === 'lighthouse' ? 1 : ship.levels.industry >= 2 ? 4 : 3;
export function craneAt(p: Place, slot: number): Crane {
  if (p.kind === 'lighthouse') return 'lamp';
  if (p.kind === 'home' && p.owner !== slot) return 'raid';
  return isOutpost(p) && p.owner !== slot ? 'capture' : 'off';
}
