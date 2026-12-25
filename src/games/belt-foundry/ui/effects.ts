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
  const k = fired === lands ? 1 : clamp((tick - fired) / (lands - fired), 0, 1);
  const at = between(from, to, k);
  const tail =
    fired === lands
      ? from
      : between(from, to, Math.max(0, k - Math.min(0.14, 1.8 / Math.max(1, lands - fired))));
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
    if (s.gun && age >= 0 && age < 4) hot.set(s.gun.module, 1 - age / 4);
    if (landed < 0 || landed >= 5 || s.ship === undefined) continue;
    const ship = s.ship;
    const record = (part: number, kind: 'shield' | 'strength') => {
      const cue = hit.get(part) ?? { ship, strength: 0, shield: 0 };
      cue[kind] = Math.max(cue[kind], 1 - landed / 5);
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

function shots(c: Pen, cam: Camera, view: View, tick: number, cover: Cover[], pose: PoseAt) {
  if (!Object.keys(view.shots).length) return;
  const hulls: HullMask[] = Object.entries(view.ships).map(([key, s]) => {
    const id = +key;
    const parts = Object.values(s.modules).map(boxOf);
    return {
      id,
      body: { ...pose(id), pivot: s.pivot, radius: s.radius },
      solid: (x, y) => parts.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h),
    };
  });
  for (const s of Object.values(view.shots)) {
    const trace = traceShot(s, tick, cover, hulls);
    if (!trace) continue;
    const a = cam.project(trace.start),
      b = cam.project(trace.end);
    const t = Math.max(0, tick - s.lands);
    c.save();
    c.lineCap = 'butt';
    c.globalAlpha = clamp(1 - t * 0.32, 0, 1);
    const beam = MODULES[s.weapon].weapon?.kind === 'beam',
      stop = s.weapon === 'interceptor';
    // A heavy gun throws a thicker line.
    const thick = MODULES[s.weapon].size === 'Heavy' ? 1.8 : 1;
    if (a.x !== b.x || a.y !== b.y) {
      line(c, beam ? '#50dfffaa' : stop ? '#a5ffee88' : '#fe8245ae', (beam ? 5 : 4) * thick, a.x, a.y, b.x, b.y);
      line(c, beam || stop ? '#dcffff' : '#fff7b0', (beam ? 2 : 1.7) * thick, a.x, a.y, b.x, b.y);
    }
    if (!beam && !stop && !trace.contact) disc(c, b.x, b.y, 2.2 * thick, '#fff4bd');
    if (trace.contact) {
      const p = cam.project(trace.contact);
      const r = 3 + t * 3;
      const blocked = s.result === 'blocked';
      if (s.result === 'shielded' || s.shield !== undefined) disc(c, p.x, p.y, r * 1.45, '#7edcff91');
      disc(c, p.x, p.y, r * 0.8, blocked ? '#d2c2aa' : '#ffdb92');
      c.translate(p.x, p.y);
      const toward = Math.atan2(s.from.y - s.to.y, s.from.x - s.to.x);
      for (let i = 0; i < 7; i++) {
        const theta = blocked ? toward + (i - 3) * 0.41 : (i * tau) / 7;
        const dx = Math.cos(theta) * r,
          dy = Math.sin(theta) * r;
        line(
          c,
          blocked && i % 2 ? '#ac9e99' : s.result === 'shielded' ? frost : brass,
          2,
          dx * 0.7,
          dy * 0.7,
          dx * (1.3 + (i % 2) * 0.46),
          dy * (1.3 + (i % 2) * 0.46),
        );
      }
    }
    c.restore();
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
  shots(c, cam, v, tick, cover, pose);
  for (const e of Object.values(v.events)) event(c, cam, e, tick, v, pose);
}
