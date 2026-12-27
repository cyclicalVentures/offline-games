import { box, disc, line, poly, mint, ink, frost, brass, coral, type Pen } from '../../atlas';
import { ice, ivory, gold, pale, shadow, slate } from '../../metal';
import { cargo } from './cargo';
import { lockers } from './habitat';
import { fans, floorMeters, queueLamps } from './rooms';
import type { ColonyRoom, RoomArt } from './manifest';

const waterBlue = '#37beff';
const full = (portion: number) => Math.max(0, Math.min(1, portion));

function tank(c: Pen, x: number, y: number, w: number, h: number, amount: number) {
  if (!(amount > 0)) return;
  const level = h * full(amount);
  box(c, x, y + h - level, w, level, waterBlue, 2);
  box(c, x + 2, y + h - level, w - 4, Math.min(3, level), ice);
}

function air(c: Pen, type: keyof typeof fans, running: boolean, water: number, tick: number, near: boolean) {
  const advanced = type === 'bigOxygen';
  const mid = advanced ? 150 : 100;
  tank(c, 23, 142, 38, 13, water / (advanced ? 2 : 1));
  for (const x of [mid - 15, mid, mid + 15]) disc(c, x, 148, 5, running ? mint : '#665462');
  if (!running) return;
  for (const x of fans[type]) {
    disc(c, x, 77, 9, mint);
    if (!near) continue;
    for (let i = 0; i < 3; i++) {
      const angle = tick * 0.32 + i * Math.PI * 2 / 3;
      c.beginPath();
      c.arc(x, 77, 36, angle, angle + 0.85);
      c.lineWidth = 5;
      c.strokeStyle = ice;
      c.stroke();
    }
  }
  if (advanced && near) {
    for (let i = 0; i < 3; i++)
      disc(c, 150 + 7 * Math.sin(i * 17 + tick / 4), 108 - ((tick * 2 + 28 * i) % 78), 3, ivory);
  }
}

function farm(c: Pen, running: boolean, water: number, food: number, tick: number, near: boolean) {
  tank(c, 23, 149, 37, 26, water);
  if (food > 0) {
    // Match the upright storage icons through both room and ship rotation.
    const { a, b } = c.getTransform();
    const turn = Math.atan2(b, a);
    for (let i = 0; i < Math.min(2, food); i++) cargo(c, 'food', 238 + i * 30, 161, 29, turn);
  }
  // Drive, belt, two spray heads and trailing beads of water move together.
  const x = running && near ? 150 - 110 * Math.cos(tick * 0.071) : 40;
  box(c, x - 6, 15, 12, 117, ink, 4);
  box(c, x - 3, 17, 6, 113, pale, 2);
  for (const y of [18, 128]) box(c, x - 10, y - 5, 20, 10, gold, 3);
  for (const y of [47, 100]) {
    disc(c, x, y, 10, ink);
    disc(c, x, y, 7, running ? mint : slate);
    if (running && near) for (const k of [-1, 1]) {
      const d = (tick * 3 + y) % 14;
      disc(c, x + k * (11 + d), y + d * 0.75, 3 - d / 8, ice);
    }
  }
}

function stock(c: Pen, type: ColonyRoom, tick: number, room: RoomArt, turn: number, s: number) {
  const dense = type === 'denseStorage';
  const columns = type === 'largeStorage' ? 8 : 4;
  const level = dense ? Math.max(0, Math.min(4, Math.floor(room.level ?? 0))) : 0;
  const stacks = room.storage?.stacks;
  const first = level * 2 * columns;
  if (stacks) for (let i = 0; i < columns * 2; i++) {
    const stack = stacks[first + i];
    if (!stack || !stack[1]) continue;
    const col = i % columns;
    const x = 25 + col * 50 + (col === 0 ? 6 : col === columns - 1 ? -6 : 0);
    const top = i < columns, y = top ? 36 : 164;
    const [good, count] = stack;
    const fill = full(count / (good === 'water' || good === 'food' ? 5 : 20));
    if (s >= 18) {
      const row = top ? 57 : 136;
      box(c, x - 17, row, 34, 7, ink);
      box(c, x - 17, row, 34 * fill, 7, fill === 1 ? mint : brass);
    }
    cargo(c, good, x, y, s < 18 ? 43 : 39, turn);
  }
  if (dense) drawLift(c, room, tick, level);
}

export function drawLift(c: Pen, room: RoomArt, tick: number, level = 0) {
  const stacks = room.storage?.stacks;
  const lift = room.storage?.lift;
  const moving = !!lift && lift.until > tick;
  for (let i = 0; i < 5; i++) {
    const y = 131 - i * 25;
    // One gauge per floor, from ground to top. Each has eight slots.
    let used = 0;
    if (stacks) for (let j = 0; j < 8; j++) if (stacks[i * 8 + j]?.[1]) used++;
    if (used) box(c, floorMeters[i], 54 - used * 3, 12, used * 3, mint, 1);
    box(c, 366, y - 4, 11, 10, i === level ? gold : '#465870', 2);
  }
  // Keep the deck under LIFT_SPOTS[0]. Movement is the travel of the
  // chains, never a second, animated copy of the authoritative bot.
  const travel = moving ? ((lift.until - tick) * 5) % 20 : 0;
  for (const x of [247, 345])
    for (let j = 0; j < 5; j++) box(c, x, 26 + 20 * j + travel, 8, 6, ink, 2);
  box(c, 260, 60, 80, 80, ink, 7);
  box(c, 264, 64, 72, 72, moving ? '#447d88' : slate, 5);
  for (const y of [66, 124]) box(c, 268, y, 64, 10, moving ? mint : gold, 2);
  for (const side of [-1, 1]) {
    const x = 300 + 20 * side;
    line(c, ice, 5, x - 10, 102, x, 91, x + 10, 102);
    line(c, ice, 5, x - 10, 112, x, 101, x + 10, 112);
  }
  for (let i = 0; i < Math.min(queueLamps.length, lift?.waiting ?? 0); i++) {
    const [x, y] = queueLamps[i];
    disc(c, x, y, 6, brass);
  }
}

export function drawColonyDetails(c: Pen, type: ColonyRoom, s: number, tick: number, room: RoomArt, turn = 0) {
  if (s < 6) return;
  const water = (room.input?.stock.water ?? 0) + (room.living?.opened ?? 0);
  const users = room.living?.users;
  const near = s >= 15;
  c.save();
  c.scale(s / 100, s / 100);
  c.lineJoin = c.lineCap = 'round';
  switch (type) {
    case 'cabin':
      lockers.forEach((y, i) => {
        if (room.suitsAway?.[i]) {
          box(c, 139, y - 22, 42, 45, shadow, 6);
          line(c, slate, 4, 146, y + 6, 160, y - 3, 174, y + 6, 146, y + 6);
          line(c, slate, 3, 160, y - 3, 160, y - 10, 165, y - 12);
        }
        if (room.living?.beds?.[i] != null) box(c, 117, y + (i ? -2 : -12), 6, 14, mint, 2);
      });
      break;
    case 'cafeteria': {
      const food = room.input?.stock.food ?? 0;
      for (let i = 0; i < Math.min(food, 10); i++) {
        const x = 27 + (i % 5) * 11 + (i >= 5 ? 60 : 0);
        box(c, x, 25, 8, 15, '#ff8d47', 2);
        box(c, x, 28, 8, 5, '#ffffa5');
      }
      tank(c, 223, 25, 46, 14, water / 5);
      break;
    }
    case 'bathroom':
      tank(c, 20, 20, 21, 15, water);
      if (users?.[0] != null) {
        box(c, 91, 26, 16, 47, shadow, 3);
        box(c, 94, 28, 10, 43, coral, 2);
        box(c, 107, 18, 75, 63, '#3c8ba8dd', 7);
        for (let x = 114; x < 180; x += 11) box(c, x, 23, 4, 53, frost, 2);
      }
      break;
    case 'recHall':
      if (users?.[0] != null && users[1] != null) {
        const t = Math.cos(tick * 0.29);
        const x = 230 - 66 * t, y = 140 + 27 * Math.sin(tick * 0.29);
        disc(c, x + 2, y + 6 + (1 - t * t) * 14, 8, '#13343b80');
        disc(c, x, y, 11, ink);
        disc(c, x, y, 8, '#e8ff56');
        if (near) poly(c, ivory, x - 6, y, x, y - 5, x + 6, y - 2, x, y - 2);
      }
      break;
    case 'oxygen':
    case 'bigOxygen':
      air(c, type, room.on !== false && (room.living?.making ?? 0) > 0, water, tick, near);
      break;
    case 'greenhouse':
      farm(c, room.on !== false && room.status?.state === 'running', water, room.output?.food ?? 0, tick, near);
      break;
    case 'smallStorage':
    case 'largeStorage':
    case 'denseStorage':
      stock(c, type, tick, room, turn, s);
      break;
  }
  c.restore();
}
