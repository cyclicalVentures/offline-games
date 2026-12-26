import {
  CELL,
  MODULES,
  clamp,
  progressAt,
  meets,
  cross,
  toWorld,
  muzzleOf,
  boxOf,
  centreOf,
  crossesArc,
  isBeam,
  reachOf,
  toRadians,
  type Cell,
  type Pose,
  type Cover,
  type Bulk,
  type View,
  type ShotView,
  type EventView,
  type Placed,
} from '../shared';
import { frost, ink, disc, mint, brass, box, coral, line, poly, type Pen } from './atlas';
import { type Camera } from './gestures';
import { BLAST, SMOKING, drawBlast, drawBurn, drawHold, drawMuzzle, drawRay, drawShell, drawSmoulder, pulse, type Meets } from './gunfire';

type PoseAt = (id: number) => Pose;
const between = (a: Cell, b: Cell, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const tau = 2 * Math.PI;
export function muzzle(pose: Pose, pivot: Cell, m: Placed) {
  const f = muzzleOf(m);
  return toWorld(pose, pivot, { x: f.x * CELL, y: f.y * CELL });
}

/** Only trim the visible light against interpolated foreground geometry.
 * Identity, contact time and damage always belong to the projected shot. */
export function litEnd(cover: Cover[], from: Cell, to: Cell) {
  let end = to;
  for (const rock of cover) {
    const touch = meets(rock, from, end);
    if (touch) end = touch.at;
  }
  return end;
}

type HullMask = { id: number; body: Bulk; solid: (x: number, y: number) => boolean };
export function traceShot(shot: ShotView, tick: number, cover: Cover[], hulls: HullMask[] = []) {
  const { fired, lands, from, to } = shot;
  if (tick < fired || tick > lands + 4) return;
  // A beam is one lasting ray from end to end. Everything else is on its way, with a short trail.
  const whole = fired === lands || isBeam(shot.weapon);
  const k = whole ? 1 : clamp((tick - fired) / (lands - fired), 0, 1);
  const at = between(from, to, k);
  const tail = whole ? from : between(from, to, Math.max(0, k - Math.min(0.14, 1.8 / Math.max(1, lands - fired))));
  let end = litEnd(cover, tail, at);
  // Use the same cell walk as the simulation while the visible hulls are
  // between pose frames. The shooter's own deck is excluded by the host.
  if (shot.weapon !== 'interceptor')
    for (const hull of hulls) {
      if (hull.id === shot.gun?.ship) continue;
      const met = cross(hull.body, hull.solid, tail, end);
      if (met) end = met.at;
    }
  return {
    start: tail,
    end,
    contact: k === 1 && shot.result !== 'flying' && shot.result !== 'missed' ? to : null,
  };
}

export function flashes(shots: View['shots'], tick: number) {
  const hot = new Map<number, number>();
  const hit = new Map<number, { ship: number; strength: number; shield: number }>();
  for (const s of Object.values(shots)) {
    const age = tick - s.fired,
      landed = tick - s.lands;
    const beam = isBeam(s.weapon);
    // How bright a beam is now. It fades after its last tick.
    const lit = beam && age >= 0 ? clamp((4.5 - landed) / 1.8, 0, 1) * (0.7 + 0.3 * pulse(age, MODULES[s.weapon].size === 'Heavy')) : 0;
    if (s.gun && beam && lit) hot.set(s.gun.module, lit);
    if (s.gun && !beam && age >= 0 && age < 4) hot.set(s.gun.module, 1 - age / 4);
    if (s.ship === undefined || (beam ? !lit : landed < 0 || landed >= 5)) continue;
    const ship = s.ship;
    const record = (part: number, kind: 'shield' | 'strength') => {
      const cue = hit.get(part) ?? { ship, strength: 0, shield: 0 };
      cue[kind] = Math.max(cue[kind], beam ? lit * 0.7 : 1 - landed / 5);
      hit.set(part, cue);
    };
    if (s.result === 'hit' && s.module !== undefined) record(s.module, 'strength');
    if (s.shield !== undefined) record(s.shield, 'shield');
  }
  return { hot, hit };
}

export function hitMetal(c: Pen, m: Placed, s: number, strength: number, shield: boolean) {
  const b = boxOf(m),
    x = (b.x + b.w / 2) * s,
    y = (b.y + b.h / 2) * s;
  c.save();
  c.globalAlpha = strength;
  if (shield) {
    c.beginPath();
    c.arc(x, y, s * (0.48 + (1 - strength) * 0.28), 0, tau);
    c.lineWidth = Math.min(s * 0.1, 5);
    c.strokeStyle = frost;
    c.stroke();
  } else {
    box(c, m.x * s, m.y * s, b.w * s, b.h * s, '#ff803b55');
    c.strokeStyle = '#ffca79';
    c.lineWidth = Math.min(3, 0.093 * s);
    c.strokeRect(m.x * s, m.y * s, b.w * s, b.h * s);
  }
  c.restore();
}

/** A point that belongs to a ship or a rock, moved along with it since the view was made. */
function carry(p: Cell, then: Pose, now: Pose): Cell {
  const turn = toRadians(now.heading - then.heading),
    x = p.x - then.x,
    y = p.y - then.y;
  return { x: now.x + x * Math.cos(turn) - y * Math.sin(turn), y: now.y + x * Math.sin(turn) + y * Math.cos(turn) };
}
/** Both ends of a shot as the ships stand on the screen right now, so that a lasting ray does not lag behind them. */
export function alongside(s: ShotView, view: View, pose: PoseAt): Pick<ShotView, 'from' | 'to'> {
  const gun = s.gun && view.ships[s.gun.ship],
    m = s.gun && gun?.modules[s.gun.module];
  const from = gun && m ? muzzle(pose(s.gun!.ship), gun.pivot, m) : s.from;
  const struck = s.ship !== undefined ? view.ships[s.ship] : undefined,
    rock = s.rock !== undefined ? view.rocks[s.rock] : undefined;
  if (struck) return { from, to: carry(s.to, struck, pose(s.ship!)) };
  if (rock) return { from, to: carry(s.to, rock, pose(s.rock!)) };
  return { from, to: s.to };
}

function shots(c: Pen, cam: Camera, view: View, tick: number, cover: Cover[], pose: PoseAt) {
  if (!Object.keys(view.shots).length) return;
  const px = cam.scale * CELL;
  const hulls: HullMask[] = Object.entries(view.ships).map(([key, s]) => {
    const id = +key;
    const parts = Object.values(s.modules).map(boxOf);
    return {
      id,
      body: { ...pose(id), pivot: s.pivot, radius: s.radius },
      solid: (x, y) => parts.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h),
    };
  });
  for (const [key, shot] of Object.entries(view.shots)) {
    const id = +key;
    const beam = isBeam(shot.weapon);
    const s = beam ? { ...shot, ...alongside(shot, view, pose) } : shot;
    const heavy = MODULES[s.weapon].size === 'Heavy';
    const back = Math.atan2(s.from.y - s.to.y, s.from.x - s.to.x);
    const age = tick - s.fired,
      landed = tick - s.lands;
    const trace = traceShot(s, tick, cover, hulls);
    // The host is always a little ahead of what is drawn, so a ray that still shines has not quite landed yet.
    if (s.shield !== undefined && s.ship !== undefined && (beam ? trace : landed >= 0))
      hold(c, cam, view, s, pose, beam ? clamp((4.5 - landed) / 1.8, 0, 1) * (0.7 + 0.3 * pulse(age, heavy)) : 1 - landed / 7);
    if (beam) {
      if (!trace) continue;
      const left = clamp((4.5 - landed) / 1.8, 0, 1);
      const a = cam.project(trace.start),
        b = cam.project(trace.end);
      drawRay(c, a, b, px, { id, age, heavy, left });
      if (trace.contact) drawBurn(c, b, px, { id, age, heavy, left, back, cool: s.result === 'shielded' });
      continue;
    }
    if (s.weapon === 'interceptor') {
      if (!trace) continue;
      const a = cam.project(trace.start),
        b = cam.project(trace.end);
      c.save();
      c.globalAlpha = clamp(1 - Math.max(0, landed) * 0.32, 0, 1);
      line(c, '#a5ffee88', 4, a.x, a.y, b.x, b.y);
      line(c, '#dcffff', 1.7, a.x, a.y, b.x, b.y);
      c.restore();
      continue;
    }
    if (age >= 0 && age < 4 && s.gun) drawMuzzle(c, cam.project(alongside(s, view, pose).from), back + Math.PI, px, { id, age, heavy });
    if (trace && landed < 0) drawShell(c, cam.project(trace.start), cam.project(trace.end), px, heavy);
    if (landed < 0 || landed >= BLAST || s.result === 'flying' || s.result === 'missed') continue;
    const on: Meets = s.result === 'shielded' ? 'shield' : s.result === 'intercepted' ? 'air' : s.result === 'blocked' ? 'rock' : 'hull';
    drawBlast(c, cam.project(alongside(s, view, pose).to), px, { id, age: landed, heavy, back, on });
  }
}
/** The arc of the shield that took a shot, brightest where it came in. */
export function hold(c: Pen, cam: Camera, view: View, s: Pick<ShotView, 'ship' | 'shield' | 'result' | 'from' | 'to'>, pose: PoseAt, strength: number) {
  const ship = view.ships[s.ship!],
    m = ship?.modules[s.shield!],
    reach = m && reachOf(m);
  if (!reach || !MODULES[m.type].shield) return;
  const now = pose(s.ship!);
  const centre = toWorld(now, ship.pivot, { x: reach.from.x * CELL, y: reach.from.y * CELL });
  const facing = now.heading + reach.heading;
  // A shot that ended there ended on the line itself. One that got through crossed it on its way.
  const met = s.result === 'shielded' ? s.to : crossesArc(s.from, s.to, centre, reach.radius * CELL, facing, reach.arc)?.at;
  const middle = toRadians(facing),
    half = toRadians(reach.arc);
  const at = met ? Math.atan2(met.y - centre.y, met.x - centre.x) : middle;
  const off = Math.atan2(Math.sin(at - middle), Math.cos(at - middle));
  drawHold(c, cam.project(centre), reach.radius * CELL * cam.scale, middle - half, middle + half, middle + off, strength);
}
/** Damaged rooms smoke a little. The worst of a ship first, and never many. */
function smoulder(c: Pen, cam: Camera, view: View, tick: number, pose: PoseAt) {
  const px = cam.scale * CELL;
  if (px < 10) return;
  for (const [key, ship] of Object.entries(view.ships)) {
    const worst = Object.entries(ship.modules)
      .filter(([, m]) => m.health < 60 && m.type !== 'corridor' && m.type !== 'plating' && m.type !== 'wedge')
      .sort(([a, x], [b, y]) => x.health - y.health || +a - +b)
      .slice(0, SMOKING);
    const now = pose(+key);
    for (const [mid, m] of worst) {
      const at = centreOf(m);
      drawSmoulder(c, cam.project(toWorld(now, ship.pivot, at)), px, { id: +mid, tick, health: m.health });
    }
  }
}

function digging(c: Pen, cam: Camera, v: View, tick: number, pose: PoseAt, cover: Cover[]) {
  const px = cam.scale * CELL;
  for (const [id, s] of Object.entries(v.ships)) {
    if (!s.own) continue;
    for (const m of Object.values(s.modules)) {
      const aim = m.drill;
      if (!aim) continue;
      const { rock, x, y, cut } = aim;
      const d = v.rocks[rock],
        letter = d?.cells[y]?.[x];
      if (!d?.live || !letter || letter === '.') continue;
      const t = progressAt(cut, tick);
      const origin = muzzle(pose(+id), s.pivot, m);
      const goal = toWorld(pose(rock), d.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
      const g = cam.project(goal);
      if (px >= 9 && t > 0.02) {
        c.save();
        c.translate(g.x, g.y);
        c.rotate(toRadians(pose(rock).heading));
        c.scale(px, px);
        c.beginPath();
        c.rect(-0.5, -0.5, 1, 1);
        c.clip();
        // Cutting lines spread inside this cell. Only a host edit to the
        // grid can open the tile or release an item into space.
        disc(c, 0, 0, 0.14 + 0.16 * t, '#392739b0');
        for (let i = 0; i < 5; i++) {
          c.rotate(tau / 5);
          const size = 0.12 + 0.4 * clamp((t - 0.1 * i) * 1.8, 0, 1);
          line(c, ink, 0.071, 0, 0, size * 0.61, 0.067, size, -0.03);
          line(c, '#ffca79', 0.027, 0, 0, size * 0.61, 0.067, size, -0.03);
        }
        c.restore();
      }
      if (!cut.pace || m.status.state !== 'running') continue;
      const a = cam.project(origin),
        b = cam.project(litEnd(cover, origin, goal));
      c.save();
      c.lineCap = 'butt';
      line(c, '#ff9a4466', 5, a.x, a.y, b.x, b.y);
      line(c, '#fcdb85', 1.6, a.x, a.y, b.x, b.y);
      disc(c, b.x, b.y, 3, '#fff6bb');
      if (px >= 8) {
        const theta = Math.atan2(a.y - b.y, a.x - b.x);
        for (let i = -2; i <= 2; i++) {
          const u = theta + i * 0.65;
          const length = (0.1 + 0.3 * ((tick * 0.46 + i * 0.216 + 1) % 1)) * px;
          line(
            c,
            i % 2 ? '#fffbbd' : brass,
            1.8,
            b.x,
            b.y,
            b.x + length * Math.cos(u),
            b.y + length * Math.sin(u),
          );
        }
      }
      c.restore();
    }
  }
}

function event(c: Pen, cam: Camera, e: EventView, tick: number, v: View, pose: PoseAt) {
  const age = tick - e.tick;
  if (age < 0 || age >= 8) return;
  const life = age / 8;
  const s = cam.scale * CELL;
  const p = cam.project(e.at);
  c.save();
  c.globalAlpha = 1 - life;
  if (e.what === 'destroyed') {
    // Hot shards rather than packets. Salvage is drawn only from View.piles.
    disc(c, p.x, p.y, Math.max(4, s * 0.51 * (1 - life)), '#ff8a43a0');
    for (let k = 0; k < 9; k++) {
      const a = (k * tau) / 9 + (e.module % 6);
      const r = (0.23 + life * (0.73 + (k % 3) * 0.18)) * s;
      c.save();
      c.translate(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      c.rotate(a + life * 5);
      const size = Math.max(2, s * 0.13);
      poly(c, k % 2 ? brass : coral, -size, -size * 0.54, size, 0, -size * 0.55, size * 0.6);
      c.restore();
    }
  } else if (s >= 8) {
    const hull = v.ships[e.ship];
    if (hull) {
      const loc = pose(e.ship),
        base = cam.project(loc);
      c.translate(base.x, base.y);
      c.rotate(toRadians(loc.heading));
      c.translate(-hull.pivot.x * cam.scale, -hull.pivot.y * cam.scale);
      const rim = (m: Placed, color: string, out: number) => {
        const b = boxOf(m);
        const width = b.w * s + 2 * out,
          height = b.h * s + 2 * out;
        c.strokeStyle = color;
        c.lineWidth = Math.max(1, s * 0.046);
        c.strokeRect(m.x * s - out, m.y * s - out, width, height);
      };
      if (e.what === 'removed' || e.what === 'brokeOff') {
        c.setLineDash([3, 4]);
        rim(e, e.what === 'removed' ? brass : coral, -life * s * 0.27);
      } else if (hull.modules[e.module]) {
        if (e.was) {
          c.save();
          c.setLineDash([3, 4]);
          rim({ ...e, ...e.was }, frost, -life * s * 0.23);
          c.restore();
        }
        rim(e, e.what === 'repaired' ? frost : mint, s * 0.22 * (1 - life));
      }
    }
  }
  c.restore();
}

export function effects(c: Pen, cam: Camera, v: View, tick: number, pose: PoseAt) {
  const cover: Cover[] = [];
  for (const [id, r] of Object.entries(v.rocks)) {
    if (r.live) cover.push({ cells: r.cells, pivot: r.pivot, radius: r.radius, ...pose(+id) });
  }
  digging(c, cam, v, tick, pose, cover);
  smoulder(c, cam, v, tick, pose);
  shots(c, cam, v, tick, cover, pose);
  for (const e of Object.values(v.events)) event(c, cam, e, tick, v, pose);
}
