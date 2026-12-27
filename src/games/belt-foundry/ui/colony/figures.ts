import {
  CELL,
  PACE,
  botAt,
  boxOf,
  clamp,
  toWorld,
  type Cell,
  type Complaint,
  type Doing,
  type OwnModuleView,
  type PersonPlace,
  type PersonView,
  type Pose,
  type RivalModuleView,
  type StrangerView,
  type View,
} from '../../shared';

/** Who is where, which way they look and what they do, straight from what the host says. How that looks is in `art/people.ts`. */
export interface Figure {
  id: number;
  looks: number;
  /** Aboard a ship in cells of its grid, and outside in world units, as for a bot. */
  ship: number | null;
  x: number;
  y: number;
  face: number;
  doing: Doing;
  moving: boolean;
  suit: boolean;
  /** Runs on while they do something. */
  clock: number;
  /** 0 to 1, of something that ends. */
  part: number;
  /** Which of the places of a room they are at. */
  spot?: number;
  says?: Complaint;
  own: boolean;
  /** In bed or on the bench. */
  lying?: boolean;
}
type Somebody = PersonView | StrangerView;
type Room = OwnModuleView | RivalModuleView;

/** Down, along the room, for somebody who looks at the wall of a room that is turned. */
const wall = (m: Room, dx: number, dy: number) => Math.atan2(dy, dx) + (m.rot * Math.PI) / 2;

/** Rest and suit changes use the assigned berth rather than a service station.
 * Visitors have no private berth data. Only use a cabin visible at their position. */
function roomAt(v: View, w: Somebody, ship: number, x: number, y: number): Room | undefined {
  const rooms = v.ships[ship]?.modules;
  if (!rooms) return;
  if (w.at) return rooms[w.at.module];
  if (w.doing !== 'rest' && w.doing !== 'suitUp') return;
  if ('berth' in w) return w.berth?.ship === ship ? rooms[w.berth.module] : undefined;
  return Object.values(rooms).find((m) => {
    if (m.type !== 'cabin') return false;
    const b = boxOf(m);
    return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  });
}

/** Where somebody is on the screen's own grid, and how they stand there. Null while they are out of sight. */
export function figure(v: View, id: number, w: Somebody, tick: number, pose: (id: number) => Pose | undefined): Figure | null {
  const place: PersonPlace = w.place;
  const clock = tick + id * 13;
  const until = 'until' in w ? w.until : null,
    since = 'since' in w ? w.since : tick;
  const base = {
    id,
    looks: w.looks,
    doing: w.doing,
    suit: !!w.suit,
    clock,
    part: until ? clamp((tick - since) / Math.max(1, until - since), 0, 1) : 0,
    spot: w.at?.spot,
    says: 'says' in w ? w.says : undefined,
    own: 'needs' in w,
  };
  if (place === 'depot') return null;
  if ('rock' in place) {
    const rock = v.rocks[place.rock],
      at = pose(place.rock) ?? rock;
    if (!rock?.live) return null;
    const p = toWorld(at, rock.pivot, { x: place.at.x, y: place.at.y });
    return { ...base, ship: null, x: p.x, y: p.y, face: id * 1.7, moving: false };
  }
  const b = botAt(place, tick);
  if (!b) return null;
  const spot = { ship: b.ship, x: b.x, y: b.y, moving: b.moving };
  if (b.moving) {
    let face = Math.atan2(b.dy, b.dx);
    if ('ship' in place) {
      // Turn over the first steps after a corner.
      const i = Math.floor(Math.max(0, tick - place.start) / PACE);
      if (i > 0 && place.path[i + 1]) {
        const [x, y] = place.path[i - 1],
          [u, z] = place.path[i],
          before = Math.atan2(z - y, u - x),
          diff = face - before;
        face = before + Math.atan2(Math.sin(diff), Math.cos(diff)) * clamp((tick - place.start - i * PACE) / 1.2, 0, 1);
      }
    }
    return { ...base, ...spot, face, doing: b.ship === null ? 'cross' : 'walk' };
  }
  const m = b.ship === null ? undefined : roomAt(v, w, b.ship, b.x, b.y);
  let face = id * 2.4,
    lying = false;
  if (m)
    switch (w.doing) {
      case 'eat':
      case 'suitUp':
        face = wall(m, w.doing === 'eat' ? 0 : 1, w.doing === 'eat' ? -1 : 0);
        break;
      case 'queue':
        // Whoever is second in a bathroom looks at the door.
        face = m.type === 'bathroom' ? wall(m, 1, 0) : wall(m, 0, -1);
        break;
      case 'wash':
        face = wall(m, 0, 1);
        break;
      case 'rest':
        face = wall(m, 1, 0);
        lying = true;
        break;
      case 'play':
        face = w.at!.spot === 0 ? wall(m, 1, 0) : w.at!.spot === 1 ? wall(m, -1, 0) : wall(m, 0, -1);
        lying = w.at!.spot === 3;
        break;
      case 'chat':
      case 'argue': {
        const { x, y, w: wide, h } = boxOf(m);
        face = Math.atan2(y + h / 2 - b.y, x + wide / 2 - b.x) + Math.sin(id) * 0.5;
      }
    }
  return { ...base, ...spot, face, lying };
}
export function figures(v: View, tick: number, pose: (id: number) => Pose | undefined): Figure[] {
  const { colony } = v;
  if (!colony) return [];
  const all: Figure[] = [];
  for (const group of [colony.people, colony.strangers] as Record<number, Somebody>[])
    for (const [id, w] of Object.entries(group)) {
      const f = figure(v, +id, w, tick, pose);
      if (f) all.push(f);
    }
  return fanned(all);
}
/** Two people who talk in one spot step aside for each other, so that both can be seen. */
function fanned(all: Figure[]) {
  const spots = new Map<string, number>();
  for (const f of all) {
    if (f.moving || f.lying || f.doing === 'eat' || f.doing === 'queue') continue;
    const key = [f.ship, Math.round(f.x * 5), Math.round(f.y * 5)].join('/');
    const n = spots.get(key) ?? 0;
    spots.set(key, n + 1);
    if (!n) continue;
    const unit = f.ship === null ? CELL : 1,
      a = n * 2.1;
    f.x += Math.cos(a) * 0.3 * unit;
    f.y += Math.sin(a) * 0.3 * unit;
    if (f.doing === 'chat' || f.doing === 'argue') f.face = a + Math.PI;
  }
  return all;
}


/** Those who wait at an exchange for a free bed, side by side on its inner ring. World units, as everything outside a ship. */
export function waitingAt(v: View, station: number, tick: number): Figure[] {
  const waiting = v.colony?.waiting[station];
  if (!waiting?.count) return [];
  const at: Cell & { radius: number } = v.map.stations[station];
  const far = at.radius * 0.61,
    n = waiting.looks.length;
  return waiting.looks.map((looks, i) => {
    const a = Math.PI / 2 + ((i - (n - 1) / 2) * 0.9 * CELL) / far;
    return {
      id: i,
      looks,
      ship: null,
      x: at.x + Math.cos(a) * far,
      y: at.y + Math.sin(a) * far,
      face: a + 0.4 * Math.sin(i * 2.7 + tick * 0.01),
      doing: 'idle',
      moving: false,
      suit: false,
      clock: tick + i * 13,
      part: 0,
      own: false,
    };
  });
}
/** For each cabin of a ship, by its number: whether the suit of each bed is out of its locker. */
export function suitsOut(v: View, ship: number): Map<number, boolean[]> {
  const out = new Map<number, boolean[]>();
  for (const { berth, suit } of Object.values(v.colony?.people ?? {})) {
    if (!suit || berth?.ship !== ship) continue;
    const beds = out.get(berth.module) ?? [];
    beds[berth.bed] = true;
    out.set(berth.module, beds);
  }
  return out;
}
