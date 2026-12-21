import { adjacent, isPort } from './chart';
import { crewTransfers } from './crew';
import type { Board } from './combat';
import type { Bot, Order, Tender, TenderOrder } from './model';

export const idleTender = (): TenderOrder => ({ route: 0, lift: false, transfer: null });
export function tenderName(id: number) {
  return 'Tender ' + ((id % 2) + 1);
}
export function tenderRoutes(board: Board, boat: Tender): number[] {
  return [
    boat.site,
    ...adjacent(board.edges, boat.site).filter(
      (id) => board.sites[id].kind !== 'home' || board.sites[id].owner === boat.slot,
    ),
  ];
}
export function tenderCargo(board: Board, id: number) {
  return board.bots.filter((b) => b.boat === id);
}
export function tenderOrder(order: Order, id: number) {
  return order.tenders?.[id % 2] ?? idleTender();
}
export function setTenderOrder(order: Order, index: number, action: TenderOrder): Order {
  const tenders = Array.from(
    { length: Math.max(index + 1, order.tenders?.length ?? 0) },
    (_, i) => order.tenders?.[i] ?? idleTender(),
  );
  tenders[index] = action;
  while (tenders.length && !tenders.at(-1)!.route && !tenders.at(-1)!.lift && !tenders.at(-1)!.transfer)
    tenders.pop();
  return { ...order, tenders };
}

type Berth = 'ship' | 'shore' | 'boat';
// Work on a copy until every transfer has a bot and a free berth. A reveal commits
// the same plan as the preview, even when two tenders share their flagship or pier.
export function planFleet(board: Board, slot: number, order: Order) {
  const ship = board.ships[slot],
    boats = board.tenders.filter((t) => t.slot === slot);
  const moves = new Map<number, Bot>();
  const at = (kind: Berth, id: number) =>
    board.bots.map((b) => moves.get(b.id) ?? b).filter((b) => b[kind] === id);
  const put = (bot: Bot, kind: Berth, id: number) =>
    moves.set(bot.id, { ...bot, ship: null, shore: null, boat: null, [kind]: id });
  const result = (error = '') => ({ error, moves, aboard: at('ship', slot) });
  if (order.shore !== null) {
    const port = board.sites[ship.site],
      crew = at('ship', slot),
      workers = at('shore', port.id);
    if (
      port.owner !== slot ||
      !isPort(port) ||
      !Number.isInteger(order.shore) ||
      order.shore < 0 ||
      order.shore > 3 ||
      crew.length + workers.length - order.shore < 1
    )
      return result('Transfer at an owned outpost and keep one bot aboard.');
    const shift = crewTransfers(crew, workers, order.shore);
    shift.board.forEach((b) => put(b, 'ship', slot));
    shift.land.forEach((b) => put(b, 'shore', port.id));
  }
  if ((order.tenders?.length ?? 0) > boats.length) return result('This captain does not have that tender.');
  for (const boat of boats) {
    const action = tenderOrder(order, boat.id),
      dest = board.sites[tenderRoutes(board, boat)[action.route]];
    if (!Number.isInteger(action.route) || !dest) return result('Choose a connected route for the tender.');
    if (action.lift && (!isPort(dest) || dest.owner === slot))
      return result('A tender can Lift only at an outpost you do not own.');
    const transfer = action.transfer;
    if (!transfer) continue;
    const origin = board.sites[boat.site];
    if (
      origin.owner !== slot ||
      (transfer.with === 'berths' ? !isPort(origin) : transfer.with !== 'flagship' || ship.site !== boat.site)
    )
      return result('Transfer at an owned site with berths or your flagship present.');
    const port = transfer.with === 'berths',
      kind = port ? 'shore' : 'ship',
      id = port ? boat.site : slot;
    const cargo = at('boat', boat.id),
      other = at(kind, id),
      count = transfer.count;
    if (
      !Number.isInteger(count) ||
      !count ||
      Math.abs(count) > 2 ||
      cargo.length + count < 0 ||
      cargo.length + count > 2 ||
      other.length - count < (port ? 0 : 1) ||
      (port && other.length - count > 3)
    )
      return result('Check tender capacity, available bots and free berths. Keep one bot on the flagship.');
    if (count > 0) other.slice(-count).forEach((b) => put(b, 'boat', boat.id));
    else cargo.slice(count).forEach((b) => put(b, kind, id));
  }
  return result();
}
