import type { Player } from '../../contract';
export const HULLS = ['gunboat', 'cutter', 'tug', 'trader'] as const;
export type Hull = (typeof HULLS)[number];
export const CAPTAINS = ['Blue', 'Gold', 'Coral', 'Jade'];
export const FLEET_RULES = 14;

export const LENGTHS = {
  short: { rounds: 10, ceasefire: 2 },
  standard: { rounds: 14, ceasefire: 3 },
  long: { rounds: 18, ceasefire: 4 },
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
export const VESSELS = ['landing', 'patrol', 'sub', 'rov'] as const;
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
  points: number;
  cards: number;
  regions: number;
  levels: Record<Path, number>;
  damage: Partial<Record<System, Damage>>;
  hits: number;
  received: number;
  subHits: number;
  raids: number;
}
export interface Vessel {
  id: number;
  slot: number;
  kind: VesselKind;
  site: number;
  damage: Damage | null;
}
export interface Bot {
  id: number;
  name: string;
  at: 'flagship' | 'vessel' | 'place';
  idAt: number;
}
export type CardId =
  | 'beacon'
  | 'lens'
  | 'strike'
  | 'raid'
  | 'ambush'
  | 'strait'
  | 'refit'
  | 'region'
  | 'last';
export interface Card {
  id: CardId;
  name: string;
  text: string;
  points: number;
}
export interface Options {
  length?: Length;
  seed?: number;
  hulls?: Hull[];
  campaign?: boolean;
}
export interface VesselOrder {
  path: number[];
  capture: boolean;
  weapons: boolean;
  transfer: { with: 'place' | 'flagship'; count: number } | null;
}
export type Target = { slot: number; system: System } | { vessel: number };
export interface Order {
  turn: number;
  path: number[];
  crane: boolean;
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
  cache: number;
  deck: CardId[];
  history: number[][];
  previous: number[][];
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
  | 'ruby'
  | 'income'
  | 'mine'
  | 'salvage'
  | 'repair'
  | 'build'
  | 'upgrade'
  | 'card'
  | 'region'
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
  previousOwner?: number | null;
  viewers: number;
  weapon?: 'guns' | 'laser' | 'patrol' | 'torpedo' | 'return';
  path?: number[];
}
export interface Frame {
  ships: { slot: number; site: number; damage: Ship['damage'] }[];
  vessels: (Vessel & { viewers: number })[];
  owners: (number | null)[];
  cache: number;
  points: number[];
}
export interface Report {
  round: number;
  voyage: number;
  card: Card | null;
  events: FleetEvent[];
  frames: Frame[];
  before: Frame;
  scored: number[];
  scores: number[];
  regionPoints: number[];
}
export interface Preview {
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
export const orderTurn = (s: State) => (s.voyage - 1) * LENGTHS[s.length].rounds + s.round;
export const ceasefire = (s: State) => s.round <= LENGTHS[s.length].ceasefire;
export const ordinal = (turn: number) => ['', '1st', '2nd', '3rd', '4th'][turn] ?? 'Too late';
export const allViewers = (s: State) => (1 << s.ships.length) - 1;
