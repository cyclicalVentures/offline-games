import { fmt } from './icons';
import { CELL, TICK_RATE, distance, exchanges, freightDue, lastFreight, type Cell, type ShipId, type Stock, type View } from '../shared';

/** Every station where the player has an account. The colony is none of them. */
export const exchangesOf = (v: Pick<View, 'map'>) => v.map.stations.slice(0, exchanges(v.map));
/** The number of the station closest to a ship, to the first ship of the player, or to where the player starts. */
export function stationNear(v: View, ship?: ShipId): number {
  const { zones } = v.map,
    stations = exchangesOf(v);
  const s: Cell = (ship === undefined ? undefined : v.ships[ship]) ?? Object.values(v.ships).find((one) => one.own) ?? zones[v.seat] ?? stations[0];
  return stations.reduce((best, at, i) => (distance(s.x, s.y, at.x, at.y) < distance(s.x, s.y, stations[best].x, stations[best].y) ? i : best), 0);
}
/** What the player has at one station, with the part of it that is promised. */
export const depotAt = ({ me }: View, station: number): { stock: Stock; held: Stock } => me.depot.stations[station];
/** A number only where there is more than one. It is the same on the map, on every page and for everybody. */
export const stationName = ({ map }: Pick<View, 'map'>, station: number) => stopName(map.stations[station], station, exchanges(map));
export const stopName = (stop: { colony?: boolean }, station: number, markets: number) =>
  stop?.colony ? 'Colony' : markets > 1 ? `Depot ${station + 1}` : 'Depot';
/** A station as the player reads it. */
export interface Stop {
  station: number;
  name: string;
  /** From the ship. Empty without one. */
  far: string;
  /** The one that is closest to the ship. */
  near: boolean;
  /** Seconds until all remote cargo arrives. */
  wait(n: number, loads?: Map<number, number>): number;
}
export const stops = (v: View, ship?: ShipId): Stop[] => {
  const s = ship === undefined ? undefined : v.ships[ship];
  const here = s?.own ? s.near.station : null,
    near = stationNear(v, ship);
  return exchangesOf(v).map((at, station) => ({
    station,
    name: stationName(v, station),
    near: station === near,
    wait: (n, loads) => Math.ceil(((loads ? lastFreight(v, station, loads) : freightDue(v, station, n)) - v.tick) / TICK_RATE),
    far: here === station ? 'in reach' : s ? fmt(Math.round(distance(s.x, s.y, at.x, at.y) / CELL)) + ' cells' : '',
  }));
};
