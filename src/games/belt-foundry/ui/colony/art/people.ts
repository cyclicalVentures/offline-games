import { box, line, disc, ink, mint, frost, coral, brass, type Pen } from '../../atlas';
import { ivory, navy, pale, gold, shadow, slate } from '../../metal';
import { cargo } from './cargo';
import { appearance, drawHead } from './faces';
import { aside } from './cues';
import type { ColonistArt } from './manifest';

function plate(c: Pen, bite: number) {
  disc(c, 41, -5, 14, navy);
  disc(c, 41, -5, 12, ivory);
  disc(c, 41, -5, 9, '#ebb256');
  for (const y of [-8, -2]) {
    disc(c, 39, y, 3.6, '#86c348');
    disc(c, 45, y, 2.6, '#cc542a');
  }
  disc(c, 41, 13, 7, ink);
  disc(c, 41, 13, 5, frost);
  line(c, ink, 4, 26 - bite * 9, -19, 40 - bite * 19, -10);
  line(c, pale, 2, 26 - bite * 9, -19, 40 - bite * 19, -10);
  disc(c, 40 - bite * 19, -10, 3.5, ivory);
}

function sports(c: Pen, spot: number, tick: number) {
  if (spot < 2) {
    // Rackets meet the ball at the extrema of its flight across the net.
    const hit = Math.cos(tick * 0.29) * (spot ? -1 : 1);
    c.save();
    c.translate(17, 18);
    c.rotate(-0.55 + (1 - hit) * 0.83);
    line(c, ink, 7, 0, 0, 23, 0);
    line(c, brass, 3.5, 0, 0, 23, 0);
    c.beginPath();
    c.ellipse(32, 0, 15, 12, 0, 0, 2 * Math.PI);
    c.fillStyle = '#214456';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = ivory;
    c.stroke();
    for (const d of [-6, 0, 6]) {
      line(c, '#96cad0', 1.5, 32 + d, -8, 32 + d, 8);
      line(c, '#96cad0', 1.5, 22, d, 42, d);
    }
    c.restore();
  } else if (spot === 2) {
    const height = Math.abs(Math.sin(tick * 0.53));
    const x = 30 - 8 * height, y = 33 + height * 3;
    disc(c, x + 7 + 6 * height, y + 4 + 7 * height, 11, '#42273570');
    c.save();
    c.translate(x, y);
    c.rotate(tick * 0.12);
    const r = 12 + 4 * height;
    disc(c, 0, 0, r + 2.8, ink);
    disc(c, 0, 0, r, '#ff7626');
    line(c, shadow, 2, -r, 0, r, 0);
    line(c, shadow, 2, 0, -r, 0, r);
    for (const side of [-1, 1]) line(c, shadow, 2, -9, 9 * side, 0, 6 * side, 9, 9 * side);
    c.restore();
  } else {
    const x = barAt(tick);
    box(c, x - 5, -49, 10, 98, ink, 3);
    box(c, x - 3, -48, 6, 96, pale, 2);
    for (const sign of [-1, 1]) {
      box(c, x - 17, sign * 36 - 7, 34, 14, ink, 4);
      box(c, x - 14, sign * 36 - 4, 28, 8, '#d4ebf1', 2);
      box(c, x - 12, sign * 45 - 4, 24, 8, ink, 3);
      box(c, x - 10, sign * 45 - 2, 20, 4, gold, 2);
    }
  }
}

const barAt = (tick: number) => 36 + 8 * Math.sin(tick * 0.32);

function tools(c: Pen, repair: boolean, tick: number, swing: number) {
  c.save();
  c.translate(20, -18);
  c.rotate(swing * 0.55);
  if (repair) {
    box(c, -3, -5, 26, 10, navy, 3);
    box(c, 1, -3, 18, 6, brass, 2);
    line(c, pale, 3, 20, 0, 29, 0);
    if (swing > 0.4) {
      disc(c, 30, 0, 4, ivory);
      for (const sign of [-1, 1]) line(c, sign === 1 ? brass : frost, 2.5, 34, sign * 3, 40 + tick % 4, sign * 10);
    }
  } else {
    line(c, ink, 10, 0, 0, 21, 0);
    line(c, pale, 5, 0, 0, 21, 0);
    disc(c, 23, 0, 10, navy);
    disc(c, 23, 0, 8, pale);
    box(c, 22, -4, 12, 8, navy, 2);
  }
  c.restore();
}

function heading(person: ColonistArt) {
  switch (person.doing) {
    case 'eat':
    case 'queue':
      return -Math.PI / 2;
    case 'play':
      return [0, Math.PI, -Math.PI / 2, -Math.PI / 2][person.at?.spot ?? 0] ?? 0;
    default: return 0;
  }
}

function body(c: Pen, person: ColonistArt, time: number, tick: number) {
  const look = appearance(person.looks);
  const doing = person.doing;
  const suited = person.suit != null;
  const coat = suited ? ivory : look.coat;
  const walking = doing === 'walk' || doing === 'cross';
  const stride = walking ? Math.sin(time * 1.14) : 0;
  const swing = Math.sin(time * 0.74);
  const bite = Math.max(0, Math.sin(time * 0.39));
  const resting = doing === 'rest' && !suited;
  const spot = person.at?.spot;
  const playing = doing === 'play' && !suited && spot !== undefined;
  const eating = doing === 'eat' && !suited;
  const wash = doing === 'wash' && !suited;
  c.lineJoin = c.lineCap = 'round';
  if (wash) {
    // Behind a closed frosted panel, only the silhouette and suds are visible.
    disc(c, 0, 0, 20, '#123c5188');
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + time * 0.06;
      disc(c, 17 * Math.cos(a), 17 * Math.sin(a), i % 2 ? 6 : 9, '#e2ffffdc');
    }
  } else {
    if (doing === 'queue') {
      c.translate(5, 2.6 * Math.sin(time * 0.16));
      c.scale(0.88, 0.88);
    }
    disc(c, -1, 3, suited ? 29 : 25, '#12233066');
    if (doing === 'argue') c.rotate(swing * 0.15);
    if (doing === 'hurt') c.rotate(0.3);
    if (resting) {
      box(c, -6, -19, 41, 38, coat, 10);
      for (const side of [-1, 1]) disc(c, 15, side * 17, 5, look.skin);
    } else {
      for (const side of [-1, 1]) {
        const boot = side * stride * 15 - (playing ? 14 : 17);
        box(c, boot - 9, 10 * side - 6, 20, 12, navy, 6);
        box(c, boot - 6, 10 * side - 4, 13, 8, suited || playing ? ivory : slate, 4);
      }
      box(c, -21, -22, 35, 44, navy, 14);
      box(c, -18, -19, 30, 38, coat, 11);
      if (suited) {
        box(c, -29, -18, 13, 36, navy, 5);
        box(c, -26, -15, 7, 30, gold, 3);
        box(c, -26, -8, 7, 5, mint);
      }
      if (eating) plate(c, bite);
      if (playing) sports(c, spot, tick);
      if (!person.carrying && (doing === 'work' || doing === 'repair')) tools(c, doing === 'repair', tick, swing);
      // Elbows follow shoulders. Hands have their own contact points.
      for (const side of [-1, 1]) {
        let reach = 6 - side * stride * 14, span = 21;
        if (doing === 'chat' && side === -1) reach = 17 + swing * 8;
        if (doing === 'argue') {
          reach = 18 + side * swing * 10;
          span = 25 - swing * 7;
        }
        if (doing === 'hurt') { reach = 15; span = 14; }
        if (doing === 'cross') { reach = 21; span = 24 + swing * 3; }
        if (doing === 'suitUp') { reach = 9 + swing * 6; span = 23; }
        if (doing === 'queue') { reach = 17; span = 14; }
        if (doing === 'work' || doing === 'repair') { reach = 20; span = 18; }
        if (eating) { reach = side === -1 ? 26 - bite * 9 : 27; span = 18; }
        if (playing) {
          reach = spot === 3 ? barAt(tick) : 17;
          span = spot === 2 && side === 1 ? 29 : 18;
        }
        if (person.carrying) { reach = 30; span = 17; }
        line(c, navy, 15, -6, side * 16, reach, side * span);
        line(c, coat, 10, -6, side * 16, reach, side * span);
        disc(c, reach, side * span, 6.5, navy);
        disc(c, reach, side * span, 4.5, suited ? brass : look.skin);
      }
      if (doing === 'suitUp' && !suited) {
        const elapsed = person.since == null ? 0 : Math.max(0, tick - person.since);
        const progress = person.part ?? elapsed / Math.max(1, (person.until ?? tick) - (person.since ?? tick));
        line(c, navy, 11, -20, -16, -20, 16);
        line(c, gold, 7, -20, -16, -20, -16 + 32 * Math.min(1, progress));
      }
    }
    c.save();
    c.translate(resting ? -3 : 3 + Math.abs(stride) * 2, 0);
    if (doing === 'chat' || doing === 'queue') c.rotate(0.24 * Math.sin(time * 0.24));
    drawHead(c, look, suited, resting, doing === 'hurt' || doing === 'argue');
    c.restore();
    if (resting) {
      box(c, 14, -20, 13, 40, '#c7d1ff', 4);
      line(c, '#595198', 2, 26, -18, 26, 18);
    }
    if (doing === 'hurt') {
      line(c, ivory, 6, -12, -15, -4, -8);
      line(c, coral, 4, -9, -13, -7, -11);
    }
  }
}

// A narrow filmstrip per moving passenger. A single shared writable image
// makes WebKit copy the entire crowd on every new pose. Keep <= 10 MiB.
const strips = new Map<string, { pen: Pen; ready: number }>();
let frames = 0;
const rates: Partial<Record<ColonistArt['doing'], number>> = {
  idle: 0, hurt: 0, rest: 0, walk: 1.14, eat: 0.39, argue: 0.74, wash: 0.06, queue: 0.08,
  work: 0.74, repair: 0.74, chat: 0.24, cross: 1.14,
};

function stamp(c: Pen, person: ColonistArt, time: number, rate: number) {
  const walk = person.doing === 'walk';
  const count = !rate ? 1 : walk ? 5 : 8;
  const phase = walk ? 2 + Math.round(2 * Math.sin(time * rate)) : Math.round(time * rate * 4 / Math.PI) & 7;
  const key = [person.looks, person.doing, person.suit != null, !!person.carrying, person.at?.spot].join('/');
  let strip = strips.get(key);
  if (!strip) {
    while (frames + count > 640 || strips.size >= 192) {
      const [old, entry] = strips.entries().next().value!;
      strips.delete(old);
      frames -= entry.pen.canvas.width / 64;
      entry.pen.canvas.width = 0;
    }
    const image = document.createElement('canvas');
    image.width = 64 * count;
    image.height = 64;
    strip = { pen: image.getContext('2d')!, ready: 0 };
    strips.set(key, strip);
    frames += count;
  }
  const { pen } = strip;
  if (!(strip.ready & (1 << phase))) {
    const angle = walk ? Math.asin((phase - 2) / 2) : phase * Math.PI / 4;
    pen.save();
    pen.translate(phase * 64 + 32, 32);
    pen.scale(0.54, 0.54);
    const moment = rate ? angle / rate : 0;
    body(pen, person, moment, moment);
    pen.restore();
    strip.ready |= 1 << phase;
  }
  const span = 64 / 0.54;
  c.drawImage(pen.canvas, phase * 64, 0, 64, 64, -span / 2, -span / 2, span, span);
}

/** Actual path point and local heading are supplied by the caller. Only
 * the limb animation is quantized. Positions, heading and cues stay live. */
export function drawColonist(
  c: Pen, x: number, y: number, s: number, tick: number, person: ColonistArt,
  face = heading(person), turn = 0,
) {
  if (s < 6) return;
  const size = Math.min(s, 168);
  const time = tick + (person.looks >>> 0) % 173;
  c.save();
  c.translate(x, y);
  c.save();
  c.rotate(face);
  c.scale(size / 100, size / 100);
  if (s < 15) {
    const look = appearance(person.looks);
    const suited = person.suit != null;
    disc(c, 0, 0, 31, navy);
    disc(c, 0, 0, 24, suited ? ivory : look.coat);
    disc(c, 4, 0, 16, suited ? '#267889' : look.skin);
    if (suited) box(c, 6, -13, 8, 26, gold);
  } else {
    const sport = person.doing === 'play';
    const rate = sport ? [0.29, 0.29, 0.53, 0.32][person.at?.spot ?? -1]
      : person.doing === 'work' && person.carrying ? 0 : rates[person.doing];
    if (s < 48 && rate !== undefined) stamp(c, person, sport ? tick : time, rate);
    else body(c, person, time, tick);
    if (person.carrying) cargo(c, person.carrying, 35, 0, 34, face + turn);
  }
  c.restore();
  aside(c, person, size, tick, turn);
  c.restore();
}

// Structural subset of Mercury's Figure so the art still builds on the
// signed base. The heading includes room rotation. Only the bubble unturns.
interface FigureArt {
  id: number;
  looks: number;
  face: number;
  doing: ColonistArt['doing'];
  suit: boolean;
  clock: number;
  part: number;
  spot?: number;
  says?: ColonistArt['says'];
  own: boolean;
}
export function drawPerson(c: Pen, f: FigureArt, x: number, y: number, px: number, turn = 0) {
  // figures.ts offsets each person's clock by id * 13. Align both rackets
  // with the room's single ball. No player-specific phase for that rally.
  const tick = f.doing === 'play' ? f.clock - f.id * 13 : f.clock;
  drawColonist(c, x, y, px, tick, {
    looks: f.looks, doing: f.doing, part: f.part, suit: f.suit || undefined,
    at: f.spot === undefined ? undefined : { spot: f.spot }, says: f.own ? f.says : undefined,
  }, f.face, turn);
}
