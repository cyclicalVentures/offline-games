import { drive } from './motion';
import {
  botAt,
  slotSpots,
  stackSize,
  CELL,
  pileAt,
  type Good,
  type OwnModuleView,
  CARRY,
  PACE,
  spotIn,
  boxOf,
  MODULES,
  clamp,
  type BotView,
  type BotSpot,
  type OtherBotView,
  type Place,
  type View,
} from '../shared';
import { box, disc, poly, line, packet, ink, coral, brass, mint, frost, type Pen } from './atlas';

type Action =
  | 'dock'
  | 'return'
  | 'wait'
  | 'seek'
  | 'travel'
  | 'haul'
  | 'lift'
  | 'place'
  | 'install'
  | 'mend'
  | 'watch'
  | 'operate';
type VisibleBot = BotView | OtherBotView;
type Scene = Pick<View, 'ships' | 'piles'>;

const aboard = (v: Scene, p: Place | null, b: BotSpot) => {
  if (!p || p === 'depot' || !('ship' in p) || p.ship !== b.ship) return;
  const s = v.ships[p.ship];
  if (s?.own) return s.modules[p.module];
};
const inside = (b: BotSpot, m: Parameters<typeof boxOf>[0]) => {
  const { x, y, w, h } = boxOf(m);
  return b.x >= x && b.x < x + w && b.y >= y && b.y < y + h;
};
function action(v: Scene, w: VisibleBot, b: BotSpot, tick: number): Action {
  if (!('task' in w)) return w.loaded ? 'haul' : b.moving ? 'travel' : 'wait';
  if (
    !b.moving &&
    w.step === 'working' &&
    w.act &&
    tick >= w.act.start &&
    (w.act.end === null || tick < w.act.end)
  ) {
    const dest = aboard(v, w.act.at, b);
    switch (w.act.do) {
      case 'pickUp':
        if (!w.carrying) return 'lift';
        break;
      case 'putDown':
        if (w.carrying) return w.task === 'build' ? 'install' : 'place';
        break;
      case 'repair':
        if (dest && dest.health < 100) return 'mend';
        break;
      case 'operate':
        return dest && drive(dest, tick).active ? 'operate' : 'watch';
    }
  }
  if (w.carrying) return 'haul';
  if (b.moving) return !w.task ? 'return' : w.step === 'toSource' ? 'seek' : 'travel';
  return w.step === 'resting' ? 'dock' : 'wait';
}

function direction(v: Scene, w: VisibleBot, b: BotSpot, act: Action) {
  const place = w.place;
  const last = () => {
    if (place === 'depot') return 0;
    if (!('ship' in place)) return Math.atan2(place.to.y - place.from.y, place.to.x - place.from.x);
    const before = place.path[place.path.length - 2];
    return before ? Math.atan2(b.y - before[1], b.x - before[0]) : 0;
  };
  if (!('task' in w)) return last();
  const site = act === 'dock' ? w.home : w.step === 'working' ? w.act?.at : w.to;
  if (!site || site === 'depot') return last();
  if ('rock' in site) return last();
  if ('pile' in site) {
    const p = v.piles[site.pile];
    return p && b.ship === null && Math.hypot(p.x - b.x, p.y - b.y) > 10
      ? Math.atan2(p.y - b.y, p.x - b.x)
      : last();
  }
  const ship = v.ships[site.ship];
  if (!ship?.own || b.ship !== site.ship) return last();
  const m = ship.modules[site.module] ?? ship.ghosts[site.module];
  if (!m) return last();
  const { x, y, w: width, h } = boxOf(m);
  if (act === 'dock' || (MODULES[m.type].storage && inside(b, m))) {
    const a = spotIn(m, { x: 1.5, y: 1 });
    const towardAisle = m.rot % 2 ? (b.x < a.x ? 0 : Math.PI) : b.y < a.y ? Math.PI / 2 : -Math.PI / 2;
    return towardAisle + (act === 'dock' ? 0 : Math.PI);
  }
  const dx = x + width / 2 - b.x,
    dy = y + h / 2 - b.y;
  if (Math.hypot(dx, dy) > 0.08) return Math.atan2(dy, dx);
  return (m.rot * Math.PI) / 2;
}

// The walk ends at a service point, which can be a full stack beside
// the receiving one. Match the visible order in which storage fills or empties.
// Use only slots within arm's reach. The host can reassign on the next tick.
export function handlingSlot(store: NonNullable<OwnModuleView['storage']>, g: Good, taking: boolean) {
  const { stacks } = store,
    size = Math.min(store.size, stackSize(g));
  if (!taking) {
    const partial = stacks.findIndex((s) => s?.[0] === g && s[1] < size);
    return partial >= 0 ? partial : stacks.findIndex((s) => !s);
  }
  let best = -1;
  stacks.forEach((s, i) => {
    if (s?.[0] === g && (best < 0 || s[1] <= stacks[best]![1])) best = i;
  });
  return best;
}

export function crewPose(v: Scene, w: VisibleBot, tick: number, id = 0) {
  const b = botAt(w.place, tick),
    p = w.place;
  if (!b || p === 'depot') return null;
  const act = action(v, w, b, tick);
  const task = 'act' in w ? w.act : null;
  const reach = task?.end ? clamp((tick - task.start) / Math.max(1, task.end - task.start), 0, 1) : 0;
  const load: BotView['carrying'] | 'crate' = 'carrying' in w ? w.carrying : w.loaded ? 'crate' : null;
  const phase = Math.max(0, tick - p.start);
  // Round the chassis turn on a path corner without rounding off the
  // authoritative path itself. Keep the last heading when approaching a pile.
  let face = b.moving ? Math.atan2(b.dy, b.dx) : direction(v, w, b, act);
  const station = task ? aboard(v, task.at, b) : undefined;
  let contact: number | undefined;
  if ('task' in w && (act === 'lift' || act === 'place')) {
    const g = load && typeof load === 'object' ? load.good : w.good;
    if (station?.storage && g) {
      const spots = slotSpots(station.type);
      const slot = spots[handlingSlot(station.storage, g, act === 'lift') % spots.length];
      if (slot) {
        const pt = spotIn(station, slot);
        const dx = pt.x - b.x,
          dy = pt.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.79) {
          contact = dist;
          if (dist > 0.07) face = Math.atan2(dy, dx);
        }
      }
    } else if (b.ship === null && w.from && w.from !== 'depot' && 'pile' in w.from) {
      const pile = v.piles[w.from.pile];
      if (pile) {
        const p = pileAt(pile, tick),
          dx = p.x - b.x,
          dy = p.y - b.y;
        contact = Math.hypot(dx, dy) / CELL;
        if (contact > 0.08) face = Math.atan2(dy, dx);
      }
    }
  }
  const turnFrom = (a: number, t: number) => {
    const diff = face - a;
    face = a + Math.atan2(Math.sin(diff), Math.cos(diff)) * clamp(t, 0, 1);
  };
  if ('ship' in p) {
    const i = Math.min(p.path.length - 1, Math.floor(phase / PACE));
    if (i > 0) {
      const [x, y] = p.path[i - 1],
        [u, z] = p.path[i];
      turnFrom(Math.atan2(z - y, u - x), (phase - i * PACE) / 1.25);
    }
  }
  // Rotate about the pile on release from a collection stop, then
  // settle into the flight grip. The payload cannot lead the pickup.
  const flyBack = b.ship === null && load && task?.do === 'pickUp' && task.end === p.start && phase < 1.5;
  if (flyBack) {
    face += Math.PI * (1 - phase / 1.5);
    contact = 0.35 * (phase / 1.5);
  }
  return {
    b,
    act,
    load,
    contact,
    rival: 'owner' in w,
    face,
    reach,
    stride: phase * 1.6,
    clock: tick + id * 13,
    id,
    stance: 0,
    priority: load ? 3 : b.moving ? 2 : act === 'dock' ? 0 : 1,
  };
}
export type CrewPose = NonNullable<ReturnType<typeof crewPose>>;
export function crew(v: View, tick: number) {
  const bots: CrewPose[] = [];
  for (const group of [v.bots, v.others])
    for (const [id, w] of Object.entries(group)) {
      const pose = crewPose(v, w, tick, +id);
      if (pose) bots.push(pose);
    }
  // Several technicians may stand on one service point. Fan out their
  // shoulders around that shared point without shifting a route or a post.
  const repair = new Map<string, CrewPose[]>();
  for (const p of bots)
    if (p.act === 'mend') {
      const k = [p.b.ship, p.b.x, p.b.y].join('/');
      const group = repair.get(k) ?? [];
      group.push(p);
      repair.set(k, group);
    }
  for (const team of repair.values())
    if (team.length > 1)
      team.forEach((p, i) => {
        p.stance = (i / (team.length - 1) - 0.5) * 1.42;
      });
  return bots.sort((a, b) => a.priority - b.priority);
}

// Local +X is the tinted visor and the jaws. All surfaces are overhead.
// A gripped load shares the arm transform, even in flight or on a bend.
export function drawBot(c: Pen, pose: CrewPose, x: number, y: number, px: number) {
  const { b, act, load, rival, face, clock, reach, stride } = pose;
  const eva = b.ship === null,
    dock = act === 'dock';
  const size = clamp(
    px * (dock ? 0.395 : eva ? 0.61 : act === 'operate' || act === 'watch' ? 0.465 : 0.535),
    eva ? 6 : 5,
    62,
  );
  const detail = px >= 18,
    tiny = size < 8;
  const walk = detail && b.moving && !eva;
  const step = walk ? Math.sin(stride) : 0;
  const signal = rival
    ? coral
    : act === 'return'
      ? '#a0b4fc'
      : act === 'operate'
        ? mint
        : act === 'mend' || act === 'install'
          ? brass
          : frost;
  c.save();
  c.translate(x, y);
  c.rotate(face);
  c.scale(size / 100, size / 100);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const full = typeof load === 'string' ? 1 : load ? clamp(load.n / CARRY, 0, 1) : 0;
  const movingOut = act === 'place' || act === 'install';
  const hand = movingOut ? reach : act === 'lift' ? Math.sin(reach * Math.PI * 0.8) : 0;
  const span = load ? 51 + full * 8 + hand * 4 : act === 'lift' ? 54 - 12 * reach : 32;
  const hold = load ? 84 + full * 9 + hand * 22 + step * 1.8 : act === 'lift' ? 60 + hand * 35 : 40;
  // Keep the centre of the pair close to the actual floor point and
  // give the chassis a subtle counterweight shift as the arms extend.
  // At a rack or drifting pile the target point is the article itself.
  // Leave it visible inside the open claw and brace the chassis in the aisle.
  const offset =
    pose.contact !== undefined
      ? -hold + Math.min(hold + 15, (pose.contact * px * 100) / size)
      : load
        ? -34 - hand * 5
        : act === 'lift'
          ? -16 * hand
          : 0;
  c.translate(offset, step * 2);
  if (pose.stance) {
    c.translate(53, 0);
    c.rotate(pose.stance);
    c.translate(-63, 0);
  }
  if (eva && b.moving) {
    for (const side of [-1, 1]) {
      const y = side * 30;
      poly(c, '#47dfff', -30, y - 14, -88 - (detail ? Math.sin(stride) * 8 : 0), y, -30, y + 14);
      poly(c, '#dcffff', -30, y - 7, -66, y, -30, y + 7);
    }
  }
  if (!tiny) {
    if (dock) box(c, -58, -20, 10, 40, '#83f3cc', 5);
    for (const side of [-1, 1]) {
      const y = side * 38;
      box(c, -45, y - 15, 78, 30, ink, 11);
      box(c, -40, y - 9, 64, 18, eva ? '#638fac' : '#516f81', 5);
      if (detail)
        for (let j = 0; j < 3; j++)
          box(c, -36 + j * 18 + (walk ? (stride * 6) % 18 : 0), y - 7, 7, 14, eva ? frost : '#b4d0d4', 2);
      box(c, -47, y - 8, 8, 16, rival ? coral : '#ffac46', 3);
    }
    if (!dock)
      for (const side of [-1, 1]) {
        const tool = act === 'mend' && side === 1;
        const stroke = detail
          ? act === 'operate'
            ? Math.sin(clock * 0.93) * side * 10
            : tool
              ? Math.sin(clock * 1.8) * 6
              : step * side * 6
          : 0;
        const grip =
          load || act === 'lift'
            ? hold
            : act === 'operate' || act === 'watch'
              ? 58 + stroke
              : tool
                ? 76 + stroke
                : 33 + stroke;
        const endY = span * side;
        const elbow = grip * 0.47;
        const ey = (span + 8) * side;
        for (const [col, width] of [
          [ink, 24],
          ['#f5a532', 13],
        ] as const)
          line(c, col, width, 0, side * 36, elbow, ey, grip, endY);
        disc(c, elbow, ey, 11, ink);
        disc(c, elbow, ey, 6, '#fff1c5');
        if (tool) {
          line(c, ink, 12, grip, endY, grip + 19, endY - 7);
          if (detail) {
            const q = clock * 2;
            disc(c, grip + 19, endY - 7, 11 + Math.sin(q) * 4, '#fff8a6');
            for (let i = 0; i < 3; i++) {
              const a = q + i * 2.094;
              line(
                c,
                '#ffbd48',
                5,
                grip + 19 + Math.cos(a) * 12,
                endY - 7 + Math.sin(a) * 12,
                grip + 19 + Math.cos(a) * 25,
                endY - 7 + Math.sin(a) * 25,
              );
            }
          }
        }
      }
  }
  // Enamel shell, rear power bus and inset face glass.
  box(c, -49, -44, 98, 88, ink, 30);
  box(c, -41, -36, 82, 72, rival ? '#ff9a7d' : dock ? '#bbd2d9' : '#fff4d6', 24);
  if (!tiny) {
    box(c, -38, -26, 18, 52, '#ff9835', 9);
    box(c, -33, -17, 7, 34, ink, 3);
    if (detail) box(c, -30, -10, 4, 20, signal, 2);
    box(c, -15, -32, 22, 64, '#fffef1', 11);
  }
  box(c, 0, -34, 43, 68, ink, 17);
  if (!tiny) box(c, 6, -28, 30, 56, '#0f455c', 14);
  const blink = detail && Math.floor(clock) % 51 === 0;
  for (const side of [-1, 1]) {
    const w = dock || blink ? 5 : 16;
    box(c, 22 - w / 2, side * 14 - 7, w, 14, dock ? '#a9d7ff' : signal, 5);
  }
  if (load) {
    const scale = 98 + full * 20;
    // A material held across the two pincers. A thin keyline separates
    // the object from same-colour deck parts with no surrounding badge.
    c.save();
    c.translate(hold, 0);
    c.rotate(Math.PI / 2);
    if (load === 'crate') {
      box(c, -50, -48, 100, 96, ink, 10);
      box(c, -42, -40, 84, 80, '#c98b59', 6);
      for (const x of [-22, 22]) box(c, x - 6, -40, 12, 80, '#ffe3aa');
      box(c, -40, -7, 80, 14, ink);
    } else packet(c, load === 'energy' ? 'energy' : load.good, 0, 0, scale);
    c.restore();
  }
  if (!tiny && (load || act === 'lift')) {
    for (const side of [-1, 1]) {
      const y = span * side;
      box(c, hold - 17, y - 12, 33, 24, ink, 7);
      box(c, hold - 10, y - 6, 20, 12, '#ffd269', 4);
    }
  }
  c.restore();
}
