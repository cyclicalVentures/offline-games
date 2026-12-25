import type { ModuleId, OrderId, ShipId, Tick } from './units';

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
  docked: 'Undock first.',
  notDocked: 'Those ships are not docked.',
  noAirlock: 'No free airlock fits there.',
  noMiner: 'This ship has no mining arm.',
  cannotFollow: 'A ship cannot follow or dock with itself.',
  // Modules and cargo
  noModule: 'That module is gone.',
  wrongModule: 'That module cannot do this.',
  wrongFactory: 'That factory cannot make this.',
  noCargo: 'There is not that much on board.',
  noRoom: 'There is no room for that.',
  tooManyTransfers: 'Finish or cancel a transfer first.',
  noTransfer: 'That transfer is already finished.',
  // Construction
  badLayout: 'Those parts do not fit together.',
  obstructed: 'Something is in the way.',
  notPlanned: 'That module is already built.',
  tooManyShips: 'You already command as many ships as the host allows.',
  keepsHull: 'Taking that apart would split the hull.',
  lastQuarters: 'Your last robots live there. Build other quarters first.',
  depotMax: 'Your depot account cannot grow further.',
  // Exchange
  noCash: 'Not enough free credits.',
  noGoods: 'Not enough free stock at the depot.',
  depotFull: 'Your depot account has no free space.',
  noOrder: 'That order is already closed.',
  tooManyOrders: 'Cancel an open order first.',
  // Fighting
  noWeapon: 'That ship has no weapon.',
  ownShip: 'That is your own ship.',
  protected: 'Nobody can fight in a protected zone.',
  truce: 'That company has just lost its last command module. Nobody can fire at it yet.',
} as const;
export type RejectCode = keyof typeof REASONS;

/** What an accepted command created. */
export type Outcome =
  | { type: 'ship'; ship: ShipId }
  | { type: 'modules'; modules: ModuleId[] }
  | { type: 'transfer'; transfer: number }
  | {
      type: 'order';
      /** Null when nothing is left resting or waiting. */
      order: OrderId | null;
      filled: number;
      /** Cents paid for a buy, or received for a sale. */
      cash: number;
      /** Units still on the book or behind a trigger. */
      open: number;
    };

/**
 * The host's one answer to a command. It is saved together with the change it
 * describes before it is sent, so a retry with the same id returns this receipt.
 */
export type Receipt = {
  id: string;
  seq: number;
  tick: Tick;
} & ({ ok: true; made: Outcome | null } | { ok: false; code: RejectCode; module?: ModuleId });

export const reasonFor = (receipt: Receipt) => (receipt.ok ? '' : REASONS[receipt.code]);
