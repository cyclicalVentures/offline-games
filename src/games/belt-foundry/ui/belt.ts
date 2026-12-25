import {
  CELL,
  botAt,
  pileAt,
  BOT_RANGE,
  boundsOf,
  centreOf,
  toWorld,
  pivotOf,
  type Placed,
  boxOf,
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
  bot,
  box,
  disc,
  line,
  poly,
  print,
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
import { room, actuate, readout, statePin, surface, outline, CanvasResolution } from './cutaway';
import { Camera, distance, type Point } from './gestures';
import { asteroid } from './rocks';
import { contains } from './plan';

export type Picked =
  | { kind: 'ship'; id: number; module?: number }
  | { kind: 'site'; id: number }
  | { kind: 'depot' };
export type Course = Point & { heading: number | null };
export interface SceneState {
  ship: number;
  focus?: Picked;
  goal?: Course;
  blueprint?: Placed[];
  blueprintName?: string;
  queue: boolean;
  follow: boolean;
}
const TAU = Math.PI * 2;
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
  const { depot, zones, fog, radius } = v.map;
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
        12,
      );
  }
  boundary(c, cam, cam.project(depot), (depot.radius + BOT_RANGE) * s, '#82eaf868');
  boundary(c, cam, cam.project(depot), depot.safe * s, mint + '80');
  boundary(c, cam, cam.project({ x: 0, y: 0 }), radius * s, '#e3e5f2c4');
  c.setLineDash([]);
}
function depotArt(c: Pen, x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.scale(r / 100, r / 100);
  for (let i = 0; i < 8; i++) {
    c.rotate(TAU / 8);
    box(c, -7, 0, 14, 90, ink);
    box(c, -4, 0, 8, 90, '#426279');
    box(c, -33, -94, 66, 32, ink, 6);
    box(c, -29, -91, 58, 25, trim, 5);
    box(c, -26, -84, 52, 11, '#335067');
    for (let j = -24; j < 23; j += 9) box(c, j, -81, 6, 4, i % 2 ? brass : frost);
    box(c, -14, -98, 28, 8, brass);
  }
  for (const [i, color] of [ink, trim, '#32405a', ink, frost].entries()) disc(c, 0, 0, 47 - i * 7, color);
  poly(c, ink, -12, -4, 0, -12, 12, -4, 12, 9, -12, 9);
  c.restore();
}

function path(c: Pen, cam: Camera, p: Point, end: Point, color: string) {
  const a = cam.project(p),
    b = cam.project(end);
  c.setLineDash([9, 5]);
  line(c, ink, 4, a.x, a.y, b.x, b.y);
  line(c, color, 2, a.x, a.y, b.x, b.y);
  c.setLineDash([]);
}
function ghost(c: Pen, cam: Camera, s: OwnShipView, t: Course, index: number, prev: Point, active: boolean) {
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
    for (const m of Object.values(s.modules)) {
      const b = boxOf(m);
      box(c, m.x * px, m.y * px, b.w * px, b.h * px, color + '33');
      outline(c, m, px, color, true);
    }
    c.restore();
  }
  const tip = clamp(r + 6, 26, 80);
  line(c, color, 3, 0, 0, tip, 0, tip - 7, 6);
  line(c, color, 3, tip, 0, tip - 7, -6);
  c.restore();
  disc(c, center.x, center.y, 11, ink);
  ring(c, center, 11, color);
  print(c, center.x, center.y, String(index), color, 13);
}

function effects(c: Pen, cam: Camera, v: View, tick: number) {
  for (const shot of Object.values(v.shots)) {
    if (tick > shot.lands + 3 || tick < shot.fired) continue;
    const k = shot.fired === shot.lands ? 1 : clamp((tick - shot.fired) / (shot.lands - shot.fired), 0, 1);
    const from = cam.project(shot.from),
      to = cam.project(shot.to);
    const at = (n: number) => [from.x + (to.x - from.x) * n, from.y + (to.y - from.y) * n];
    const segment = [...at(shot.fired === shot.lands ? 0 : Math.max(0, k - 0.14)), ...at(k)];
    line(c, shot.result === 'shielded' ? frost : coral, 5, ...segment);
    line(c, '#fff7bb', 2, ...segment);
    if (k === 1 && shot.result === 'hit') {
      const r = 5 + (tick - shot.lands) * 3;
      disc(c, to.x, to.y, r, '#ffc226ad');
      for (let i = 0; i < 7; i++)
        line(c, brass, 2, to.x, to.y, to.x + Math.cos(i) * r * 1.7, to.y + Math.sin(i) * r * 1.7);
    }
  }
}

export function roomAt(s: ShipView, pose: Pose, p: Point) {
  const local = toHull(pose, s.pivot, p);
  const hit = [...Object.entries(s.modules), ...Object.entries(s.own ? s.ghosts : {})].find(([, m]) =>
    contains(m, { x: local.x / CELL, y: local.y / CELL }),
  );
  return hit ? +hit[0] : undefined;
}

export class Belt {
  readonly cam = new Camera();
  private hits: { p: Point; r: number; pick: Picked; pose?: Pose }[] = [];
  private labels: { x: number; y: number; w: number }[] = [];
  readonly resolution = new CanvasResolution();
  private deck = new DeckLayer();
  private cameraKey: string;
  private centered = false;
  private offset: Point = { x: 0, y: 0 };
  constructor(
    readonly el: HTMLCanvasElement,
    private session: BeltSession,
  ) {
    const v = session.view!;
    this.cameraKey = 'belt-foundry.camera.' + JSON.stringify([v.match, v.seat]);
    this.resize();
  }
  resize(state?: SceneState) {
    const { cam, el } = this;
    cam.width = el.clientWidth;
    cam.height = el.clientHeight;
    cam.min = Math.min(cam.width, cam.height) / (this.session.view!.map.radius * 2.25);
    cam.max = 180 / CELL;
    if (this.centered && state?.follow) this.fit(this.session.view!.ships[state.ship]);
    else cam.scale = clamp(cam.scale, cam.min, cam.max);
  }
  save(id: number, follow: boolean) {
    const { scale, center } = this.cam;
    try {
      localStorage.setItem(
        this.cameraKey,
        JSON.stringify({ id, follow, scale, center, centered: this.centered }),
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
  zoom(factor: number) {
    this.centered = false;
    this.cam.zoom(factor);
  }
  fit(s?: ShipView) {
    this.centered = !!s;
    const cam = this.cam;
    cam.scale = cam.min;
    cam.center = { x: 0, y: 0 };
    if (!s) return;
    const parts = [...Object.values(s.modules), ...(s.own ? Object.values(s.ghosts) : [])];
    // A ship can be long and narrow or have grown away from its original pivot.
    const { w, h } = boundsOf(parts);
    this.offset = parts.length ? pivotOf(parts) : s.pivot;
    cam.center = toWorld(s, s.pivot, this.offset);
    const angle = toRadians(s.heading);
    const c = Math.abs(Math.cos(angle)),
      d = Math.abs(Math.sin(angle));
    const size = Math.min(
      74,
      (cam.width * 0.73) / (w * c + h * d + 1),
      (cam.height * 0.88) / (w * d + h * c + 0.6),
    );
    cam.scale = clamp(size / CELL, cam.min, cam.max);
  }
  /** Fit the working side of a rock and the hull, including the EVA path. */
  frameWork(s: ShipView, rock: Point & { radius: number }) {
    const { cam } = this;
    const dx = rock.x - s.x,
      dy = rock.y - s.y;
    const length = Math.hypot(dx, dy);
    const edge = length ? Math.max(0, 1 - (rock.radius * 0.65) / length) : 1;
    cam.center = { x: s.x + dx * edge * 0.5, y: s.y + dy * edge * 0.5 };
    cam.scale = clamp(
      Math.min(
        (cam.width * 0.83) / (Math.abs(dx) * edge + 2 * s.radius),
        (cam.height * 0.95) / (Math.abs(dy) * edge + 1.1 * s.radius),
      ),
      cam.min,
      cam.max,
    );
  }
  pick(p: Point): Picked | undefined {
    const v = this.session.view!;
    let best: Picked | undefined,
      dist = Infinity;
    for (const h of this.hits) {
      const d = distance(p, h.p);
      if (d > Math.max(22, h.r)) continue;
      if (h.pick.kind === 'ship' && h.pose && v.ships[h.pick.id] && this.cam.scale * CELL > 13) {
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
    const w = text.length * 3.9 + 5;
    const x = p.x,
      y = p.y + r + 11;
    if (
      x - w < 0 ||
      x + w > this.cam.width ||
      y > this.cam.height - 7 ||
      this.labels.some((b) => Math.abs(b.x - x) < b.w + w && Math.abs(b.y - y) < 17)
    )
      return;
    this.labels.push({ x, y, w });
    print(c, x, y, text, color, 12);
  }
  draw(state: SceneState, now: number) {
    const { cam, session } = this;
    const c = surface(this.el, cam, this.resolution.limit);
    const v = session.view!;
    this.hits = [];
    this.labels = [];
    const tick = session.pause ? v.tick : clamp(session.poses.time(now), v.tick - 3, v.tick + 1);
    const pose = (id: number) => (!session.pause && session.poses.at(id, now)) || v.ships[id] || v.rocks[id];
    const selected = v.ships[state.ship];
    const pilot = selected?.own ? selected : undefined;
    if (selected && state.follow) {
      const ship = pose(state.ship);
      cam.center = this.centered ? toWorld(ship, selected.pivot, this.offset) : { x: ship.x, y: ship.y };
    }
    ground(c, cam, v);
    const depot = cam.project(v.map.depot),
      r = Math.max(7, v.map.depot.radius * cam.scale);
    if (onScreen(cam, depot, r)) {
      depotArt(c, depot.x, depot.y, r);
      this.tag(c, depot, r, 'Depot', brass);
      this.hits.push({ p: depot, r, pick: { kind: 'depot' } });
    }
    const px = cam.scale * CELL;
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
            (r > 24 ? GOOD_INFO[g].name : GOOD_INFO[g].ticker) +
            (d.live && d.stock ? ' ' + (d.stock[g] ?? 0) : ' ?'),
        );
        this.tag(
          c,
          p,
          r,
          names.join(' · ') || (d.kind === 'wreck' ? 'Wreck' : 'Rock'),
          d.ores.length && d.live ? hue(d.ores[0]) : trim,
        );
      }
    }
    for (const pile of Object.values(v.piles)) {
      const p = cam.project(pileAt(pile, tick));
      if (px < 0.6 || !onScreen(cam, p, 20)) continue;
      const size = clamp(px * 0.43, 7, 28);
      disc(c, p.x, p.y, size * 0.59, ink);
      packet(c, pile.good, p.x, p.y, size);
      if (px > 27) print(c, p.x + size * 0.55, p.y + size * 0.44, String(pile.n), brass, 11);
    }
    for (const [id, contact] of Object.entries(v.contacts))
      if (!v.ships[+id]) {
        const p = cam.project(contact);
        c.setLineDash([3, 4]);
        ring(c, p, 8, trim);
        c.setLineDash([]);
        this.tag(c, p, 8, contact.name + ' ?', trim);
      }
    if (pilot) {
      let prev = pose(state.ship) as Point;
      pilot.route.forEach((t, i) => {
        ghost(c, cam, pilot, t, i + 1, prev, false);
        prev = t;
      });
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
          for (const m of state.blueprint) {
            room(c, m, px);
            outline(c, m, px, brass, true);
          }
          c.restore();
          const { w, h } = boundsOf(state.blueprint);
          const radius = (Math.hypot(w, h) * px) / 2 + 4;
          c.setLineDash([6, 4]);
          ring(c, p, radius, brass);
          c.setLineDash([]);
          const y = p.y + radius + 13 > cam.height - 9 ? p.y - radius - 13 : p.y + radius + 13;
          print(c, p.x, y, state.blueprintName || 'New hull', brass, 14);
        }
      } else if (state.goal)
        ghost(
          c,
          cam,
          pilot,
          state.goal,
          state.queue ? pilot.route.length + 1 : 1,
          state.queue ? prev : pose(state.ship),
          true,
        );
    }
    const bots = [...Object.values(v.bots), ...Object.values(v.others)].map((w) => ({
      w,
      b: botAt(w.place, tick),
    }));
    for (const [key, ship] of Object.entries(v.ships)) {
      const id = +key,
        where = pose(id),
        p = cam.project(where),
        rad = ship.radius * cam.scale;
      if (!onScreen(cam, p, rad + 35)) continue;
      this.hits.push({ p, r: rad, pick: { kind: 'ship', id }, pose: where });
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
          for (const [mid, m] of Object.entries(ship.modules)) room(pen, m, px, m, focus === +mid);
          doors(pen, skin, px);
          rim(pen, skin, px);
        };
        // Focus outlines, damage and aimed weapons change independently of
        // layout. Draw directly whenever they should be visible.
        if (active && focus === undefined && pieces.every((m) => m.health === 100 && m.aim === undefined))
          this.deck.draw(c, skin, px, paint);
        else paint(c);
        if (px >= 6) for (const m of pieces) actuate(c, m, px, tick);
        if (ship.own) {
          for (const m of Object.values(ship.modules)) {
            readout(c, m, px, angle, tick);
            if (m.moveTo) outline(c, { ...m, ...m.moveTo }, px, brass, true);
          }
          for (const m of Object.values(ship.ghosts)) {
            c.save();
            c.globalAlpha = 0.4;
            room(c, m, px);
            c.restore();
            outline(c, m, px, brass, true);
            const b = boxOf(m);
            if (px >= 16) print(c, (m.x + b.w / 2) * px, (m.y + b.h / 2) * px, '+', brass, 16);
          }
        }
        // Hull trim and the room contents must not hide selection on exterior rooms.
        if (px >= 6 && focus !== undefined && ship.modules[focus]) outline(c, ship.modules[focus], px, brass);
        if (ship.own) for (const m of Object.values(ship.modules)) statePin(c, m, px, angle);
        if (px >= 10)
          for (const { b, w } of bots) {
            if (!b || b.ship !== id) continue;
            c.save();
            c.translate(b.x * px, b.y * px);
            c.rotate(-angle);
            bot(c, w, 0, 0, clamp(px * 0.45, 6, 40));
            c.restore();
          }
      }
      c.restore();
      if (active && px < 10) ring(c, p, Math.max(12, rad + 5), color);
      if (px < 23) this.tag(c, p, Math.max(11, rad), ship.name, color);
    }
    if (px >= 2)
      for (const { b, w } of bots) {
        if (b?.ship !== null) continue;
        const p = cam.project(b);
        bot(c, w, p.x, p.y, clamp(px * 0.47, 7, 36));
      }
    for (const [id, s] of Object.entries(v.ships)) {
      if (!s.own) continue;
      for (const m of Object.values(s.modules)) {
        const target = m.drill;
        if (!target || m.status.state !== 'running') continue;
        const rock = v.rocks[target.rock];
        if (!rock?.live) continue;
        const from = cam.project(toWorld(pose(+id), s.pivot, centreOf(m)));
        const to = cam.project(
          toWorld(pose(target.rock), rock.pivot, { x: (target.x + 0.5) * CELL, y: (target.y + 0.5) * CELL }),
        );
        line(c, '#ff9a4466', 5, from.x, from.y, to.x, to.y);
        line(c, '#fcdb85', 1.6, from.x, from.y, to.x, to.y);
        disc(c, to.x, to.y, 3, '#fff6bb');
      }
    }
    effects(c, cam, v, tick);
  }
}
