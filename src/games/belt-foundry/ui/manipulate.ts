import { distance, local, middle, Camera, type Point } from './gestures';
import { contains, hitLine, stamp, withinGrid, type Piece, type Stroke } from './plan';
import { boxOf, type ModuleType, type Cell } from '../shared';

export interface EditorInput {
  pieces: Piece[];
  ghost?: Piece;
  current?: Piece;
  pan: boolean;
  /** Rooms are chosen now, to move them together. */
  select: boolean;
  group: ReadonlySet<Piece>;
  /** Takes a room into the group or out of it. */
  toggle(p: Piece): void;
  /** Shows the box that is drawn over the grid. In the end its rooms join the group. */
  frame(a: Point, b: Point, end?: boolean): void;
  /** Shows the group so many cells further. In the end it moves there, whole or not at all. */
  shiftBy(by: Cell, end?: boolean): void;
  /** Shows a stroke with the part that was chosen. In the end it is laid. */
  stroke(s: Stroke, end?: boolean): void;
  lock(p: Piece): string;
  /** `note` says what is wrong, `hint` what the hand can do now. */
  show(next?: Piece[], focus?: Piece, note?: string, hint?: string): void;
  commit(next: Piece[], focus?: Piece): void;
  choose(p?: Piece): void;
  pickPart(t: ModuleType, drag: boolean): Piece;
  /** Shows the part that is in the hand around this point of the screen, or puts the picture away. */
  carry(p?: Piece, at?: Point): void;
  /** Shows around this point of the screen that the finger paints now, or puts that away. */
  arm(at?: Point): void;
  camera(): void;
}
export const brush = (t: ModuleType) => t === 'corridor' || t === 'plating' || t === 'wedge';

/** A finger hides what is under it. New parts float this far above the point it touches. */
export const LIFT = 34;
/** Rooms smaller than this on the screen disappear below a finger. */
const HIDDEN = 56;
/**
 * With a part in the hand a drag moves the view, like without one. Only a finger that rests this long, in
 * milliseconds, paints, and only until it is lifted.
 */
export const HOLD = 350;
/** How far a finger or the mouse may tremble, in points of the screen, and still counts as resting. */
const SLOP = { finger: 9, mouse: 5 };
/** Width of the border of the grid that moves the view. */
const EDGE = 18;

type Grab = {
  id: number;
  source: 'list' | 'grid';
  finger: boolean;
  /** When the hand came down, by the clock of its events. */
  began: number;
  /** An event from after the hold has arrived. From here on it is really painting. */
  sure: boolean;
  /** All points here are points of the screen. */
  start: Point;
  at: Point;
  /** What the hand is doing. A press can still become anything else. */
  doing: 'press' | 'scroll' | 'pan' | 'carry' | 'paint' | 'frame' | 'group';
  /** The part in the list or on the grid that the hand took hold of. */
  type?: ModuleType;
  /** On the part itself, not on the button beside it. */
  row?: boolean;
  button?: HTMLButtonElement | null;
  held?: Piece;
  original?: Piece;
  /** Where on the room the hand is, in cells. */
  grip: Point;
  track: Cell[];
  /** The hand left the grid while painting. */
  gap: boolean;
  /** The part was once well inside the grid. Only then the edge of the grid moves the view. */
  shown: boolean;
  time: number;
  speed: number;
};
const floor = ({ x, y }: Point) => ({ x: Math.floor(x), y: Math.floor(y) });
const inside = (el: Element, p: Point) => {
  const r = el.getBoundingClientRect();
  return p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom;
};

/**
 * Everything a finger or the mouse does with the parts list and the grid.
 *
 * The browser gets no part of a touch here (`touch-action: none`), and the list is scrolled from
 * here too. If the browser scrolled the list, it would take the finger away for good as soon as it
 * moved up or down, and the part could no longer be pulled out. The events are read at the window,
 * because browsers do not agree on which element gets the rest of a touch.
 */
export function dragGrid(
  surface: HTMLCanvasElement,
  tree: HTMLElement,
  cam: Camera,
  edit: EditorInput,
  signal: AbortSignal,
) {
  /** Fingers on the grid. Two of them zoom and pan and never move a part. */
  const points = new Map<number, Point>();
  let grab: Grab | undefined;
  let rolling = 0;
  let edge = 0;
  let resting: ReturnType<typeof setTimeout> | undefined;
  /** When the hand last scrolled or dragged something in the list. */
  let quiet = 0;
  const world = (p: Point) => cam.world(local(surface, p));
  function drop() {
    grab?.button?.removeAttribute('data-held');
    grab = undefined;
    cancelAnimationFrame(edge);
    clearTimeout(resting);
    edit.carry();
    edit.arm();
  }
  function cancel() {
    points.clear();
    if (!grab) return;
    drop();
    edit.show();
  }
  function roomAt(p: Point) {
    const at = world(p);
    const { current } = edit;
    // A room that lies on top of another one can always be taken away again.
    if (current && edit.pieces.includes(current) && contains(current, at)) return current;
    return edit.pieces
      .slice()
      .reverse()
      .find((m) => contains(m, at));
  }

  function down(e: PointerEvent, source: 'list' | 'grid') {
    if (e.button !== 0) return;
    const at = { x: e.clientX, y: e.clientY };
    // Stop inertia at the touched row. Only movement past the slop starts another scroll.
    cancelAnimationFrame(rolling);
    rolling = quiet = 0;
    if (source === 'grid') points.set(e.pointerId, at);
    if (grab || points.size > 1) {
      const both = new Map(points);
      cancel();
      for (const [id, p] of both) points.set(id, p);
      return;
    }
    const finger = e.pointerType !== 'mouse';
    // A touch already belongs to the element it began on. A mouse has to be told.
    if (!finger) (e.target as Element).setPointerCapture(e.pointerId);
    grab = {
      id: e.pointerId,
      source,
      finger,
      began: e.timeStamp,
      sure: false,
      start: at,
      at,
      doing: 'press',
      grip: { x: 0, y: 0 },
      track: [],
      gap: false,
      shown: false,
      time: e.timeStamp,
      speed: 0,
    };
    // Where on the grid the hand came down. The start of a box stays there when the view moves.
    if (source === 'grid') grab.grip = world(at);
    if (source === 'list') {
      const target = e.target as Element;
      grab.row = !!target.closest('[data-part]');
      grab.type = target.closest('.partrow')?.querySelector<HTMLElement>('[data-part]')?.dataset.part as ModuleType | undefined;
      grab.button = target.closest('button');
      grab.button?.setAttribute('data-held', '');
      return;
    }
    if (edit.select) {
      const room = roomAt(at);
      grab.held = grab.original = room && edit.group.has(room) ? room : undefined;
      return;
    }
    grab.held = edit.ghost;
    if (edit.ghost) resting = setTimeout(arm, HOLD);
    else if (!edit.pan) {
      const room = roomAt(at);
      const { x, y } = world(at);
      grab.held = grab.original = room;
      if (room) grab.grip = { x: x - room.x, y: y - room.y };
    }
  }

  const strayed = (g: Grab, x: number, y: number) =>
    Math.hypot(x - g.start.x, y - g.start.y) >= (g.finger ? SLOP.finger : SLOP.mouse);
  /** The hand rested long enough. Until it is lifted, it paints. */
  function arm() {
    if (grab?.doing !== 'press') return;
    grab.doing = 'paint';
    navigator.vibrate?.(12);
    paint(grab);
  }
  /**
   * A busy phone tells late that a finger was lifted, or has long been on its way. What happened before the hold was
   * over was no hold, and nothing is painted.
   */
  function recheck(g: Grab, e: PointerEvent) {
    if (g.doing !== 'paint' || g.sure) return;
    g.sure = true;
    const early = [...(e.getCoalescedEvents?.() ?? []), e].filter((c) => c.timeStamp < g.began + HOLD);
    if (!early.length) return;
    const gone = early.some((c) => strayed(g, c.clientX, c.clientY));
    if (!gone && e.type !== 'pointerup') return;
    g.doing = gone ? 'pan' : 'press';
    edit.arm();
    edit.show();
  }

  /** The hand stayed where it was until the hold was over, going by when it moved and not by when the page heard of
   * it. A browser that does not tell the way in between could make a hold out of a quick swipe. */
  function overdue(g: Grab, e: PointerEvent) {
    if (!edit.ghost || g.held !== edit.ghost || !e.getCoalescedEvents) return false;
    const moved = [...e.getCoalescedEvents(), e].find((c) => strayed(g, c.clientX, c.clientY));
    return !!moved && moved.timeStamp >= g.began + HOLD;
  }

  /** Decides what a press becomes once it moved far enough. */
  function start(g: Grab) {
    const [dx, dy] = [g.at.x - g.start.x, g.at.y - g.start.y];
    if (!strayed(g, g.at.x, g.at.y)) return;
    clearTimeout(resting);
    if (g.source === 'list') {
      g.button?.removeAttribute('data-held');
      // Up or down moves the list. Anything that goes sideways as much takes the part along.
      if (g.finger && (!g.type || Math.abs(dy) > Math.abs(dx) * 1.2)) g.doing = 'scroll';
      else if (g.type) take(g);
    } else if (edit.select) g.doing = g.held ? 'group' : 'frame';
    // A new part in the hand is put down by a tap or painted after a hold. It does not come along.
    else g.doing = g.held && g.held !== edit.ghost ? 'carry' : 'pan';
    if (g.doing === 'carry' || g.doing === 'group') edge = requestAnimationFrame(follow);
  }
  function take(g: Grab) {
    g.held = edit.pickPart(g.type!, true);
    g.doing = 'carry';
  }

  function move(e: PointerEvent) {
    const at = { x: e.clientX, y: e.clientY };
    const before = points.get(e.pointerId);
    if (before) points.set(e.pointerId, at);
    const g = grab;
    if (!g || g.id !== e.pointerId) {
      if (!g && before && points.size === 2) {
        const other = [...points].find(([id]) => id !== e.pointerId)![1];
        const [q, a, b] = [other, before, at].map((p) => local(surface, p));
        cam.zoom(distance(q, b) / Math.max(1, distance(q, a)), middle(q, a), middle(q, b));
        edit.camera();
      }
      return;
    }
    const last = g.at;
    g.at = at;
    recheck(g, e);
    // A busy phone has not come round to telling that the hold was over. The finger rested long enough all the same.
    if (g.doing === 'press' && overdue(g, e)) {
      clearTimeout(resting);
      g.at = g.start;
      arm();
      g.at = at;
    }
    if (g.doing === 'press') {
      start(g);
      // The list and the picture catch up with the finger at once.
      if ((g.doing as Grab['doing']) === 'pan') pan(g.start, at);
      if ((g.doing as Grab['doing']) === 'scroll') tree.scrollTop -= at.y - g.start.y;
    } else if (g.doing === 'pan') pan(last, at);
    else if (g.doing === 'scroll') {
      const dt = Math.max(1, e.timeStamp - g.time);
      g.speed = g.speed * 0.4 + (0.6 * (at.y - last.y)) / dt;
      tree.scrollTop -= at.y - last.y;
      // Out of the list towards the grid: now the part comes along after all.
      if (g.type && at.x > tree.getBoundingClientRect().right) {
        take(g);
        edge = requestAnimationFrame(follow);
      }
    }
    g.time = e.timeStamp;
    if (g.doing === 'paint') paint(g);
    if (g.doing === 'carry') carry(g);
    if (g.doing === 'group') edit.shiftBy(way(g));
    if (g.doing === 'frame') edit.frame(g.grip, world(at));
  }
  function pan(from: Point, to: Point) {
    cam.zoom(1, local(surface, from), local(surface, to));
    edit.camera();
  }

  /** The middle of the part in the hand on the screen. Rooms that are already on the grid move
   * exactly like the hand. New parts float above a finger, so that it is clear where they go. */
  function centre(g: Grab) {
    if (g.original || !g.finger) return g.at;
    return { x: g.at.x, y: g.at.y - LIFT - (boxOf(g.held!).h * cam.scale) / 2 };
  }
  /** Where the part would go now. Nowhere if the hand is over the list or outside the grid. */
  function spot(g: Grab) {
    const held = g.held!;
    const c = centre(g);
    if (!inside(surface, c) || inside(tree, g.at)) return;
    const { w, h } = boxOf(held);
    const p = world(c);
    const grip = g.original ? g.grip : { x: w / 2, y: h / 2 };
    // Adding zero turns a -0 into a 0.
    const next = { ...held, x: Math.round(p.x - grip.x) + 0, y: Math.round(p.y - grip.y) + 0 };
    return withinGrid(next) ? next : undefined;
  }
  /** Whole cells from where the hand took hold of the group. The view may have moved meanwhile. */
  function way(g: Grab): Cell {
    const at = world(g.at);
    return { x: Math.round(at.x - g.grip.x) + 0, y: Math.round(at.y - g.grip.y) + 0 };
  }
  const plan = (g: Grab, next: Piece) =>
    g.original ? edit.pieces.map((m) => (m === g.original ? next : m)) : [...edit.pieces, next];
  function carry(g: Grab) {
    const { original } = g;
    if (original && edit.lock(original)) {
      edit.show(undefined, original, edit.lock(original));
      return;
    }
    const next = spot(g);
    const { h, w } = boxOf(g.held!);
    const above = { x: g.at.x, y: g.at.y - (g.finger ? LIFT + (h * cam.scale) / 2 : 0) };
    edit.carry(!next || (original && g.finger && Math.min(w, h) * cam.scale < HIDDEN) ? g.held : undefined, above);
    if (next) edit.show(plan(g, next), next, '', 'Let go to place it');
    else edit.show(undefined, original, '', original ? 'Let go to leave it where it was' : 'Drag it onto the grid');
  }
  /** Waiting with a part at the edge of the grid moves the view, so that there is always room beside
   * the ship. On its way in from the list the part crosses that edge without moving anything. */
  let waited = 0;
  let clock = 0;
  function follow(now: number) {
    const g = grab;
    if (g?.doing !== 'carry' && g?.doing !== 'group') return;
    edge = requestAnimationFrame(follow);
    const dt = Math.min(40, now - clock);
    clock = now;
    const c = local(surface, centre(g));
    const push = (at: number, all: number) => +(at > all - EDGE) - +(at < EDGE);
    const [x, y] = [push(c.x, cam.width), push(c.y, cam.height)];
    const group = g.doing === 'group';
    if (!(group ? inside(surface, g.at) && !inside(tree, g.at) : spot(g)) || (!x && !y)) {
      g.shown ||= !x && !y;
      waited = 0;
    } else if (g.shown && (waited += dt) > 400) {
      cam.center = { x: cam.center.x + (x * dt) / 200, y: cam.center.y + (y * dt) / 200 };
      if (group) edit.shiftBy(way(g));
      else carry(g);
    }
  }

  function paint(g: Grab) {
    const { at } = g;
    edit.arm(at);
    if (!inside(surface, at)) {
      g.gap = true;
      return;
    }
    const cell = floor(world(at));
    const end = g.track.at(-1);
    if (end && !g.gap && cell.x === end.x && cell.y === end.y) return;
    if (!end || g.gap) g.track.push(cell);
    else g.track.push(...hitLine(end, cell).slice(1));
    g.gap = false;
    edit.stroke(painted(g));
  }
  const painted = (g: Grab) => stamp(edit.pieces, g.track, g.held!.type, g.held!.rot);

  function up(e: PointerEvent) {
    points.delete(e.pointerId);
    const g = grab;
    if (!g || g.id !== e.pointerId) return;
    g.at = { x: e.clientX, y: e.clientY };
    recheck(g, e);
    drop();
    const { held, original } = g;
    if (g.source === 'list' && g.doing !== 'press') quiet = performance.now();
    if (g.doing === 'scroll' && e.timeStamp - g.time < 70) roll(g.speed);
    else if (g.doing === 'paint') edit.stroke(painted(g), true);
    else if (g.doing === 'frame') edit.frame(g.grip, world(g.at), true);
    else if (g.doing === 'group') edit.shiftBy(way(g), true);
    else if (g.doing === 'press') {
      if (g.source === 'list') {
        if (g.row) edit.pickPart(g.type!, false);
        else if (g.finger && g.button && !strayed(g, g.at.x, g.at.y) && inside(g.button, g.at)) {
          // A touch that interrupted a flick may never produce a browser click.
          // Activate once on release and suppress any subsequent compatibility click.
          g.button.click();
          quiet = performance.now();
        }
      } else if (edit.select) {
        const room = roomAt(g.at);
        if (room) edit.toggle(room);
      } else if (held && !original) {
        // A tap puts one new part exactly there. The hand is empty again, except for corridors and plating.
        const tap = stamp(edit.pieces, [floor(world(g.at))], held.type, held.rot);
        if (tap.added.length && !brush(held.type)) edit.commit(tap.next, tap.added[0]);
        else edit.stroke(tap, true);
      } else edit.choose(roomAt(g.at));
    } else if (g.doing === 'carry') {
      if (original && edit.lock(original)) {
        edit.choose(original);
        edit.show(undefined, original, edit.lock(original));
        return;
      }
      const next = spot(g);
      if (!next) edit.show();
      else if (original?.x === next.x && original.y === next.y) edit.choose(original);
      else edit.commit(plan(g, next), next);
    }
  }
  /** The list rolls on and slows down like any other list on a phone. */
  function roll(speed: number) {
    let fraction = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(40, Math.max(0, now - last));
      last = now;
      // A stock update may have changed the height of rows above this one.
      const y = tree.scrollTop + fraction - speed * dt;
      speed *= 0.998 ** dt;
      tree.scrollTop = y;
      fraction = y - tree.scrollTop;
      rolling =
        Math.abs(speed) > 0.03 && y > 0 && y < tree.scrollHeight - tree.clientHeight ? requestAnimationFrame(step) : 0;
    };
    if (Math.abs(speed) > 0.1) rolling = requestAnimationFrame(step);
  }

  tree.addEventListener(
    'pointerdown',
    (e) => {
      if ((e.target as Element).closest('[data-part]')) e.preventDefault();
      down(e, 'list');
    },
    { signal },
  );
  // The list already owns the drag and any inertia. A native fling can
  // otherwise consume the next tap, even on a control outside this list.
  tree.addEventListener('touchmove', e => {
    if (grab?.source === 'list' && grab.doing !== 'press' && e.cancelable) e.preventDefault();
  }, { passive: false, signal });
  // The end of a drag is not a tap on the folder or button below it.
  tree.addEventListener(
    'click',
    (e) => {
      if (e.detail && quiet && performance.now() - quiet < 400) e.stopPropagation();
      quiet = 0;
    },
    { signal, capture: true },
  );
  surface.onpointerdown = (e) => down(e, 'grid');
  for (const el of [tree, surface]) el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  window.addEventListener('pointermove', move, { signal });
  window.addEventListener('pointerup', up, { signal });
  window.addEventListener('pointercancel', (e) => (points.has(e.pointerId) || grab?.id === e.pointerId) && cancel(), { signal });
  window.addEventListener('blur', cancel, { signal });
  // Another app, a call or the lock screen: whatever was half done is not done.
  document.addEventListener('visibilitychange', () => document.hidden && cancel(), { signal });
  window.addEventListener('pagehide', cancel, { signal });
  window.addEventListener('resize', cancel, { signal });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(rolling);
    cancelAnimationFrame(edge);
    clearTimeout(resting);
  });
  /** Whether the hand is on something. */
  const holding = () => !!grab;
  surface.onwheel = (e) => {
    e.preventDefault();
    cancel();
    cam.zoom(Math.exp(-e.deltaY * 0.0018), local(surface, e));
    edit.camera();
  };
  return holding;
}
