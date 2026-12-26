import { distance, type ShipId, type Stock, type View } from '../shared';

/** The number of the station closest to a ship, or to the first ship of the player. */
export function stationNear(v: View, ship?: ShipId): number {
  const s = (ship === undefined ? undefined : v.ships[ship]) ?? Object.values(v.ships).find((one) => one.own);
  const { stations } = v.map;
  if (!s) return 0;
  return stations.reduce((best, at, i) => (distance(s.x, s.y, at.x, at.y) < distance(s.x, s.y, stations[best].x, stations[best].y) ? i : best), 0);
}
/** What the player has at one station, with the part of it that is promised. */
export const depotAt = ({ me }: View, station: number): { stock: Stock; held: Stock } => me.depot.stations[station];
