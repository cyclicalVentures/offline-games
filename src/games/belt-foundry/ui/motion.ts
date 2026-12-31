import {
  MODULES,
  nozzleLimit,
  boxOf,
  progressAt,
  quiet,
  reasonsOf,
  toRadians,
  type ModuleType,
  type OwnModuleView,
  type RivalModuleView,
  type GhostView,
} from '../shared';
import { stamp, ink, mint, frost, brass, coral, line, box, poly, disc, packet, stockKinds, type Pen } from './atlas';
import { Shop, pale, gold, orange, navy } from './metal';
import type { CrewPose } from './crew-art';
import { lookOf, type Drawn } from './workshops';

type Room = OwnModuleView | RivalModuleView;
const tau = Math.PI * 2;
const iris = '#d7afff',
  white = '#ffffd4';
function arc(
  c: Pen,
  x: number,
  y: number,
  r: number,
  a: number,
  length: number,
  color: string,
  width: number,
) {
  c.beginPath();
  c.arc(x, y, r, a, a + length);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
function wheel(p: Shop, x: number, y: number, r: number, a: number, color = pale, n = 10) {
  p.dot(x, y, r + 1, navy);
  p.at(x, y, a, () => {
    p.gear(0, 0, r, color, n);
    p.dot(r * 0.58, 0, r * 0.12, navy);
  });
}
export function damageLevel(h: number) {
  return h >= 100 ? 0 : h >= 75 ? 1 : h >= 50 ? 2 : h >= 30 ? 3 : h >= 25 ? 4 : 5;
}

// Damage belongs to the installed part. A repair tool never predicts a heal.
export function damage(c: Pen, health: number, w: number, h: number) {
  const level = damageLevel(health);
  if (!level) return;
  c.save();
  c.scale(w / 100, h / 100);
  c.lineJoin = 'round';
  if (level >= 3) box(c, 1, 1, 98, 98, level >= 4 ? '#3716268c' : '#73251a52');
  const mark = (...pts: number[]) => {
    line(c, '#ffdc99', level === 1 ? 2 : 4.7, ...pts);
    line(c, ink, level === 1 ? 1.1 : 2.8, ...pts);
  };
  mark(9, 27, 18, 16, 24, 15);
  mark(18, 29, 26, 21);
  mark(73, 88, 82, 79, 91, 80);
  if (level >= 2) {
    mark(96, 5, 70, 29, 75, 37, 51, 44, 55, 55);
    mark(70, 29, 61, 18, 47, 16);
  }
  if (level >= 3) {
    mark(56, 54, 36, 68, 22, 64, 4, 84);
    mark(33, 68, 45, 78, 37, 94);
    poly(c, '#322437cd', 38, 58, 56, 39, 68, 55, 62, 72, 45, 73);
    mark(55, 54, 71, 58, 84, 78, 94, 75);
  }
  if (level >= 4) {
    poly(c, '#160f21df', 5, 8, 29, 14, 48, 34, 36, 55, 18, 45);
    mark(11, 4, 35, 22, 28, 38, 53, 57, 63, 81, 81, 98);
    line(c, coral, 4, 15, 32, 27, 34, 27, 45);
  }
  if (level >= 5) {
    poly(c, ink, 25, 46, 43, 31, 65, 44, 73, 70, 59, 83, 37, 68);
    line(c, orange, 4, 42, 33, 57, 45, 69, 44);
    line(c, '#98b9c4', 3, 80, 54, 72, 72, 57, 88);
    mark(42, 34, 41, 16, 55, 3);
  }
  c.restore();
}

export function drive(m: Room, tick: number) {
  const own = 'status' in m ? m : null;
  const running = 'status' in m
    ? m.type === 'automationCore' ? !!m.automationPowered : m.status.state === 'running'
    : m.running;
  const progress = own?.drill?.cut ?? own?.fab?.batch;
  const cycle = !!MODULES[m.type].drill || !!MODULES[m.type].fab;
  const powered = own?.energy ? own.energy.stored > 0 : running;
  const full = !!MODULES[m.type].reactor && own?.energy && own.energy.stored >= own.energy.capacity;
  const active = running && !full && (!cycle || !own || (!!progress && progress.pace > 0)) &&
    (m.type !== 'reactionWheel' || !own || (own.on && powered));
  const receiving =
    !!own &&
    (!!own.energy?.incoming ||
      Object.values(own.input?.incoming ?? {}).some(Boolean) ||
      Object.values(own.storage?.incoming ?? {}).some(Boolean));
  return {
    active,
    running,
    powered,
    phase: progress ? progressAt(progress, tick) : active ? tick / 60 : 0,
    receiving,
  };
}

type Cue = { p: Shop; c: Pen; t: number; phase: number; pass: number; flash: number; m: Room };
function gun({ p, c, m, t, flash }: Cue) {
  const a = m.aim !== undefined ? toRadians(m.aim) - (m.rot * Math.PI) / 2 : 0;
  const { w, h, weapon, size } = MODULES[m.type];
  const scale = size === 'Heavy' ? 1.6 : 1;
  p.at(w * 50, h * 50, a, () => {
    const edge = Math.min(w * 50 - 9, (h * 50 - 7) / Math.max(Math.abs(Math.sin(a)), 0.01)) / scale;
    c.scale(scale, scale);
    if (weapon!.kind === 'projectile') {
      // The recoil slider returns along the actual turret axis.
      const kick = flash * 14;
      p.rect(-16 - kick, -10, 27, 17, '#863b33', 3, 3);
      p.rect(-10 - kick, -6, 15, 8, flash > 0 ? white : gold, 2);
      if (flash) line(c, white, 10, edge - kick - 10, 0, edge - kick, 0);
    } else if (weapon!.kind === 'beam') {
      for (let i = 0; i < 3; i++)
        box(
          c,
          3 + edge * (i / 5),
          -10,
          5,
          20,
          flash ? white : i === Math.floor(t * 0.28) % 3 ? frost : '#479ccf',
          2,
        );
      if (flash) disc(c, edge * 0.78, 0, 13 * flash, white);
    } else {
      for (const s of [-1, 1]) line(c, flash ? white : coral, 6, 14, s * 23, flash ? 37 : 22, s * 23);
    }
  });
}

const mechanism: Record<Exclude<ModuleType, Drawn>, (e: Cue) => void> = {
  plating() {},
  wedge() {},
  quarters() {},
  smallBotBay() {},
  corridor({ c, pass }) {
    if (pass) for (const y of [16, 80]) box(c, 34, y, 32, 4, mint, 2);
  },
  airlock({ p, pass }) {
    if (!pass) return;
    p.rect(19, 19, 61, 62, navy, 5);
    for (const side of [-1, 1]) {
      const h = 26 - pass * 19,
        y = side < 0 ? 22 : 78 - h;
      p.plate(22, y, 54, h, pale, 3, 1);
      p.stripe(26, y + h * 0.3, 43, h * 0.4);
      p.rect(11, 42 + side * 5, 6, 8, mint);
    }
  },
  storage({ c, pass }) {
    if (pass) for (const x of [16, 256]) box(c, x, 97, 28, 6, mint, 2);
  },
  // Its cells light up one by one with what is really in them, see `cells.ts`.
  batteryRoom() {},
  // What moves in the rooms of a colony match is what is really in them, see `colony/art/furnish.ts`.
  smallBattery() {},
  latticeBattery() {},
  cabin() {},
  cafeteria() {},
  bathroom() {},
  recHall() {},
  smallStorage() {},
  largeStorage() {},
  command({ c, t }) {
    arc(c, 80, 100, 21, t * 0.11, 1.35, mint, 5);
    for (const y of [54, 131]) box(c, 107 + (Math.floor(t * 0.36) % 4) * 6, y, 6, 6, frost);
  },
  radar({ c, t }) {
    const a = t * 0.17;
    arc(c, 50, 50, 38, a, 1.3, '#62f6d778', 10);
    line(
      c,
      mint,
      5,
      50 + 22 * Math.cos(a),
      50 + 22 * Math.sin(a),
      50 + 42 * Math.cos(a),
      50 + 42 * Math.sin(a),
    );
  },
  reactor({ c, t }) {
    for (let j = 0; j < 3; j++) arc(c, 117, 100, 37, t * 0.135 + (j * tau) / 3, 0.9, white, 6);
    for (const y of [25, 167]) box(c, 51 + ((t * 3) % 58), y, 12, 8, white, 2);
  },
  automationCore({ p, t }) {
    // Clocked by simulation time. A stopped or unpowered processor stays dark.
    p.path('M100 78L122 100L100 122L78 100Z', '#64deff', 2);
    p.dot(100, 100, 7, white);
    for (const x of [16, 183]) for (let i = 0; i < 3; ++i)
      p.rect(x - 5, 74 + i * 21, 10, 10, i === Math.floor(t / 3) % 3 ? white : frost, 2);
  },
  reactionWheel() {}, // The whole rotor moves, including at smaller scales.
  thruster({ c, t, m }) {
    const push = m.burn?.[0];
    if (push) for (let i = 0; i < 2; i++) box(c, 46 + ((t * 6 + i * 35) % 66), 39, 5, 22, white);
  },
  mediumThruster({ p, c, t, m }) {
    const push = m.burn?.[0];
    if (!push) return;
    wheel(p, 46, 99, 24, t * 0.4, gold, 12);
    for (let i = 0; i < 2; i++) box(c, 104 + ((t * 6 + i * 35) % 66), 88, 6, 22, white);
  },
  largeThruster({ c, t, m }) {
    const push = m.burn?.[0];
    if (!push) return;
    for (let i = 0; i < 3; i++) arc(c, 146, 150, 42, t * 0.18 + (i * tau) / 3, 1, white, 7);
    for (let i = 0; i < 3; i++) for (const y of [26, 266]) box(c, 34 + ((t * 7 + i * 46) % 138), y, 14, 7, white, 2);
  },
  cannon: gun,
  beam: gun,
  heavyCannon: gun,
  heavyBeam: gun,
  interceptor: gun,
  shield({ c, t }) {
    for (let k = 0; k < 6; k++) arc(c, 50, 50, 35 + 4 * Math.sin(t * 0.31), (k * tau) / 6, 0.8, frost, 5);
  },
  heavyShield({ c, t }) {
    for (let k = 0; k < 8; k++) arc(c, 100, 100, 71 + 4 * Math.sin(t * 0.31), (k * tau) / 8 + t * 0.03, 0.55, frost, 7);
    disc(c, 120, 100, 8 + 3 * Math.sin(t * 0.31), white);
  },
  warpCore({ c, t }) {
    for (let i = 0; i < 4; i++) {
      arc(c, 150, 150, 58, (i * tau) / 4 + t * 0.093, 0.91, frost, 6);
      arc(c, 150, 150, 83, (i * tau) / 4 - t * 0.068, 0.57, iris, 8);
    }
  },
  manifold({ c, p, t }) {
    wheel(p, 200, 96, 52, t * 0.078, iris, 14);
    p.dot(200, 96, 26, frost, 3);
    p.dot(200, 96, 17, '#365381');
    for (const x of [111, 259])
      for (const s of [-1, 1]) {
        const k = (((t * 0.055 + 1) % 1) - 0.5) * s;
        box(c, x + k * 55 + 9, 96 + s * 22, 14, 8, white, 2);
      }
  },
  warpGnc({ c, t }) {
    const a = 0.78 * Math.sin(t * 0.083);
    arc(c, 150, 98, 57, a - 2, 1, frost, 6);
    arc(c, 150, 98, 57, a + 1, 1, frost, 6);
    const x = 150 + 42 * Math.sin(a),
      y = 98 - 42 * Math.cos(a);
    line(c, brass, 5, x - 11, y, x + 11, y);
    line(c, brass, 5, x, y - 11, x, y + 11);
  },
};

/** From this many pixels a cell on, what turns is drawn by itself. */
export const NEAR = 15;

/** What a stopped machine looks like. The sign that names the reason comes on top, see `signs.ts`. */
function signals(c: Pen, m: OwnModuleView, d: ReturnType<typeof drive>, w: number, h: number, tick: number) {
  const reasons = reasonsOf(m);
  const has = (code: (typeof reasons)[number]['code']) => reasons.some((b) => b.code === code);
  // Keep the metal and the physical inventory visible under a stopped circuit.
  if (!m.on || has('off')) {
    box(c, 6, 6, w - 12, h - 12, '#09152297', 6);
    box(c, w - 45, 12, 34, 16, ink, 5);
    box(c, w - 43, 14, 12, 12, coral, 3);
  } else if (!reasons.every(quiet) && m.health >= 30) {
    box(c, 6, 6, w - 12, h - 12, '#0b182b5d', 6);
  }
  if (m.ready && m.ready > tick && MODULES[m.type].weapon) {
    const rest = Math.min(1, (m.ready - tick) / (MODULES[m.type].weapon!.reload * 10));
    box(c, w * 0.33, 8, w * 0.37, 6, ink);
    box(c, w * 0.33, 8, w * 0.37 * (1 - rest), 6, brass);
  }
  if (has('noEnergy')) {
    const gauge = lookOf(m.type)?.gauge;
    const x = gauge ? gauge.x * 100 : w * 0.5,
      y = gauge ? gauge.y * 100 : h - 16,
      half = Math.min(w * 0.19, 58);
    line(c, ink, 12, x - half, y, x + half, y);
    for (const q of [-1, 1]) line(c, coral, 5, x + q * 7, y, x + q * 17, y);
  }
  if (has('noMaterial') || has('noRecipe')) {
    box(c, 6, h * 0.5 - 20, 14, 40, ink, 3);
    box(c, 10, h * 0.5 - 16, 6, 32, has('noRecipe') ? '#687889' : coral, 2);
  }
  if (has('outputFull')) {
    for (let i = -1; i <= 1; i++)
      line(c, coral, 6, w - 23, h * 0.5 + i * 12 - 4, w - 11, h * 0.5 + i * 12 + 4);
  }
  if (d.receiving || m.staff?.coming) {
    // In a storage room the lights are in the line between the two rows of goods.
    const y = m.storage || MODULES[m.type].battery ? 100 : (lookOf(m.type)?.lamps?.y ?? (h - 31) / 100) * 100;
    const lamps = lookOf(m.type)?.lamps;
    const x = (lamps ? lamps.x * 100 : w * 0.5) - 28;
    const high = y === 100 ? 5 : 6;
    box(c, x, y - high, 56, high * 2, ink, 4);
    const color = d.receiving ? frost : mint;
    for (let i = 0; i < 3; i++)
      box(c, x + 5 + i * 16, y - 3, 12, 6, i === Math.floor(tick * 0.35) % 3 ? color : '#426b88', 1);
  }
  if (m.leaving || m.moveTo) {
    for (const x of [8, w - 25])
      for (const y of [10, h - 17]) line(c, m.leaving ? coral : brass, 6, x, y, x + 12, y + 5);
  }
}

/** Interpolate across the same three-tick window as the hull. Subtract
 * travel, never wrapped angles, including through a change of direction. */
export function rotorAngle(r: Room['rotor'], tick: number) {
  if (!r) return 0;
  const age = r.at - tick;
  if (age < 0) return r.angle + r.speed * Math.min(1, -age);
  let angle = r.angle;
  for (let i = 0; i < r.travel.length && i < age; i++) angle -= r.travel[i] * Math.min(1, age - i);
  return angle;
}

function flywheel(c: Pen, s: number, tick: number, running: boolean, r: Room['rotor']) {
  c.save();
  c.rotate(rotorAngle(r, tick));
  c.drawImage(stamp('reactionWheel', s * Math.min(2, devicePixelRatio || 1), 'rotor'), -100, -100, 200, 200);
  if (running) {
    c.lineCap = 'round';
    if (r?.speed) {
      c.save();
      c.scale(1, Math.sign(r.speed));
      for (const a of [0, Math.PI]) {
        arc(c, 0, 0, 49, a - 1.55, 1.55, '#4deeff69', 13);
        arc(c, 0, 0, 49, a - 0.85, 0.85, frost, 7);
      }
      c.restore();
    }
    // One white index breaks the symmetry of the six spokes at phone scale.
    arc(c, 0, 0, 68, -0.48, 0.5, navy, 16);
    arc(c, 0, 0, 68, -0.48, 0.5, white, 10);
    disc(c, 0, 0, 10, r?.torque ? white : frost);
  }
  c.restore();
}

export function actuate(c: Pen, m: Room, s: number, tick: number, bots: readonly CrewPose[], flash = 0) {
  const [push, swing] = m.burn ?? [0, 0];
  const look = lookOf(m.type);
  if (s < NEAR && !m.burn && !look && m.type !== 'reactionWheel') return;
  if (m.type === 'wedge' || m.type === 'plating') return;
  const d = MODULES[m.type],
    b = boxOf(m);
  let pass = 0;
  if (m.type === 'airlock' || m.type === 'corridor' || m.type === 'storage') {
    for (const { b: bot, act } of bots) {
      if (bot.x < m.x - 0.4 || bot.x > m.x + b.w + 0.4 || bot.y < m.y - 0.4 || bot.y > m.y + b.h + 0.4)
        continue;
      if (m.type === 'storage') {
        if (
          bot.x >= m.x &&
          bot.x < m.x + b.w &&
          bot.y >= m.y &&
          bot.y < m.y + b.h &&
          (act === 'place' || act === 'lift')
        )
          pass = 1;
      } else if (bot.moving || m.type === 'airlock') {
        pass = Math.max(pass, Math.min(1, 1.42 - 1.7 * Math.hypot(bot.x - m.x - 0.5, bot.y - m.y - 0.5)));
      }
    }
    if (!pass && m.type === 'corridor') return;
  }
  c.save();
  c.translate((b.x + b.w / 2) * s, (b.y + b.h / 2) * s);
  c.rotate((m.rot * Math.PI) / 2);
  c.scale(s / 100, s / 100);
  const state = drive(m, tick);
  const w = d.w * 100,
    h = d.h * 100;
  if (d.gyro) flywheel(c, s, tick, state.active, m.rotor);
  if (d.thrust) {
    // The host sent the actual burn, including a last tick which spent the
    // remaining energy. Pivot the bell and the plume in the same local frame.
    c.save();
    c.beginPath();
    c.rect(-w / 2, -h / 2, w + (d.clear ?? 0) * 100, h);
    c.clip();
    // Keep the entire angled exhaust inside the existing clearance strip.
    // At high deflection shorten its tip and narrow the lip, preserving
    // the host's direction and the same flicker and thrust fraction.
    const angle = toRadians(nozzleLimit(m.type) * swing);
    const side = Math.abs(Math.sin(angle));
    const pivot = w * 0.21;
    const mouth = w / 2 - 7 - pivot;
    const width = Math.min(1, (h * 0.48 - (w / 2 - pivot) * side) / (h * 0.45 * Math.cos(angle)));
    c.translate(pivot, 0);
    c.rotate(angle);
    c.scale(1, width);
    if (s >= 6) c.drawImage(stamp(m.type, s * Math.min(2, devicePixelRatio || 1), 'bell'), -w / 2 - pivot, -h / 2, w, h);
    else poly(c, '#234963', -w * 0.1, -h * 0.18, mouth, -h * 0.45, mouth, h * 0.45, -w * 0.1, h * 0.18);
    if (push) {
      c.translate(mouth, 0);
      c.scale(d.h, d.h);
      // Leave room for the flickering tip inside the existing nozzle clearance.
      const reach = side ? (h * 0.48 / side - mouth) / d.h : Infinity;
      const length = Math.min(166.5, (d.clear ?? 0) * 100 / d.h - 10, reach - 10);
      const r = push * length * (0.92 + (s >= NEAR ? 0.08 * Math.sin(tick * 1.67) : 0));
      poly(c, '#2cc9ff85', 0, -32, r * 0.48, -21, r + 10 * push, 0, r * 0.48, 21, 0, 32);
      poly(c, '#45deff', 0, -25, r * 0.74, 0, 0, 25);
      poly(c, '#e1ffff', 0, -16, r * 0.51, 0, 0, 16);
    }
    c.restore();
  }
  c.translate(-w / 2, -h / 2);
  if (look) {
    const p = new Shop(c);
    // The fire is out in a room that does not work, and is seen from far away in one that does.
    if (state.active) look.glow?.(p, state.phase, tick);
    if (s >= NEAR) look.parts?.(p, state.phase, state.active, tick);
  }
  if (look || d.gyro || (d.thrust && s >= 6)) {
    // Cracks lie the same way whichever way the room is turned.
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate((-m.rot * Math.PI) / 2);
    c.translate(-b.w * 50, -b.h * 50);
    damage(c, m.health, b.w * 100, b.h * 100);
    c.restore();
  }
  if (s >= NEAR) {
    if (!look && !d.gyro && (state.active || flash)) {
      mechanism[m.type as Exclude<ModuleType, Drawn>]({ p: new Shop(c), c, t: tick, m, phase: state.phase, pass, flash });
    }
    if ('status' in m) signals(c, m, state, w, h, tick);
  }
  c.restore();
}

export function siteMark(c: Pen, m: GhostView, s: number, t: number, turn: number) {
  const b = boxOf(m),
    w = b.w * s,
    h = b.h * s;
  const delivered = stockKinds(m.delivered);
  c.save();
  c.translate((m.x + b.w / 2) * s, (m.y + b.h / 2) * s);
  const r = Math.min(11, s * 0.29);
  const incoming = stockKinds(m.incoming).length > 0;
  if (incoming) box(c, -w * 0.4 + ((t * 0.06) % 1) * w * 0.6, h * 0.37, w * 0.2, 3, frost);
  c.rotate(-turn);
  disc(c, 0, 0, r, ink);
  if (m.waits === 'materials') {
    line(c, brass, 2, -r * 0.56, 0, r * 0.56, 0);
    line(c, brass, 2, 0, -r * 0.56, 0, r * 0.56);
  } else if (m.waits === 'support')
    line(c, brass, 2, -r * 0.5, r * 0.5, -r * 0.5, -r * 0.5, r * 0.5, -r * 0.5, r * 0.5, r * 0.5);
  else if (m.waits === 'space')
    for (const sign of [-1, 1]) line(c, coral, 2, -r * 0.5, sign * r * 0.5, r * 0.5, -sign * r * 0.5);
  else for (const sign of [-1, 1]) box(c, sign * r * 0.3 - 1, -r * 0.5, 2, r, brass);
  if (delivered.length && s > 25) packet(c, delivered[0], 0, -1.45 * r, 1.25 * r);
  c.restore();
}
