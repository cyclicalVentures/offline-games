import { type Point } from './gestures';
import { type Block, boxCenter } from './scene';

export type Placement = Block & { part: string };
export const contains = (m: Block, p: Point) =>
  m.x <= p.x && m.y <= p.y && m.x + m.w > p.x && m.y + m.h > p.y;
function apart(a: Block, b: Block) {
  return [Math.max(a.x - b.x - b.w, b.x - a.x - a.w), Math.max(a.y - b.y - b.h, b.y - a.y - a.h)];
}
export const overlap = (a: Block, b: Block) => apart(a, b).every((n) => n < 0);
export const touches = (a: Block, b: Block) => {
  const [x, y] = apart(a, b);
  return (x === 0 && y < 0) || (y === 0 && x < 0);
};
export function spin<T extends Block>(m: T): T {
  return { ...m, w: m.h, h: m.w, turn: (m.turn + 90) % 360 };
}
export function reachable<T extends Block>(parts: T[], start?: T) {
  const seen = new Set<T>();
  if (start) seen.add(start);
  for (const here of seen) {
    for (const m of parts) if (!seen.has(m) && touches(here, m)) seen.add(m);
  }
  return seen;
}
/** Dry-fit hints, never permission to build. Check structure and crew access separately. */
export function inspectLayout<T extends Block>(parts: T[]) {
  const walk = parts.filter((m) => m.glyph === 'walkway' || m.glyph === 'lock');
  const structure = reachable(parts, parts[0]);
  const service = reachable(walk, walk.find((m) => m.glyph === 'lock') ?? walk[0]);
  const blocked = parts.filter(
    (m) => m.glyph !== 'armor' && !service.has(m) && ![...service].some((w) => touches(w, m)),
  );
  const gaps = parts.filter((m) => !structure.has(m));
  const conflicts = parts.filter((m, i) => parts.slice(0, i).some((n) => overlap(m, n)));
  const edges = walk.flatMap((m, i) =>
    walk
      .slice(i + 1)
      .filter((n) => touches(m, n))
      .map((n) => [boxCenter(m), boxCenter(n)]),
  );
  return { service, blocked, gaps, conflicts, edges };
}
export class Draft {
  pieces: Placement[] = [];
  redo: Placement[][] = [];
  undo: Placement[][] = [];
  ghost?: Placement;
  name = '';
  update(next: Placement[]) {
    this.undo.push(this.pieces);
    if (this.undo.length > 100) this.undo.shift();
    this.redo = [];
    this.pieces = next;
  }
  history(back: boolean) {
    const take = back ? this.undo : this.redo,
      put = back ? this.redo : this.undo;
    const next = take.pop();
    if (next) {
      put.push(this.pieces);
      this.pieces = next;
    }
  }
  place(at: Point, existing: Block[]) {
    if (!this.ghost) return;
    const m = { ...this.ghost, x: Math.floor(at.x), y: Math.floor(at.y) };
    if ([...existing, ...this.pieces].some((n) => overlap(m, n))) return 'That cell is occupied.';
    this.update([...this.pieces, m]);
    this.ghost = undefined;
  }
}
const library = 'belt-foundry.blueprints.v1';
type Sketch = { part: string; x: number; y: number; turn: number };
export function sketches() {
  const items: unknown = JSON.parse(localStorage.getItem(library) ?? '[]');
  if (!Array.isArray(items)) throw Error('Cannot read saved blueprints.');
  return items.filter(
    (a) =>
      typeof a?.name === 'string' &&
      Array.isArray(a.plan) &&
      a.plan.length <= 1024 &&
      a.plan.every(
        (s: Sketch) =>
          s &&
          typeof s.part === 'string' &&
          [s.x, s.y].every((n) => Number.isSafeInteger(n) && Math.abs(n) < 10000) &&
          [0, 90, 180, 270].includes(s.turn),
      ),
  ) as { name: string; plan: Sketch[] }[];
}
export function saveSketch(name: string, plan: Placement[]) {
  if (!name.trim() || !plan.length) throw Error('Name your blueprint and add a module.');
  if (plan.length > 1024) throw Error('Blueprint too large.');
  const list = sketches();
  if (list.some((s) => s.name === name)) throw Error('Use a new name to keep both copies.');
  list.push({ name, plan: plan.map(({ part, x, y, turn }) => ({ part, x, y, turn })) });
  localStorage.setItem(library, JSON.stringify(list));
}
