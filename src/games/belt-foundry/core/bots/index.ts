import type { Command, ModuleType, Skill, View } from '../../shared';
import { perform } from '../orders';
import { roll, streamSeed } from '../random';
import { viewFor } from '../seat';
import type { State } from '../state';
import { bargain } from './deals';
import { builds, errand, finale, ordersFor, recipes, wake } from './foreman';
import { guard, wishes } from './guard';
import { newMind, type Mind } from './mind';
import { think } from './planner';
import { revive } from './revive';
import { watchRocks } from './rocks';
import { outlookOf, survey, watchCrew } from './survey';
import { trace } from './trace';
import { trade } from './trader';

/** Skill changes how often a rival looks, how many ideas it weighs and how well it guesses. Nothing else. */
const SKILLS: Record<Skill, { every: number; tries: number; noise: number }> = {
  easy: { every: 3, tries: 4, noise: 0.12 },
  normal: { every: 1, tries: 12, noise: 0.03 },
  hard: { every: 1, tries: 40, noise: 0 },
};

/** Ticks a rival sticks to its opinion of a plan. */
const STEADY = 600;

/** Lets every rival look at its own view and give orders, each on its own tick. */
export function runBots(state: State) {
  for (const corp of state.corps) {
    if (corp.human || corp.conceded || (state.tick + corp.seat * 3) % 10) continue;
    const { every } = SKILLS[state.skill];
    if (Math.floor(state.tick / 10) % every) continue;
    const mind = (corp.bot ??= newMind()) as Mind;
    const stream = 'bot' + corp.seat;
    const commands = decide(viewFor(state, corp.seat), mind, () => roll(state.streams, stream), state.skill);
    for (const command of commands) perform(state, corp.seat, command);
  }
}

/** All of a rival's judgement. It gets its own view, its own memory and its own dice, and nothing else. */
export function decide(view: View, mind: Mind, dice: () => number, skill: Skill): Command[] {
  const { tries, noise } = SKILLS[skill];
  mind.looks++;
  watchRocks(view, mind);
  const s = survey(view, mind);
  if (!s || !s.means.robots) return [];
  mind.ship = s.id;
  watchCrew(s, mind);
  const repairs = revive(s, mind);
  const last = repairs ? null : finale(s);
  if (last) return last;
  const outlook = outlookOf(s, mind);
  if (!mind.mood || s.tick >= mind.mood.until)
    mind.mood = { seed: Math.floor(dice() * 4294967296), until: s.tick + STEADY };
  const { seed } = mind.mood;
  const guess = (plan: readonly ModuleType[]) =>
    1 + ((streamSeed(seed, plan.join()) / 4294967296) * 2 - 1) * noise;
  const idea = think(outlook, mind, s.tick, tries, guess, wishes(s, mind));
  trace.listen?.({ seat: view.seat, tick: s.tick, about: 'plan', ...idea });
  bargain(s, mind, outlook);
  const orders = ordersFor(s, mind);
  return [
    ...wake(s),
    ...recipes(s, mind, orders, repairs?.missing),
    // A ship that gets nowhere has no use for anything new.
    ...(repairs?.commands ?? builds(s, mind, orders)),
    ...(guard(s, mind) ?? errand(s, mind, orders)),
    ...trade(s, mind, orders, outlook),
  ];
}
