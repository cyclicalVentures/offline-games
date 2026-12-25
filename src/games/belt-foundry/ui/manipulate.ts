import { distance, local, middle, Camera, type Point } from './gestures';
import { contains, hitLine, paintTiles, type Piece } from './plan';
import { boxOf, type ModuleType, type Cell } from '../shared';

export interface EditorInput {
  pieces: Piece[];
  ghost?: Piece;
  pan: boolean;
  lock(p: Piece): string;
  show(next?: Piece[], focus?: Piece, note?: string): void;
  commit(next: Piece[], focus?: Piece, keepBrush?: boolean): void;
  choose(p?: Piece): void;
  pickPart(t: ModuleType, drag: boolean): Piece;
  camera(): void;
}
export const brush = (t: ModuleType) => t === 'corridor' || t === 'plating' || t === 'wedge';

type Grab = {
  start: Point;
  anchor: Point;
  held?: Piece;
  fromTree?: boolean;
  original?: Piece;
  track: Cell[];
  moved: boolean;
};
const floor = ({ x, y }: Point) => ({ x: Math.floor(x), y: Math.floor(y) });
export function dragGrid(
  surface: HTMLCanvasElement,
  tree: HTMLElement,
  cam: Camera,
  edit: EditorInput,
  signal: AbortSignal,
) {
  const points = new Map<number, Point>();
  let grab: Grab | undefined;
  function cancel() {
    points.clear();
    grab = undefined;
    edit.show();
  }
  function start(e: PointerEvent, t?: ModuleType) {
    if (e.button !== 0) return;
    const p = local(surface, e);
    points.set(e.pointerId, p);
    surface.setPointerCapture(e.pointerId);
    if (points.size > 1) {
      grab = undefined;
      edit.show();
      return;
    }
    const at = cam.world(p);
    const tool = t ? edit.pickPart(t, true) : edit.ghost;
    const original =
      !edit.pan && !tool
        ? edit.pieces
            .slice()
            .reverse()
            .find((m) => contains(m, at))
        : undefined;
    const held = tool ?? original;
    const size = held && boxOf(held);
    const anchor = original
      ? { x: Math.floor(at.x) - original.x, y: Math.floor(at.y) - original.y }
      : size
        ? { x: Math.floor(size.w / 2), y: Math.floor(size.h / 2) }
        : { x: 0, y: 0 };
    grab = { start: p, held, original, anchor, fromTree: !!t, track: t ? [] : [floor(at)], moved: false };
  }
  function update(e: PointerEvent, last: boolean) {
    const prev = points.get(e.pointerId);
    if (!prev) return;
    const p = local(surface, e);
    points.set(e.pointerId, p);
    if (last) points.delete(e.pointerId);
    if (!grab) {
      if (!last && points.size === 2) {
        const q = [...points].find(([id]) => id !== e.pointerId)![1];
        cam.zoom(distance(q, p) / Math.max(1, distance(q, prev)), middle(q, prev), middle(q, p));
        edit.camera();
      }
      return;
    }
    const g = grab;
    if (last) grab = undefined;
    const before = g.moved ? prev : g.start;
    g.moved ||= distance(p, g.start) > 6;
    const { held, original } = g;
    if (last && g.fromTree && !g.moved) {
      edit.pickPart(held!.type, false);
      return;
    }
    if (!held) {
      if (g.moved) {
        cam.zoom(1, before, p);
        edit.camera();
      } else if (last)
        edit.choose(
          edit.pieces
            .slice()
            .reverse()
            .find((m) => contains(m, cam.world(p))),
        );
      return;
    }
    if (original && !g.moved) {
      if (last) edit.choose(original);
      return;
    }
    if (original && edit.lock(original)) {
      edit.show(undefined, original, edit.lock(original));
      return;
    }
    if (document.elementFromPoint(e.clientX, e.clientY) !== surface) {
      edit.show();
      g.track = [];
      return;
    }
    const cell = floor(cam.world(p));
    const next = { ...held, x: cell.x - g.anchor.x, y: cell.y - g.anchor.y };
    const painting = !original && !g.fromTree && brush(held.type);
    let pieces: Piece[];
    if (painting) {
      const end = g.track.at(-1);
      if (!end) g.track.push(cell);
      else if (cell.x !== end.x || cell.y !== end.y) g.track.push(...hitLine(end, cell).slice(1));
      pieces = paintTiles(edit.pieces, g.track, held.type, held.rot);
    } else pieces = original ? edit.pieces.map((m) => (m === original ? next : m)) : [...edit.pieces, next];
    if (last) edit.commit(pieces, painting ? undefined : next, painting);
    else edit.show(pieces, next);
  }
  tree.addEventListener(
    'pointerdown',
    (e) => {
      const type = (e.target as Element).closest<HTMLElement>('[data-part]')?.dataset.part;
      if (type) {
        e.preventDefault();
        start(e, type as ModuleType);
      }
    },
    { signal },
  );
  // WebKit sends the rest of a touch that began in the list to the list, although the grid has
  // captured it. Other browsers send it to the grid only, so nothing arrives twice.
  tree.addEventListener('pointermove', (e) => update(e, false), { signal });
  tree.addEventListener('pointerup', (e) => update(e, true), { signal });
  tree.addEventListener('pointercancel', (e) => points.has(e.pointerId) && cancel(), { signal });
  surface.onpointerdown = (e) => start(e);
  surface.onpointermove = (e) => update(e, false);
  surface.onpointerup = (e) => update(e, true);
  surface.onpointercancel = cancel;
  surface.onlostpointercapture = (e) => {
    if (points.has(e.pointerId)) cancel();
  };
  surface.onwheel = (e) => {
    e.preventDefault();
    cancel();
    cam.zoom(Math.exp(-e.deltaY * 0.0018), local(surface, e));
    edit.camera();
  };
  window.addEventListener('blur', cancel, { signal });
}
