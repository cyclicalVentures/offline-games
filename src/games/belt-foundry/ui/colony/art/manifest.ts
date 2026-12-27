import type { Good } from '../../../shared/goods';
import type { Supply } from './goods';

// Unrotated envelope in deck cells and the distant hull colour. Coordinates
// follow the foundation's service.places, BED_SPOTS, LOCKER_SPOTS and LIFT_SPOTS.
// No game rules, positions in the world, resource or occupancy defaults here.
export const colonyRooms = {
  cabin: [2, 2, '#919aff'],
  cafeteria: [3, 2, '#ff9858'],
  bathroom: [2, 1, '#a5f5ff'],
  recHall: [8, 4, '#31b49e'],
  oxygen: [2, 2, '#72dfff'],
  bigOxygen: [3, 2, '#469cff'],
  greenhouse: [3, 2, '#9cdb56'],
  smallStorage: [2, 2, '#ffc451'],
  largeStorage: [4, 2, '#ffc451'],
  denseStorage: [4, 2, '#f08c3a'],
  smallBattery: [2, 2, '#ffe27a'],
  latticeBattery: [2, 2, '#bc9afa'],
} as const;
export type ColonyRoom = keyof typeof colonyRooms;
export const isColonyRoom = (type: string): type is ColonyRoom => Object.hasOwn(colonyRooms, type);

type Cargo = Good | Supply;
type Stock = Partial<Record<Cargo, number>>;

// Read-only drawing inputs. Subsets of OwnModuleView, PersonView/StrangerView
// and TownView so the art also builds against the unmodified signed game.
export interface RoomArt {
  readonly on?: boolean;
  readonly status?: { state: string };
  readonly input?: { stock: Stock };
  readonly output?: Stock;
  readonly living?: {
    users?: readonly (number | null)[];
    beds?: readonly (number | null)[];
    opened?: number;
    making?: number;
  };
  readonly storage?: {
    stacks: readonly (readonly [Cargo, number] | null)[];
    lift?: { until: number; waiting: number };
  };
  /** Optional observations from the owner. No inferred suit use or lift cargo. */
  readonly suitsAway?: readonly boolean[];
  readonly level?: number;
}
export interface ColonistArt {
  readonly looks: number;
  readonly doing: 'idle' | 'walk' | 'queue' | 'eat' | 'wash' | 'play' | 'rest' | 'chat' | 'argue' | 'suitUp' | 'cross'
    | 'work' | 'repair' | 'hurt';
  readonly at?: { spot: number };
  readonly suit?: number | true;
  readonly since?: number;
  readonly until?: number | null;
  readonly part?: number;
  readonly says?: 'choking' | 'starving' | 'parched' | 'filthy' | 'bored' | 'hungry' | 'thirsty' | 'dirty' | 'hurt';
  readonly carrying?: Cargo;
}
export interface TownArt {
  readonly population: number;
  readonly healthy: number;
  readonly homes: number;
  readonly stock: Stock;
  readonly farms: { built: number; working: number };
  readonly works: readonly { what: 'homes' | 'farm'; done: Stock; missing: Stock }[];
  readonly makes: Stock;
  readonly short: readonly Cargo[];
}
