import {
  CELL,
  MODULES,
  TURN,
  cosine,
  distance,
  headingTo,
  isProject,
  isProtected,
  parseCommand,
  sine,
  type Command,
  type ModuleDef,
  type ModuleType,
  type OwnShipView,
  type Placed,
  type RivalShipView,
  type View,
} from '../../../src/games/belt-foundry/shared';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { decide, newMind, type Mind } from '../../../src/games/belt-foundry/core/rivals/first';
import { GROWTH, type Step } from '../../../src/games/belt-foundry/core/rivals/first/growth';
import { homeward, isSafe, type Survey } from '../../../src/games/belt-foundry/core/rivals/first/survey';
import { healthOf } from '../../../src/games/belt-foundry/core/rivals/first/war';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { better } from './captains';
import type { Captain } from './duel';
import { foresee } from '../../../src/games/belt-foundry/core/rivals/foresee';

/**
 * Opponents that plan for combat, the way a person might. They mine, build and trade with the code of the rivals of 0.13.0, but
 * follow another building plan, and one of these scripts leads their ship to other people's. They see the view of
 * their seat and give ordinary orders, one look every 2 seconds.
 */

const defOf = (type: ModuleType): ModuleDef => MODULES[type];
const at = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const across = (y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));
const down = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', x, from + i));
const original = [...GROWTH];
const old = (name: string) => original.find((s) => s.name === name)!;
const step = (name: string, ...modules: Placed[]): Step => ({ name, modules });
const project = original.slice(original.findIndex((s) => s.name === 'warpGnc'));
const EYE = step('an early radar', at('radar', -6, 0));
/** The top corridor, before the second reactor needs it, and the bottom one as far as the guns there. */
const TOP = [...down(-5, -5, -3), ...across(-5, -4, 1)];
const BOTTOM = across(5, -4, 1);

export interface Plan {
  name: string;
  about: string;
  steps: Step[];
  /** From the end of this step on it goes hunting. */
  armed: string;
  /** Ticks of work between two raids, and how long one may take. */
  rest: number;
  hunt: number;
}
export const PLANS: Record<'raider' | 'beams' | 'rush', Plan> = {
  raider: {
    name: 'raider',
    about: 'Two heavy cannons with a shield each before the third fabricator',
    steps: [
      ...['first fabricator', 'second fabricator', 'more storage', 'fabricator II', 'more thrust', 'second reactor', 'more bunks'].map(old),
      EYE,
      step('first heavy gun', at('heavyCannon', 2, -6)),
      step('a shield', at('shield', 1, -4)),
      step('second heavy gun', ...BOTTOM, at('heavyCannon', 0, 3)),
      step('second shield', at('shield', 2, 5)),
      ...['third storage', 'fabricator III'].map(old),
      ...project,
    ],
    armed: 'second shield',
    rest: 2400,
    hunt: 2400,
  },
  beams: {
    name: 'beams',
    about: 'Two heavy beams, a heavy shield and a light one, a third reactor',
    steps: [
      ...['first fabricator', 'second fabricator', 'more storage', 'fabricator II', 'more thrust', 'second reactor', 'more bunks'].map(old),
      EYE,
      step('first heavy beam', at('heavyBeam', 2, -6)),
      step('a heavy shield', at('heavyShield', 1, -4)),
      step('second heavy beam', ...BOTTOM, at('heavyBeam', 0, 3)),
      step('a third reactor', at('reactor', -7, 4)),
      step('second shield', at('shield', 2, 5)),
      ...['third storage', 'fabricator III'].map(old),
      ...project,
    ],
    armed: 'a third reactor',
    rest: 2400,
    hunt: 2400,
  },
  rush: {
    name: 'rush',
    about: 'Two light cannons as early as possible, before anybody else has any, and a shield soon after',
    steps: [
      old('first fabricator'),
      step('fabricator II', ...down(-5, 4, 5), at('corridor', -4, 5), at('fab2', -4, 6)),
      EYE,
      step('first gun', ...BOTTOM, at('corridor', 0, 4), at('cannon', 0, 3)),
      ...['more storage', 'more thrust'].map(old),
      step('second gun', ...TOP, at('cannon', 2, -5)),
      step('a shield', at('shield', 1, -4)),
      ...['second fabricator', 'second reactor', 'more bunks', 'third storage', 'fabricator III'].map(old),
      ...project,
    ],
    armed: 'second gun',
    rest: 1500,
    hunt: 3000,
  },
};
/** A rival that never fights and has no guns, to see what fighting costs and brings. */
export const PEACEFUL: Step[] = original.filter((s) => s.name !== 'a gun');

type Mode = 'work' | 'hunt' | 'fight' | 'home';
export interface Player {
  plan: Plan;
  mind: Mind;
  mode: Mode;
  since: number;
  target: number;
  captain: Captain | null;
  /** Where it has looked for somebody on this raid. */
  looked: number;
  raids: number;
  whole: number;
  silent: number;
}
export const newPlayer = (plan: Plan): Player => ({ plan, mind: { ...newMind(), guards: 99 }, mode: 'work', since: 0, target: 0, captain: null, looked: 0, raids: 0, whole: 0, silent: 0 });

const swapped = <T>(steps: readonly Step[], work: () => T): T => {
  const list = GROWTH as Step[];
  const was = list.splice(0, list.length, ...steps);
  try {
    return work();
  } finally {
    list.splice(0, list.length, ...was);
  }
};
const FLIES: ReadonlySet<Command['type']> = new Set(['move', 'mine', 'visitDepot', 'stop', 'attack', 'setCollect', 'jettison', 'setStance', 'setActive', 'setPriority', 'transfer', 'placeOrder']);
/** What is worth shooting at on a ship that cannot shoot back any more, best first. */
const PRIZES: ModuleType[] = ['warpCore', 'manifold', 'warpGnc', 'fab3', 'fab2', 'quarters', 'reactor', 'drill'];

export function think(view: View, p: Player): Command[] {
  const { mind, plan } = p;
  // Its own script does the fighting, so the rival in it never hears of any.
  mind.feuds = {};
  mind.heard = view.tick;
  mind.peace = 1e12;
  // Somebody who builds guns keeps steel for them.
  if (Object.values(view.ships).some((v) => v.own && Object.values(v.modules).some((m) => defOf(m.type).weapon?.steel))) mind.met = view.tick;
  const work = swapped(plan.steps, () => decide(view, mind));
  const ship = view.ships[mind.ship] as OwnShipView | undefined;
  if (!ship?.own || view.corps[view.seat].truce !== null) return work;
  const id = mind.ship;
  const { tick } = view;
  const turn = (mode: Mode) => {
    p.mode = mode;
    p.since = tick;
    mind.errand = { kind: 'idle', target: 0, since: tick };
  };
  const done = new Set([...Object.values(ship.modules)].map((m) => `${m.type} ${m.x} ${m.y}`));
  const guns = Object.values(ship.modules).filter((m) => m.health >= 60 && defOf(m.type).weapon?.damage).length;
  const last = plan.steps.findIndex((s) => s.name === plan.armed);
  const ready = plan.steps.slice(0, last + 1).every((s) => s.modules.every((m) => done.has(`${m.type} ${m.x} ${m.y}`)));
  const steel = ship.cargo.stock.steel ?? 0;
  const whole = Object.values(ship.modules).every((m) => m.health >= 90) && !Object.keys(ship.ghosts).length;
  // The race comes first once only the last module is missing.
  const nearly = plan.steps.filter((s) => s.modules.some((m) => isProject(m.type) && !done.has(`${m.type} ${m.x} ${m.y}`))).length <= 1;
  const fair = (s: { x: number; y: number }, owner: number) => !isProtected(view.map, s) && view.corps[owner].truce === null && !view.corps[owner].conceded;
  const seen = Object.entries(view.ships).flatMap(([k, s]) => (!s.own && !s.derelict && fair(s, s.owner) ? [{ id: Number(k), ship: s as RivalShipView, score: foresee([ship], [s]).score }] : []));
  if (p.mode === 'work') {
    // Somebody easy close by is worth stopping work for.
    const easy = steel >= 10 && !isProtected(view.map, ship) && seen.some((s) => s.score > 0.3 && distance(s.ship.x, s.ship.y, ship.x, ship.y) < 120 * CELL);
    if (!guns || !whole || nearly || (!easy && (!ready || steel < 30)) || tick - p.since < (p.raids ? (easy ? 600 : plan.rest) : 0)) return work;
    p.raids++;
    p.looked = 0;
    turn('hunt');
  }
  const still = work.filter((c) => !FLIES.has(c.type));
  const move = (x: number, y: number): Command[] => [...still, { type: 'move', ship: id, x: Math.round(x), y: Math.round(y), heading: null, queue: false }];
  const home = (): Command[] => [...still, homeward({ view } as Survey, id)];
  if (p.mode === 'home') {
    const safe = isSafe({ view } as Survey, ship);
    if (safe && (whole || tick - p.since > 1800)) {
      turn('work');
      return work;
    }
    return ship.route.length || safe ? still : home();
  }
  if (p.mode === 'hunt') {
    if (tick - p.since > plan.hunt || steel < 8) {
      turn('work');
      return [...work, { type: 'stop', ship: id }];
    }
    const good = seen.filter((s) => s.score > -0.1).sort((a, b) => Object.keys(b.ship.modules).length - Object.keys(a.ship.modules).length)[0];
    if (good) {
      p.target = good.id;
      p.whole = healthOf(ship);
      p.silent = 0;
      p.captain = better({ ready: true, aim: 'soonest', off: 'today' })();
      turn('fight');
    } else {
      const known = Object.values(view.contacts)
        .filter((c) => tick - c.seen < 1200 && fair(c, c.owner) && distance(c.x, c.y, ship.x, ship.y) > 60 * CELL)
        .sort((a, b) => distance(a.x, a.y, ship.x, ship.y) - distance(b.x, b.y, ship.x, ship.y))[0];
      if (ship.route.length) return still;
      if (known) return move(known.x, known.y);
      // Nobody known: just outside of where the others started, the nearest first, on the side to the middle of the belt.
      const zones = Object.entries(view.map.zones)
        .filter(([seat]) => Number(seat) !== view.seat)
        .map(([, z]) => z)
        .sort((a, b) => distance(a.x, a.y, ship.x, ship.y) - distance(b.x, b.y, ship.x, ship.y));
      const zone = zones[p.looked % zones.length];
      // First on the side to the middle of the belt, then further and further round.
      const lap = Math.floor(p.looked++ / zones.length);
      const angle = headingTo(-zone.x, -zone.y) + (((lap % 2 ? 1 : -1) * Math.ceil(lap / 2) * TURN) / 7);
      const out = zone.radius + 30 * CELL;
      const x = zone.x + cosine(angle) * out,
        y = zone.y + sine(angle) * out;
      const far = Math.max(1, distance(0, 0, x, y) / (view.map.radius * 0.95));
      return move(x / far, y / far);
    }
  }
  // In a fight.
  const foe = view.ships[p.target] as RivalShipView | undefined;
  const over = () => {
    turn(healthOf(ship) < p.whole * 0.7 ? 'home' : 'work');
    return p.mode === 'home' ? home() : [...still, { type: 'stop', ship: id } as Command];
  };
  if (!foe || foe.own || foe.derelict || !fair(foe, foe.owner) || tick - p.since > 3000) {
    const lost = view.contacts[p.target];
    if (!foe && lost && fair(lost, lost.owner) && tick - lost.seen < 200 && tick - p.since < 3000) return ship.route.length ? still : move(lost.x, lost.y);
    return over();
  }
  if (!guns) return over();
  const shoots = Object.values(foe.modules).some((m) => m.health >= 30 && defOf(m.type).weapon?.damage);
  if (shoots) {
    const orders = p.captain!(view, id, p.target);
    if (orders.some((c) => c.type === 'move')) {
      turn('home');
      return [...still, ...orders];
    }
    return [...still, ...orders];
  }
  // It cannot shoot back. Now what hurts the most, for as long as there is any of that and steel for it.
  p.silent ||= tick;
  const works = Object.entries(foe.modules).filter(([, m]) => m.health >= 30);
  const prize = PRIZES.flatMap((t) => works.filter(([, m]) => m.type === t))[0];
  if (!prize || tick - p.silent > 1500) return over();
  const [now] = ship.route;
  if (now?.kind === 'attack' && now.target === p.target && foe.modules[now.module!]?.health >= 30 && now.module === Number(prize[0])) return still;
  return [...still, { type: 'attack', ship: id, target: p.target, module: Number(prize[0]) }];
}

/** Lets a script play a seat. Call before every step. Its orders go through the same check and the same door as a person's. */
export function seatPlayer(state: State, seat: number, p: Player) {
  const corp = state.corps[seat];
  corp.human = true;
  corp.mind = p.mind;
  if (corp.conceded || !state.tick || (state.tick + seat * 7) % 20) return;
  for (const command of think(viewFor(state, seat), p)) {
    if (!parseCommand(JSON.parse(JSON.stringify(command)))) throw Error('A person could not send ' + JSON.stringify(command));
    const answer = perform(state, seat, command);
    if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') p.mind.blocked++;
    if (command.type === 'refit' && answer.ok) p.mind.blocked = 0;
  }
}
