/** PLACEHOLDER by Mercury until the original of Astra in `../art` takes its place, see `../README.md`. Do not polish. */
import {
  clamp,
  type Complaint,
} from '../../../shared';
import { box, coral, disc, ink, line, packet, poly, type Pen } from '../../atlas';
import type { Figure } from '../figures';
import { COURTS } from './rooms';

/**
 * People, straight from above. They have a round head with hair, clothes in colours of their own and two bare hands, and are
 * much smaller than a bot, so nobody takes one for the other. Everything they are seen doing is what the host says they do.
 */
const tau = Math.PI * 2;
const SKIN = ['#ffd9b8', '#f0b98d', '#d3966a', '#a86f47', '#7a4d33'],
  HAIR = ['#2b2230', '#5b3826', '#8f5a2c', '#d9a441', '#e8e2d6', '#b8452f', '#3c4f7a'],
  CLOTHES = ['#ef6f6c', '#58b368', '#4f86d9', '#e9b44c', '#9a6fd1', '#3fb7b0', '#e58fb8', '#8c9a5b'];
export interface Looks {
  skin: string;
  hair: string;
  clothes: string;
  /** Short, long, a bun, curls, a cap, or next to none. */
  style: number;
}
/** The same person looks the same everywhere, on a list as on the map. */
export function looksOf(looks: number): Looks {
  const mix = Math.imul(looks + 7, 0x9e3779b1) >>> 0;
  return {
    skin: SKIN[mix % SKIN.length],
    hair: HAIR[(mix >>> 5) % HAIR.length],
    clothes: CLOTHES[(mix >>> 11) % CLOTHES.length],
    style: (mix >>> 17) % 6,
  };
}

/** Hair from above: the forehead is at +x. */
function hair(c: Pen, { hair, style }: Looks, detail: boolean) {
  if (style === 5) {
    // Next to none, with a beard under the chin instead.
    if (detail) box(c, 9, -6, 6, 12, hair, 3);
    return;
  }
  if (style === 1) box(c, -17, -11, 14, 22, hair, 7);
  if (style === 2) disc(c, -13, 0, 6, hair);
  if (style === 3) for (const [x, y] of [[-9, -7], [-11, 0], [-9, 7], [-2, -10], [-2, 10], [3, -6], [3, 5]]) disc(c, x, y, 5.4, hair);
  c.beginPath();
  c.arc(0, 0, 12, 0.32 * Math.PI, 1.68 * Math.PI);
  c.quadraticCurveTo(-1, -4, -1 + 4, 0);
  c.quadraticCurveTo(-1, 4, 12 * Math.cos(0.32 * Math.PI), 12 * Math.sin(0.32 * Math.PI));
  c.fillStyle = hair;
  c.fill();
  if (style === 4) {
    // A cap with its peak over the forehead.
    disc(c, -1, 0, 11, '#f4f1e6');
    box(c, 6, -8, 9, 16, '#d75f39', 4);
  }
}
/** The head, about 26 units wide. */
export function head(c: Pen, looks: Looks, detail: boolean, blink = false) {
  disc(c, 0, 0, 14, ink);
  disc(c, 0, 0, 12, looks.skin);
  hair(c, looks, detail);
  if (!detail) return;
  disc(c, 12.5, 0, 2.4, looks.skin);
  for (const y of [-4.2, 4.2]) box(c, 7.6, y - (blink ? 0.6 : 1.7), 2.6, blink ? 1.2 : 3.4, ink, 1);
}
function helmet(c: Pen, detail: boolean) {
  box(c, -25, -12, 14, 24, ink, 5);
  box(c, -23, -10, 10, 20, '#a9bcc6', 4);
  disc(c, 0, 0, 17, ink);
  disc(c, 0, 0, 15, '#fff7e0');
  c.beginPath();
  c.arc(0, 0, 13, -0.95, 0.95);
  c.quadraticCurveTo(1, 0, 13 * Math.cos(0.95), -13 * Math.sin(0.95));
  c.fillStyle = '#2470a5';
  c.fill();
  if (detail) line(c, '#b9efff', 2.4, 9, -7, 11, -2);
}
function limb(c: Pen, sleeve: string, hand: string, ...p: number[]) {
  line(c, ink, 10, ...p);
  line(c, sleeve, 6.4, ...p);
  disc(c, p[p.length - 2], p[p.length - 1], 4.6, ink);
  disc(c, p[p.length - 2], p[p.length - 1], 3.4, hand);
}

/** `c` is where they are, in units of a hundredth of a cell, with +x the way they look. */
function body(c: Pen, f: Figure, looks: Looks, detail: boolean) {
  const { doing, clock, moving, suit } = f;
  const cloth = suit ? '#ff922f' : looks.clothes,
    hand = suit ? '#fff5d6' : looks.skin,
    shoes = suit ? '#fff5d6' : '#33404f';
  const step = moving && f.ship !== null ? Math.sin(clock * 2.1) : 0;
  if (f.lying) return;
  if (doing === 'cross' || (f.ship === null && suit)) {
    if (moving)
      for (const y of [-7, 7]) {
        poly(c, '#47dfff', -20, y - 5, -42 - 5 * Math.sin(clock * 2 + y), y, -20, y + 5);
        poly(c, '#dcffff', -20, y - 2.5, -30, y, -20, y + 2.5);
      }
    // They float, with legs behind them.
    for (const y of [-7, 7]) box(c, -30, y - 4.5, 18, 9, cloth, 4);
  } else
    for (const side of [-1, 1]) {
      const x = step * side * 9;
      box(c, x - 8, side * 8 - 5, 17, 10, ink, 5);
      box(c, x - 6, side * 8 - 3.4, 13, 7, shoes, 3);
    }
  // Shoulders.
  const hands: [number, number][] = [-1, 1].map((side) => {
    switch (doing) {
      case 'walk':
        return [-step * side * 13 + 2, side * 21];
      case 'eat':
        return side < 0 ? [25, -11] : [22 - 12 * Math.max(0, Math.sin(clock * 0.45)), 6];
      case 'play':
        if (f.spot === 2) return [20 + 8 * throwing(clock), side * 7];
        return side < 0 ? [-3, -20] : [14 + 7 * swing(f), 22 - 12 * swing(f)];
      case 'argue':
        return [17 + 6 * Math.sin(clock * 0.9 + side), side * (17 + 5 * Math.cos(clock * 0.8))];
      case 'chat':
        return side < 0 ? [2, -19] : [15 + 3 * Math.sin(clock * 0.3), 15];
      case 'suitUp':
        return [21, side * (8 + 3 * Math.sin(clock * 0.8))];
      case 'wash':
        return [4 + 5 * Math.sin(clock * 0.7 + side), side * 14];
      case 'cross':
        return [12, side * 19];
      default:
        return [3 + Math.sin(clock * 0.09) * 1.2, side * 20];
    }
  });
  hands.forEach((h, i) => limb(c, cloth, hand, -1, (i ? 1 : -1) * 15, ...h));
  c.beginPath();
  c.ellipse(-1, 0, 13, 22, 0, 0, tau);
  c.fillStyle = ink;
  c.fill();
  c.beginPath();
  c.ellipse(-1, 0, 10.6, 19.6, 0, 0, tau);
  c.fillStyle = cloth;
  c.fill();
  if (detail && !suit) line(c, '#ffffff66', 3, -4, -14, -7, 0, -4, 14);
  if (suit && detail) box(c, -4, -18, 6, 36, '#fff5d6', 2);
  if (doing === 'play' && f.spot !== undefined && f.spot < 2) {
    const [x, y] = hands[1];
    c.save();
    c.translate(x, y);
    c.rotate(0.5 - 0.7 * swing(f));
    line(c, '#d9a441', 4, 0, 0, 12, 0);
    c.beginPath();
    c.ellipse(22, 0, 12, 9, 0, 0, tau);
    c.fillStyle = '#f4f1e680';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#d75f39';
    c.stroke();
    c.restore();
  }
}
/** A tennis ball needs so many ticks across and back again. */
const RALLY = 24;
const rally = (tick: number) => {
  const t = (tick % RALLY) / RALLY;
  return t < 0.5 ? t * 2 : 2 - t * 2;
};
/** Both hit the ball when it is at their end, so they must share one clock: `clock` differs by person. */
const swing = (f: Figure) => {
  const at = rally(f.clock - f.id * 13);
  const near = f.spot === 0 ? 1 - at : at;
  return Math.max(0, (near - 0.72) / 0.28);
};
const throwing = (clock: number) => Math.max(0, 1 - Math.abs((clock % 40) - 6) / 6);

/** Somebody in bed or on the bench, in the axes of the room. */
function lying(c: Pen, f: Figure, looks: Looks, detail: boolean) {
  if (f.doing === 'play') {
    // On the bench, head toward the wall, lifting a bar.
    const up = 0.5 + 0.5 * Math.sin(f.clock * 0.22);
    for (const y of [-7, 7]) box(c, -42, y - 5, 24, 10, '#33404f', 4);
    box(c, -24, -15, 32, 30, ink, 9);
    box(c, -22, -13, 28, 26, looks.clothes, 8);
    c.save();
    c.translate(18, 0);
    head(c, looks, detail, true);
    c.restore();
    for (const side of [-1, 1]) limb(c, looks.clothes, looks.skin, 2, side * 14, 2 + up * 7, side * 24);
    const x = 2 + up * 7;
    line(c, ink, 7, x, -46, x, 46);
    line(c, '#dfe8ea', 4, x, -46, x, 46);
    for (const y of [-43, -36, 36, 43]) box(c, x - 13, y - 2.8, 26, 5.6, y % 2 ? '#d75f39' : '#22303c', 2);
    return;
  }
  // The bed is 88 long around this spot. Head on the pillow, the rest under the quilt.
  c.save();
  c.translate(-21, 0);
  c.rotate(Math.sin(f.id) * 0.5);
  head(c, looks, detail, true);
  c.restore();
  const breath = 1 + 0.03 * Math.sin(f.clock * 0.12);
  c.beginPath();
  c.ellipse(17, 0, 22 * breath, 14 * breath, 0, 0, tau);
  c.fillStyle = '#ffffff2e';
  c.fill();
  if (detail) for (let i = 0; i < 2; i++) z(c, -20 + i * 9, -17 - i * 7 - ((f.clock * 0.25) % 6), 5 + i * 2);
}
function z(c: Pen, x: number, y: number, s: number) {
  line(c, '#fffbe6', 2, x, y, x + s, y, x, y + s, x + s, y + s);
}

/** `turn` is how far the ship is turned, so that speech stays upright. */
export function drawPerson(c: Pen, f: Figure, x: number, y: number, px: number, turn = 0) {
  const looks = looksOf(f.looks),
    detail = px >= 30;
  if (px < 13) {
    // Far away a dot in the colour of the clothes, smaller than any bot.
    disc(c, x, y, Math.max(1.8, px * 0.19), ink);
    disc(c, x, y, Math.max(1.2, px * 0.14), f.suit ? '#ff922f' : looks.clothes);
    return;
  }
  c.save();
  c.translate(x, y);
  c.save();
  c.rotate(f.face);
  c.scale(px / 100, px / 100);
  c.lineJoin = c.lineCap = 'round';
  if (f.lying) lying(c, f, looks, detail);
  else {
    body(c, f, looks, detail);
    c.save();
    c.translate(f.doing === 'eat' ? 2 + 2 * Math.max(0, Math.sin(f.clock * 0.45)) : 1.5, 0);
    if (f.suit) helmet(c, detail);
    else head(c, looks, detail, f.clock % 47 < 2);
    c.restore();
    if (f.doing === 'eat') {
      disc(c, 30, 0, 9, ink);
      disc(c, 30, 0, 7.4, '#fff5d6');
      disc(c, 30, 0, 5, f.part > 0.85 ? '#f7dcae' : '#e2872f');
    }
    if (f.doing === 'wash') steam(c, f.clock);
    if (f.doing === 'argue' && f.clock % 18 < 9) for (const a of [-0.6, 0, 0.6]) line(c, coral, 3, 26 * Math.cos(a), 26 * Math.sin(a), 35 * Math.cos(a), 35 * Math.sin(a));
  }
  c.restore();
  c.rotate(-turn);
  const talk = f.doing === 'chat' || f.doing === 'argue';
  if (px >= 17 && f.own && (f.says || (talk && detail))) bubble(c, f.says ?? (f.doing as 'chat' | 'argue'), px, f.clock);
  c.restore();
}
/** Warm water: only a cloud with a head in it can be seen. */
function steam(c: Pen, clock: number) {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + clock * 0.02,
      r = 15 + 5 * Math.sin(clock * 0.12 + i);
    disc(c, r * Math.cos(a), r * Math.sin(a), 7 + 2 * Math.sin(clock * 0.2 + i * 2), '#f2fdffd0');
  }
  for (let i = 0; i < 6; i++) {
    const q = (clock * 0.09 + i / 6) % 1,
      a = i * 1.05;
    disc(c, (8 + 26 * q) * Math.cos(a), (8 + 26 * q) * Math.sin(a), 2.2, '#8fdcff');
  }
}

const URGENT: readonly string[] = ['choking', 'starving', 'parched', 'filthy', 'hurt'];
function bubble(c: Pen, says: Complaint | 'chat' | 'argue', px: number, clock: number) {
  const s = clamp(px * 0.44, 13, 26);
  const urgent = URGENT.includes(says);
  c.translate(px * 0.2, -px * 0.24 - s * 0.62);
  if (urgent) c.translate(0, Math.sin(clock * 0.5) * 1.2);
  c.scale(s / 24, s / 24);
  c.lineJoin = c.lineCap = 'round';
  const back = urgent ? '#ffe0d6' : '#ffffff';
  for (const [grow, color] of [[1.8, urgent ? '#b3261e' : ink], [0, back]] as const) {
    c.beginPath();
    c.roundRect(-12 - grow, -12 - grow, 24 + 2 * grow, 21 + 2 * grow, 8);
    c.fillStyle = color;
    c.fill();
    poly(c, color, -9 - grow * 0.6, 6, -9 - grow, 15 + grow * 1.4, 1 + grow, 7);
  }
  mood(c, says, clock);
}
/** What it is about, 24 units across around the middle. Also used beside a name on a list. */
export function mood(c: Pen, says: Complaint | 'chat' | 'argue', clock = 0) {
  switch (says) {
    case 'hungry':
    case 'starving':
      return packet(c, 'food', 0, -1.5, 17);
    case 'thirsty':
    case 'parched':
      return packet(c, 'water', 0, -1.5, 16);
    case 'choking':
      // Air: three lines of wind.
      for (const [y, w] of [[-6, 11], [-1.5, 16], [3, 9]]) line(c, '#1d8fc9', 2.6, -w / 2, y, w / 2, y);
      return;
    case 'dirty':
    case 'filthy':
      for (const [x, y, r] of [[-4, 0, 5], [4, -4, 4], [4.5, 3.4, 2.8]]) {
        disc(c, x, y - 1.5, r, '#4aa3c7');
        disc(c, x, y - 1.5, r - 1.4, '#dff6ff');
      }
      return;
    case 'bored':
      disc(c, 0, -1.5, 7, '#3fae6d');
      line(c, '#ffffff', 1.8, -5, -6, -2, -1.5, -5, 3);
      line(c, '#ffffff', 1.8, 5, -6, 2, -1.5, 5, 3);
      return;
    case 'hurt':
      box(c, -2.6, -8.5, 5.2, 14, '#d8352a', 1);
      box(c, -7, -4.1, 14, 5.2, '#d8352a', 1);
      return;
    case 'argue':
      line(c, '#d8352a', 2.6, -7, -5, -2, 1, 1, -6, 6, 2);
      return;
    case 'chat':
      for (let i = 0; i < 3; i++) disc(c, -6 + i * 6, -1.5 - (Math.floor(clock / 5) % 3 === i ? 2 : 0), 1.9, '#345');
  }
}

/** The balls in the air of a rec hall, in its own units. They fly only between people who really play. */
export function balls(c: Pen, playing: readonly boolean[], tick: number) {
  const ball = (x: number, y: number, r: number, color: string) => {
    disc(c, x, y, r + 2, ink);
    disc(c, x, y, r, color);
  };
  if (playing[0] || playing[1]) {
    const t = rally(tick),
      high = 1 - Math.abs(t - 0.5) * 2;
    // Alone they hit it against the net.
    const [from, to] = playing[0] && playing[1] ? [128, 332] : playing[0] ? [128, 222] : [240, 332];
    ball(from + (to - from) * t, 146 + 12 * Math.sin(tick * 0.05), 5 + high * 2.4, '#dcff4f');
  }
  if (playing[2]) {
    const t = (tick % 40) / 40;
    const { x, y } = COURTS.hoop;
    // Up in an arc into the hoop, and it rolls back.
    if (t < 0.55) ball(x, 126 + (y + 4 - 126) * (t / 0.55), 8 + 7 * Math.sin((t / 0.55) * Math.PI), '#ff8a3c');
    else ball(x + 14 * Math.sin((t - 0.55) * 7), y + 8 + ((t - 0.55) / 0.45) * 62, 8, '#ff8a3c');
  }
}
