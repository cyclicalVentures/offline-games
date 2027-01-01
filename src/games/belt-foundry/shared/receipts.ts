import { LAYOUT_WORDS, type LayoutCode } from './layout';
import type { ModuleId, OrderId, ShipId, Tick } from './units';
import type { Unfilled } from './view';

/** Why the host refused a command, with words a player can read. */
export const REASONS = {
  // Protocol
  malformed: 'The host could not read that order.',
  wrongMatch: 'That order was for a different match.',
  wrongSeat: 'That order was for a different seat.',
  idReused: 'That order was already sent with different contents.',
  expired: 'That order is too old to confirm.',
  unsupported: 'This build cannot do that yet.',
  // Match
  paused: 'The match is paused.',
  over: 'The match has ended.',
  conceded: 'You have left the race.',
  // Ships
  noShip: 'That ship is gone.',
  noTarget: 'That target is out of sight.',
  noCommand: 'The ship has no working command module.',
  noThrust: 'The ship has no working thruster.',
  unfinished: 'That ship is not ready to fly yet.',
  offMap: 'That point is outside the belt.',
  routeFull: 'The route is full. Clear a waypoint first.',
  emptyRoute: 'There is no waypoint to remove.',
  noDrill: 'This ship has no drill.',
  // Modules and cargo
  noModule: 'That module is gone.',
  wrongModule: 'That module cannot do this.',
  automationFull: 'Remove a job before adding another.',
  wrongFab: 'That needs a higher fabricator.',
  noCargo: 'There is not that much on board.',
  noStorage: 'Not enough compatible storage aboard. Free space or choose fewer units.',
  tooManyTransfers: 'The previous game version limited transfers.', // kept for saved receipts
  bidsChanged: 'Bids changed. Check the new quantities and credits. Nothing was sent.',
  reserved: 'That is set aside for the core of a new ship. Cancel the new ship to use it for something else.',
  noLock: 'No bot gets in without a working airlock. Drills can still take it apart.',
  noBots: 'No bots live on that ship.',
  noTransfer: 'That transfer is already finished.',
  outOfRange: 'Those two are too far apart for bots. Move them closer first.',
  // Construction
  badLayout: 'This design does not work yet.',
  moving: 'Stop the ship first.',
  scrapLast: 'Keep one complete ship with thrusters and bots.',
  scrapPeople: 'Let all passengers leave this ship first.',
  scrapFight: 'Wait until the fight ends.',
  scrapRoute: 'Remove the jobs on other ships that use this ship first.',
  launchSpeed: 'Slow down to start a new ship. Max 2 cells/s and 1°/s turn.',
  siteSpeed: 'The build site is moving too fast. Slow down or choose a closer spot.',
  damagedMove: 'A damaged module cannot move or turn until bots have repaired it.',
  obstructed: 'Something is in the way.',
  coreApart: 'Corridors must join the command module, an airlock, a bot bay, a reactor and, on a ship, a thruster.',
  coreShort: 'The parts for the core of this ship are not in reach yet. Bring them close first.',
  tooManyShips: 'You already command as many ships as the host allows.',
  nothingToDo: 'That changes nothing.',
  depotMax: 'Your depot account cannot grow further.',
  // Exchange
  noCash: 'Not enough free credits.',
  noGoods: 'Not enough free stock at the depot.',
  depotFull: 'Your depot account has no free space.',
  noOrder: 'That order is already closed.',
  tooManyOrders: 'Cancel an open order first.',
  // The colony
  notInMode: 'That is not a part of this game.',
  noBerth: 'There is no free bed that people can get to from an airlock.',
  nobodyThere: 'Nobody is waiting there.',
  notAtColony: 'The ship has to be at the colony for that.',
  notHost: 'Only the host can do that.',
  notOver: 'The time is not up yet.',
  // Fighting
  noWeapon: 'That ship has no weapon.',
  ownShip: 'That is your own ship.',
  attackOn: 'End the attack first.',
  protected: 'Nobody can fight in a protected zone.',
  truce: 'That company has just lost its last command module. Nobody can fire at it yet.',
} as const;
export type RejectCode = keyof typeof REASONS;

/** What an accepted command created. */
export type Outcome =
  | { type: 'ship'; ship: ShipId }
  /** What a refit did at once, and how many new modules still wait for materials. */
  | { type: 'refit'; built: ModuleId[]; ghosts: ModuleId[] }
  | { type: 'transfer'; transfer: number }
  | {
      type: 'order';
      /** Null when nothing is left resting or waiting. */
      order: OrderId | null;
      /** Owner's parcel key for an immediate buy that closed before acknowledgement. */
      purchase?: OrderId;
      filled: number;
      /** Cents paid for a buy, or received for a sale. */
      cash: number;
      /** Units still on the book or behind a trigger. */
      open: number;
      /** Units cancelled at once because nothing matched them, and why. */
      cut: number;
      why: Unfilled | null;
    };

/**
 * The host's one answer to a command. It is saved together with the change it
 * describes before it is sent, so a retry with the same id returns this receipt.
 */
export type Receipt = {
  id: string;
  seq: number;
  tick: Tick;
} & (
  | { ok: true; made: Outcome | null }
  | {
      ok: false;
      code: RejectCode;
      /** The module at fault, and its place in the list that was sent. */
      module?: ModuleId;
      at?: number;
      /** What is wrong with a design that got `badLayout`. */
      layout?: LayoutCode;
    }
);

export const reasonFor = (receipt: Receipt) =>
  receipt.ok ? '' : receipt.layout ? LAYOUT_WORDS[receipt.layout] : REASONS[receipt.code];

/** Why the rest of an order was cancelled, for the receipt and the order list. */
export const UNFILLED_WORDS: Readonly<Record<Unfilled, string>> = {
  noOffers: 'No more offers.',
  budget: 'Your budget ran out.',
  price: 'Other offers were past your price limit.',
  ownOrder: 'The next offer was your own.',
  cancelled: 'You cancelled it.',
};
