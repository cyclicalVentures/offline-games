import {
  ALL_ROUND,
  BARE_SIGHT,
  CELL,
  MODULES,
  TURN,
  reachOf,
  sightBy,
  toRadians,
  turnBetween,
  headingTo,
  type Cell,
  type ModuleDef,
  type ModuleType,
  type OwnModuleView,
  type Placed,
  type Reach,
} from '../shared';
import { icon } from './icons';
import { brass, deckFont, frost, ink, lettering, mint, print, type Pen } from './atlas';

/**
 * What the guns of a ship can hit, what its shields cover and how far it sees, as thin lines around
 * it. Everything comes from the same rules the match runs by. Only for ships whose state is known,
 * which are the own ones.
 */
const KEY = 'belt-foundry.coverage';
let on: boolean | undefined;
/** Remembered on this device, for the builder and the live game together. */
export function coverageOn() {
  if (on === undefined)
    try {
      on = localStorage.getItem(KEY) === 'on';
    } catch {
      on = false;
    }
  return on;
}
export function switchCoverage() {
  on = !coverageOn();
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {}
}

export const coverageButton = () =>
  `<button type="button" data-do="coverage" aria-pressed="${coverageOn()}" aria-label="Ranges and sight" title="Ranges and sight">${icon('coverage')}</button>`;

export function coverageMode(aiming: boolean, selected?: Placed) {
  if (coverageOn()) return 'all';
  if (aiming) return 'weapons';
  if (selected && def(selected.type).sight) return 'sight';
}

type Kind = 'projectile' | 'beam' | 'interceptor' | 'shield' | 'sight';
/** Everything that covers the same way and is in the same state. It gets one line around all of it. */
export interface Zone {
  kind: Kind;
  name: string;
  /** In cells. */
  radius: number;
  reaches: Pick<Reach, 'from' | 'radius' | 'heading' | 'arc'>[];
  /** It would cover this, but not as it is now. */
  down: boolean;
}
type Room = Placed & Partial<Pick<OwnModuleView, 'on' | 'health' | 'status' | 'energy'>>;

/** Not able to do its work now, however good its place is. Something in the line of fire does not count. */
const isDown = (m: Room) =>
  m.on === false ||
  (m.health ?? 100) < 30 ||
  (!!m.energy && !m.energy.stored) ||
  !!m.status?.blockers.some(({ code }) => code !== 'rockInWay' && code !== 'shipInWay' && code !== 'noTarget');

/** Whole and switched on, whatever else it lacks. */
const isWhole = (m: Room) =>
  m.on !== false && (m.health ?? 100) >= 30 && !m.status?.blockers.some(({ code }) => code === 'off' || code === 'damaged');

const def = (t: ModuleType): ModuleDef => MODULES[t];
export function zonesOf(rooms: readonly Room[], centre: Cell): Zone[] {
  const zones = new Map<string, Zone>();
  for (const m of rooms) {
    const reach = reachOf(m);
    if (!reach) continue;
    const { weapon } = def(m.type);
    const down = isDown(m);
    const key = m.type + down;
    const zone = zones.get(key) ?? {
      kind: weapon?.kind ?? 'shield',
      name: def(m.type).name,
      radius: reach.radius,
      reaches: [],
      down,
    };
    zone.reaches.push(reach);
    zones.set(key, zone);
  }
  // A ship looks around from its middle, as far as the best that works.
  const far = (by: (m: Room) => number) => Math.max(BARE_SIGHT, ...rooms.map(by)) / CELL;
  const look = (radius: number, down: boolean): Zone => ({
    kind: 'sight',
    name: `Sees ${radius} cells`,
    radius,
    reaches: [{ from: centre, radius, heading: 0, arc: ALL_ROUND }],
    down,
  });
  const [now, best] = [far((m) => sightBy(m.type, !isDown(m), isWhole(m))), far((m) => sightBy(m.type, true, true))];
  return [...zones.values(), look(now, false), ...(best > now ? [look(best, true)] : [])];
}

const within = ({ from, radius, heading, arc }: Zone['reaches'][number], p: Cell) => {
  const x = p.x - from.x,
    y = p.y - from.y;
  if (Math.hypot(x, y) > radius - 1e-6) return false;
  return arc >= ALL_ROUND || Math.abs(turnBetween(heading, headingTo(x, y))) < arc;
};
/** The same place twice, turned the same way, is one line. */
const unlike = (reaches: Zone['reaches']) =>
  reaches.filter(
    (r, i) =>
      reaches.findIndex((o) => o.from.x === r.from.x && o.from.y === r.from.y && o.heading === r.heading && o.radius === r.radius) === i,
  );
const spotOf = ({ from, heading }: Zone['reaches'][number], r: number, turn: number): Cell => {
  const a = toRadians(heading + turn);
  return { x: from.x + Math.cos(a) * r, y: from.y + Math.sin(a) * r };
};
const stepsOf = (arc: number) => Math.max(8, Math.round((arc / TURN) * 180));
/**
 * Where a shield stops shots: only the curve in front of it. It has no walls at the sides or behind,
 * and what is already inside is not covered. Of two that overlap each one stops shots, so both are whole.
 */
export function frontsOf({ reaches }: Pick<Zone, 'reaches'>): Cell[][] {
  return unlike(reaches).map((reach) => {
    const steps = stepsOf(reach.arc);
    return Array.from({ length: steps + 1 }, (_, i) => spotOf(reach, reach.radius, -reach.arc + (2 * reach.arc * i) / steps));
  });
}
/**
 * The line around everything guns can hit or a ship can see. What lies inside another reach of the same
 * zone is left out, so guns side by side share one line. Short pieces, each a list of points in cells.
 */
export function edgeOf({ reaches }: Pick<Zone, 'reaches'>): Cell[][] {
  const pieces: Cell[][] = [];
  const unique = unlike(reaches);
  for (const reach of unique) {
    const { radius, arc } = reach;
    const all = arc >= ALL_ROUND;
    const spot = (r: number, turn: number) => spotOf(reach, r, turn);
    const points: Cell[] = [];
    const steps = stepsOf(arc);
    const sides = all ? 0 : 24;
    for (let i = 0; i < sides; i++) points.push(spot((radius * i) / sides, -arc));
    for (let i = 0; i <= steps; i++) points.push(spot(radius, -arc + (2 * arc * i) / steps));
    for (let i = sides - 1; i >= 0; i--) points.push(spot((radius * i) / sides, arc));
    let run: Cell[] = [];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [mx, my, nx, ny] = [(a.x + b.x) / 2, (a.y + b.y) / 2, ((a.y - b.y) / long) * 0.1, ((b.x - a.x) / long) * 0.1];
      // A line belongs where something is covered on one side only.
      if ([1, -1].every((side) => unique.some((o) => within(o, { x: mx + side * nx, y: my + side * ny })))) {
        if (run.length) pieces.push(run);
        run = [];
      } else run.push(...(run.length ? [b] : [a, b]));
    }
    if (run.length) pieces.push(run);
  }
  return pieces;
}

const LOOK: Record<Kind, { color: string; wide: number; dash?: number[] }> = {
  projectile: { color: brass, wide: 1.6 },
  beam: { color: '#ff9ec7', wide: 1.6, dash: [14, 3, 3, 3] },
  interceptor: { color: mint, wide: 1.3, dash: [2, 5] },
  shield: { color: frost, wide: 3 },
  sight: { color: '#c9d6ec', wide: 1.1, dash: [1.5, 7] },
};
/** How deep the faint strip behind the middle of a shield's edge is, in cells. */
const STRIP = 1.4;
/** It lies on the safe side and runs out towards both ends, so that nothing looks like a wall there. */
export function stripOf(zone: Pick<Zone, 'reaches'>) {
  const strip = new Path2D();
  for (const reach of unlike(zone.reaches)) {
    const { radius, arc } = reach;
    const steps = stepsOf(arc);
    for (let i = 0; i <= 2 * steps; i++) {
      const share = (i <= steps ? i : 2 * steps - i) / steps;
      const p = spotOf(reach, radius - (i <= steps ? 0 : STRIP * Math.sin(Math.PI * share)), arc * (2 * share - 1));
      if (i) strip.lineTo(p.x, p.y);
      else strip.moveTo(p.x, p.y);
    }
    strip.closePath();
  }
  return strip;
}
interface Drawn {
  zone: Zone;
  path: Path2D;
  /** A faint strip behind the edge of a shield, which tells the side that is safe. */
  glow?: Path2D;
  /** Where its name stands: in the middle of what it covers, at the edge. */
  label: Cell;
}
let last: { key: string; drawn: Drawn[] } | undefined;
function shapesOf(rooms: readonly Room[], centre: Cell): Drawn[] {
  const key = JSON.stringify([centre, rooms.filter((m) => reachOf(m) || def(m.type).sight).map((m) => [m.type, m.x, m.y, m.rot, isDown(m), isWhole(m)])]);
  if (last?.key === key) return last.drawn;
  const drawn = zonesOf(rooms, centre).map((zone, i): Drawn => {
    const path = new Path2D();
    const shield = zone.kind === 'shield';
    for (const run of shield ? frontsOf(zone) : edgeOf(zone)) run.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
    const { from, radius, heading, arc } = zone.reaches[0];
    // Names of circles around the same middle must not lie on each other.
    const a = toRadians(heading) + (arc >= ALL_ROUND ? Math.PI / 2 + i * 0.35 : 0);
    return { zone, path, glow: shield ? stripOf(zone) : undefined, label: { x: from.x + Math.cos(a) * radius, y: from.y + Math.sin(a) * radius } };
  });
  last = { key, drawn };
  return drawn;
}

/** The pen is in the ship's own axes, `s` is a cell in pixels and `turn` how the ship is turned on the screen. */
export function drawCoverage(c: Pen, rooms: readonly Room[], centre: Cell, s: number, turn: number, mode: 'all' | 'weapons' | 'sight' = 'all') {
  const shapes = shapesOf(rooms, centre).filter(({ zone }) => zone.radius * s >= 22 &&
    (mode === 'all' || (mode === 'sight' ? zone.kind === 'sight' : zone.kind !== 'sight' && zone.kind !== 'shield')));
  c.save();
  c.lineJoin = 'round';
  for (const { zone, path, glow } of shapes) {
    const { color, wide, dash } = LOOK[zone.kind];
    c.save();
    c.scale(s, s);
    if (glow && !zone.down) {
      c.globalAlpha = 0.09;
      c.fillStyle = color;
      c.fill(glow);
      c.lineCap = 'round';
    }
    c.globalAlpha = zone.down ? 0.4 : 0.85;
    c.setLineDash((zone.down ? [6, 9] : (dash ?? [])).map((n) => n / s));
    c.strokeStyle = ink;
    c.lineWidth = (wide + 1.6) / s;
    c.stroke(path);
    c.strokeStyle = color;
    c.lineWidth = wide / s;
    c.stroke(path);
    c.restore();
  }
  c.font = deckFont(lettering.grid, false);
  for (const { zone, label } of shapes) {
    if (zone.radius * s < 60) continue;
    c.save();
    c.translate(label.x * s, label.y * s);
    c.rotate(-turn);
    c.globalAlpha = zone.down ? 0.6 : 1;
    const text = zone.name + (zone.down ? ' · out of order' : '');
    const w = c.measureText(text).width + 10;
    c.fillStyle = ink + 'd9';
    c.fillRect(-w / 2, -9, w, 18);
    print(c, 0, 0, text, LOOK[zone.kind].color, lettering.grid);
    c.restore();
  }
  c.restore();
}
