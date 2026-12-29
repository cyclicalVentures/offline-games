import { CELL, boundsOf, boxOf, centreOf, pivotOf, toHull, toRadians, toWorld, type Placed, type Pose, type ShipView } from '../shared';
import { clamp, distance, type Camera, type Point } from './gestures';
import { contains } from './plan';

/**
 * When the map keeps the selected ship in the middle by itself. Only what the player sees counts: how much of the free
 * part of the screen the ship takes, and how much of the ship is on it. Nothing here is sent to anybody.
 */
/** Against the size at which "Center" shows a whole ship: from here on it fills the screen, and below the other it no longer does. */
const FILLS = 0.9,
  SMALL = 0.7;
/** The share of the ship that has to be in sight to begin, and to go on. Close up it is enough that so much of the window shows ship. */
const MOSTLY = 0.55,
  ENOUGH = 0.45,
  FULL = 0.5;
/** With so much of the ship in sight its middle belongs in the middle. Closer up it is the place the player zoomed to. */
const WHOLE = 0.75;
/** Two fingers that move farther than this many pixels push the map, unless they change its size more: twice as large is worth so many. */
const PUSH = 24,
  DOUBLE = 200;
/** Milliseconds in which two thirds of the way to the middle are done. */
const GLIDE = 90;

/** Closer than this many pixels is there. */
const THERE = 0.5;
/** How much of a way is still ahead after some milliseconds. */
const ahead = (time: number) => Math.exp(-time / GLIDE);

export const partsOf = (s: ShipView): Placed[] => [...Object.values(s.modules), ...(s.own ? Object.values(s.ghosts) : [])];
/** The scale at which a whole ship fills what the controls leave free, turned as it is, with some room around it. */
export function wholeScale(cam: Camera, parts: readonly Placed[], heading: number, clearance = 0) {
  const { w, h } = boundsOf(parts);
  const angle = toRadians(heading);
  const c = Math.abs(Math.cos(angle)),
    d = Math.abs(Math.sin(angle));
  const span = Math.min(cam.wide * 0.73, Math.max(1, cam.wide - clearance * 2));
  return Math.min(span / (w * c + h * d + 1), (cam.high * 0.88) / (w * d + h * c + 0.6)) / CELL;
}

/** The selected ship as the player sees it now. */
export type Subject = ReturnType<typeof subjectOf> | { ship?: undefined; middle: Point; span: number };
/** The middle of the whole hull can be far from its original pivot. */
export function subjectOf(ship: ShipView, pose: Pose) {
  const parts = partsOf(ship);
  return { ship, pose, middle: toWorld(pose, ship.pivot, parts.length ? pivotOf(parts) : ship.pivot) };
}
/** How large the ship is, 1 when the whole of it just fills the screen, and the share of it in sight with `center` in the middle. */
export function frameOf(cam: Camera, subject: Subject, center = cam.center) {
  if (!subject.ship) {
    // Public freight and factory markers have no individually selectable rooms.
    const { x, y } = cam.project(subject.middle, center);
    const size = (cam.scale * subject.span) / Math.min(cam.wide * 0.73, cam.high * 0.88);
    return { size, seen: x >= 0 && x <= cam.wide && y >= 0 && y <= cam.high ? 1 : 0 };
  }
  const { ship, pose } = subject;
  const parts = partsOf(ship);
  let all = 0,
    seen = 0;
  for (const m of parts) {
    const { w, h } = boxOf(m);
    const { x, y } = cam.project(toWorld(pose, ship.pivot, centreOf(m)), center);
    all += w * h;
    if (x >= 0 && x <= cam.wide && y >= 0 && y <= cam.high) seen += w * h;
  }
  return { size: cam.scale / wholeScale(cam, parts, pose.heading), seen: all ? seen / all : 0 };
}
/** How much of the window shows rooms of the ship, from points all over it. */
function full(cam: Camera, { ship, pose }: ReturnType<typeof subjectOf>, center: Point) {
  const parts = partsOf(ship);
  let on = 0;
  for (let i = 0; i < 45; i++) {
    const x = (((i % 9) + 0.5) / 9 - 0.5) * cam.wide,
      y = ((Math.floor(i / 9) + 0.5) / 5 - 0.5) * cam.high;
    const at = toHull(pose, ship.pivot, { x: center.x + x / cam.scale, y: center.y + y / cam.scale });
    if (parts.some((m) => contains(m, { x: at.x / CELL, y: at.y / CELL }))) on++;
  }
  return on / 45;
}

export interface Followed {
  follow: boolean;
}
export class Tracking {
  /** The place on the hull that belongs in the middle, when the ship is too close to show all of it. */
  private anchor?: Point;
  /** What belonged in the middle in the last picture. Without it the next picture has the ship there at once. */
  private aim?: Point;
  /** While fingers or a wheel change the size: the scale before, and the smallest since. */
  private change?: { scale: number; least: number };
  private shown = 1;
  private at = 0;
  /**
   * Why it let go, unless the player pushed the map away or made the ship small. It takes hold again when that is
   * over: once the window is large enough, once the ship is selected again, or once the order is given.
   */
  private paused?: 'window' | 'selection' | 'order';
  /** The scale it had when it let go for that. */
  private before = 0;
  constructor(
    private cam: Camera,
    private instant = false,
  ) {}
  /** The view still moves, though nobody touches it. */
  get gliding() {
    return !this.change && !!this.aim && this.off(this.aim) > THERE;
  }
  private off(from: Point) {
    return distance(this.cam.center, from) * this.cam.scale;
  }
  /** The player asked for the ship: the next picture has it in the middle. */
  jump() {
    this.aim = this.change = this.paused = this.anchor = undefined;
  }
  /** What belongs in the middle while this ship is followed. */
  middleOf(subject: Subject): Point {
    return this.anchor && subject.ship ? toWorld(subject.pose, subject.ship.pivot, this.anchor) : subject.middle;
  }
  /** A tap on a different hull at deck scale also selects it for the camera. */
  select(state: Followed, subject?: Subject) {
    this.jump();
    state.follow = false;
    if (subject && frameOf(this.cam, subject).size >= FILLS) this.engage(state, subject);
  }
  /** Before every picture. `middle` is what belongs in the middle now, if a ship is followed. */
  step(middle: Point | undefined, now: number) {
    const { cam, aim } = this;
    const time = Math.min(100, Math.max(0, now - this.at));
    this.at = now;
    if (middle) {
      // Whatever moved the view since then goes along with the ship. Fingers keep what they hold, otherwise it fades away.
      let keep = 0;
      if (aim && this.change) keep = 1;
      else if (aim && !this.instant && this.off(aim) > THERE) keep = ahead(time);
      cam.center = {
        x: middle.x + (aim ? (cam.center.x - aim.x) * keep : 0),
        y: middle.y + (aim ? (cam.center.y - aim.y) * keep : 0),
      };
    }
    this.aim = middle && { ...middle };
    this.shown = cam.scale;
  }
  /** The player pushed the map away. Only zooming in or asking for the ship brings it back. */
  release(state: Followed) {
    state.follow = false;
    this.aim = this.paused = this.anchor = undefined;
  }
  /** Something else is selected, or the player points at a place for an order. */
  suspend(state: Followed, why: 'selection' | 'order') {
    if (state.follow) this.before = this.cam.scale;
    if (state.follow || (this.paused && why === 'selection')) this.paused = why;
    state.follow = false;
    this.aim = undefined;
  }
  private engage(state: Followed, subject: Subject) {
    state.follow = true;
    this.paused = undefined;
    this.aim = this.middleOf(subject);
  }
  private inSight(subject: Subject, share: number, center = this.cam.center) {
    return frameOf(this.cam, subject, center).seen >= share || (!!subject.ship && full(this.cam, subject, center) >= FULL);
  }
  /**
   * The size changes under fingers or a wheel. Making the ship small lets go of it at once. Once it is large the map goes
   * along with it, so that it does not fly away under the fingers. It only moves to the middle when those are gone.
   * `may` is false while the player points at something. `sight` is the share that was in sight before one large step.
   */
  resizing(state: Followed, subject: Subject | undefined, may: boolean, sight = 0) {
    const { cam } = this;
    const change = (this.change ??= { scale: this.shown, least: this.shown });
    change.least = Math.min(change.least, cam.scale);
    if (!subject) return;
    const { size } = frameOf(cam, subject);
    if (cam.scale < change.scale && size < SMALL) this.release(state);
    else if (!state.follow && may && size >= FILLS && (cam.scale > change.least * 1.03 || this.paused === 'window'))
      if (sight >= MOSTLY || this.inSight(subject, MOSTLY)) this.engage(state, subject);
  }
  /**
   * Fingers and wheel are done. Two fingers can push the map as well as one: `moved` is how far. `center` is what the
   * player looks at now.
   */
  settle(state: Followed, subject: Subject | undefined, moved = 0, center = this.cam.center) {
    const { change, cam } = this;
    this.change = undefined;
    if (!change || !subject) return;
    if (moved > Math.max(PUSH, Math.abs(Math.log2(cam.scale / change.scale)) * DOUBLE)) this.release(state);
    if (!state.follow) return;
    if (!this.inSight(subject, ENOUGH, center)) return this.lose(state);
    this.anchor = undefined;
    if (subject.ship && frameOf(cam, subject, subject.middle).seen < WHOLE) {
      const { ship, pose } = subject;
      const { x, y } = toHull(pose, ship.pivot, center);
      const hull = boundsOf(partsOf(ship));
      this.anchor = { x: clamp(x, hull.x * CELL, (hull.x + hull.w) * CELL), y: clamp(y, hull.y * CELL, (hull.y + hull.h) * CELL) };
    }
    this.aim = this.middleOf(subject);
  }
  private lose(state: Followed) {
    this.before = this.cam.scale;
    this.release(state);
    this.paused = 'window';
  }
  /** Controls or a panel cover more or less than before, or the phone was turned. */
  covered(state: Followed, subject: Subject | undefined, may: boolean) {
    if (!subject || this.change) return;
    if (state.follow) {
      if (!this.inSight(subject, ENOUGH, this.middleOf(subject))) this.lose(state);
    } else if (may && this.paused === 'window') this.back(state, subject);
  }
  /**
   * The ship is selected again, or the order is given. A view that was pushed away stays where it is. Under an order
   * nobody but the ship moved, so it is brought back even if it flew out of the window. A ship that only turned meanwhile
   * may look smaller. That is not the player who made it small.
   */
  back(state: Followed, subject?: Subject) {
    if (state.follow || !this.paused || !subject) return;
    const { cam } = this;
    if ((cam.scale >= this.before * 0.999 || frameOf(cam, subject).size >= SMALL) && (this.paused === 'order' || this.inSight(subject, MOSTLY))) this.engage(state, subject);
  }
}
