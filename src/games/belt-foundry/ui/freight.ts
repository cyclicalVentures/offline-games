/**
 * What freighters do, as the player sees it: where one is on the map, and what of the player's own goods is on the way.
 */
import { CELL, CREDIT, GOODS, GOOD_INFO, RECIPES, TICK_RATE, type FabGood, type Good, type Tick, type View } from '../shared';
import { badge } from './atlas';
import { clock, fmt, icon } from './icons';
import type { Works } from './neutral';
import { exchangesOf, stationName } from './station';

/** A freighter on its way. Everybody sees it, and nobody can touch it. */
export type Trip = NonNullable<View['freighters']>[number];
export const tripsOf = (v: View) => Object.entries(v.freighters ?? {}).map(([id, trip]) => ({ id: +id, ...trip }));
/** Goods the player bought, on the way to a station or waiting there. */
export type Load = NonNullable<View['me']['freight']>[number];
export const loadsOf = (v: View) => Object.values(v.me.freight ?? {}).sort((a, b) => a.due - b.due);

/** Minutes and seconds until then. It says 0:00 only once it is over. */
export const countdown = (until: Tick, tick: number) => clock(Math.max(0, Math.ceil((until - tick) / TICK_RATE)));

/**
 * Where a freighter is. It goes round the middle of the belt, where the quasar is, and never through it. Two that pass
 * each other are on different sides.
 */
export function placeOf({ from, to, left, due }: Trip, { stations }: View['map'], tick: number) {
  const a = stations[from],
    b = stations[to];
  const way = (t: number) => {
    const turn = Math.PI * t,
      side = 0.62 * Math.sin(turn),
      along = Math.cos(turn);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      half = { x: (a.x - b.x) / 2, y: (a.y - b.y) / 2 };
    return { x: mid.x + half.x * along - half.y * side, y: mid.y + half.y * along + half.x * side };
  };
  // From the edge of one station to the edge of the other. While it is loading it waits beside the first.
  const reach = 0.31 * Math.hypot(a.x - b.x, a.y - b.y);
  const rim = Math.asin(Math.min(0.5, (a.radius + 7 * CELL) / reach)) / Math.PI;
  const t = rim + (1 - 2 * rim) * Math.max(0, Math.min(1, (tick - left) / Math.max(1, due - left)));
  const [p, q] = [way(t - 0.002), way(t + 0.002)];
  return { ...way(t), angle: Math.atan2(q.y - p.y, q.x - p.x) };
}

/** One line for each load: what, how many, where to and how long it still takes. Then that it is ready there. */
export function onTheWay(v: View, to?: number, trip?: Trip) {
  const loads = loadsOf(v).filter((l) => (to === undefined || l.to === to) && (!trip || l.due === trip.due));
  if (!loads.length) return '';
  return `<h3>${trip ? 'Yours on board' : 'On the way'}</h3>${loads
    .map(({ good, qty, to, due, ready }) => {
      const there = ready ?? due <= v.tick;
      return `<div class="row load">${badge(good)}<span>${qty} ${GOOD_INFO[good].name.toLowerCase()} <small>${there ? 'Ready at' : 'to'} ${stationName(v, to)}</small></span>${there ? icon('check') : '<b>' + countdown(due, v.tick) + '</b>'}</div>`;
    })
    .join('')}`;
}

/** Why there is no button to attack it. */
const NOBODY = '<p>It belongs to no company. Nobody can attack it.</p>';
export function freighterInfo(v: View, trip: Trip) {
  const { from, to, left, due } = trip;
  const loads = left > v.tick;
  return `<div class="row"><b>${stationName(v, from)} to ${stationName(v, to)}</b><b class="gold">${countdown(due, v.tick)}</b></div>
    ${loads ? `<p>It is still loading. It leaves in ${countdown(left, v.tick)}.</p>` : ''}${onTheWay(v, to, trip)}
    <p>It carries what somebody bought at one depot and wants to fetch at the other.</p>${NOBODY}`;
}
const away = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Who they are, what they make at the moment and what they need for it, with what buyers pay now. Each good opens its page. */
export function factoryInfo(v: View, works: Works) {
  const at = exchangesOf(v).reduce((best, s, i, all) => (away(s, works) < away(all[best], works) ? i : best), 0);
  const list = (goods: readonly Good[], more: (g: Good) => string = () => '') =>
    `<div class="wrap">${goods.map((g) => `<button type="button" data-do="resource:${g}">${badge(g)}${GOOD_INFO[g].name}${more(g)}</button>`).join('')}</div>`;
  const needs = GOODS.filter((g) => !works.makes.includes(g) && works.makes.some((made) => RECIPES[made as FabGood]?.inputs[g]));
  const paid = (g: Good) => {
    const best = v.market[g]?.bids[0]?.[0];
    return best ? ` <small>${fmt(best / CREDIT)} cr</small>` : '';
  };
  return `<p>A factory ship that buys and sells at ${stationName(v, at)}. It changes to what pays best.</p>
    <h3>Makes now</h3>${list(works.makes)}
    <h3>Needs</h3>${list(needs, paid)}<p><small>The price is what buyers pay for one right now.</small></p>${NOBODY}`;
}
