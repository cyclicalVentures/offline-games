/**
 * What freighters do, as the player sees it: where one is on the map, and what of the player's own goods is on the way.
 */
import { CELL, CREDIT, GOODS, GOOD_INFO, RECIPES, TICK_RATE, type FabGood, type Good, type Tick, type View } from '../shared';
import { badge } from './atlas';
import { clock, fmt, icon } from './icons';
import type { Works } from './neutral';
import { exchangesOf, stationName } from './station';

/** A freighter on its way. Everybody sees it, and nobody can touch it. */
export type Trip = NonNullable<View['freighters']>[number] & { id?: number };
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
  if (stations.filter(p => !p.colony).length === 3) {
    // On an oblique chord the old half ellipse goes through the quasar in
    // one direction. Follow the short arc, offset for the opposite lane.
    const first = Math.atan2(a.y, a.x);
    const arc = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
    const r0 = Math.hypot(a.x, a.y), r1 = Math.hypot(b.x, b.y);
    const point = (t: number) => {
      const angle = first + arc * t;
      const radius = r0 + (r1 - r0) * t + Math.sign(arc) * 10 * CELL * Math.sin(Math.PI * t);
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    };
    const start = (a.radius + 7 * CELL) / (r0 * Math.abs(arc));
    const end = (b.radius + 7 * CELL) / (r1 * Math.abs(arc));
    const t = start + (1 - start - end) * Math.max(0, Math.min(1, (tick - left) / Math.max(1, due - left)));
    const p = point(t - 0.002), q = point(t + 0.002);
    return { ...point(t), angle: Math.atan2(q.y - p.y, q.x - p.x) };
  }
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
  // The existing private freight keys are trip * goods count + good. Two
  // separate routes can deliver different cargo to this station on one tick.
  const id = trip?.id;
  const loads = Object.entries(v.me.freight ?? {})
    .filter(([key, l]) => (to === undefined || l.to === to) && (!trip || (id !== undefined ? Math.floor(+key / GOODS.length) === id : l.due === trip.due && exchangesOf(v).length === 2)))
    .map(([, l]) => l).sort((a, b) => a.due - b.due);
  if (!loads.length) return '';
  const list = loads
    .map(({ good, qty, to, due, ready }) => {
      const there = ready ?? due <= v.tick;
      return `<div class="row load">${badge(good)}<span>${qty} ${GOOD_INFO[good].name.toLowerCase()} <small>${there ? 'Ready at' : 'to'} ${stationName(v, to)}</small></span>${there ? icon('check') : '<b>' + countdown(due, v.tick) + '</b>'}</div>`;
    })
    .join('');
  if (!trip && to === undefined) {
    const inbound = loads.reduce((n, l) => n + ((l.ready ?? l.due <= v.tick) ? 0 : l.qty), 0);
    return `<details data-key="order-freight"><summary>Freight · ${inbound ? inbound + ' in transit' : 'Arrived'}</summary>${list}</details>`;
  }
  return `<h3>${trip ? 'Yours on board' : 'On the way'}</h3>${list}`;
}

/** Why there is no button to attack it. */
const NOBODY = '<p>It belongs to no company. Nobody can attack it.</p>';
export function freighterInfo(v: View, trip: Trip) {
  const { from, to, left, due } = trip;
  const loads = left > v.tick;
  return `<div class="row"><b>${stationName(v, from)} to ${stationName(v, to)}</b><b class="gold">${countdown(due, v.tick)}</b></div>
    ${loads ? `<p>It is still loading. It leaves in ${countdown(left, v.tick)}.</p>` : ''}${onTheWay(v, to, trip)}
    <p>It carries what somebody bought at one depot and wants to fetch at another.</p>${NOBODY}`;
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
