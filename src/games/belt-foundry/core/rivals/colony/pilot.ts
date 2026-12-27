import { CELL, GOODS, headingTo, units, type Command, type Good, type RivalShipView, type Stock } from '../../../shared';
import { helm, type Branches } from '../helm';
import { recover } from '../recover';
import { far, homeward, isSafe } from '../survey';
import { unseen } from '../travel';
import { dangers, healthOf } from '../war';
import type { Facts } from './facts';
import { greedy, model, plan, type Act, type Plan } from './plan';
import type { Program } from './program';
import type { ColonySurvey } from './survey';

/** Turns the plan of a colony rival into orders for its ship, and leaves the plan when something comes up. */

/** Ticks between two thoughts while it is in the middle of something, and cents by which another thing has to be better. */
const THINK = 120;
const SWITCH = 4000;
/** No ore out of a rock for this long, and it is no use. */
const IDLE = 450;
const FOLLOWS = 150;
const JUST = 300;
/** As long as it knows of less ore than this, it looks for some between two jobs. */
const ENOUGH = 450;

interface Trip extends ColonySurvey {
  facts: Facts;
  program: Program;
  safe: boolean;
  hit: boolean;
  danger: RivalShipView[];
}
const underWay = (s: Trip) => s.ship.route.length > 0;
const same = (a: Act, b: Act) => a.do === b.do && ('lode' in a ? a.lode === (b as typeof a).lode : !('station' in a) || a.station === (b as typeof a).station);

/** Thinks, and begins with the first thing of the best plan. */
function think(s: Trip): Command[] {
  const { mind, view, facts, program } = s;
  const { colony } = mind;
  colony.thought = view.tick;
  const m = model(facts, program);
  const best = colony.brain === 'ahead' ? plan(m, colony.pace) : greedy(m);
  if (!best) return [];
  if (colony.brain === 'ahead') {
    const rate = best.gain / Math.max(30, best.seconds);
    colony.pace = colony.pace ? colony.pace * 0.7 + rate * 0.3 : rate * 0.7;
  }
  return begin(s, best);
}
function begin(s: Trip, { acts: [act] }: Plan): Command[] {
  const { mind, view, id } = s;
  const { colony } = mind;
  if (colony.job && same(colony.job.act, act) && underWay(s)) return [];
  colony.job = { act, since: view.tick, stage: 'way' };
  mind.gain = { ore: 0, tick: view.tick };
  mind.errand = { kind: 'idle', target: 0, since: view.tick };
  switch (act.do) {
    case 'dig':
      mind.errand = { kind: 'mine', target: act.lode, since: view.tick };
      return [{ type: 'mine', ship: id, rock: act.lode, queue: false }];
    case 'sell':
      if (s.ship.near.station === act.station) return [];
      return [{ type: 'visitDepot', ship: id, station: act.station, queue: false }];
    default:
      colony.job = null;
      return [];
  }
}

/** What to bring to a station: everything but parts for its rooms and what its machines are about to use. */
function unload({ ship, keeps, stock, program, facts }: Trip): Stock {
  const goods: Stock = {};
  const needs: Stock = { ...keeps };
  if (facts.left > 240)
    for (const { good } of program.makes) {
      // Ingredients that are worth more in its machines than on the market stay aboard.
      for (const g of GOODS) if (g !== good && !facts.promises.some((p) => p.good === g) && program.worth[g] > (facts.bids[g][0]?.[0] ?? 0) * 1.1) needs[g] = Math.max(needs[g] ?? 0, 60);
    }
  for (const g of GOODS) {
    const free = (ship.cargo.stock[g] ?? 0) - (ship.cargo.held[g] ?? 0);
    const n = Math.min(free, stock[g] - (needs[g] ?? 0));
    if (n > 0) goods[g] = n;
  }
  return goods;
}

const DUTIES: Branches<Trip> = {
  flee: (s) => {
    const { mind, view } = s;
    if (!s.hit || s.safe || view.tick - mind.fled <= 600 || (mind.war && !s.danger.length)) return null;
    mind.fled = view.tick;
    mind.colony.job = null;
    mind.errand = { kind: 'home', target: 0, since: view.tick };
    return [homeward(s, s.id)];
  },
  'go home': (s) => {
    const { mind, view } = s;
    if (mind.errand.kind !== 'home' || !underWay(s)) return null;
    return view.tick - Math.max(mind.errand.since, mind.met) <= FOLLOWS ? [] : null;
  },
  'step aside': (s) => (s.mind.errand.kind === 'aside' && underWay(s) ? [] : null),
  'make room': (s) => {
    const { mind, view, ship, id } = s;
    if (mind.blocked < 2) return null;
    mind.blocked = 0;
    const [near] = Object.values(view.rocks).sort((a, b) => far(ship, a) - far(ship, b));
    const away = near ? Math.max(1, far(ship, near)) : 1;
    const at = (a: number, b: number) => Math.round(a + ((a - b) / away) * 30 * CELL);
    mind.errand = { kind: 'aside', target: 0, since: view.tick };
    mind.colony.job = null;
    return [{ type: 'move', ship: id, x: at(ship.x, near?.x ?? 0), y: at(ship.y, near?.y ?? 0), heading: ship.heading, queue: false }];
  },
  'take over a wreck': (s) => {
    const { mind, view, ship, id, danger } = s;
    if (mind.errand.kind === 'claim') {
      if (ship.claim !== undefined && view.tick - mind.errand.since < 1500) return [];
      mind.skip[mind.errand.target] = view.tick + 6000;
      mind.errand = { kind: 'idle', target: 0, since: view.tick };
    }
    const wreck = danger.length ? null : recover(s);
    if (wreck === null) return null;
    mind.colony.job = null;
    mind.errand = { kind: 'claim', target: wreck, since: view.tick };
    return [{ type: 'claim', ship: id, rock: wreck }];
  },
  dig: (s) => {
    const { mind, view, ship, slots, facts } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'dig') return null;
    const { lode } = job.act;
    const { tick } = view;
    const rock = view.rocks[lode];
    const left = rock?.stock ? units(rock.stock) : 0;
    if (ship.activity !== 'mining' || !mind.gain.ore || left < mind.gain.ore) mind.gain = { ore: left, tick };
    const idle = tick - mind.gain.tick > IDLE;
    const known = !!rock && (rock.stock ? left > 0 : rock.ores.length > 0);
    if (known && slots > 1 && ship.route.length && !idle) {
      if (tick - mind.colony.thought < THINK || facts.left < 30) return [];
      return rethink(s);
    }
    if (rock && (!ship.route.length || idle)) mind.skip[lode] = tick + 3000;
    mind.colony.job = null;
    return null;
  },
  sell: (s) => {
    const { mind, view, ship, id } = s;
    const { job } = mind.colony;
    if (job?.act.do !== 'sell') return null;
    const { station } = job.act;
    const away = ship.near.station !== station;
    if (away && underWay(s)) return view.tick - mind.colony.thought < THINK ? [] : rethink(s);
    const moves = Object.entries(view.me.transfers).filter(([, t]) => t.station === station && t.from === id);
    if (job.stage === 'way' && !away) {
      const goods = unload(s);
      if (!units(goods)) return (mind.colony.job = null);
      job.stage = 'work';
      job.since = view.tick;
      return [{ type: 'transfer', from: id, to: 'depot', goods }];
    }
    if (!away && moves.some(([, t]) => t.state === 'moving') && view.tick - job.since < 1800) return [];
    mind.colony.job = null;
    return moves.length ? moves.map(([transfer]) => ({ type: 'cancelTransfer', transfer: Number(transfer) })) : null;
  },
  'look around': (s) => (s.mind.errand.kind === 'scout' && underWay(s) && s.view.tick - s.mind.errand.since < 1800 ? [] : null),
  think: (s) => {
    const { mind, view, ship, id, facts } = s;
    // It knows of too little ore: between two jobs it has a look at places nobody has seen.
    const known = facts.lodes.reduce((n, l) => n + (l.calm > 0.3 ? units(l.ores) : 0), 0);
    if (known < ENOUGH && facts.left > 300 && mind.errand.kind !== 'scout' && s.slots > 4) {
      const spot = unseen(view, ship);
      if (spot) {
        mind.colony.job = null;
        mind.errand = { kind: 'scout', target: 0, since: view.tick };
        return [{ type: 'move', ship: id, ...spot, heading: headingTo(spot.x - ship.x, spot.y - ship.y), queue: false }];
      }
    }
    return think(s);
  },
};
/** In the middle of something it only changes its mind when that is clearly better. */
function rethink(s: Trip): Command[] {
  const { mind, view, facts, program } = s;
  const { colony } = mind;
  colony.thought = view.tick;
  if (colony.brain !== 'ahead') return [];
  const m = model(facts, program);
  const best = plan(m, colony.pace, colony.job!.act);
  if (!best || same(best.acts[0], colony.job!.act) || best.score < (best.held ?? -Infinity) + SWITCH) return [];
  return begin(s, best);
}

export function pilot(s: ColonySurvey, facts: Facts, program: Program): Command[] {
  const { mind, ship, view } = s;
  const strength = healthOf(ship);
  const hit = strength < mind.strength - 30 && Object.values(mind.feuds).some((t) => view.tick - t < JUST);
  mind.strength = strength;
  const safe = isSafe(s, ship);
  return helm({ ...s, facts, program, safe, hit, danger: safe ? [] : dangers(s) }, 'main', DUTIES);
}
export type { Good };
