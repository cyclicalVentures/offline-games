import { Builder, blueprint } from './builder';
import type { Placement } from './draft';
import type { Palette } from './presentation';
import type { View } from '../shared';

function cell({ part, x, y, turn }: Placement) {
  return { part, x, y, turn };
}
function snapshot(b: Builder) {
  const d = b.draft;
  if (!b.newHull && !d.pieces.length && !d.ghost && b.port === undefined) return '';
  return JSON.stringify({
    port: b.port,
    newHull: b.newHull,
    name: d.name,
    plan: d.pieces.map(cell),
    ghost: d.ghost && cell(d.ghost),
    selected: b.selected ? d.pieces.indexOf(b.selected) : -1,
  });
}

// Device-local drawing only. Never copy inventory, module IDs, costs or jobs
// into a save, and never restore a drawing by issuing a construction command.
export class Designs {
  private readonly prefix: string;
  private previous = new WeakMap<Builder, string>();
  private unavailable = new WeakSet<Builder>();
  constructor(view: Pick<View, 'match' | 'seat'>) {
    this.prefix = 'belt-foundry.drawing.v1.' + JSON.stringify([view.match, view.seat]) + '.';
  }
  last() {
    try {
      return localStorage.getItem(this.prefix + 'parent');
    } catch {
      return null;
    }
  }
  select(key: string) {
    try {
      localStorage.setItem(this.prefix + 'parent', key);
    } catch {
      /* reported on the drawing */
    }
  }
  open(key: string, parts: Palette) {
    const b = new Builder();
    this.previous.set(b, '');
    try {
      const raw = localStorage.getItem(this.prefix + key);
      if (!raw) return b;
      const saved = JSON.parse(raw);
      if (
        typeof saved.name !== 'string' ||
        typeof saved.newHull !== 'boolean' ||
        !Array.isArray(saved.plan) ||
        saved.plan.length > 1024 ||
        (saved.port !== undefined && !Number.isSafeInteger(saved.port))
      )
        throw Error();
      const restore = ({ part, x, y, turn }: ReturnType<typeof cell>) => {
        if (Math.abs(x) >= 10000 || Math.abs(y) >= 10000) throw Error();
        return blueprint(parts, part, x, y, turn);
      };
      const plan: Placement[] = saved.plan.map(restore);
      const ghost = saved.ghost ? restore(saved.ghost) : undefined;
      b.port = saved.port;
      b.newHull = saved.newHull;
      b.draft.name = saved.name;
      b.draft.pieces = plan;
      b.draft.ghost = ghost;
      b.selected = Number.isInteger(saved.selected) ? plan[saved.selected] : undefined;
      this.previous.set(b, snapshot(b));
    } catch {
      this.unavailable.add(b);
    }
    return b;
  }
  remember(key: string, b: Builder) {
    if (!key) return;
    const data = snapshot(b);
    if (data === this.previous.get(b)) return;
    this.previous.set(b, data);
    try {
      if (data) localStorage.setItem(this.prefix + key, data);
      else localStorage.removeItem(this.prefix + key);
      this.unavailable.delete(b);
    } catch {
      this.unavailable.add(b);
    }
  }
  status(b: Builder) {
    if (this.unavailable.has(b)) return 'Draft storage unavailable';
    return this.previous.get(b) ? 'Draft saved' : '';
  }
}
