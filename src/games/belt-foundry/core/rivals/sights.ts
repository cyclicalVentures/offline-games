import { MODULES, type ModuleDef, type RivalShipView, type View } from '../../shared';
import { FRONTS, oreOf, shipWith } from './design';
import { foresee, type Look } from './foresee';
import type { Mind } from './survey';

/** What a rival remembers of an armed ship of somebody else. Its view forgets how that looked as soon as it is out of sight. */
export interface Sight {
  owner: number;
  /** When it saw it last. */
  tick: number;
  /** Credits that went into its guns, shields and armor. More of that means thinking again. */
  arms: number;
  /** The weakest front of its own that beats this ship for certain, one more than there are if none does, or null while it still thinks. */
  need: number | null;
  /** The next front to think about. */
  next: number;
}
/** It remembers this many ships, and for this long. */
const KEEPS = 8;
export const FRESH = 6000;
/** What the forecast has to say for a front to be good enough. */
const SURE = 0.3;
/** Forecasts a look. */
const TRIES = 2;

const defOf = (type: keyof typeof MODULES): ModuleDef => MODULES[type];
const fresh: Look[] = [];
/** Its own main ship with one of its fronts, all whole. The place does not matter: both turn towards each other. */
function planned(front: number): Look {
  const at = Object.fromEntries(shipWith(front).map((m, i) => [i + 1, { ...m, health: 100, running: false }]));
  return (fresh[front] ??= { x: 0, y: 0, heading: 0, pivot: { x: 0, y: 0 }, modules: at });
}
/** The other ship without the damage it has now. Its bots will have mended that by the next time. */
const whole = (ship: RivalShipView): Look => ({ ...ship, modules: Object.fromEntries(Object.entries(ship.modules).map(([id, m]) => [id, { ...m, health: 100 }])) });
function armsOf(ship: RivalShipView): { guns: number; all: number } {
  let guns = 0,
    all = 0;
  for (const { type } of Object.values(ship.modules)) {
    const { weapon, shield, integrity } = defOf(type);
    if (weapon?.damage) guns += Math.round(weapon.damage / weapon.reload);
    if (weapon || shield || type === 'plating' || type === 'wedge') all += integrity;
  }
  return { guns, all };
}

/** The most it has seen of each ship, in ore. That is how it knows that something of it is missing. */
function measure({ ships }: View, { sizes }: Mind) {
  for (const [id, ship] of Object.entries(ships))
    if (!ship.own && !ship.derelict) sizes[Number(id)] = Math.max(sizes[Number(id)] ?? 0, Math.round(oreOf(Object.values(ship.modules))));
  const ids = Object.keys(sizes).map(Number);
  // Ships get their numbers in turn, so the lowest one is the oldest.
  if (ids.length > KEEPS) delete sizes[Math.min(...ids)];
}

/** Takes in the armed ships in sight, and thinks about one of them a little: what would it take to beat that? */
export function look(view: View, mind: Mind) {
  const { tick, ships } = view;
  measure(view, mind);
  const list = Object.entries(ships).flatMap(([id, ship]) => {
    if (ship.own || ship.derelict) return [];
    const { guns, all } = armsOf(ship);
    return guns ? [{ id: Number(id), ship, arms: guns * 100 + all }] : [];
  });
  for (const { id, ship, arms } of list) {
    const old = mind.sights[id];
    if (old && arms <= old.arms) old.tick = tick;
    // The first light beam that everybody starts with is nothing to plan for.
    else mind.sights[id] = { owner: ship.owner, tick, arms, need: null, next: 0 };
  }
  const open = list.find(({ id }) => mind.sights[id].need === null);
  if (open) {
    const sight = mind.sights[open.id];
    const foe = whole(open.ship);
    for (let i = 0; i < TRIES && sight.need === null; i++) {
      if (sight.next >= FRONTS.length || foresee([planned(sight.next)], [foe]).score >= SURE) sight.need = sight.next;
      else sight.next++;
    }
  }
  const ids = Object.keys(mind.sights).map(Number);
  if (ids.length <= KEEPS) return;
  const [oldest] = ids.sort((a, b) => mind.sights[a].tick - mind.sights[b].tick || a - b);
  delete mind.sights[oldest];
}
/** The front it would need against some of those it saw lately, or -1. */
export const needed = (view: View, mind: Mind, counts: (owner: number) => boolean) =>
  Object.values(mind.sights).reduce((n, s) => (view.tick - s.tick < FRESH && counts(s.owner) ? Math.max(n, s.need ?? s.next) : n), -1);
