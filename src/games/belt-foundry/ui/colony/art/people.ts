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
    const x = 24 + 10 * Math.sin(tick * 0.32);
    box(c, x - 5, -49, 10, 98, ink, 3);
    box(c, x - 3, -48, 6, 96, pale, 2);
    for (const sign of [-1, 1]) {
      box(c, x - 17, sign * 36 - 7, 34, 14, ink, 4);
      box(c, x - 14, sign * 36 - 4, 28, 8, '#7597ab', 2);
      box(c, x - 12, sign * 45 - 4, 24, 8, ink, 3);
      box(c, x - 10, sign * 45 - 2, 20, 4, gold, 2);
    }
  }
}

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

/** The caller supplies the real path point. Movements are joint angles and
 * reach about that point. No interpolation of the person's route or needs. */
export function drawColonist(
  c: Pen, x: number, y: number, s: number, tick: number, person: ColonistArt,
  face = heading(person), turn = 0,
) {
  if (s < 6) return;
  const look = appearance(person.looks);
  const doing = person.doing;
  const suited = person.suit != null;
  const coat = suited ? ivory : look.coat;
  const time = tick + (person.looks >>> 0) % 173;
  const detailed = s >= 23;
  const walking = doing === 'walk' || doing === 'cross';
  const stride = walking ? Math.sin(time * 1.14) : 0;
  const swing = Math.sin(time * 0.74);
  const bite = Math.max(0, Math.sin(time * 0.39));
  const resting = doing === 'rest' && !suited;
  const spot = person.at?.spot;
  const playing = doing === 'play' && !suited && spot !== undefined;
  const eating = doing === 'eat' && !suited;
  const wash = doing === 'wash' && !suited;
  const size = Math.min(s, 168);
  c.save();
  c.translate(x, y);
  c.save();
  c.rotate(face);
  c.scale(size / 100, size / 100);
  c.lineJoin = c.lineCap = 'round';
  if (s < 15) {
    // Distinct from the rectangular two-eyed crew bots even at 10 px/cell.
    disc(c, 0, 0, 31, navy);
    disc(c, 0, 0, 24, coat);
    disc(c, 4, 0, 16, suited ? '#267889' : look.skin);
    if (suited) box(c, 6, -13, 8, 26, gold);
  } else if (wash) {
    // Behind a closed frosted panel, only the silhouette and suds are visible.
    disc(c, 0, 0, 20, '#123c5188');
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + time * 0.06;
      disc(c, 17 * Math.cos(a), 17 * Math.sin(a), i % 2 ? 6 : 9, '#e2ffffdc');
    }
  } else {
    disc(c, -1, 3, suited ? 29 : 25, '#12233066');
    if (doing === 'argue') c.rotate(swing * 0.15);
    if (doing === 'hurt') c.rotate(0.3);
    if (doing === 'queue') c.translate(0, 2.6 * Math.sin(time * 0.16));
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
      if (doing === 'work' || doing === 'repair') tools(c, doing === 'repair', tick, swing);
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
          reach = spot === 3 ? 24 + 10 * Math.sin(tick * 0.32) : 17;
          span = spot === 2 && side === 1 ? 29 : 18;
        }
        if (person.carrying) { reach = 30; span = 17; }
        line(c, navy, 15, -6, side * 16, reach, side * span);
        line(c, coat, 10, -6, side * 16, reach, side * span);
        disc(c, reach, side * span, 6.5, navy);
        disc(c, reach, side * span, 4.5, suited ? brass : look.skin);
      }
      if (person.carrying) cargo(c, person.carrying, 35, 0, 34, face + turn);
      if (doing === 'suitUp' && !suited) {
        const elapsed = person.since == null ? 0 : Math.max(0, tick - person.since);
        const progress = elapsed / Math.max(1, (person.until ?? tick) - (person.since ?? tick));
        line(c, navy, 11, -20, -16, -20, 16);
        line(c, gold, 7, -20, -16, -20, -16 + 32 * Math.min(1, progress));
      }
    }
    c.save();
    c.translate(resting ? -3 : 3 + Math.abs(stride) * 2, 0);
    if (doing === 'chat' || doing === 'queue') c.rotate(0.24 * Math.sin(time * 0.24));
    if (!detailed && !suited) {
      disc(c, 0, 0, 20, look.locks[0]);
      disc(c, 7, 0, 13, look.skin);
    } else drawHead(c, look, suited, resting);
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
  c.restore();
  aside(c, person, size, tick, turn);
  c.restore();
}
