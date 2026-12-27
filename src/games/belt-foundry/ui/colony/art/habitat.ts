import { Shop, navy, shadow, slate, pale, ivory, orange, gold, turquoise, ice } from '../../metal';

const enamel = '#e7f0e9';
const blue = '#5895c5';
const plum = '#544b98';
export const seats = [40, 95, 150, 205, 260];
export const beds = [45, 155];
export const lockers = [40, 160];
export const players = [100, 360, 540, 710];

// A recess in the deck, never a hole in a wall. Leave the wall, threshold
// and light strip to hull-skin, even at the ends of the long room.
function waitMark(p: Shop, x: number, y: number) {
  p.at(x, y, 0, () => {
    p.stroke('M-15 7V13H15V7', '#405d74', 5);
    p.stroke('M-15 6V11H15V6', ivory, 2.8);
    p.stroke('M-7 -5L0 -10L7 -5', '#b7cdd1', 3);
  });
}

export function cabin(p: Shop) {
  for (const y of beds) p.at(0, y, 0, () => {
    p.plate(13, -31, 113, 60, p.ramp(-31, 60, pale, slate), 11, 4);
    p.rect(19, -25, 101, 48, '#263553', 9, 2);
    p.rect(23, -21, 91, 40, '#c6cee4', 9);
    // Pillow, piping, folded duvet and its two webbing straps.
    p.path('M27 -17Q43 -23 59 -17Q55 -2 59 15Q43 20 27 15Q31 0 27 -17', ivory, 2.5);
    p.stroke('M32 -14L37 -11M33 12L36 8M54 -14L51 -10', '#b7b4c7', 2);
    p.path('M65 -23H111Q119 -23 119 -14V14Q119 21 111 21H65Z', p.ramp(-23, 44, '#a9baff', '#8587ec', plum), 3);
    p.path('M61 -23Q74 -26 81 -22Q75 -3 81 21Q69 24 61 20Q65 1 61 -23Z', '#c0cdff', 2.5);
    p.stroke('M85 -15H107Q113 -14 112 -8M85 13H104', '#c9ccff', 2);
    p.stroke('M101 -22V20', plum, 5);
    p.rect(96, -6, 11, 10, gold, 2, 2);
    p.rect(13, -21, 7, 40, enamel, 3, 2);
    p.rect(115, -11, 10, 21, shadow, 3, 2);
    p.rect(118, -7, 4, 13, '#96a9c1', 1);
  });
  // Paired pressure lockers. The same shape and warning band as a worn suit.
  for (const y of lockers) p.at(160, y, 0, () => {
    p.plate(-25, -26, 51, 52, slate, 7, 3);
    p.rect(-20, -22, 40, 45, navy, 5);
    p.path('M-8 2L-17 7V18L-10 15L-8 21H8L10 15L17 18V7L8 2Z', enamel, 2);
    p.rect(-9, 11, 18, 5, orange);
    p.dot(0, -5, 15, ivory, 2.5);
    p.rect(-12, -12, 24, 15, '#1c4059', 7, 2);
    p.stroke('M-8 -6Q-6 -10 2 -9', ice, 2.8);
    for (const side of [-1, 1]) p.rect(side * 15 - 2, -8, 4, 9, gold, 2);
  });
  p.rect(14, 87, 13, 26, slate, 3, 2);
  p.grille(16, 91, 9, 17, 1);
  p.stroke('M144 81H173M144 119H173', '#9bb1bf', 2);
}

export function cafeteria(p: Shop) {
  // Insulated bins at the back. Five separate settings along one continuous lip.
  p.plate(13, 13, 274, 55, p.ramp(13, 55, enamel, '#a2c4cd', pale), 10, 5);
  p.rect(20, 19, 127, 27, shadow, 6, 2);
  for (const x of [24, 84]) {
    p.rect(x, 22, 58, 21, '#584246', 4);
    for (let i = 0; i < 5; i++) p.rect(x + 3 + i * 11, 25, 8, 15, '#282638', 2);
  }
  p.plate(151, 19, 59, 26, '#9ba7aa', 6, 2);
  p.grille(158, 24, 31, 15, 6);
  p.dot(198, 32, 6, orange, 2);
  p.rect(215, 19, 63, 26, blue, 7, 3);
  p.rect(221, 23, 50, 18, '#18354b', 4);
  p.stroke('M27 56H273', '#ab6d44', 18);
  p.stroke('M27 54H273', '#ffc176', 15);
  for (const x of seats) {
    p.plate(x - 21, 49, 42, 24, enamel, 6, 2);
    p.rect(x - 15, 53, 21, 15, '#89a2ad', 6);
    p.dot(x + 12, 60, 5, '#7397aa');
    // Separated high-backed stools, clear even without diners.
    p.dot(x, 106, 17, navy, 3);
    p.dot(x, 104, 12, pale);
    p.rect(x - 21, 86, 42, 39, shadow, 12, 3);
    p.rect(x - 18, 87, 36, 31, p.ramp(87, 31, '#ffce71', orange, '#e05b38'), 10, 2);
    p.stroke(`M${x - 18} 112Q${x - 15} 128 ${x + 15} 122L${x + 18} 112`, navy, 10);
    p.stroke(`M${x - 18} 112Q${x - 15} 128 ${x + 15} 122L${x + 18} 112`, '#ff9861', 6);
    waitMark(p, x, 172);
  }
}

export function bathroom(p: Shop) {
  // Cistern and basin face the waiting side, the single shower is behind a track.
  p.plate(14, 13, 73, 29, pale, 5);
  p.rect(18, 18, 25, 19, '#264b60', 4, 2);
  p.rect(48, 17, 33, 20, enamel, 8, 2);
  p.rect(53, 20, 22, 14, '#7cb4c4', 6);
  p.dot(64, 29, 2.5, slate);
  p.stroke('M63 16V23', navy, 6);
  p.stroke('M63 16V23', pale, 3);
  waitMark(p, 50, 68);
  p.plate(106, 13, 80, 71, p.ramp(13, 71, '#ddfffa', '#8cd0d9'), 12);
  p.rect(114, 21, 64, 55, '#468b9e', 9, 2);
  p.rect(118, 25, 56, 47, '#a5e8e9', 6);
  p.stroke('M136 26V71M154 26V71M119 41H172M119 56H172', '#78bdcf', 1.5);
  p.dot(147, 50, 10, pale, 2);
  p.grille(141, 45, 12, 10, 2);
  p.conduit('M183 23H170V31', pale, 5);
  p.dot(167, 32, 10, enamel, 2);
  for (const x of [163, 168, 172]) p.dot(x, 32, 1.6, slate);
  p.rect(93, 10, 11, 80, navy, 4);
  p.rect(96, 12, 5, 76, pale, 2);
  for (const y of [11, 73]) p.plate(90, y, 17, 13, turquoise, 4, 2);
}

// Welded truss, each diagonal terminating at a real bolt. The access aisle
// runs below it, with gaps at the four athlete positions.
function girder(p: Shop, x: number, y: number, w: number) {
  p.rect(x, y, w, 22, shadow, 3, 3);
  const n = Math.round(w / 26);
  for (let i = 0; i < n; i++) {
    const a = x + i * w / n, b = a + w / n;
    p.stroke(`M${a} ${y + 2}L${b} ${y + 20}M${a} ${y + 20}L${b} ${y + 2}`, '#8aa4ab', 4);
  }
  for (const h of [y, y + 20]) p.rect(x - 2, h - 1, w + 4, 5, pale, 2, 2);
  for (const k of [x, x + w - 11]) {
    p.plate(k, y - 3, 11, 29, orange, 3, 1);
    p.stud(k + 5.5, y + 6);
    p.stud(k + 5.5, y + 17);
  }
}

export function recHall(p: Shop) {
  p.rect(12, 11, 776, 313, '#2c4254', 17, 4);
  // The doubles court and its suspended net.
  p.rect(29, 33, 402, 260, p.ramp(33, 260, '#18736f', '#268579'), 9, 4);
  p.rect(53, 54, 354, 217, '#30ac99', 2);
  p.stroke('M53 54H407V271H53ZM53 83H407M53 242H407M134 83V242M326 83V242M134 162H326', '#e3f8dc', 5);
  p.stroke('M54 160H60M400 160H407', ivory, 4);
  p.rect(228, 41, 15, 243, '#13274560', 3);
  p.rect(222, 46, 16, 233, '#224855', 2, 3);
  for (let y = 52; y < 276; y += 8) p.rect(223, y, 14, 2.4, '#89bcc0');
  p.rect(227, 47, 5, 231, enamel, 2);
  for (const y of [47, 278]) {
    p.dot(230, y, 11, gold, 4);
    p.stud(230, y, 5);
  }
  // Maple half court, protected key, hoops bolted through the backboard.
  p.rect(441, 33, 192, 260, '#c9834c', 10, 4);
  for (let i = 0; i < 11; i++) {
    const x = 447 + 16.5 * i;
    p.rect(x, 38, 16, 250, i % 3 === 0 ? '#e69a56' : '#efa961', 3);
    p.rect(x, 76 + (i * 47) % 153, 16, 1.5, '#a3643a');
  }
  p.dot(540, 139, 39, '#d36442');
  p.rect(500, 46, 80, 95, '#d36442');
  p.stroke('M452 46H622V279H452ZM500 46V139H580V46M501 139A39 39 0 0 0 579 139M452 168Q540 267 622 168', ivory, 5);
  p.plate(501, 40, 78, 13, enamel, 3, 3);
  p.dot(540, 73, 21, '#77483899');
  for (const a of [-1, 1]) p.stroke(`M${540 + a * 17} 60L${540 - a * 11} 86`, ivory, 3);
  p.stroke('M540 51V63', navy, 9);
  p.dot(540, 67, 20, '#b54d3022', 7);
  p.stroke('M522 67A18 18 0 1 0 558 67A18 18 0 1 0 522 67', '#ff7330', 4);
  // Anti-slip lifting platform, padded bench and a rack of free weights.
  p.rect(643, 33, 130, 260, slate, 9, 4);
  p.rect(654, 49, 108, 151, '#193146', 7, 3);
  for (const x of [665, 751]) p.rect(x - 4, 64, 8, 121, pale, 4, 3);
  for (const y of [78, 149]) p.plate(656, y, 104, 16, '#5e8292');
  p.plate(689, 68, 42, 119, '#b85248', 9);
  p.rect(694, 73, 32, 43, '#fc9060', 5, 2);
  p.rect(694, 121, 32, 61, '#ee704e', 5, 2);
  p.plate(653, 217, 111, 64, '#21394e', 6);
  for (const x of [674, 708, 742]) {
    p.rect(x - 4, 231, 8, 32, pale, 1);
    for (const y of [225, 257]) {
      p.rect(x - 12, y, 24, 14, '#365668', 4, 3);
      p.rect(x - 10, y + 4, 20, 4, x === 708 ? gold : '#8bbce4', 2);
    }
  }
  for (const x of [22, 230, 453, 657]) girder(p, x, 14, x < 400 ? 184 : x < 600 ? 180 : 123);
  for (const [x, w] of [[19, 52], [129, 201], [388, 121], [569, 111], [739, 43]]) girder(p, x, 298, w);
  for (const x of players) p.stripe(x - 21, 302, 42, 10);
  for (const x of [100, 240, 460, 660]) waitMark(p, x, 350);
  for (const x of [17, 779]) {
    p.rect(x - 5, 36, 14, 259, slate, 3, 3);
    for (const y of [58, 154, 253]) {
      p.plate(x - 7, y, 18, 32, pale, 3, 1);
      p.stud(x + 2, y + 16, 5);
    }
  }
}
