import { MODULES, boxOf, quiet, reasonsOf, type Blocker, type Good, type OwnModuleView } from '../shared';
import { changingUntil } from './changeover';
import { countdown } from './freight';
import { box, brass, coral, deckFont, disc, frost, ink, lettering, line, mint, packet, poly, print, trim, type Pen } from './atlas';

/** Help is on the way, waits for a free bot, or there is none. The same colors in the world and in the text. */
export type Hope = 'coming' | 'waiting' | 'none';
export function hopeOf(b: Blocker): Hope {
  const help = 'supply' in b ? b.supply : b.code === 'noOperator' ? b.bot : 'none';
  return help === 'coming' || help === 'waiting' ? help : 'none';
}
const colors: Record<Hope, string> = { coming: frost, waiting: brass, none: coral };

type Mark =
  | 'energy'
  | 'bot'
  | 'path'
  | 'off'
  | 'broken'
  | 'recipe'
  | 'rock'
  | 'ship'
  | 'command'
  | 'exhaust'
  | 'limit'
  | 'change'
  | { good: Good; full?: true };
export interface Sign {
  mark: Mark;
  color: string;
  /** Written on the edge of the sign close up. */
  note?: string;
  /** Written as soon as there is a sign. */
  always?: true;
}
/**
 * What a room lacks, that it made as much as you asked for, or how long it still gets ready for another recipe.
 * Nothing for a room that runs or could run.
 */
export function signsOf(m: OwnModuleView, tick = 0): Sign[] {
  const list = new Map<string, Sign>();
  const until = changingUntil(m);
  // The first one. What else is missing can come meanwhile.
  if (until !== undefined && until > tick) list.set('change', { mark: 'change', color: frost, note: countdown(until, tick), always: true });
  const add = (mark: Mark, color: string) => {
    const key = typeof mark === 'string' ? mark : mark.good + (mark.full ?? '');
    if (!list.has(key)) list.set(key, { mark, color });
  };
  for (const b of reasonsOf(m)) {
    if (b.code === 'noTarget') continue;
    if (b.code === 'stockTarget') {
      // Switched off by hand, it would not go on below the limit either.
      if (m.status.blockers.every((o) => o.code !== 'off')) list.set('limit', { mark: 'limit', color: mint, note: b.have + '/' + b.limit });
      continue;
    }
    const color = b.code === 'off' ? trim : colors[hopeOf(b)];
    if (b.code === 'noEnergy') add('energy', color);
    else if (b.code === 'noMaterial') add({ good: b.good }, color);
    else if (b.code === 'outputFull') add({ good: b.good, full: true }, color);
    else if (b.code === 'noOperator') add('bot', color);
    else {
      const marks = {
        unreachable: 'path',
        off: 'off',
        damaged: 'broken',
        noRecipe: 'recipe',
        rockInWay: 'rock',
        shipInWay: 'ship',
        noCommand: 'command',
        choked: 'exhaust',
      } as const;
      if (b.code in marks) add(marks[b.code as keyof typeof marks], color);
    }
    // There is some aboard, but nobody can walk here with it.
    if (('supply' in b && b.supply === 'noRoute') || (b.code === 'noOperator' && b.bot === 'noRoute')) add('path', coral);
  }
  return [...list.values()];
}

/** One symbol, about one unit across. */
function symbol(c: Pen, mark: Mark, color: string) {
  if (mark === 'energy') return packet(c, 'energy', 0, 0, 1);
  if (typeof mark === 'object') {
    if (!mark.full) return packet(c, mark.good, 0, 0, 1);
    // The good, stuck under a lid.
    packet(c, mark.good, 0, 0.13, 0.76);
    line(c, ink, 0.24, -0.36, -0.3, 0.36, -0.3);
    line(c, color, 0.13, -0.36, -0.3, 0.36, -0.3);
    return;
  }
  switch (mark) {
    case 'bot':
      box(c, -0.4, -0.24, 0.8, 0.36, '#ffb54e', 0.09);
      box(c, -0.27, -0.38, 0.54, 0.76, '#ffebc7', 0.16);
      box(c, -0.22, -0.32, 0.44, 0.3, '#0f2442', 0.1);
      for (const x of [-0.1, 0.1]) disc(c, x, -0.17, 0.05, '#6cf7ff');
      break;
    case 'path':
      line(c, '#dcebf0', 0.15, -0.4, 0.16, -0.17, 0.16, -0.17, -0.06);
      line(c, '#dcebf0', 0.15, 0.4, -0.16, 0.17, -0.16, 0.17, 0.06);
      line(c, color, 0.13, -0.14, 0.38, 0.14, -0.38);
      break;
    case 'off':
      c.beginPath();
      c.arc(0, 0.04, 0.3, -Math.PI * 0.28, Math.PI * 1.28);
      c.lineWidth = 0.13;
      c.strokeStyle = '#dcebf0';
      c.stroke();
      line(c, '#dcebf0', 0.13, 0, -0.38, 0, 0);
      break;
    case 'broken':
      box(c, -0.34, -0.34, 0.68, 0.68, '#7794a5', 0.09);
      line(c, ink, 0.13, 0.1, -0.36, -0.08, -0.08, 0.12, 0.04, -0.1, 0.36);
      break;
    case 'recipe':
      c.scale(0.05, 0.05);
      print(c, 0, 0.6, '?', color, lettering.emphasis);
      break;
    case 'rock':
      poly(c, '#a89cae', -0.38, 0.08, -0.22, -0.3, 0.18, -0.34, 0.4, 0.02, 0.2, 0.34, -0.2, 0.32);
      line(c, '#5d5368', 0.07, -0.12, -0.14, 0.06, 0.04, -0.04, 0.18);
      break;
    case 'ship':
      poly(c, '#7fd0ff', 0.4, 0, -0.32, -0.32, -0.16, 0, -0.32, 0.32);
      break;
    case 'change':
      // Two arrows after each other in a circle: one thing out, another one in.
      for (const a of [0, Math.PI]) {
        c.save();
        c.rotate(a);
        c.beginPath();
        c.arc(0, 0, 0.29, -Math.PI * 0.86, -Math.PI * 0.2);
        c.lineWidth = 0.14;
        c.strokeStyle = '#f2fffb';
        c.stroke();
        poly(c, '#f2fffb', 0.44, -0.2, 0.06, -0.16, 0.3, 0.12);
        c.restore();
      }
      break;
    case 'limit':
      // As much as was asked for: a tick right under the line.
      line(c, color, 0.13, -0.4, -0.36, 0.4, -0.36);
      line(c, '#f2fffb', 0.17, -0.31, 0.08, -0.08, 0.32, 0.34, -0.14);
      break;
    case 'exhaust':
      // A bell with a bar right behind it.
      poly(c, '#7794a5', 0.4, -0.15, 0.4, 0.15, -0.02, 0.3, -0.02, -0.3);
      line(c, color, 0.15, -0.27, -0.36, -0.27, 0.36);
      break;
    case 'command':
      c.scale(0.05, 0.05);
      print(c, 0, 0.6, '!', color, lettering.emphasis);
  }
}

/**
 * Puts what a room lacks right on it, upright and readable from the zoom at
 * which rooms can be told apart. `s` is a cell in pixels, and the pen is in the
 * ship's own axes. A sign that would hide one drawn before it stays away.
 */
export function drawSigns(c: Pen, rooms: Iterable<OwnModuleView>, s: number, turn: number, tick = 0) {
  if (s < 6) return;
  const size = Math.max(12, Math.min(25, 5.5 + s * 0.62));
  const taken: { x: number; y: number }[] = [];
  for (const m of rooms) {
    const signs = signsOf(m, tick);
    const b = boxOf(m);
    let x = (b.x + b.w / 2) * s,
      y = (b.y + b.h / 2) * s;
    if (!signs.length) {
      // Close up, a small mark tells that an idle machine has nothing to do.
      if (s >= 44 && m.status.blockers.some(quiet)) {
        c.save();
        c.translate((b.x + 0.24) * s, (b.y + 0.24) * s);
        c.rotate(-turn);
        disc(c, 0, 0, 9, ink + 'c0');
        print(c, 0, 0, '–', trim, lettering.label);
        c.restore();
      }
      continue;
    }
    if (taken.some((t) => Math.hypot(t.x - x, t.y - y) < size * 0.95)) continue;
    taken.push({ x, y });
    // The recipe of a fabricator is in its middle, so the signs go above it.
    const lift = MODULES[m.type].fab && s >= 14 ? Math.min(b.w, b.h) * s * 0.27 : 0;
    x += Math.sin(-turn) * -lift;
    y += -Math.cos(turn) * lift;
    const step = size * 1.16;
    const most = Math.max(1, Math.min(3, Math.floor((Math.sqrt(b.w * b.h) * s * 1.15) / step)));
    const shown = signs.slice(0, most);
    const noted = shown.find(({ note, always }) => note && (always || s >= 30));
    c.save();
    c.translate(x, y);
    c.rotate(-turn);
    shown.forEach(({ mark, color }, i) => {
      c.save();
      c.translate((i - (shown.length - 1) / 2) * step, 0);
      // Trouble nobody is taking care of beats a little.
      const beat = color === coral ? 1 + 0.05 * Math.sin(tick * 0.45) : 1;
      c.scale(size * beat, size * beat);
      disc(c, 0, 0, 0.66, ink);
      disc(c, 0, 0, 0.6, color);
      disc(c, 0, 0, 0.5, '#10243a');
      if (color === frost) {
        // A light runs round the rim while it is on the way.
        const a = tick * 0.32;
        c.beginPath();
        c.arc(0, 0, 0.55, a, a + 1.3);
        c.lineWidth = 0.13;
        c.strokeStyle = '#ffffff';
        c.stroke();
      }
      c.scale(0.76, 0.76);
      symbol(c, mark, color);
      c.restore();
    });
    if (noted) {
      const { note = '', color } = noted;
      // On the upper edge of the sign, away from the recipe below it.
      c.font = deckFont(lettering.compact);
      const w = c.measureText(note).width + 8;
      box(c, -w / 2, -size * 0.66 - 9, w, 13, ink, 4);
      print(c, 0, -size * 0.66 - 2.5, note, color, lettering.compact);
    }
    c.restore();
  }
}
