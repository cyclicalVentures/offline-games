import { CELL, TICK_RATE, TURN, boxOf, cosine, crossesArc, distance, sine, wrapHeading, type Cell } from '../shared';
import { carried, firstOnLine } from './cover';
import { hurt } from './damage';
import { defOf, draw, partCentre, planOf } from './hull';
import { notify } from './notices';
import { rockShape } from './physics';
import { below, roll } from './random';
import { BOLT } from './rules';
import { manned } from './staff';
import type { Bolt, Part, State } from './state';

/** A bolt that struck something stays this long, so that everyone gets to see it. */
const TRACE = 10;
/** What breaks off floats this far from the hull, back where the bolt came from. */
const FLOAT = 3 * CELL;

/** Whether two rooms share a wall. */
function touches(one: Part, other: Part) {
  const a = boxOf(one),
    b = boxOf(other);
  const wide = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
    high = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return (wide > 0 && high === 0) || (high > 0 && wide === 0);
}
/**
 * The quasar shoots in random directions, whoever is near. Its bolts come from a stream of their own and
 * nothing that happens in the match changes when and where they go. Like a shot, a bolt ends at the first
 * solid thing on its line, and a shield stops it where it crosses the edge that shield covers.
 */
export function runQuasar(state: State) {
  const { quasar } = state.world;
  if (!quasar) return;
  const bolts = (state.bolts ??= []);
  const near = (x: number, y: number, radius: number) => distance(x, y, quasar.x, quasar.y) < quasar.reach + radius;
  const hulls = state.hulls.filter((h) => h.parts.length && near(h.x, h.y, planOf(h).radius));
  const rocks = state.rocks.filter((r) => near(r.x, r.y, rockShape(r).radius));
  const place = (bolt: Bolt, tick: number): Cell => {
    const far = Math.min(quasar.reach, quasar.radius + ((tick - bolt.fired) * BOLT.speed) / TICK_RATE);
    const angle = wrapHeading(bolt.heading + Math.round((bolt.bend * far) / CELL));
    return { x: quasar.x + cosine(angle) * far, y: quasar.y + sine(angle) * far };
  };
  for (const bolt of bolts) {
    if (bolt.end) continue;
    const from = place(bolt, state.tick - 1),
      to = place(bolt, state.tick);
    for (const hull of hulls) {
      const { shields, radius } = planOf(hull);
      if (bolt.end || !shields.length || !hull.parts.length) continue;
      const start = carried(hull, from);
      const edges = shields.flatMap((part) => {
        const { radius: far, arc } = defOf(part).shield!;
        const edge = crossesArc(start, to, partCentre(hull, part), far, hull.heading + (part.rot * TURN) / 4, arc);
        return edge ? [{ part, ...edge }] : [];
      });
      if (!edges.length) continue;
      // Only what would come down on this ship concerns its shields.
      const on = (2 * radius + 30 * CELL) / Math.max(1, distance(from.x, from.y, to.x, to.y));
      const ahead = firstOnLine([...hulls, ...rocks], from, { x: from.x + (to.x - from.x) * on, y: from.y + (to.y - from.y) * on });
      if (ahead?.hull !== hull) continue;
      edges.sort((a, b) => a.share - b.share || a.part.id - b.part.id);
      for (const { part, at } of edges) {
        const { energyPerDamage } = defOf(part).shield!;
        const n = manned(state, part) ? Math.min(bolt.damage, Math.floor(part.energy / energyPerDamage)) : 0;
        if (!n) continue;
        draw(state, hull, part, n * energyPerDamage);
        bolt.damage -= n;
        if (bolt.damage) continue;
        bolt.end = { x: Math.round(at.x), y: Math.round(at.y), tick: state.tick, hull: hull.id, part: part.id, shield: part.id };
        break;
      }
    }
    if (bolt.end) continue;
    const met = firstOnLine([...hulls, ...rocks], from, to, { moving: true });
    if (!met) continue;
    const { at, hull, part, rock } = met;
    bolt.end = { x: Math.round(at.x), y: Math.round(at.y), tick: state.tick, ...(rock ? { rock: rock.id } : { hull: hull.id, part: part.id }) };
    if (!hull) continue;
    notify(state, hull.owner, { code: 'quasarHit', urgent: true, ship: hull.id }, 300);
    const back = FLOAT / Math.max(FLOAT, distance(at.x, at.y, quasar.x, quasar.y));
    const out = { x: at.x + (quasar.x - at.x) * back, y: at.y + (quasar.y - at.y) * back };
    // It leaps over to the rooms beside the one it strikes. Whoever stops it with a shield is spared all of that.
    const beside = BOLT.leap ? hull.parts.filter((p) => p !== part && touches(p, part)) : [];
    hurt(state, hull, part, bolt.damage, out);
    for (const p of beside) if (hull.parts.includes(p)) hurt(state, hull, p, BOLT.leap, out);
  }
  const over = ((quasar.reach - quasar.radius) / BOLT.speed) * TICK_RATE;
  state.bolts = bolts.filter((b) => (b.end ? state.tick - b.end.tick < TRACE : state.tick - b.fired < over));
  if (roll(state.streams, 'quasar') < BOLT.chance)
    state.bolts.push({ id: state.nextShot++, heading: below(state.streams, 'quasar', TURN), bend: BOLT.bend && below(state.streams, 'quasar', 2 * BOLT.bend + 1) - BOLT.bend, fired: state.tick, damage: BOLT.damage });
}
