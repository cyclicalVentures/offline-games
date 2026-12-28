import { GOOD_INFO, RECIPES, isShut, type Command, type RivalDifficulty, type View } from '../../../shared';
import { perform } from '../../orders';
import { viewFor } from '../../seat';
import type { State } from '../../state';
import { settings, strip } from '../factory';
import { paysSoon, wantsAt } from './forecast';
import { machines } from './machines';
import { decisionDue, give, isLate, refill } from '../purse';
import { unlock } from '../shut';
import { unlock40 } from '../shut40';
import { healthOf, stations, war } from '../war';
import { sales } from './desk';
import { newColonyMind, isColonyMind, type ColonyMind } from './mind';
import { offers, release, withoutOwn } from './offers';
import { pilot } from './pilot';
import type { Facts } from './facts';
import { program } from './program';
import { read } from './read';
import { colonySurvey } from './survey';
import { invest, raise, shop, unlock38 } from './yard';

export { newColonyMind, isColonyMind, type ColonyMind };

/** Once a tick, after people, the town and the market. Every rival sees the view of its own seat and nothing else. */
export function runColonyRivals(state: State, replay35 = false, replay38 = replay35, replay40 = replay38) {
  for (const corp of state.corps) {
    // Keep yard comparisons and life support on the same schedule. A slower
    // yard can accidentally win by skipping investments and banking the cash.
    if (corp.human || corp.conceded || !decisionDue(state.tick, corp.seat)) continue;
    const mind = (corp.mind ??= newColonyMind()) as ColonyMind;
    const view = viewFor(state, corp.seat);
    for (const command of decideColony(view, mind, view.colony!.clock.ends, corp.difficulty, replay35, replay38, replay40)) {
      const answer = perform(state, corp.seat, command);
      if (command.type !== 'refit') continue;
      if (answer.ok) mind.blocked = 0;
      else if (answer.code === 'obstructed') mind.blocked++;
    }
  }
}

/** Barrels that the colony takes for more than the ice for them costs, by the time that a ship is there. */
const takesWater = ({ colony, asks, left }: Facts): number =>
  colony?.needs ? wantsAt(paysSoon(colony, 'water', left) ?? [], (asks.ice[0]?.[0] ?? GOOD_INFO.ice.reference) / RECIPES.water.output) : 0;
/**
 * A rival in the race for the most cash. It gets the view of its own seat and answers with the commands of a player, as
 * many of them as a player can give, like every other rival. `ends` is the tick when the match is over.
 */
export function decideColony(seen: View, mind: ColonyMind, ends: number, difficulty: RivalDifficulty = 'standard', replay35 = false, replay38 = replay35, replay40 = replay38): Command[] {
  // Its own orders are no offers of others.
  const view = mind.colony.rests ? withoutOwn(seen) : seen;
  refill(mind, view.tick);
  const s = colonySurvey(view, mind, replay35, replay38);
  if (!s) return [];
  s.difficulty = difficulty;
  if (replay40) s.replay40 = true;
  const left = Math.max(0, (ends - view.tick) / 10);
  if (!Object.keys(s.ship.ghosts).length) mind.colony.fits = view.tick;
  const facts = read(view, mind, s.ship, s, left);
  const makes = program(facts);

  let off: Command[] | null = null;
  const apart = give(mind, () => (off = strip(s) ?? (replay35 ? null : replay38 ? unlock38(s) : replay40 ? unlock40(s) : unlock(s))) ?? []);
  // Without an airlock nothing gets to a new room, and what it buys or decides on now is of no use before it has one.
  const shut = !replay38 && isShut(s.ship);
  // With people aboard, or shut in, it looks for no fight and leaves any that it is in. Its guns still answer by themselves.
  const carrying = shut || (!replay35 && facts.party.n);
  if (carrying) mind.war = null;
  const fight = carrying ? [] : give(mind, () => war(s));
  const busy = mind.war?.ship === s.id;
  if (busy) {
    mind.strength = healthOf(s.ship);
    mind.colony.job = null;
  }
  // Goods at the end of the match are worth nothing, so the desk comes first then.
  const last = left < 120 ? give(mind, () => sales(s, left), 0) : [];
  const way = busy || off ? [] : give(mind, () => pilot(s, facts, makes));
  // Rooms are for later, so it thinks about them when it has not just thought about where to fly.
  if (mind.colony.thought !== view.tick && !shut) invest(s, facts, makes);
  const rooms = off ? apart : shut ? [] : give(mind, () => raise(s));
  const ready = give(mind, () => stations(s, busy), busy ? 0 : 1);
  const late = settings(s);
  const early = isLate(mind) ? give(mind, () => late, 1) : null;
  const making = give(mind, () => machines(s, makes, takesWater(facts)), 1);
  const parts = shut ? [] : give(mind, () => shop(s), 1);
  const desk = left < 120 ? [] : give(mind, () => sales(s, left), 1);
  const rest = early ?? give(mind, () => late, 2);
  mind.purse.late = rest.length < late.length ? mind.purse.late || view.tick : 0;
  const all = [...last, ...rest, ...ready, ...making, ...rooms, ...fight, ...parts, ...desk, ...way];
  if (!mind.colony.rests) return all;
  // Everything above is decided as if there were no such orders. One of them only comes on top.
  const back = give(mind, () => release(s, left), 0);
  return [...back, ...all, ...(back.length ? [] : give(mind, () => offers(s, left, all), 0))];
}
