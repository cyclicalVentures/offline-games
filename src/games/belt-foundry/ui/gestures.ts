/** All distances here are CSS pixels. The viewport is independent of host poses. */
export type Point = { x: number; y: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
export function heading(a: Point, b: Point) {
  return distance(a, b) < 9 ? undefined : Math.atan2(b.y - a.y, b.x - a.x);
}
export function line(a: Point, b: Point, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / Math.max(count - 1, 1),
    y: a.y + ((b.y - a.y) * i) / Math.max(count - 1, 1),
  }));
}
export class Camera {
  center: Point = { x: 0, y: 0 };
  scale = 1;
  min = 0.05;
  max = 128;
  width = 1;
  height = 1;
  /** What panels and controls cover at the right and at the bottom. The view is framed in the rest. */
  right = 0;
  bottom = 0;
  rotated = false;
  /** The part nothing lies on. */
  get wide() {
    return Math.max(1, this.width - this.right);
  }
  get high() {
    return Math.max(1, this.height - this.bottom);
  }
  /** Where `center` is on the screen. */
  get middle(): Point {
    return { x: this.wide / 2, y: this.high / 2 };
  }
  /** Something covers more or less of it than before. The world stays where it is under the finger. */
  cover(right: number, bottom: number) {
    // Not from `middle`, which has a least size: while a phone turns, a panel can be wider than the map.
    const dx = (this.right - right) / 2 / this.scale,
      dy = (this.bottom - bottom) / 2 / this.scale;
    this.right = right;
    this.bottom = bottom;
    this.center = { x: this.center.x + (this.rotated ? dy : dx), y: this.center.y + (this.rotated ? -dx : dy) };
  }
  get rotation() {
    return this.rotated ? Math.PI / 2 : 0;
  }
  project(p: Point, center = this.center) {
    const dx = (p.x - center.x) * this.scale,
      dy = (p.y - center.y) * this.scale;
    const { x, y } = this.middle;
    return { x: x + (this.rotated ? -dy : dx), y: y + (this.rotated ? dx : dy) };
  }
  world(p: Point) {
    const { x, y } = this.middle;
    const dx = (p.x - x) / this.scale,
      dy = (p.y - y) / this.scale;
    return { x: this.center.x + (this.rotated ? dy : dx), y: this.center.y + (this.rotated ? -dx : dy) };
  }
  zoom(factor: number, at: Point = this.middle, to = at) {
    const before = this.world(at);
    this.scale = clamp(factor * this.scale, this.min, this.max);
    const after = this.world(to);
    this.center = { x: this.center.x + before.x - after.x, y: this.center.y + before.y - after.y };
  }
}
export function local(el: Element, e: Point) {
  const b = el.getBoundingClientRect();
  return { x: e.x - b.left, y: e.y - b.top };
}
export type Gesture = 'pan' | 'order' | 'place';
/**
 * How fingers or a wheel changed the view. The end of a pinch or of turning the wheel is told as well, with the pixels
 * that both fingers moved together.
 */
export type Change = 'pan' | 'zoom' | 'end';
export class Pointers {
  private points = new Map<number, Point>();
  private origin?: Point;
  private mode: Gesture = 'pan';
  private moved = false;
  private cancelled = false;
  /** Two fingers changed the view, and moved so far together. */
  private pinching?: Point;
  constructor(
    private camera: Camera,
    private render: (change: Change, moved?: number) => void,
    private preview: (a?: Point, b?: Point) => void,
    private finish: (mode: Gesture, a: Point, b: Point) => void,
  ) {}
  get active() {
    return this.points.size > 0;
  }
  tracks(id: number) {
    return this.points.has(id);
  }
  cancel() {
    if (!this.active) return;
    this.points.clear();
    this.origin = undefined;
    this.preview();
    this.release();
  }
  private release() {
    const { pinching } = this;
    this.pinching = undefined;
    if (pinching) this.render('end', Math.hypot(pinching.x, pinching.y));
  }
  down(id: number, p: Point, mode: Gesture) {
    this.points.set(id, p);
    this.cancelled = this.points.size > 1;
    if (this.cancelled) {
      this.preview();
      return;
    }
    this.origin = p;
    this.mode = mode;
    this.moved = false;
    if (mode !== 'pan') this.preview(p, p);
  }
  move(id: number, p: Point) {
    const prev = this.points.get(id);
    if (!prev || !this.origin) return;
    this.points.set(id, p);
    if (this.cancelled) {
      if (this.points.size === 2) {
        const q = [...this.points].find(([other]) => other !== id)![1];
        this.camera.zoom(distance(q, p) / Math.max(1, distance(q, prev)), middle(q, prev), middle(q, p));
        const { x, y } = this.pinching ?? { x: 0, y: 0 };
        this.pinching = { x: x + (p.x - prev.x) / 2, y: y + (p.y - prev.y) / 2 };
        this.render('zoom');
      }
      return;
    }
    const from = this.moved ? prev : this.origin;
    this.moved ||= distance(this.origin, p) >= 7;
    if (this.mode !== 'pan') this.preview(this.origin, p);
    else if (this.moved) {
      this.camera.zoom(1, from, p);
      this.render('pan');
    }
  }
  up(id: number, p: Point) {
    if (!this.points.has(id) || !this.origin) return;
    const origin = this.origin;
    this.points.delete(id);
    if (this.cancelled) {
      if (!this.active) this.origin = undefined;
      if (this.points.size < 2) this.release();
      return;
    }
    this.origin = undefined;
    this.preview();
    if (this.mode !== 'pan' || (!this.moved && distance(origin, p) < 7)) this.finish(this.mode, origin, p);
  }
}
export function bindSurface(
  el: HTMLElement,
  cam: Camera,
  mode: (at: Point) => Gesture,
  render: (change: Change, moved?: number) => void,
  preview: (a?: Point, b?: Point) => void,
  finish: (mode: Gesture, a: Point, b: Point) => void,
) {
  const pointers = new Pointers(cam, render, preview, finish);
  el.onpointerdown = (e) => {
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    const at = local(el, e);
    pointers.down(e.pointerId, at, mode(at));
  };
  el.onpointermove = (e) => pointers.move(e.pointerId, local(el, e));
  el.onpointerup = (e) => {
    // Capture follows the finger beyond the map. Lifting on the edge, a
    // control or a sheet must never send an order or place a part.
    if (!pointers.tracks(e.pointerId)) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (!hit || !el.contains(hit)) pointers.cancel();
    else pointers.up(e.pointerId, local(el, e));
  };
  el.onpointercancel = () => pointers.cancel();
  // Browsers send a click after a touch, to whatever lies there by then. A finger
  // that was on the map must not press a button that only now came into reach.
  el.ontouchend = (e) => {
    if (e.cancelable) e.preventDefault();
  };
  el.onlostpointercapture = (e) => {
    if (e.target === el && pointers.tracks(e.pointerId)) pointers.cancel();
  };
  let turning = 0;
  el.onwheel = (e) => {
    e.preventDefault();
    if (pointers.active) pointers.cancel();
    cam.zoom(Math.exp(-e.deltaY * 0.0015), local(el, e));
    render('zoom');
    clearTimeout(turning);
    turning = window.setTimeout(() => render('end'), 220);
  };
  return pointers;
}
