import { CELL, MODULES, boltAt, boxOf, clamp, reachOf, toHull, toRadians, toWorld, type Cell, type OwnShipView, type Placed, type Pose, type View } from '../shared';
import { hold } from './effects';
import { distance, type Camera } from './gestures';
import { disc, type Pen } from './atlas';
import { STRIKE, WORDS, drawBolt, drawCore, drawStrike, rose } from './quasar';

/** Where a bolt came down: the ship, its place on it, and the shield that took it. */
interface Struck {
  ship: number;
  at: Cell;
  shield?: number;
}
/** How far from a room or from the edge of a shield a strike may lie to belong to it. The ship is drawn between two ticks. */
const NEAR = 2 * CELL;

/** The ship that a strike belongs to. The host says where it was and on what, not on whose. */
function struck(v: View, end: Cell, shield: boolean, pose: (id: number) => Pose): Struck | undefined {
  let best: Struck | undefined,
    near = NEAR;
  for (const [key, ship] of Object.entries(v.ships)) {
    const at = toHull(pose(+key), ship.pivot, end);
    for (const [mid, m] of Object.entries<Placed>(ship.modules)) {
      let off: number;
      if (shield) {
        if (!MODULES[m.type].shield) continue;
        const { from, radius } = reachOf(m)!;
        off = Math.abs(distance(at, { x: from.x * CELL, y: from.y * CELL }) - radius * CELL);
      } else {
        const { x, y, w, h } = boxOf(m);
        off = distance(at, { x: clamp(at.x, x * CELL, (x + w) * CELL), y: clamp(at.y, y * CELL, (y + h) * CELL) });
      }
      if (off >= near) continue;
      near = off;
      best = { ship: +key, at, ...(shield && { shield: +mid }) };
    }
  }
  return best;
}

/**
 * The bolts of the quasar that this company can see, and what they strike. Like shots they follow from the tick alone, so
 * they fly between two ticks, stand still in a pause and end where the host says. A flash stays on the ship it is on.
 */
export class Bolts {
  private struck = new Map<number, Struck | undefined>();
  draw(c: Pen, cam: Camera, v: View, tick: number, pose: (id: number) => Pose) {
    const { quasar } = v.map;
    if (!quasar) return;
    const bolts = v.bolts ?? {};
    for (const id of this.struck.keys()) if (!bolts[id]) this.struck.delete(id);
    const px = cam.scale * CELL,
      reach = quasar.reach - quasar.radius;
    // On a map of the whole belt fifty bolts share a ring no larger than a thumb. There each is a short stroke.
    const tiny = quasar.reach * cam.scale < WORDS,
      strokes = new Path2D();
    const shown = ({ x, y }: Cell, r: number) => x > -r && y > -r && x < cam.width + r && y < cam.height + r;
    for (const [key, bolt] of Object.entries(bolts)) {
      const id = +key,
        age = tick - bolt.fired;
      // The host is a little ahead of what is drawn.
      if (age < 0) continue;
      const angle = toRadians(bolt.heading),
        now = boltAt(quasar, bolt, tick),
        far = distance(quasar, now);
      const { end } = bolt;
      if (!end || far < distance(quasar, end)) {
        const at = cam.project(now);
        if (tiny) {
          strokes.moveTo(at.x, at.y);
          strokes.lineTo(at.x - 4 * Math.cos(angle), at.y - 4 * Math.sin(angle));
        } else if (shown(at, 90)) drawBolt(c, at, angle, px, { id, age, left: 1 - (far - quasar.radius) / reach });
        continue;
      }
      // It got there during the step before.
      const since = Math.max(0, tick - end.tick + 1);
      if (since >= STRIKE) continue;
      if (end.on !== 'rock' && !this.struck.has(id)) this.struck.set(id, struck(v, end, end.on === 'shield', pose));
      const met = this.struck.get(id),
        ship = met && v.ships[met.ship];
      const place = ship ? toWorld(pose(met.ship), ship.pivot, met.at) : end;
      const at = cam.project(place);
      if (!shown(at, 90)) continue;
      if (tiny) {
        disc(c, at.x, at.y, 2.6 * (1 - since / STRIKE), '#fff');
        continue;
      }
      if (met?.shield !== undefined && ship)
        hold(c, cam, v, { ship: met.ship, shield: met.shield, result: 'shielded', from: quasar, to: place }, pose, 1 - since / STRIKE);
      drawStrike(c, at, px, { id, age: since, back: angle + Math.PI, on: end.on === 'ship' ? 'hull' : end.on });
    }
    if (tiny) {
      c.strokeStyle = rose;
      c.lineWidth = 1.3;
      c.stroke(strokes);
    }
    const middle = cam.project(quasar),
      size = quasar.radius * cam.scale;
    // Over the bolts, so that they come out of it.
    if (shown(middle, Math.max(size, 20))) drawCore(c, middle, size, tick);
  }
}

/** A shield that would take a bolt there: nothing is wrong with it, or somebody is on the way to work it. */
const works = ({ status }: OwnShipView['modules'][number]) => status.blockers.every((b) => b.code === 'noOperator' && b.bot === 'coming');
/** One line for a place where the bolts of the quasar would reach this ship, or nothing. */
export function boltWarning(v: View, s: OwnShipView, ...places: readonly Cell[]): string {
  const { quasar } = v.map;
  if (!quasar || !places.some((p) => distance(quasar, p) < quasar.reach + s.radius)) return '';
  const safe = Object.values(s.modules).some((m) => MODULES[m.type].shield && works(m));
  return 'Quasar bolts reach here' + (safe ? '' : ' · No working shield');
}
