import { GOOD_INFO, RECIPES, isShut, type Command, type RivalDifficulty, type View } from '../../../shared';
import { perform } from '../../orders';
import { viewFor } from '../../seat';
import type { State } from '../../state';
import { settings, strip } from '../factory';
import { paysSoon, wantsAt } from './forecast';
import { machines } from './machines';
import { decisionDue, give, isLate, refill } from '../purse';
import { unlock } from '../shut';
import { healthOf, stations, war } from '../war';
import { costsBy, note } from './depth';
import { sales } from './desk';
import { newColonyMind, isColonyMind, type ColonyMind } from './mind';
import { withoutOwn } from './offers';
import { KNOWS, pilot } from './pilot';
import type { Facts } from './facts';
import { program, type Program } from './program';
import { read } from './read';
import { colonySurvey } from './survey';
import { design } from './inventor';
import { invest, raise, shop, unlock38 } from './yard';

export { newColonyMind, isColonyMind, type ColonyMind };

/** Once a tick, after people, the town and the market. Every rival sees the view of its own seat and nothing else. */
export function runColonyRivals(state: State, replay35 = false, replay38 = replay35) {
  for (const corp of state.corps) {
    // Keep yard comparisons and life support on the same schedule. A slower
    // yard can accidentally win by skipping investments and banking the cash.
    if (corp.human || corp.conceded || !decisionDue(state.tick, corp.seat)) continue;
    const mind = (corp.mind ??= newColonyMind()) as ColonyMind;
    const view = viewFor(state, corp.seat);
    for (const command of decideColony(view, mind, view.colony!.clock.ends, corp.difficulty, replay35, replay38)) {
      const answer = perform(state, corp.seat, command);
      if (command.type !== 'refit') continue;
      if (answer.ok) mind.blocked = 0;
      else if (answer.code === 'obstructed') mind.blocked++;
    }
  }
}

/** On a trip that it put together itself, its machines first make what it is to bring. */
const onCourse = (all: Program, { colony: { course } }: ColonyMind, tick: number): Program =>
  course?.makes?.length && tick - course.tick < KNOWS ? { ...all, makes: [...course.makes, ...all.makes.filter(({ good }) => !course.makes!.some((m) => m.good === good))] } : all;
/** Barrels that the colony takes for more than the ice for them costs, by the time that a ship is there. */
/** Ice for a load of water. */
const LOAD = 20;
const takesWater = ({ colony, asks, left, depth }: Facts): number =>
  colony?.needs ? wantsAt(paysSoon(colony, 'water', left) ?? [], (depth ? costsBy({ asks, depth }, 'ice', LOAD, 0) : (asks.ice[0]?.[0] ?? GOOD_INFO.ice.reference)) / RECIPES.water.output) : 0;
/**
 * A rival in the race for the most cash. It gets the view of its own seat and answers with the commands of a player, as
 * many of them as a player can give, like every other rival. `ends` is the tick when the match is over.
 */
export function decideColony(seen: View, mind: ColonyMind, ends: number, difficulty: RivalDifficulty = 'standard', replay35 = false, replay38 = replay35): Command[] {
  // Its own orders are no offers of others.
  const view = mind.colony.rests ? withoutOwn(seen) : seen;
  refill(mind, view.tick);
  if (mind.colony.depth) mind.colony.tape = note(mind.colony.tape, view);
  const s = colonySurvey(view, mind, replay35, replay38);
  if (!s) return [];
  s.difficulty = difficulty;
  const left = Math.max(0, (ends - view.tick) / 10);
  if (!Object.keys(s.ship.ghosts).length) mind.colony.fits = view.tick;
  const facts = read(view, mind, s.ship, s, left);
  const makes = onCourse(program(facts), mind, view.tick);
  if (facts.depth) facts.depth.machine = makes.spare ?? 0;

  let off: Command[] | null = null;
  const apart = give(mind, () => (off = strip(s) ?? (replay35 ? null : replay38 ? unlock38(s) : unlock(s))) ?? []);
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
  const last = left < 120 ? give(mind, () => sales(s, left, facts), 0) : [];
  const way = busy || off ? [] : give(mind, () => pilot(s, facts, makes));
  // Rooms are for later, so it thinks about them when it has not just thought about where to fly.
  if (mind.colony.thought !== view.tick && !shut) (mind.colony.brain === 'search' ? design : invest)(s, facts, makes);
  const rooms = off ? apart : shut ? [] : give(mind, () => raise(s));
  const ready = give(mind, () => stations(s, busy), busy ? 0 : 1);
  const late = settings(s);
  const early = isLate(mind) ? give(mind, () => late, 1) : null;
  const making = give(mind, () => machines(s, makes, takesWater(facts)), 1);
  const parts = shut ? [] : give(mind, () => shop(s, facts), 1);
  const desk = left < 120 ? [] : give(mind, () => sales(s, left, facts), 1);
  const rest = early ?? give(mind, () => late, 2);
  mind.purse.late = rest.length < late.length ? mind.purse.late || view.tick : 0;
  return [...last, ...rest, ...ready, ...making, ...rooms, ...fight, ...parts, ...desk, ...way];
}
