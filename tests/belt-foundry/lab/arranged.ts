import { boundsOf, inspect, type DesignPart, type OwnShipView, type Placed, type View } from '../../../src/games/belt-foundry/shared';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { decide, type Mind } from '../../../src/games/belt-foundry/core/rivals';
import { GROWTH, SECOND_GUN, type Step } from '../../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../../src/games/belt-foundry/core/rivals/guard';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { MAIN_HEAVY_NEW, MAIN_NEW, WARDEN_NEW } from './ships';

/**
 * Today's rival with every decision as it is, but its ship arranged anew once it has all its parts: one ordinary
 * `refit` order that moves modules about. That shows in whole matches what the arrangement is worth on its own.
 * `light` keeps the two light cannons, `heavy` builds heavy ones in their place and pays for them. `none` arranges
 * nothing, and has to give exactly the match that the game's own rivals play.
 */
export type Kind = 'light' | 'heavy' | 'none';

const BILLS = { bom: { warpCore: {}, manifold: {}, warpGnc: {} } };
const legal = (modules: readonly Placed[]) => inspect(modules, BILLS).operational;
const key = (m: { type: string; x: number; y: number }) => `${m.type} ${m.x} ${m.y}`;
const original = [...GROWTH];
const second = [...SECOND_GUN.modules];
const warden = [...GUARD.modules];
const PROJECT_STEPS = ['warpGnc', 'manifold', 'warpCore'];

export interface Kit {
  /** Steps before the ship is arranged anew. */
  before: Step[];
  gunBefore: Placed[];
  /** Steps afterwards, the same parts in their new places, and the project behind everything. */
  after: Step[];
  gunAfter: Placed[];
}
function kit(whole: Placed[], heavy: boolean): Kit {
  const swap = (m: Placed): Placed =>
    !heavy ? m : m.type === 'cannon' ? { type: 'heavyCannon', x: m.x, y: m.y === -5 ? -6 : m.y, rot: 0 } : m.type === 'shield' ? { ...m, x: -5, y: -4 } : m;
  const before = original.map((s) => ({ ...s, modules: s.modules.map(swap) }));
  const gunBefore = second.map(swap);
  // The lower gun is the second one. The ship has to be legal without it.
  const guns = whole.filter((m) => /annon/.test(m.type)).sort((a, b) => a.y - b.y);
  const gunAfter = [guns[1]];
  let ship = whole.filter((m) => m !== guns[1]);
  if (!legal(ship)) throw Error('Not a ship without its second gun');
  const after: Step[] = [{ name: 'as arranged', modules: ship }];
  let all = whole;
  for (const name of PROJECT_STEPS) {
    // Without the two pieces of corridor that the core needs in its old place.
    const { type } = original.find((s) => s.name === name)!.modules.find((m) => m.type === name)!;
    const { x, y, w, h } = boundsOf(all);
    let best: Placed | null = null,
      least = Infinity;
    for (let px = x - 5; px < x + w; px++)
      for (let py = y - 5; py < y + h + 1; py++) {
        const m: Placed = { type, x: px, y: py, rot: 0 };
        // As far from the front as it goes, and close to the middle.
        const score = px * 2 + Math.abs(py - y - h / 2);
        if (score >= least || !legal([...all, m]) || !legal([...ship, m])) continue;
        best = m;
        least = score;
      }
    if (!best) throw Error('No place for ' + name);
    after.push({ name, modules: [best] });
    all = [...all, best];
    ship = [...ship, best];
  }
  return { before, gunBefore, after, gunAfter };
}
let light: Kit | null = null,
  big: Kit | null = null;
export const kitOf = (heavy: boolean) => (heavy ? (big ??= kit(MAIN_HEAVY_NEW, true)) : (light ??= kit(MAIN_NEW, false)));

function fill<T>(list: readonly T[], next: readonly T[]) {
  (list as T[]).splice(0, list.length, ...next);
}
const upTo = original.findIndex((s) => s.name === 'warpGnc');

/** The refit that gives every module its new place, or null when the ship is not there yet. */
function arrange(ship: OwnShipView, k: Kit): DesignPart[] | null {
  if (!ship.still || Object.keys(ship.ghosts).length) return null;
  const mine = Object.entries(ship.modules).map(([id, m]) => ({ id: Number(id), ...m }));
  if (mine.some((m) => m.health < 95)) return null;
  const has = new Set(mine.map(key));
  if (!k.before.slice(0, upTo).every((s) => s.modules.every((m) => has.has(key(m))))) return null;
  const places = [...k.after[0].modules, ...k.gunAfter];
  const left = [...mine];
  const design: DesignPart[] = [];
  for (const p of places) {
    const i = left.findIndex((m) => m.type === p.type);
    if (i < 0) {
      if (k.gunAfter.includes(p)) continue;
      return null;
    }
    const [{ id }] = left.splice(i, 1);
    design.push({ ...p, id });
  }
  return left.length ? null : design;
}

export interface Tried {
  arranged: number | null;
  refused: string[];
}
/** One look of such a rival, in place of the game's own. Call it before a step: the game looks at the end of the step before. */
export function lead(state: State, seat: number, kind: Kind, tried: Tried) {
  const corp = state.corps[seat];
  corp.human = true;
  if (corp.conceded || !state.tick || (state.tick + seat * 7) % 20) return;
  const k = kitOf(kind === 'heavy');
  const mind = corp.mind as Mind;
  const view: View = viewFor(state, seat);
  const ship = view.ships[mind.ship] as OwnShipView | undefined;
  const cabin = k.after[0].modules.find((m) => m.type === 'command')!;
  const done = !!ship?.own && Object.values(ship.modules).some((m) => key(m) === key(cabin));
  if (ship?.own && !done && kind !== 'none') {
    const modules = arrange(ship, k);
    if (modules) {
      const answer = perform(state, seat, { type: 'refit', ship: mind.ship, modules });
      if (answer.ok) {
        tried.arranged ??= state.tick;
        return;
      }
      tried.refused.push(answer.code);
    }
  }
  fill(GROWTH, done ? k.after : k.before);
  fill(SECOND_GUN.modules, done ? k.gunAfter : k.gunBefore);
  if (kind !== 'none') fill(GUARD.modules, WARDEN_NEW);
  try {
    for (const command of decide(view, mind)) {
      const answer = perform(state, seat, command);
      if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') mind.blocked++;
      if (command.type === 'refit' && answer.ok) mind.blocked = 0;
      if (command.type !== 'buildShip') continue;
      if (answer.ok) Object.assign(mind, { guards: mind.guards + 1, laid: state.tick, tries: 0 });
      else mind.tries++;
    }
  } finally {
    fill(GROWTH, original);
    fill(SECOND_GUN.modules, second);
    fill(GUARD.modules, warden);
  }
}
