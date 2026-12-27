import { Shop, navy, ivory, pale, orange, gold, turquoise } from '../../metal';
import type { Pen } from '../../atlas';
import type { ColonistArt } from './manifest';

type Symbol = NonNullable<ColonistArt['says']> | 'rest' | 'argue' | 'chat' | 'queue' | 'suitUp';
const urgent = (kind: Symbol) => kind === 'starving' || kind === 'parched' || kind === 'choking' || kind === 'hurt';
const bubbles = new Map<Symbol, HTMLCanvasElement>();

// Original marks in place of platform emoji. A red serrated edge changes
// the silhouette as well as the colour of an urgent complaint.
function bubble(kind: Symbol) {
  let image = bubbles.get(kind);
  if (image) return image;
  image = document.createElement('canvas');
  image.width = image.height = 72;
  const c = image.getContext('2d')!;
  c.translate(36, 31);
  c.scale(1.5, 1.5);
  const p = new Shop(c);
  const red = '#ff6246';
  if (urgent(kind) || kind === 'argue')
    p.path('M-19 2L-22 -9L-13 -10L-12 -18L-2 -15L6 -19L11 -13L20 -13L18 -2L22 6L13 9L10 16L1 14L-6 22L-8 14L-20 12Z', red, 3);
  else p.path('M-18 -6Q-18 -16 -7 -16H7Q18 -16 18 -6V4Q18 14 6 14H0L-7 21L-8 14Q-18 14 -18 4Z', ivory, 3);
  switch (kind) {
    case 'choking':
      p.stroke('M-2 -8H3V-3L-6 5M3 -3L8 4', navy, 3);
      for (const side of [-1, 1]) p.at(2, 1, 0, () => {
        c.scale(side, 1);
        p.path('M2 1Q6 -13 10 3Q11 10 2 7Z', ivory, 2);
      });
      break;
    case 'hungry':
    case 'starving':
      p.path('M-12 -1H12Q10 9 0 9Q-10 9 -12 -1Z', gold, 2.5);
      p.stroke('M-6 -5V-8M0 -5V-10M6 -5V-8M-6 9H6', navy, 2.5);
      break;
    case 'thirsty':
    case 'parched':
      p.path('M0 -12Q-16 8 0 9Q16 8 0 -12Z', '#3bbaff', 2.4);
      p.stroke('M-4 0Q-5 4 -2 5', ivory, 2);
      break;
    case 'filthy':
    case 'dirty':
      p.rect(-11, -2, 22, 11, turquoise, 4, 2.5);
      p.dot(-4, -6, 5, pale, 2);
      p.dot(5, -8, 3, pale, 2);
      if (kind === 'filthy') p.stroke('M-10 9L10 -9', '#cc4234', 3);
      break;
    case 'bored':
      p.dot(0, -1, 11, gold, 2);
      p.stroke('M-7 -4H-3M3 -4H7M-4 5Q0 1 4 5', navy, 2.7);
      break;
    case 'hurt':
      p.at(0, -1, -0.7, () => {
        p.rect(-13, -6, 26, 12, ivory, 5, 2);
        p.rect(-4, -4, 8, 8, orange, 1);
        for (const x of [-8, 8]) p.dot(x, 0, 1.3, navy);
      });
      break;
    case 'argue':
      p.path('M-2 -12H8L2 -3H9L-5 11L-2 2H-9Z', ivory, 2);
      break;
    case 'rest':
      p.stroke('M-8 0H0L-8 8H0M2 -9H10L2 -1H10', '#544b98', 3);
      break;
    case 'chat':
      for (const x of [-8, 0, 8]) p.dot(x, -1, 2.6, navy);
      break;
    case 'queue':
      p.dot(0, -1, 11, gold, 2);
      p.stroke('M0 -8V0L6 3', navy, 3);
      break;
    case 'suitUp':
      p.dot(0, -1, 11, pale, 2);
      p.rect(-9, -5, 18, 10, navy, 4);
      p.rect(-6, -3, 9, 3, turquoise, 1);
  }
  bubbles.set(kind, image);
  return image;
}

// One short aside or one warning per person. Never an individual HUD.
export function aside(c: Pen, person: ColonistArt, s: number, tick: number, turn: number) {
  const action = person.doing;
  const kind = person.says ?? (action === 'hurt' || action === 'argue' || action === 'rest' || action === 'chat'
    || action === 'queue' || action === 'suitUp' ? action : undefined);
  if (!kind || s < 15) return;
  const phase = (tick + (person.looks >>> 0) % 61) % 64;
  if (!person.says && kind !== 'argue' && kind !== 'hurt' && kind !== 'suitUp' && (phase > 23 || s < 26)) return;
  const size = Math.max(14, Math.min(34, s * 0.48));
  c.save();
  c.rotate(-turn);
  c.drawImage(bubble(kind), s * 0.22 - size / 2, -s * 0.17 - size, size, size);
  c.restore();
}
