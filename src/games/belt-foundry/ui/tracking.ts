import { CELL, boundsOf, boxOf, centreOf, pivotOf, toRadians, toWorld, type Placed, type Pose, type ShipView } from '../shared';
import { distance, type Camera, type Point } from './gestures';

/**
 * When the map keeps the selected ship in the middle by itself. Only what the player sees counts: how much of the free
 * part of the screen the ship takes, and how much of the ship is on it. Nothing here is sent to anybody.
 */
/** Against the size at which "Center" shows a whole ship: from here on it fills the screen, and below the other it no longer does. */
const FILLS = 0.9,
  SMALL = 0.7;
/** The share of the ship that has to be in sight to begin, and to go on. */
const MOSTLY = 0.55,
  ENOUGH = 0.45;
/** Two fingers that change the size by less than this and move farther than this many pixels push the map. */
const SAME = 0.05,
  PUSH = 24;
/** Milliseconds in which two thirds of the way to the middle are done. */
const GLIDE = 90;

/** Closer than this many pixels is there. */
export const THERE = 0.5;
/** How much of a way is still ahead after some milliseconds. */
export const ahead = (time: number) => Math.exp(-time / GLIDE);

export const partsOf = (s: ShipView): Placed[] => [...Object.values(s.modules), ...(s.own ? Object.values(s.ghosts) : [])];
/** The scale at which a whole ship fills what the controls leave free, turned as it is, with some room around it. */
export function wholeScale(cam: Camera, parts: readonly Placed[], heading: number) {
  const { w, h } = boundsOf(parts);
  const angle = toRadians(heading);
  const c = Math.abs(Math.cos(angle)),
    d = Math.abs(Math.sin(angle));
  return Math.min((cam.wide * 0.73) / (w * c + h * d + 1), (cam.high * 0.88) / (w * d + h * c + 0.6)) / CELL;
}

/** The selected ship as the player sees it now. */
export interface Subject {
  ship: ShipView;
  pose: Pose;
  /** The middle of the whole hull. A ship can be long and narrow or have grown away from its first pivot. */
  middle: Point;
}
export function subjectOf(ship: ShipView, pose: Pose): Subject {
  const parts = partsOf(ship);
  return { ship, pose, middle: toWorld(pose, ship.pivot, parts.length ? pivotOf(parts) : ship.pivot) };
}
/** How large the ship is, 1 when the whole of it just fills the screen, and the share of it in sight with `center` in the middle. */
export function frameOf(cam: Camera, { ship, pose }: Subject, center = cam.center) {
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

export interface Followed {
  follow: boolean;
}
export class Tracking {
  /** What belonged in the middle in the last picture. Without it the next picture has the ship there at once. */
  private aim?: Point;
  /** While fingers or a wheel change the size: how the map was before, and the smallest scale since. */
  private change?: { scale: number; center: Point; least: number };
  private before = { scale: 1, center: { x: 0, y: 0 } };
  private at = 0;
  /**
   * Why it let go, unless the player pushed the map away or made the ship small. It takes hold again when that is
   * over: once the window is large enough, or once the ship is selected again.
   */
  private paused?: 'window' | 'selection';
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
    this.aim = this.change = this.paused = undefined;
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
    this.before = { scale: cam.scale, center: { ...cam.center } };
  }
  /** The player pushed the map away. Only zooming in or asking for the ship brings it back. */
  release(state: Followed) {
    state.follow = false;
    this.aim = this.paused = undefined;
  }
  /** Something else is selected, or the player points at a place for an order. */
  suspend(state: Followed) {
    if (state.follow || this.paused) this.paused = 'selection';
    state.follow = false;
    this.aim = undefined;
  }
  private engage(state: Followed, { middle }: Subject) {
    state.follow = true;
    this.paused = undefined;
    this.aim = { ...middle };
  }
  /** The size changes under fingers or a wheel. Making the ship small lets go at once. */
  resizing(state: Followed, subject?: Subject) {
    const { cam } = this;
    this.change ??= { ...this.before, least: this.before.scale };
    this.change.least = Math.min(this.change.least, cam.scale);
    if (subject && cam.scale < this.change.scale && frameOf(cam, subject).size < SMALL) this.release(state);
  }
  /** Fingers and wheel are done. `may` is false while the player points at something. */
  settle(state: Followed, subject: Subject | undefined, may: boolean) {
    const { change, cam, aim } = this;
    this.change = undefined;
    if (!change || !subject) return;
    // Two fingers can push the map as well as one.
    if (Math.abs(Math.log(cam.scale / change.scale)) < SAME && this.off((state.follow && aim) || change.center) > PUSH) return this.release(state);
    const { size, seen } = frameOf(cam, subject);
    if (state.follow) {
      if (seen < ENOUGH) this.lose(state);
    } else if (may && size >= FILLS && seen >= MOSTLY && (cam.scale > change.least * 1.03 || this.paused === 'window')) this.engage(state, subject);
  }
  private lose(state: Followed) {
    this.release(state);
    this.paused = 'window';
  }
  /** Controls or a panel cover more or less than before, or the phone was turned. */
  covered(state: Followed, subject: Subject | undefined, may: boolean) {
    if (!subject || this.change) return;
    if (state.follow) {
      if (frameOf(this.cam, subject, subject.middle).seen < ENOUGH) this.lose(state);
    } else if (may && this.paused === 'window') this.back(state, subject);
  }
  /** The ship is selected again, or the order is given. A view that was pushed away stays where it is. */
  back(state: Followed, subject?: Subject) {
    if (state.follow || !this.paused || !subject) return;
    const { size, seen } = frameOf(this.cam, subject);
    if (size >= SMALL && seen >= MOSTLY) this.engage(state, subject);
  }
}
