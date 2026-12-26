import { MODULES, cellsOf, type Cell, type ModuleDef } from '../shared';
import type { Pen } from './atlas';
import type { HullSkin } from './hull-skin';
import { boundaries, key } from './perimeter';

/**
 * Where bots can walk, shown on top of a ship when asked for. Floor that hangs
 * together has one even tint and a line around it. Whatever cannot be walked to
 * from the bunks has stripes and a broken line, so it is told apart without color.
 */
const KEY = 'belt-foundry.paths';
let on: boolean | undefined;
/** Remembered on this device, for the builder and the live game together. */
export function pathsOn() {
  if (on === undefined)
    try {
      on = localStorage.getItem(KEY) === 'on';
    } catch {
      on = false;
    }
  return on;
}
export function switchPaths() {
  on = !pathsOn();
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {}
}

export interface Region {
  main: boolean;
  cells: Cell[];
}
/** The cells each area covers. Solid modules are no floor, so they only show when nobody gets to them. */
export function regionsOf({ areas, pieces }: Pick<HullSkin, 'areas' | 'pieces'>): Region[] {
  const main = areas.filter((a) => a.main).flatMap((a) => a.modules);
  // A room between two areas has the look of the main one, or of the first that gets to it.
  const taken = new Set(main);
  const region = (main: boolean, modules: number[]) => ({ main, cells: modules.flatMap((i) => cellsOf(pieces[i])) });
  return [
    region(true, [...taken].filter((i) => (MODULES[pieces[i].type] as ModuleDef).floor)),
    ...areas
      .filter((a) => !a.main)
      .map((a) => {
        const own = a.modules.filter((i) => !taken.has(i));
        for (const i of own) taken.add(i);
        return region(false, own);
      }),
  ].filter((r) => r.cells.length);
}
export const hasCutOff = (skin: Pick<HullSkin, 'areas'>) => skin.areas.some((a) => !a.main);

interface Shapes {
  floor: Path2D;
  floorEdge: Path2D;
  cut: Path2D;
  cutEdge: Path2D;
}
const drawn = new WeakMap<HullSkin, Shapes>();
function shapesOf(skin: HullSkin): Shapes {
  const known = drawn.get(skin);
  if (known) return known;
  const shapes = { floor: new Path2D(), floorEdge: new Path2D(), cut: new Path2D(), cutEdge: new Path2D() };
  for (const { main, cells } of regionsOf(skin)) {
    const [area, edge] = main ? [shapes.floor, shapes.floorEdge] : [shapes.cut, shapes.cutEdge];
    for (const { x, y } of cells) area.rect(x, y, 1, 1);
    for (const ring of boundaries(new Map(cells.map((c) => [key(c), c])))) {
      ring.forEach(({ start }, i) => (i ? edge.lineTo(start.x, start.y) : edge.moveTo(start.x, start.y)));
      edge.closePath();
    }
  }
  drawn.set(skin, shapes);
  return shapes;
}

/** The pen is in the ship's own axes. `s` is a cell in pixels. */
export function drawPaths(c: Pen, skin: HullSkin, s: number) {
  const { floor, floorEdge, cut, cutEdge } = shapesOf(skin);
  // The line runs along the inside, so that two areas side by side both keep theirs.
  const wide = Math.max(1.6, Math.min(4, s * 0.09)) / s;
  c.save();
  c.scale(s, s);
  c.lineJoin = 'miter';
  c.save();
  c.clip(floor);
  c.fillStyle = '#3fb2e84d';
  c.fill(floor);
  c.lineWidth = wide * 2;
  c.strokeStyle = '#c4ecff';
  c.stroke(floorEdge);
  c.restore();
  if (hasCutOff(skin)) {
    c.clip(cut);
    c.fillStyle = '#1a1208a6';
    c.fill(cut);
    const { x, y, w, h } = skin.bounds;
    const gap = Math.max(0.3, 7 / s);
    c.beginPath();
    for (let i = x - h; i < x + w; i += gap) {
      c.moveTo(i, y + h);
      c.lineTo(i + h, y);
    }
    c.lineWidth = gap * 0.3;
    c.strokeStyle = '#ffc470b0';
    c.stroke();
    c.lineWidth = wide * 2;
    c.setLineDash([Math.max(0.2, 5 / s), Math.max(0.12, 3 / s)]);
    c.strokeStyle = '#ffdca3';
    c.stroke(cutEdge);
  }
  c.restore();
}

/** What the tints mean, in as few words as possible. */
export const pathsKey = ({ areas }: Pick<HullSkin, 'areas'>) => {
  const apart = areas.filter((a) => !a.main);
  const word = apart.every((a) => a.outside) ? 'Through airlocks' : apart.some((a) => a.outside) ? 'Cut off, or through airlocks' : 'Cut off';
  return `<i></i><span>Bots walk here</span>${apart.length ? `<i class="cut"></i><span>${word}</span>` : ''}`;
};
