import { LIFT_SPOTS, TICK_RATE, levelOf, spotIn, type Cell, type Command, type Tick } from '../../shared';
import { defOf, draw, hullOf, partOf } from '../hull';
import { find, footing, goTo } from '../moves';
import type { Answer } from '../orders';
import { slotFor } from '../store';
import type { Bot, Corp, Hull, Part, Spot, State } from '../state';

/** The storage room that goods go to first, and the lift of high-density storage. This file belongs to the goods lane. */
export function setFirst(state: State, seat: number, { ship, module, on }: Extract<Command, { type: 'setFirst' }>): Answer {
  const hull = hullOf(state, ship);
  const part = hull?.owner === seat && partOf(hull, module);
  if (!part) return { ok: false, code: 'noModule' };
  if (!defOf(part).storage) return { ok: false, code: 'wrongModule' };
  if (on) part.first = true;
  else delete part.first;
  return { ok: true, made: null };
}

interface Shelves {
  hull: Hull;
  part: Part;
}
/** The room at a spot if one lift serves everything in it. */
export function liftAt(state: State, spot: Spot): Shelves | null {
  const to = find(state, spot);
  return to && 'part' in to && to.part && defOf(to.part).storage?.lift ? { hull: to.hull, part: to.part } : null;
}
/** What a bot does with goods, as long as that is not over. */
const handling = ({ tick }: State, { act, job }: Bot) =>
  act && act.good !== null && act.end !== null && act.end > tick && ((act.do === 'pickUp' && job?.step === 'loading') || (act.do === 'putDown' && job?.step === 'working'))
    ? { ...act, end: act.end }
    : null;
/** Bots with a ride on the lift of a room before them, the one that rides now included. Every ride has a fixed time. */
const riders = (state: State, corp: Corp, part: Part) =>
  corp.bots.filter((bot) => {
    const act = handling(state, bot);
    return act && 'part' in act.at && act.at.part === part.id;
  });
/** What the lift does now: until when it is busy, and how many wait for their turn. Null when it stands still. */
export function lineAt(state: State, corp: Corp, part: Part): { until: Tick; waiting: number } | null {
  if (!part.lift || part.lift <= state.tick) return null;
  return { until: part.lift, waiting: riders(state, corp, part).filter((b) => b.act!.start > state.tick).length };
}
/** Where the next one in line stands. The place at the lift stays free as long as somebody rides. */
export function lineSpot(state: State, corp: Corp, { part }: Shelves, bot: Bot): Cell {
  const spots = LIFT_SPOTS.map((spot) => spotIn(part, spot));
  const line = riders(state, corp, part).filter((b) => b !== bot);
  if (!line.length) return spots[0];
  const near = (spot: Cell) =>
    line.some((b) => {
      const at = footing(b);
      return b.at.on === 'hull' && at && Math.abs(at.x - spot.x) < 0.1 && Math.abs(at.y - spot.y) < 0.1;
    });
  return spots.find((spot, i) => i && !near(spot)) ?? spots[spots.length - 1];
}

/**
 * Puts a bot that has come to such a room in line for the lift, behind everybody who came before it. It takes its goods, or
 * puts them away, at the end of its own ride. False when the lift has no energy for one more ride.
 */
export function queueUp(state: State, corp: Corp, bot: Bot, at: Spot, shelves: Shelves, taking: boolean): boolean {
  const { hull, part } = shelves;
  const lift = defOf(part).storage!.lift!;
  const good = bot.job!.good!;
  if (!part.on || !draw(state, hull, part, lift.energy)) return false;
  const start = Math.max(part.lift ?? 0, state.tick);
  const level = levelOf(part.type, slotFor(part, good, taking));
  part.lift = start + Math.ceil((lift.first + lift.each * level) * TICK_RATE);
  goTo(state, bot, at, lineSpot(state, corp, shelves, bot));
  bot.act = { do: taking ? 'pickUp' : 'putDown', good, n: taking ? bot.job!.n : bot.n, at, start, end: part.lift };
  bot.due = start > state.tick ? start : part.lift;
  return true;
}
/** True while a bot in such a room still waits for its turn or rides. Steps up to the lift when its turn comes. */
export function inLine(state: State, bot: Bot): boolean {
  const act = handling(state, bot);
  const shelves = act && liftAt(state, act.at);
  if (!shelves) return false;
  if (act.start <= state.tick) goTo(state, bot, act.at, spotIn(shelves.part, LIFT_SPOTS[0]));
  bot.due = act.start > state.tick ? act.start : act.end;
  return true;
}
