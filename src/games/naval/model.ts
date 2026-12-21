import type { Player } from '../contract';

export type Action = 0 | 1 | 2;
type Kind = 'Home' | 'Yard' | 'Station' | 'Lighthouse';
type Room = 'Hold' | 'Engine' | 'Winch' | 'Signal Room';
export interface Site { name: string; kind: Kind; owner: number | null; titanium: number; energy: number }
export interface Bot { id: number; ship: number | null; shore: number | null; room: Room; cell: boolean }
export interface Ship extends Player {
  site: number; titanium: number; energy: number; socket: boolean; vp: number; madeTitanium: boolean; madeEnergy: boolean;
}
export interface Order { round: number; dest: number; action: Action; leave: number; post: number }
export interface RoundReport { round: number; events: string[]; shifts: string[][] }

export interface Board {
  ships: Ship[]; sites: Site[]; bots: Bot[];
  ashore(site: number): Bot[]; onShip(slot: number): Bot[]; outpost(site: number): boolean;
}
