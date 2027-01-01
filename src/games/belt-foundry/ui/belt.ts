import { effects, flashes, hitMetal } from './effects';
import { company, visibleName } from './identity';
import { depotArt } from './depot';
import {
  CELL,
  pileAt,
  BOT_RANGE,
  boundsOf,
  boxOf,
  centreOf,
  pivotOf,
  toWorld,
  type Placed,
  toHull,
  toRadians,
  clamp,
  type ShipView,
  type Pose,
  type View,
  type BeltSession,
  type OwnShipView,
  GOOD_INFO,
} from '../shared';
import {
  box,
  disc,
  line,
  poly,
  print,
  lettering,
  deckFont,
  packet,
  hue,
  ink,
  brass,
  mint,
  frost,
  coral,
  trim,
  type Pen,
} from './atlas';
import { DeckLayer, skinFor, underbody, rim, doors } from './hull-skin';
import { actuate, siteMark } from './motion';
import { BayChanges, room, readout, surface, outline, tint, CanvasResolution } from './cutaway';
import { Camera, distance, type Point } from './gestures';
import { drawPerson } from './colony/art/people';
import { townArt } from './colony/art/town';
import { figures, suitsOut, waitingAt } from './colony/figures';
import { crew, drawBot } from './crew-art';
import { coverageMode, drawCoverage } from './coverage';
import { drawPaths, pathsOn } from './paths';
import { Bolts } from './bolts';
import { LEAST, WORDS, drawDanger, drawDisc, rose } from './quasar';
import { drawClearance, drawReach } from './reach';
import { cellsIn, traceWedge } from './wedge';
import { miningContact } from './mining-contact';
import { asteroid } from './rocks';
import { drawAutomation, drawSigns } from './signs';
import { placeOf, tripsOf } from './freight';
import { FREIGHTER, NEUTRAL, factoriesOf, factory, freighter, shopSign } from './neutral';
import { contains } from './plan';
import { stationName } from './station';
import { Tracking, frameOf, partsOf, subjectOf, wholeScale, type Subject } from './tracking';

export type Picked =
  | { kind: 'ship'; id: number; module?: number; person?: number }
  | { kind: 'site'; id: number }
  | { kind: 'depot'; station: number }
  /** Ships of nobody at the table. They can be looked at, and nothing else. */
  | { kind: 'freighter'; id: number }
  | { kind: 'factory'; id: number };
/** A camera subject outside the active fleet tab. Valid for one sighting only. */
type Watch = { kind: 'ship'; id: number; sighting: number; own: boolean; automatic?: true } | Extract<Picked, { kind: 'freighter' | 'factory' }>;
/** A place and how far it reaches. */
type Around = Point & { radius: number };
export type Course = Point & { heading: number | null };
export interface SceneState {
  ship: number;
  focus?: Picked;
  goal?: Course;
  blueprint?: Placed[];
  blueprintName?: string;
  queue: boolean;
  follow: boolean;
  /** Choosing what to attack: every room of a rival ship shows that it can be tapped. */
  aiming?: boolean;
  /** The player points at something for an order. The view does not begin to follow anything then. */
  steady?: boolean;
  /** A panel about the selected room lies beside the map. The room stays in sight. */
  beside?: boolean;
  /** The room under attack. */
  mark?: { ship: number; module: number };
}
/** Pixels to a cell from which people are drawn. Farther away nobody could see them. */
const PEOPLE = 5;
const TAU = Math.PI * 2;
/** Half the width of a name on the map, about. */
const textWidth = (text: string) => text.length * 3.9 + 5;
function ring(c: Pen, p: Point, r: number, color: string, fill?: string) {
  c.beginPath();
  c.arc(p.x, p.y, r, 0, TAU);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  c.lineWidth = 1.3;
  c.strokeStyle = color;
  c.stroke();
}
function onScreen(cam: Camera, p: Point, r: number) {
  return p.x + r >= 0 && p.x - r <= cam.width && p.y + r >= 0 && p.y - r <= cam.height;
}

// Outer rings can span hundreds of thousands of dashed pixels at room scale.
// Skip a wholly invisible arc before sending it to the canvas rasterizer.
function boundary(c: Pen, cam: Camera, p: Point, r: number, color: string, fill?: string) {
  const x = Math.abs(p.x - cam.width / 2),
    y = Math.abs(p.y - cam.height / 2);
  if (Math.hypot(Math.max(0, x - cam.width / 2), Math.max(0, y - cam.height / 2)) > r + 2) return;
  if (Math.hypot(x + cam.width / 2, y + cam.height / 2) < r - 2) {
    if (fill) box(c, 0, 0, cam.width, cam.height, fill);
    return;
  }
  ring(c, p, r, color, fill);
}

function ground(c: Pen, cam: Camera, v: View) {
  const { stations, zones, fog, radius } = v.map;
  const s = cam.scale;
  const corner = cam.project({ x: -radius, y: -radius }),
    size = fog.tile * s;
  for (
    let y = Math.max(0, Math.floor(-corner.y / size));
    y < fog.seen.length && corner.y + y * size <= cam.height;
    y++
  )
    for (const r of fog.seen[y].matchAll(/0+/g))
      box(
        c,
        corner.x + r.index! * size,
        corner.y + y * size,
        r[0].length * size + 0.5,
        size + 0.5,
        '#030918bd',
      );
  c.setLineDash([8, 7]);
  for (const [id, z] of Object.entries(zones)) {
    const center = cam.project(z);
    const color = +id === v.seat ? mint : coral;
    boundary(c, cam, center, z.radius * s, color + '80', color + '08');
    if (z.radius * s >= 50 && z.radius * s < cam.height)
      print(
        c,
        center.x,
        center.y - z.radius * s + 14,
        +id === v.seat ? 'Protected zone' : v.corps[+id].name,
        color,
        lettering.grid,
      );
  }
  for (const depot of stations) {
    boundary(c, cam, cam.project(depot), (depot.radius + BOT_RANGE) * s, '#82eaf868');
    boundary(c, cam, cam.project(depot), depot.safe * s, mint + '80');
  }
  boundary(c, cam, cam.project({ x: 0, y: 0 }), radius * s, '#e3e5f2c4');
  if (v.map.reach) boundary(c, cam, cam.project({ x: 0, y: 0 }), v.map.reach * s, '#e3e5f266');
  c.setLineDash([]);
}
const fleetBlue = '#9ac6e4';
function path(c: Pen, cam: Camera, p: Point, end: Point, color: string, secondary = false) {
  const a = cam.project(p),
    b = cam.project(end);
  c.setLineDash(secondary ? [5, 5] : [9, 5]);
  line(c, ink, secondary ? 3 : 4.5, a.x, a.y, b.x, b.y);
  line(c, color, secondary ? 1.5 : 2.5, a.x, a.y, b.x, b.y);
  c.setLineDash([]);
}
function stopNumber(c: Pen, center: Point, index: number, color: string, radius: number) {
  ring(c, center, radius, color, ink);
  print(c, center.x, center.y, String(index), color, lettering.grid);
}
function ghost(c: Pen, cam: Camera, s: OwnShipView, t: Course, prev: Point, active: boolean) {
  const color = active ? brass : frost;
  path(c, cam, prev, t, color);
  const angle = t.heading === null ? Math.atan2(t.y - prev.y, t.x - prev.x) : toRadians(t.heading);
  const center = cam.project(t),
    px = cam.scale * CELL;
  const r = clamp(cam.scale * s.radius, 15, Math.hypot(cam.width, cam.height));
  if (!onScreen(cam, center, r + 24)) return;
  c.save();
  c.translate(center.x, center.y);
  c.rotate(angle);
  if (px >= 2 && (active || r > 22)) {
    c.save();
    c.translate(-s.pivot.x * cam.scale, -s.pivot.y * cam.scale);
    const all = Object.values(s.modules);
    for (const m of all) {
      tint(c, m, px, color + '33', all);
      outline(c, m, px, color, true, all);
    }
    c.restore();
  }
  const tip = clamp(r + 6, 26, 80);
  line(c, color, 3, 0, 0, tip, 0, tip - 7, 6);
  line(c, color, 3, tip, 0, tip - 7, -6);
  c.restore();
}
function numbers(c: Pen, cam: Camera, s: OwnShipView, first: number, selected: boolean) {
  for (let i = first; i < s.route.length; i++) {
    const center = cam.project(s.route[i]);
    if (onScreen(cam, center, 12)) stopNumber(c, center, i + 1, selected ? frost : fleetBlue, selected ? 11 : 9);
  }
}

export function roomAt(s: ShipView, pose: Pose, p: Point) {
  const local = toHull(pose, s.pivot, p);
  const hit = [...Object.entries(s.modules), ...Object.entries(s.own ? s.ghosts : {})].find(([, m]) =>
    contains(m, { x: local.x / CELL, y: local.y / CELL }),
  );
  return hit ? +hit[0] : undefined;
}

/** Pixels to a cell from which a finger finds single rooms. */
const TAP = 13;
/** Over the room that a ship has orders to attack. */
function crosshair(c: Pen, m: Placed, px: number, among: readonly Placed[]) {
  const { x, y, w, h } = boxOf(m);
  outline(c, m, px, coral, false, among);
  const p = { x: (x + w / 2) * px, y: (y + h / 2) * px },
    r = clamp((Math.min(w, h) * px) / 2, 7, 22);
  for (const [color, width] of [['#1a0d12', 4.5], [coral, 2]] as const) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.arc(p.x, p.y, r * 0.6, 0, TAU);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      c.moveTo(p.x + dx * r * 0.35, p.y + dy * r * 0.35);
      c.lineTo(p.x + dx * r, p.y + dy * r);
    }
    c.stroke();
  }
}

export class Belt {
  readonly cam = new Camera();
  private passengerHits: { p: Point; ship: number; person: number }[] = [];
  private hits: { p: Point; r: number; pick: Picked; pose?: Pose; sighting?: number }[] = [];
  private labels: { x: number; y: number; w: number }[] = [];
  /** At belt scale show one named list instead of a single surviving depot label. */
  groupedDepots = false;
  readonly resolution = new CanvasResolution();
  private deck = new DeckLayer();
  private bays = new BayChanges();
  private bolts = new Bolts();
  private cameraKey: string;
  /** The whole ship was fitted to the screen, and is again when the screen changes. */
  private centered = false;
  private watch?: Watch;
  private tracking = new Tracking(this.cam, matchMedia('(prefers-reduced-motion: reduce)').matches);
  /** Two things that were brought into view together, and are again when a panel opens. */
  private pair?: { of: [Around, Around]; center: Point };
  constructor(
    readonly el: HTMLCanvasElement,
    private session: BeltSession,
    /** Covers what the controls leave free. It has the size, and nothing in it. */
    private free?: HTMLElement,
  ) {
    const v = session.view!;
    this.cameraKey = 'belt-foundry.camera.' + JSON.stringify([v.match, v.seat]);
    this.resize();
  }
  resize(state?: SceneState) {
    const { cam, el } = this;
    cam.width = el.clientWidth;
    cam.height = el.clientHeight;
    const { free } = this;
    const { right, bottom } = cam;
    const pair = this.pair?.center === cam.center ? this.pair.of : undefined;
    if (free) cam.cover(Math.max(0, cam.width - free.clientWidth), Math.max(0, cam.height - free.clientHeight));
    const { map } = this.session.view!;
    // The colony lies far outside the belt, and all of the way there is on the largest map.
    cam.min = Math.min(cam.wide, cam.high) / ((map.reach ?? map.radius) * 2.25);
    cam.max = 180 / CELL;
    if (this.centered && state?.follow) {
      this.fit(this.session.view!.ships[state.ship]);
      return;
    }
    cam.scale = clamp(cam.scale, cam.min, cam.max);
    if (!state) return;
    if (pair && !state.follow) {
      if (cam.right > right || cam.bottom > bottom) this.both(...pair);
      else this.pair!.center = cam.center;
      return;
    }
    const subject = this.subject(state);
    // Opening a contact sheet on a narrow phone can cover the ship completely.
    // Keep the newly selected hull in reach of a pinch without locking at map scale.
    if (subject && this.watch && state.beside && !state.follow && cam.right > right) {
      const { x, y } = cam.project(subject.middle);
      if (x > cam.wide - 44 && x <= cam.width && y >= 0 && y <= cam.height) cam.center = { ...subject.middle };
    }
    this.tracking.covered(state, subject, this.mayFollow(state));
  }
  private poseOf(id: number, now = performance.now()): Pose | undefined {
    const { session } = this;
    const v = session.view!;
    return (!session.pause && session.poses.at(id, now)) || v.ships[id] || v.rocks[id];
  }
  /** Selecting a contact changes the camera, never the ship receiving commands. */
  inspect(state: SceneState, hit?: Picked) {
    const previous = this.watch;
    let subject: Subject | undefined;
    if (hit?.kind === 'ship') {
      const ship = this.session.view!.ships[hit.id];
      if (!ship) return;
      // Selecting another room on this hull keeps the zoom anchor or a deliberate pan.
      if (ship.own) {
        if (!previous && hit.id === state.ship) return;
        this.watch = undefined;
      } else {
        if (previous?.kind === 'ship' && previous.id === hit.id && previous.sighting === ship.sighting) return;
        this.watch = { kind: 'ship', id: hit.id, sighting: ship.sighting, own: false };
      }
      subject = subjectOf(ship, this.poseOf(hit.id)!);
    } else if (hit?.kind === 'freighter' || hit?.kind === 'factory') {
      if (previous?.kind === hit.kind && previous.id === hit.id) return;
      this.watch = hit;
      subject = this.subject(state);
    } else {
      if (!previous) return;
      this.watch = undefined;
    }
    this.centered = false;
    this.tracking.select(state, subject);
  }
  /** Never substitute the pilot, a remembered contact or a cached pose for a lost target. */
  checkTarget(state: SceneState) {
    const w = this.watch;
    if (!w) return;
    const v = this.session.view!;
    if (w.kind === 'ship') {
      const ship = v.ships[w.id];
      if (ship && ship.own === w.own && ship.sighting === w.sighting) return;
    } else if (w.kind === 'freighter' ? v.freighters?.[w.id] : v.factories?.[w.id]) return;
    if (state.focus?.kind === w.kind && state.focus.id === w.id) state.focus = undefined;
    this.watch = undefined;
    this.tracking.select(state);
  }
  private mayFollow(state: SceneState) {
    return !state.steady || !!(state.aiming && this.watch);
  }
  private subject(state: SceneState, now = performance.now()): Subject | undefined {
    const v = this.session.view!, watch = this.watch;
    if (!watch) {
      const ship = v.ships[state.ship];
      return ship?.own ? subjectOf(ship, this.poseOf(state.ship, now)!) : undefined;
    }
    this.checkTarget(state);
    if (!this.watch) return;
    if (watch.kind === 'ship') return subjectOf(v.ships[watch.id], this.poseOf(watch.id, now)!);
    if (watch.kind === 'factory') {
      const factory = v.factories![watch.id];
      return { middle: factory, span: factory.radius * 2 };
    }
    return { middle: placeOf(v.freighters![watch.id], v.map, this.tick(now)), span: FREIGHTER * CELL };
  }
  private tick(now: number) {
    const { tick } = this.session.view!;
    return this.session.pause ? tick : clamp(this.session.poses.time(now), tick - 3, tick + 1);
  }
  /** The middle of the view closest to this one that has the whole room beside the panel about it. */
  private beside({ ship, pose }: ReturnType<typeof subjectOf>, room: Placed, center: Point): Point {
    const { cam } = this;
    const { w, h } = boxOf(room);
    const { x, y } = cam.project(toWorld(pose, ship.pivot, centreOf(room)), center);
    const rim = (Math.max(w, h) * CELL * cam.scale) / 2 + 10;
    const into = (n: number, size: number) => clamp(n, Math.min(rim, size * 0.4), size - Math.min(rim, size * 0.4));
    return { x: center.x + (x - into(x, cam.wide)) / cam.scale, y: center.y + (y - into(y, cam.high)) / cam.scale };
  }
  /** The view moves by itself. While the match stands still nothing else would draw it. */
  get gliding() {
    return this.tracking.gliding;
  }
  /** The player pushed the map. */
  pushed(state: SceneState) {
    this.tracking.release(state);
    this.dropAutomatic();
  }
  private dropAutomatic() {
    if (this.watch?.kind === 'ship' && this.watch.automatic) this.watch = undefined;
  }
  /** Pinching a hull needs no prior tap. Only consider current seat-visible
   * ships, in the uncovered center of the map, at their drawn positions. */
  private zoomTarget(state: SceneState): { subject?: Subject; watch?: Watch } {
    if (state.follow || this.watch || (state.steady && !state.aiming))
      return { subject: this.subject(state) };
    const { cam } = this;
    let nearest = Math.min(cam.wide, cam.high) * 0.2 / cam.scale;
    let subject: Subject | undefined, watch: Watch | undefined;
    const now = performance.now();
    for (const [key, ship] of Object.entries(this.session.view!.ships)) {
      const id = +key;
      const pose = this.poseOf(id, now)!;
      if (distance(cam.center, pose) > nearest + ship.radius) continue;
      const candidate = subjectOf(ship, pose);
      const off = distance(cam.center, candidate.middle);
      if (off > nearest) continue;
      nearest = off;
      subject = candidate;
      watch = id === state.ship ? undefined : { kind: 'ship', id, sighting: ship.sighting, own: ship.own, automatic: true };
    }
    return { subject: subject ?? this.subject(state), watch };
  }
  /** Fingers or a wheel change the size. */
  resizing(state: SceneState, target = this.zoomTarget(state), sight = 0) {
    this.centered = false;
    const may = this.mayFollow(state) || !!(state.aiming && target.watch);
    this.tracking.resizing(state, target.subject, may, sight);
    // Commit a camera target only after the normal size and visibility
    // thresholds engage. The pilot and any pending command are unchanged.
    if (state.follow && target.watch) this.watch = target.watch;
    if (!state.follow) this.dropAutomatic();
  }
  settle(state: SceneState, moved?: number) {
    this.tracking.settle(state, this.subject(state), moved);
    if (!state.follow) this.dropAutomatic();
  }
  /** Something other than the ship is selected, or an order is pointed at. */
  suspend(state: SceneState, why: 'selection' | 'order') {
    this.tracking.suspend(state, why);
  }
  /** Back to the ship, unless the player pushed the map away meanwhile. */
  back(state: SceneState) {
    if (!state.steady) this.tracking.back(state, this.subject(state));
  }
  save(id: number, follow: boolean) {
    const { scale, center } = this.cam;
    try {
      localStorage.setItem(
        this.cameraKey,
        JSON.stringify({ id, follow: follow && !this.watch, scale, center, centered: this.centered }),
      );
    } catch {}
  }
  restore(state: SceneState) {
    try {
      const { id, follow, scale, center, centered } = JSON.parse(
        localStorage.getItem(this.cameraKey) ?? 'null',
      );
      if (!this.session.view!.ships[id]?.own || ![scale, center.x, center.y].every(Number.isFinite))
        return false;
      this.cam.scale = clamp(scale, this.cam.min, this.cam.max);
      this.cam.center = center;
      state.ship = id;
      state.follow = !!follow;
      if (follow && centered) this.fit(this.session.view!.ships[id]);
      return true;
    } catch {
      return false;
    }
  }
  /** One step of a button, around the middle. A ship that was in sight before is meant, even if this step pushes it out. */
  zoom(factor: number, state: SceneState) {
    const { cam, tracking } = this;
    const target = factor > 1 ? this.zoomTarget(state) : { subject: this.subject(state) };
    const { subject } = target;
    const sight = subject && frameOf(cam, subject).seen;
    const center = subject && (state.follow ? tracking.middleOf(subject) : subject.middle);
    // The contact sheet may now cover the point that was tapped. The + button
    // brings a visible selection into the free area. Pinches keep their own anchor.
    const at = subject && this.watch && this.mayFollow(state) && !state.follow && factor > 1 && cam.project(subject.middle);
    if (at && at.x >= 0 && at.x <= cam.width && at.y >= 0 && at.y <= cam.height) cam.zoom(factor, at, cam.middle);
    else cam.zoom(factor);
    this.resizing(state, target, sight);
    tracking.settle(state, subject, 0, center);
    if (!state.follow) this.dropAutomatic();
  }
  fit(s?: ShipView) {
    this.watch = undefined;
    this.centered = !!s;
    this.tracking.jump();
    const cam = this.cam;
    cam.scale = cam.min;
    cam.center = { x: 0, y: 0 };
    if (!s) return;
    cam.center = subjectOf(s, s).middle;
    // Only the initial view and Center fit the controls. Never pull a manual zoom back out.
    // Measure on fit/resize, not on animation frames. A side sheet already excludes its width.
    const frame = this.free?.parentElement;
    const tools = frame?.querySelector('.tools')?.getBoundingClientRect();
    const stores = frame?.querySelector('.stores')?.getBoundingClientRect();
    const left = this.el.getBoundingClientRect().left;
    const rail = tools?.width ? tools.right - left : 0;
    const stock = stores?.width && !frame?.classList.contains('inspecting') ? left + cam.wide - stores.left : 0;
    const parts = partsOf(s);
    const span = Math.max(rail, stock) + 6;
    const room = Math.min(span, cam.wide * 0.31);
    const scale = wholeScale(cam, parts, s.heading, room);
    // Keep the full label on short hulls. The icon retains its name, lock and tap target.
    const compact = wholeScale(cam, parts, s.heading, rail + 132) < scale;
    this.free?.classList.toggle('compact-tools', compact);
    cam.scale = clamp(Math.min(74 / CELL, scale), cam.min, cam.max);
  }
  /** Whether a finger can find the rooms of this ship on the screen as it is. */
  reachable(s: ShipView) {
    const { x, y } = this.cam.project(s);
    return this.cam.scale * CELL > TAP && x > 0 && x < this.cam.wide && y > 0 && y < this.cam.high;
  }
  /** Brings a ship so close that a finger finds its rooms, even one that is larger than the screen. */
  close(state: SceneState, id: number) {
    this.fit(this.session.view!.ships[id]);
    this.inspect(state, { kind: 'ship', id });
    state.follow = true;
    this.centered = false;
    this.cam.scale = Math.max(this.cam.scale, (TAP + 5) / CELL);
  }
  /** Two things as large as the free part of the map can show them together. */
  both(a: Around, b: Around) {
    const { cam } = this;
    this.centered = false;
    const reach = a.radius + b.radius;
    const along = (size: number, d: number) => (size - 2 * Math.min(44, size * 0.2)) / (Math.abs(d) + reach);
    cam.center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    cam.scale = clamp(Math.min(along(cam.wide, a.x - b.x), along(cam.high, a.y - b.y)), cam.min, cam.max);
    this.pair = { of: [a, b], center: cam.center };
  }
  /** Fit the working side of a rock, or all of it, and the hull, including the EVA path. */
  frameWork(s: ShipView, rock: Point & { radius: number }, whole = false) {
    const { cam } = this;
    this.tracking.jump();
    const dx = rock.x - s.x,
      dy = rock.y - s.y;
    const length = Math.hypot(dx, dy);
    const edge = length && !whole ? Math.max(0, 1 - (rock.radius * 0.65) / length) : 1;
    const wide = whole ? 2 * Math.max(s.radius, rock.radius) : 0;
    cam.center = { x: s.x + dx * edge * 0.5, y: s.y + dy * edge * 0.5 };
    cam.scale = clamp(
      Math.min(
        (cam.wide * 0.83) / (Math.abs(dx) * edge + (wide || 2 * s.radius)),
        (cam.high * 0.95) / (Math.abs(dy) * edge + (wide || 1.1 * s.radius)),
      ),
      cam.min,
      cam.max,
    );
  }
  pick(p: Point): Picked | undefined {
    const v = this.session.view!;
    let best: Picked | undefined,
      dist = Infinity;
    // At deck scale a tap on an owner figure opens its needs. The rest of the room stays tappable.
    for (const h of this.passengerHits) {
      const d = distance(p, h.p);
      if (d <= Math.min(22, this.cam.scale * CELL * 0.38) && d < dist && v.colony?.people[h.person]) {
        best = { kind: 'ship', id: h.ship, person: h.person };
        dist = d;
      }
    }
    if (best) return best;
    for (const h of this.hits) {
      const d = distance(p, h.p);
      if (d > Math.max(22, h.r)) continue;
      if (h.pick.kind === 'ship' && v.ships[h.pick.id]?.sighting !== h.sighting) continue;
      if (h.pick.kind === 'ship' && h.pose && this.cam.scale * CELL > TAP) {
        const module = roomAt(v.ships[h.pick.id], h.pose, this.cam.world(p));
        if (module !== undefined) return { ...h.pick, module };
        if (d > 22) continue;
      }
      if (d < dist) {
        best = h.pick;
        dist = d;
      }
    }
    return best;
  }
  private tag(c: Pen, p: Point, r: number, text: string, color: string) {
    const at = this.label(p, r, text);
    if (at) print(c, at.x, at.y, text, color, lettering.grid);
  }
  private shipLabel(c: Pen, v: View, id: number, p: Point, r: number, color: string, target: boolean) {
    const s = v.ships[id];
    const owner = s.own ? 'You' : company(v, s.owner);
    const name = visibleName(v, id)!;
    // Keep an owner's short label when adjacent ships compete for room.
    // A focused hull can extend beyond the screen at room zoom.
    for (const text of owner && !target && r < 8 ? [owner] : owner ? [name, owner] : [name]) {
      const size = target ? lettering.label : lettering.grid;
      c.font = deckFont(size, false);
      const w = Math.ceil(c.measureText(text).width / 2) + 6;
      const x = clamp(p.x, w, this.cam.wide - w);
      if (Math.abs(x - p.x) > Math.max(28, r)) continue;
      const gap = Math.max(11, r) + 11;
      const ys = [p.y + gap, p.y - gap];
      if (target) ys.push(clamp(p.y + gap, 26, this.cam.high - 11));
      for (const y of ys) {
        if (y < 10) continue;
        if (!this.label({ x, y: y - 11 }, 0, text, w)) continue;
        if (target) box(c, x - w, y - 9, 2 * w, 18, '#05111eee', 5);
        return print(c, x, y, text, color, size);
      }
    }
  }
  /** Keeps the place for a name under something, unless another name is there or it is not on the screen. */
  private label(p: Point, r: number, text: string, w = textWidth(text)): Point | undefined {
    const x = p.x,
      y = p.y + r + 11;
    if (
      x - w < 0 ||
      x + w > this.cam.wide ||
      y > this.cam.high - 7 ||
      this.labels.some((b) => Math.abs(b.x - x) < b.w + w && Math.abs(b.y - y) < 17)
    )
      return;
    this.labels.push({ x, y, w });
    return { x, y };
  }
  /** Everybody knows where it is and how far its bolts go, long before they see one. Returns what comes over the rocks, and what over everything. */
  private quasar(c: Pen, v: View, tick: number): [overRocks?: () => void, overAll?: () => void] {
    const { quasar } = v.map;
    if (!quasar) return [];
    const { cam } = this;
    const at = cam.project(quasar),
      size = Math.max(LEAST, quasar.radius * cam.scale),
      r = quasar.reach * cam.scale;
    const danger = () => drawDanger(c, at, r, cam.width, cam.height);
    // From far away there is no room for words inside. They go beside the ring, where no station or ship is.
    const small = r < WORDS,
      text = small ? 'Quasar bolts' : 'Bolts reach this far',
      half = textWidth(text);
    if (!small) danger();
    if (onScreen(cam, at, size)) drawDisc(c, at, size, tick);
    const [w, h] = small ? [r + half, r + 11] : [r - half - 12, r - 20];
    const far = distance(at, cam.middle);
    // On a large ring first where it is nearest to the middle of the view.
    const sides = [...(small || far < r / 2 ? [] : [[(cam.middle.x - at.x) / far, (cam.middle.y - at.y) / far]]), [0, 1], [0, -1], ...(small ? [[1, 0], [-1, 0]] : [[-1, 0], [1, 0]])];
    const others = small ? [...v.map.stations, ...Object.values(v.ships)].map((o) => cam.project(o)) : [];
    const free = (p: Point) => Math.min(20, ...others.map((o) => Math.hypot(Math.max(0, Math.abs(o.x - p.x) - half), o.y - p.y)));
    const spots = sides
      .map(([x, y]) => ({ x: at.x + x * w, y: at.y + y * h }))
      .filter(({ x, y }) => x > half && x < cam.wide - half && y > 10 && y < cam.high - 10);
    const name = small ? undefined : this.label(at, size, 'Quasar');
    // The best side where no other name is.
    let words: Point | undefined;
    for (const { x, y } of spots.sort((a, b) => free(b) - free(a))) if ((words = this.label({ x, y: y - 11 }, 0, text))) break;
    const write = (p: Point | undefined, text: string) => p && print(c, p.x, p.y, text, rose, lettering.grid);
    return [
      () => {
        // There the marks of the ore are larger than the rocks, and would hide the ring.
        if (small) danger();
        write(words, text);
      },
      () => write(name, 'Quasar'),
    ];
  }
  /** Where the view is for this picture. */
  private look(state: SceneState, now: number) {
    const { tracking } = this;
    const subject = state.follow ? this.subject(state, now) : undefined;
    let middle = subject && tracking.middleOf(subject);
    const { focus } = state;
    if (subject?.ship && state.beside && focus?.kind === 'ship' && focus.id === (this.watch?.id ?? state.ship) && focus.module !== undefined) {
      const room = subject.ship.modules[focus.module] ?? (subject.ship.own ? subject.ship.ghosts[focus.module] : undefined);
      if (room) middle = this.beside(subject, room, middle!);
    }
    tracking.step(middle, now);
  }
  draw(state: SceneState, now: number, allowDepotList = false) {
    const { cam, session } = this;
    const c = surface(this.el, cam, this.resolution.limit);
    const v = session.view!;
    this.hits = [];
    this.passengerHits.length = 0;
    this.labels = [];
    const tick = this.tick(now);
    const pose = (id: number) => (!session.pause && session.poses.at(id, now)) || v.ships[id] || v.rocks[id];
    this.bays.sample(v);
    const selected = v.ships[state.ship];
    const pilot = selected?.own ? selected : undefined;
    const contact = pilot && miningContact(pilot);
    this.look(state, now);
    ground(c, cam, v);
    // The names of the stations have their places first. The words at the quasar can go to another side of it.
    this.groupedDepots = allowDepotList && !!pilot && !v.practice && !v.result && v.map.stations.some((a, i, map) =>
      !a.colony && map.some((b, j) => i < j && !b.colony && distance(a, b) * cam.scale < 76));
    const stations = v.map.stations.flatMap((station, i) => {
      const depot = cam.project(station),
        r = Math.max(7, station.radius * cam.scale),
        name = stationName(v, i);
      return onScreen(cam, depot, r) ? [{ i, depot, r, name, p: this.groupedDepots && !station.colony ? undefined : this.label(depot, r, name) }] : [];
    });
    const [overRocks, overAll] = this.quasar(c, v, tick);
    const depots: (() => void)[] = [];
    for (const { i, depot, r, name, p } of stations) {
      if (v.map.stations[i].colony) townArt(c, depot.x, depot.y, r, v.colony!.town, tick);
      else depotArt(c, depot.x, depot.y, r);
      if (cam.scale * CELL >= PEOPLE)
        for (const f of waitingAt(v, i, tick)) {
          const at = cam.project(f);
          drawPerson(c, f, at.x, at.y, cam.scale * CELL);
        }
      if (state.focus?.kind === 'depot' && state.focus.station === i) ring(c, depot, r + 4, brass);
      const write = () => p && print(c, p.x, p.y, name, brass, lettering.grid);
      // The ring around the quasar can go through it.
      if (overRocks) depots.push(write);
      else write();
      this.hits.push({ p: depot, r, pick: { kind: 'depot', station: i } });
    }
    const px = cam.scale * CELL;
    const looked = (kind: string, id: number) => state.focus?.kind === kind && 'id' in state.focus && state.focus.id === id;
    for (const works of factoriesOf(v)) {
      const p = cam.project(works),
        r = Math.max(14, works.radius * cam.scale);
      // From far away it would only cover its station.
      if (px < 0.6 || !onScreen(cam, p, r + 40)) continue;
      const long = 2 * works.radius * cam.scale,
        angle = toRadians(works.heading);
      if (works.modules && works.pivot && long >= 16) {
        const parts = Object.values(works.modules),
          skin = skinFor(parts);
        c.save();
        c.translate(p.x, p.y);
        c.rotate(angle);
        c.translate(-works.pivot.x * cam.scale, -works.pivot.y * cam.scale);
        // A wide ivory edge and a wash of it over the rooms: at no distance does it look like a company's ship.
        const edge = Math.max(2, 0.34 * px);
        for (const m of parts) {
          const { x, y, w, h } = boxOf(m);
          if (m.type !== 'wedge') box(c, x * px - edge, y * px - edge, w * px + 2 * edge, h * px + 2 * edge, NEUTRAL, edge);
        }
        underbody(c, skin, px, NEUTRAL);
        for (const m of parts) room(c, m, px, m);
        doors(c, skin, px);
        rim(c, skin, px);
        for (const m of parts) tint(c, m, px, NEUTRAL + '4d', parts);
        c.restore();
      } else factory(c, p.x, p.y, long, angle, tick);
      if (long >= 20) shopSign(c, p.x, p.y, long, angle, works.makes);
      if (looked('factory', works.id)) ring(c, p, r + 4, brass);
      this.tag(c, p, r * 0.75, works.name, NEUTRAL);
      this.hits.push({ p, r, pick: { kind: 'factory', id: works.id } });
    }
    for (const [key, d] of Object.entries(v.rocks)) {
      const id = Number(key),
        body = d.live ? pose(id) : d,
        p = cam.project(body),
        r = d.radius * cam.scale;
      if (!onScreen(cam, p, r + 20)) continue;
      this.hits.push({ p, r, pick: { kind: 'site', id }, pose: body });
      const chosen = state.focus?.kind === 'site' && state.focus.id === id;
      if (r >= 5) asteroid(c, d, p, body, px, chosen);
      else disc(c, p.x, p.y, Math.max(2, r), d.live ? '#8e8398' : '#5d6079');
      if (chosen && (px < 3 || r < 5)) ring(c, p, r + 4, brass);
      if (d.ores.length && r < 25) {
        for (const [i, g] of d.ores.slice(0, 3).entries())
          packet(c, g, p.x + (i - (Math.min(3, d.ores.length) - 1) * 0.5) * 9, p.y, d.live ? 12 : 10);
      }
      if (!state.blueprint && (chosen || r >= 9)) {
        const names = d.ores.map(
          (g) =>
            GOOD_INFO[g].name.replace(r > 24 ? '' : ' ore', '') +
            (d.live && d.stock ? ' ' + (d.stock[g] ?? 0) : ' ?'),
        );
        this.tag(
          c,
          p,
          r,
          (d.ship ? 'Wreck of ' + d.ship.name : names.join(' · ') || (d.kind === 'wreck' ? 'Wreck' : 'Rock')) + (d.due === undefined ? '' : ' · expected here'),
          d.ship ? brass : d.ores.length && d.live ? hue(d.ores[0]) : trim,
        );
      }
    }
    overRocks?.();
    for (const write of depots) write();
    for (const pile of Object.values(v.piles)) {
      const p = cam.project(pileAt(pile, tick));
      if (px < 0.6 || !onScreen(cam, p, 20)) continue;
      const size = clamp(px * 0.565, 7, 54);
      packet(c, pile.good, p.x, p.y, size);
      if (px > 27) print(c, p.x + size * 0.55, p.y + size * 0.44, String(pile.n), brass, lettering.grid);
    }
    for (const [id, contact] of Object.entries(v.contacts))
      if (!v.ships[+id]) {
        const p = cam.project(contact);
        c.setLineDash([3, 4]);
        ring(c, p, 8, trim);
        c.setLineDash([]);
        this.tag(c, p, 8, contact.name + ' ?', trim);
      }
    // Only a pilot's own live flight orders are visible. Start at the hull
    // once a drill has reached its rock, keeping Flight orders' numbering.
    const others: { ship: OwnShipView; first: number }[] = [];
    for (const [key, ship] of Object.entries(v.ships)) {
      if (!ship.own || ship === pilot || !ship.route.length) continue;
      const first = miningContact(ship) ? 1 : 0;
      let from: Point = pose(+key);
      for (let i = first; i < ship.route.length; i++) {
        path(c, cam, from, ship.route[i], fleetBlue + 'bd', true);
        from = ship.route[i];
      }
      others.push({ ship, first });
    }
    let prev: Point = pose(state.ship);
    if (pilot) {
      // Draw only this pilot's suspended course. It never changes the
      // origin or the numbering of the active orders and placement preview.
      let paused = prev;
      for (const w of pilot.combat?.paused?.route ?? []) {
        path(c, cam, paused, w, brass, true);
        paused = w;
      }
      pilot.route.forEach((t, i) => {
        if (i === 0 && contact) return;
        ghost(c, cam, pilot, t, prev, false);
        prev = t;
      });
    }
    // Crossing paths must never paint over a stop number.
    for (const { ship, first } of others) numbers(c, cam, ship, first, false);
    if (pilot) {
      pilot.combat?.paused?.route.forEach((w, i) => {
        const p = cam.project(w);
        if (onScreen(cam, p, 15)) {
          ring(c, p, 14, brass, ink);
          print(c, p.x, p.y, 'Ⅱ' + (i + 1), brass, lettering.grid);
        }
      });
      numbers(c, cam, pilot, contact ? 1 : 0, true);
      if (state.blueprint) {
        const origin = cam.project(pose(state.ship));
        ring(c, origin, BOT_RANGE * cam.scale, mint, mint + '12');
        if (state.goal) {
          const p = cam.project(state.goal),
            pivot = pivotOf(state.blueprint);
          c.save();
          c.translate(p.x, p.y);
          c.rotate(toRadians(state.goal.heading ?? pilot.heading));
          c.translate(-pivot.x * cam.scale, -pivot.y * cam.scale);
          c.globalAlpha = 0.88;
          for (const m of state.blueprint) room(c, m, px);
          doors(c, skinFor(state.blueprint), px);
          for (const m of state.blueprint) outline(c, m, px, brass, true, state.blueprint);
          c.restore();
          const { w, h } = boundsOf(state.blueprint);
          const radius = (Math.hypot(w, h) * px) / 2 + 4;
          c.setLineDash([6, 4]);
          ring(c, p, radius, brass);
          c.setLineDash([]);
          const y = p.y + radius + 13 > cam.high - 9 ? p.y - radius - 13 : p.y + radius + 13;
          print(c, p.x, y, state.blueprintName || 'New hull', brass, lettering.label);
        }
      } else if (state.goal) {
        ghost(
          c,
          cam,
          pilot,
          state.goal,
          state.queue ? prev : pose(state.ship),
          true,
        );
        stopNumber(c, cam.project(state.goal), state.queue ? pilot.route.length + 1 : 1, brass, 11);
      }
    }
    // Show the preview at the ship or its destination. An inspected gun also shows its own reach.
    const chosen = pilot && state.focus?.kind === 'ship' && state.focus.id === state.ship ? pilot.modules[state.focus.module ?? -1] : undefined;
    const coverage = coverageMode(!!state.aiming, state.beside ? chosen : undefined);
    if (pilot && !state.blueprint && coverage && px >= 0.4) {
      const { goal } = state;
      const now = pose(state.ship);
      const start = goal && state.queue && !(contact && pilot.route.length === 1) ? (pilot.route.at(-1) ?? now) : now;
      const turn = !goal ? toRadians(now.heading) : goal.heading === null ? Math.atan2(goal.y - start.y, goal.x - start.x) : toRadians(goal.heading);
      const at = cam.project(goal ?? now);
      c.save();
      c.translate(at.x, at.y);
      c.rotate(turn);
      c.translate(-pilot.pivot.x * cam.scale, -pilot.pivot.y * cam.scale);
      drawCoverage(c, Object.values(pilot.modules), { x: pilot.pivot.x / CELL, y: pilot.pivot.y / CELL }, px, turn, coverage);
      c.restore();
    }
    const bots = crew(v, tick);
    const people = px >= PEOPLE ? figures(v, tick, pose) : [];
    const { hit, hot } = flashes(v.shots, tick);
    for (const [key, ship] of Object.entries(v.ships)) {
      const id = +key,
        where = pose(id),
        p = cam.project(where),
        rad = ship.radius * cam.scale;
      if (!onScreen(cam, p, rad + 35)) continue;
      this.hits.push({ p, r: rad, pick: { kind: 'ship', id }, pose: where, sighting: ship.sighting });
      const active = state.ship === id,
        color = active ? mint : ship.own ? frost : coral;
      const angle = toRadians(where.heading);
      const pieces = Object.values(ship.modules);
      c.save();
      c.translate(p.x, p.y);
      c.rotate(angle);
      if (rad < 8) {
        poly(c, color, 8, 0, -6, -6, -4, 0, -6, 6);
      } else {
        c.translate(-ship.pivot.x * cam.scale, -ship.pivot.y * cam.scale);
        const skin = skinFor(pieces);
        const focus = state.focus?.kind === 'ship' && state.focus.id === id ? state.focus.module : undefined;
        const paint = (pen: Pen) => {
          underbody(pen, skin, px, color);
          for (const [mid, m] of Object.entries(ship.modules)) room(pen, m, px, m, focus === +mid, px >= 6);
          doors(pen, skin, px);
          rim(pen, skin, px);
        };
        // Focus outlines, damage and aimed weapons change independently of
        // layout. Draw directly whenever they should be visible.
        if (active && focus === undefined && pieces.every((m) => m.health === 100 && m.aim === undefined))
          this.deck.draw(c, skin, px, paint, ship.own && !!ship.life?.berths);
        else paint(c);
        const aboard = bots.filter((a) => a.b.ship === id);
        if (px >= 6)
          for (const [key, m] of Object.entries(ship.modules)) {
            actuate(c, m, px, tick, aboard, hot.get(+key));
            const scorch = hit.get(+key);
            if (scorch?.ship === id) {
              if (scorch.strength) hitMetal(c, m, px, scorch.strength, false);
              if (scorch.shield) hitMetal(c, m, px, scorch.shield, true);
            }
          }
        else if (px >= 2) {
          for (const m of pieces) if (m.burn?.[0]) actuate(c, m, px, tick, aboard);
        }
        // Under goods, bots and signs, which stay as clear as before.
        if (active && ship.own && px >= 3 && pathsOn()) drawPaths(c, skin, px);
        if (ship.own) {
          const planned = [...pieces, ...Object.values(ship.ghosts)];
          const suits = suitsOut(v, id);
          for (const [mid, m] of Object.entries(ship.modules)) {
            readout(c, m, px, angle, tick, this.bays.get(+mid), suits.get(+mid));
            if (m.moveTo) outline(c, { ...m, ...m.moveTo }, px, brass, true, planned);
          }
          for (const m of Object.values(ship.ghosts)) {
            c.save();
            c.globalAlpha = 0.4;
            // Not part of the hull yet, whose trim gives a wedge its slope.
            if (m.type === 'wedge') {
              traceWedge(c, m, px, cellsIn(planned));
              c.clip();
            }
            room(c, m, px);
            c.restore();
            outline(c, m, px, brass, true, planned);
            if (px >= 16) siteMark(c, m, px, tick, angle);
          }
        }
        // Hull trim and the room contents must not hide selection on exterior rooms.
        const picked = focus === undefined ? undefined : ship.modules[focus];
        if (picked && ship.own) drawReach(c, picked, px, angle);
        if (picked && ship.own) drawClearance(c, picked, px, pieces);
        if (px >= 6 && picked) outline(c, picked, px, brass, false, pieces);
        if (state.aiming && !ship.own && px > TAP) for (const m of pieces) outline(c, m, px, coral, true, pieces);
        const target = state.mark?.ship === id ? ship.modules[state.mark.module] : undefined;
        if (target) crosshair(c, target, px, pieces);
        if (px >= 10)
          for (const actor of aboard) {
            const { b } = actor;
            drawBot(c, actor, b.x * px, b.y * px, px);
          }
        // Bots reach over them, and they are in front of the goods. Those who sleep are under everybody.
        for (const f of people) if (f.ship === id) {
          drawPerson(c, f, f.x * px, f.y * px, px, angle);
          if (px >= 24 && f.own && ship.own && ship.life?.berths) {
            const at = toWorld(where, ship.pivot, { x: f.x * CELL, y: f.y * CELL });
            this.passengerHits.push({ p: cam.project(at), ship: id, person: f.id });
          }
        }
        if (ship.own) {
          drawAutomation(c, ship, px, angle);
          drawSigns(c, Object.values(ship.modules), px, angle, tick);
        }
      }
      c.restore();
      if (active && px < 10) ring(c, p, Math.max(12, rad + 5), color);
      const target = !ship.own && (state.aiming || state.mark?.ship === id || looked('ship', id));
      if (px < 23 || target || !ship.own) this.shipLabel(c, v, id, p, rad, color, target);
    }
    // Above rocks and ships: it flies over everything and touches nothing.
    for (const trip of tripsOf(v)) {
      const at = placeOf(trip, v.map, tick),
        p = cam.project(at),
        r = Math.max(9, (FREIGHTER * px) / 2);
      if (!onScreen(cam, p, r + 10)) continue;
      freighter(c, p.x, p.y, FREIGHTER * px, at.angle, tick);
      const chosen = looked('freighter', trip.id);
      if (chosen) ring(c, p, r + 5, brass);
      if (chosen || px >= 2) this.tag(c, p, r, 'Freighter', NEUTRAL);
      this.hits.push({ p, r, pick: { kind: 'freighter', id: trip.id } });
    }
    if (px >= 2)
      for (const actor of bots) {
        const { b } = actor;
        if (b?.ship !== null) continue;
        const p = cam.project(b);
        drawBot(c, actor, p.x, p.y, px);
      }
    for (const f of people)
      if (f.ship === null) {
        const p = cam.project(f);
        if (onScreen(cam, p, 2 * px)) drawPerson(c, f, p.x, p.y, px);
      }
    effects(c, cam, v, tick, pose);
    this.bolts.draw(c, cam, v, tick, pose);
    overAll?.();
    // Names sit above fog but yield to ships, stations and their labels. On the
    // full Colony map the entire belt can be smaller than a single name.
    if (v.map.regions && !state.blueprint && px <= 1.1) {
      const origin = cam.project({ x: 0, y: 0 });
      const controls = this.free?.parentElement;
      const tools = controls?.querySelector('.tools')?.getBoundingClientRect();
      const stores = controls?.querySelector('.stores')?.getBoundingClientRect();
      const canvas = this.el.getBoundingClientRect();
      const compact = px < 0.22;
      const offsets = compact ? [0, -19, 19, -38, 38, -57, 57, -76, 76] : [-24, 24, -43, 43, 0, -62, 62];
      for (const region of v.map.regions) {
        const at = cam.project(region);
        if (!onScreen(cam, at, 0)) continue;
        c.font = deckFont(lettering.grid, false);
        const w = c.measureText(region.name).width / 2 + 5;
        const side = at.x < origin.x ? -1 : 1;
        const aim = compact ? at.x + side * (w + 30) : at.x;
        for (const dy of offsets) {
          const y = at.y + dy;
          const left = tools && canvas.top + y < tools.bottom + 10 ? tools.right - canvas.left : 0;
          const right = stores && canvas.top + y < stores.bottom + 10 ? stores.left - canvas.left : cam.wide;
          const x = clamp(aim, left + w, right - w);
          if (y < 10 || x < left + w || Math.abs(x - at.x) > w + 40 || this.hits.some(({ p, r }) => Math.abs(p.x - x) < w + r + 5 && Math.abs(p.y - y) < r + 13)) continue;
          if (!this.label({ x, y: y - 11 }, 0, region.name, w)) continue;
          const edge = clamp(at.x, x - w, x + w);
          if (Math.abs(edge - at.x) > 6) line(c, '#99c9da70', 1, at.x, at.y, edge, y);
          print(c, x, y, region.name, trim, lettering.grid);
          break;
        }
      }
    }
  }
}
