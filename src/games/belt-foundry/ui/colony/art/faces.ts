import { Shop, navy, shadow, ivory, pale, ice, gold } from '../../metal';
import type { Pen } from '../../atlas';

const complexions = ['#ffd7a0', '#d58959', '#a96749', '#ffbd85', '#894934', '#f1ae7e'];
const hair = [
  ['#392839', '#664052'], ['#a74328', '#eb7637'], ['#e39839', '#ffce62'],
  ['#242135', '#423757'], ['#9eacbf', '#eff3e8'], ['#542f29', '#915243'],
];
const coats = ['#ed6e43', '#7d6ee0', '#10baa2', '#ffb438', '#318bd9', '#cc5685', '#88b634'];
export function appearance(looks: number) {
  // Distribute adjacent names across different cuts, colours and uniforms.
  const id = Math.imul(looks ^ (looks >>> 16), 0x9e3779b1) >>> 0;
  return {
    skin: complexions[(id >>> 10) % complexions.length],
    locks: hair[(id >>> 21) % hair.length],
    cut: (id >>> 3) % 5,
    coat: coats[(id >>> 16) % coats.length],
  };
}
type Look = ReturnType<typeof appearance>;

function helmet(p: Shop) {
  p.dot(0, 0, 23, pale, 3);
  p.dot(0, -2, 21, ivory);
  p.stroke('M-14 -12Q-6 -22 8 -17', '#ffffff', 3);
  for (const x of [-22, 17]) {
    p.rect(x, -5, 6, 14, gold, 3, 2);
    p.rect(x + 1, -3, 3, 4, ivory, 1);
  }
  p.path('M-17 1Q-16 -8 0 -8Q16 -8 17 1Q19 18 0 19Q-19 18 -17 1',
    p.ramp(-8, 26, '#277b88', '#184863', shadow), 3);
  p.stroke('M-13 3Q-13 -3 -5 -3M0 -4H4', ice, 2.5);
  for (const x of [-6, 6]) p.rect(x - 1.8, 5, 3.6, 6, '#ffdc89', 1.8);
  p.rect(-7, 18, 14, 4, gold, 2, 1.6);
}

// Face points down in this stamp. Crown, ears and fringe show the direction
// from above. A sleeping passenger lies face up instead of turning in place.
function head(p: Shop, a: Look, asleep: boolean, upset: boolean) {
  const { skin, locks: [base, light], cut } = a;
  if (cut === 1) {
    p.dot(7, -21, 9, base, 2.6);
    p.stroke('M4 -26L8 -27', light, 2);
    p.stroke('M-1 -18L12 -15', gold, 4);
  }
  if (cut === 4) p.rect(-21, -13, 42, 26, base, 9, 3);
  p.dot(0, 0, 20, base, 3);
  for (const x of [-17, 17]) p.dot(x, 6, 4, skin, 2);
  p.rect(-16, -9, 32, 28, skin, 13, 2);
  if (cut === 2) {
    for (let i = 0; i <= 5; i++) {
      const x = 15 * Math.cos(i * Math.PI / 5), y = -6 - 10 * Math.sin(i * Math.PI / 5);
      p.dot(x, y, 8.4, navy);
      p.dot(x, y, 6.8, base);
      p.dot(x - 1.5, y - 2, 2, light);
    }
    p.dot(1, -7, 8, base);
  } else {
    const edge = cut === 0 ? 'Q8 4 -3 -1L-1 3Q-10 2 -14 -3L-18 6'
      : cut === 3 ? 'L10 -4Q3 2 -8 1L-6 -3L-18 6'
      : 'Q11 2 1 -6Q-7 3 -18 6';
    p.path('M-18 6C-28 -26 24 -30 18 5' + edge + 'Z', base, 2.2);
    p.stroke('M-12 -8Q-9 -14 0 -14M5 -13L9 -11', light, 3);
  }
  for (const x of [-7, 7]) {
    if (asleep) p.stroke(`M${x - 3} 7q3 3 6 0`, navy, 2.4);
    else {
      p.rect(x - 2.3, 4, 4.6, 6.2, navy, 2);
      p.dot(x - 0.55, 5.5, 0.85, ivory);
    }
    p.rect(x * 1.4 - 2.6, 11, 5.2, 2.3, '#fb7654a0', 1);
    if (upset) p.stroke(`M${x * 1.5} 1L${x * 0.5} 4`, navy, 2);
  }
  p.stroke(upset ? 'M-3 14Q0 10 3 14' : 'M-2 12Q0 14 2 12', '#592e36', 1.5);
}

const stamps = new Map<string, HTMLCanvasElement>();
export function drawHead(c: Pen, look: Look, suited: boolean, asleep: boolean, upset: boolean) {
  const key = suited ? 'suit' : look.skin + look.locks[0] + look.cut + Number(asleep) + Number(upset);
  let image = stamps.get(key);
  if (!image) {
    if (stamps.size >= 128) {
      const [old, reuse] = stamps.entries().next().value!;
      stamps.delete(old);
      image = reuse;
    } else image = document.createElement('canvas');
    image.width = image.height = 112;
    const ctx = image.getContext('2d')!;
    ctx.translate(56, 56);
    ctx.scale(1.75, 1.75);
    const p = new Shop(ctx);
    if (suited) helmet(p);
    else head(p, look, asleep, upset);
    stamps.set(key, image);
  }
  c.save();
  if (!asleep) c.rotate(-Math.PI / 2);
  c.drawImage(image, -32, -32, 64, 64);
  c.restore();
}
