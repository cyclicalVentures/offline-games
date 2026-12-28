import {
  CARRY, CELL, GOOD_INFO, MADE, MODULES, RAW, RECIPES, STACK, TICK_RATE, addStock, bomOf, flightTime, inspect, isShut, nearestStation, quote, remaining, slotsFor,
  units, usedDepot, type Command, type DesignPart, type Good, type ModuleDef, type OwnShipView, type Stock,
} from '../../shared';
import { designOf } from './growth';
import { around } from './guard';
import { left, marketCheck } from './purse';
import { far, type Survey } from './survey';

const free = (h: OwnShipView, g: Good) => Math.max(0, (h.cargo.stock[g] ?? 0) - (h.cargo.held[g] ?? 0));
const space = (h: OwnShipView) => Math.max(0, h.cargo.slots - h.cargo.used - slotsFor(h.cargo.incoming));
const LOAD = 2 * CARRY;

/** A surviving Courier starts without a drill. Its opening kit pays for one on the lower engine arm.
 * Only try the unoccupied starter mounting point. Never rearrange a damaged or altered hull. */
export function needsDrill(ship: OwnShipView) {
  return ship.courier && !Object.values(ship.modules).some(m => (MODULES[m.type] as ModuleDef).drill);
}

export function fitDrill({ ship, id, view, mind }: Survey): Command | null {
  if (!ship.still || ship.route.length || isShut(ship) || Object.keys(ship.ghosts).length || mind.war) return null;
  if ((mind.courierNext ?? 0) > view.tick || left(mind) < 1) return null;
  const bill = bomOf('drill', view.project);
  if (units(remaining(bill, remaining(ship.cargo.stock, ship.cargo.held)))) return null;
  const modules: DesignPart[] = [...designOf(ship), { id: null, type: 'drill', x: -3, y: 4, rot: 0 }];
  if (!inspect(modules, view.project).operational) return null;
  mind.courierNext = view.tick + 20 * TICK_RATE;
  return { type: 'refit', ship: id, modules };
}

/** Only take ore that the miner can spare. The Colony keeps its pantry, ingredients, and all ice for water. */
function surplus(s: Survey, keeps?: Stock): Stock {
  if (!keeps) return remaining(s.spare, s.ship.cargo.held);
  const reserve = addStock({ ...keeps }, s.ship.cargo.held);
  for (const m of Object.values(s.ship.modules)) if (m.fab?.good) addStock(reserve, RECIPES[m.fab.good].inputs);
  return remaining(s.ship.cargo.stock, reserve);
}

/** At most one ordinary order on the company's existing budget. The miner handles purchases. */
export function ferry(s: Survey, keeps?: Stock): Command[] {
  const { view, mind, ship, id, courier } = s;
  if (!courier || left(mind) < 2) return [];
  const { ship: boat, id: me } = courier;
  const { tick } = view;
  const traffic = Object.entries(view.me.transfers);
  const crossing = traffic.find(([, t]) => t.from === me || t.to === me);
  if (crossing) {
    const [key, t] = crossing;
    if (t.state === 'moving' || t.automatic !== undefined || t.deal) return [];
    return [{ type: 'cancelTransfer', transfer: Number(key) }];
  }
  if (boat.route.length || !boat.still || isShut(boat) || !boat.handling.ahead || !boat.handling.turn || boat.privateStock) return [];
  if ((mind.courierNext ?? 0) > tick || (s.difficulty === 'relaxed' && !marketCheck(tick, view.seat))) return [];
  if (Object.values(view.me.purchases ?? {}).some(p => p.ship === me && p.paid > p.delivered && p.status !== 'Released')) return [];

  const port = boat.near.station;
  // The fourth stop accepts Colony deliveries, never exchange sales.
  // Keep legacy routes intact when continuing a two-depot game.
  const stations = view.colony && view.colony.station > 2 ? view.map.stations.slice(0, view.colony.station) : view.map.stations;
  const depot = port !== null && port < stations.length ? port : stations.indexOf(nearestStation({ stations }, boat));
  const here = port === depot;
  const beside = boat.near.ships.includes(id);
  const send = (order: Command, delay = 4): Command[] => {
    mind.courierNext = tick + delay * TICK_RATE;
    return [order];
  };
  const visit = () => send({ type: 'visitDepot', ship: me, station: depot, queue: false }, 30);
  const meet = () => {
    const [spot] = around(s, ship, ship.radius + boat.radius + 5 * CELL, boat.radius + 2 * CELL);
    return spot ? send({ type: 'move', ship: me, ...spot, heading: null, queue: false }, 20) : [];
  };
  // Pick one executable lot. A market sale remains subject to the book when the bots finish unloading.
  const room = view.me.depot.capacity - usedDepot(view.me.depot);
  const lot = (h: OwnShipView, extra?: Stock) => {
    let best: { good: Good; qty: number; cash: number } | undefined;
    for (const good of RAW) {
      if (keeps && good === 'ice') continue;
      const n = Math.min(room, free(h, good), extra ? Math.min(extra[good] ?? 0, STACK * space(boat)) : Infinity);
      if (n <= 0) continue;
      const q = quote(view.market[good], 'sell', depot, n, { limit: Math.ceil(GOOD_INFO[good].reference * 0.6) });
      if (q.filled >= (extra ? LOAD : 1) && (!best || q.cash > best.cash)) best = { good, qty: q.filled, cash: q.cash };
    }
    return best;
  };
  const aboard = lot(boat);
  if (aboard) {
    if (!here) return visit();
    return send({ type: 'sellCargo', ship: me, station: depot, good: aboard.good, qty: aboard.qty, aboard: aboard.qty, limit: null, stop: null });
  }

  if (mind.war || ship.privateStock || isShut(ship) || ship.near.station !== null || ship.activity !== 'mining') return [];
  if (traffic.some(([, t]) => t.from === id || t.to === id)) return [];
  const supplies: Stock = {};
  const parts = s.steps[0]?.bill ?? {};
  let slots = space(ship);
  for (const g of MADE) {
    const n = Math.min(free(boat, g), (parts[g] ?? 0) - s.stock[g], slots * STACK);
    if (n > 0) {
      supplies[g] = n;
      slots -= Math.ceil(n / STACK);
    }
  }
  if (units(supplies)) return beside ? send({ type: 'transfer', from: me, to: id, goods: supplies }) : meet();

  const load = lot(ship, surplus(s, keeps));
  if (load) {
    if (view.colony) {
      const seconds = (view.colony.clock.ends - tick) / TICK_RATE;
      const travel = flightTime(boat.handling, far(ship, view.map.stations[depot])) ?? Infinity;
      if (seconds <= travel + load.qty + 15) return [];
    }
    return beside ? send({ type: 'transfer', from: id, to: me, goods: { [load.good]: load.qty } }) : meet();
  }
  return [];
}
