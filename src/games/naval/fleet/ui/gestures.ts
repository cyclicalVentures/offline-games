import { cameraBox, containCamera, position } from './map';
import { course, origin, sailingCost, selectedName, spaces, type Play } from './view';
type Point = { x: number; y: number };
export type Drop = (
  source: { action: string; id?: string; item?: string; path?: string; level?: string; crew?: string },
  target: Element | null,
  site: number | null,
  path: number[],
) => void;
interface Actions {
  play: () => Play | null;
  select: (id: number | null) => void;
  draw: () => void;
  drop: Drop;
  aimAt: (id: number) => void;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const closestAction = (target: Element | null) => target?.closest<HTMLElement>('[data-action]');
export function mapGestures(root: HTMLElement, a: Actions) {
  type Grab = {
    pointer: number;
    start: Point;
    last: Point;
    action: string;
    id?: string;
    item?: string;
    level?: string;
    path?: string;
    crew?: string;
    moved: boolean;
    trace: number[];
    site: number | null;
    cameraX: number;
    cameraY: number;
    pinched: boolean;
  };
  let grab: Grab | null = null,
    pinch: { dist: number; zoom: number; anchor: Point } | null = null,
    blockClick = 0;
  const pointers = new Map<number, Point>();
  const svg = () => root.querySelector<SVGSVGElement>('.fl-chart-svg');
  const chart = () => root.querySelector<HTMLElement>('.fl-chart');
  const onMap = (p: Point) => {
    const r = chart()?.getBoundingClientRect();
    return !!r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
  };
  function coords(p: Point): Point | null {
    const matrix = svg()?.getScreenCTM();
    if (!matrix) return null;
    try {
      return new DOMPoint(p.x, p.y).matrixTransform(matrix.inverse());
    } catch {
      return null;
    }
  }
  function refreshCamera(v: Play) {
    containCamera(v.ui.camera);
    const b = cameraBox(v.ui.camera);
    svg()?.setAttribute('viewBox', `${b.x} ${b.y} ${b.size} ${b.size}`);
  }
  function nearest(v: Play, p: Point) {
    if (!onMap(p)) return null;
    const q = coords(p);
    if (!q) return null;
    const site = v.state.places.reduce((best, s) =>
      distance(position(s), q) < distance(position(best), q) ? s : best,
    );
    // Unregistered water is a pan or a canceled drop. Snap only near the island.
    return distance(position(site), q) <= Math.max(11, 18 / v.ui.camera.zoom) ? site.id : null;
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    // Suppress only the click synthesized by the previous drag. A new tap is intentional.
    blockClick = 0;
    const el = e.target instanceof Element ? e.target : null,
      v = a.play();
    if (!v || !el || root.querySelector('.fl-scrim') || el.closest('.fl-chart-picker')) return;
    const p = { x: e.clientX, y: e.clientY };
    if (onMap(p) || grab) pointers.set(e.pointerId, p);
    if (pointers.size >= 2 && onMap(p)) {
      if (!grab) return;
      const [p1, p2] = [...pointers.values()],
        anchor = coords({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 });
      if (anchor) {
        pinch = { dist: Math.max(1, distance(p1, p2)), zoom: v.ui.camera.zoom, anchor };
        grab.pinched = true;
        grab.moved = true;
      }
      root.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    const touched = closestAction(el);
    // The count opens the same picker on tap. Its drag belongs to the visible ship.
    const key = touched?.closest<HTMLElement>('.fl-token') ?? touched,
      k = key?.dataset.action ?? '',
      id = key?.dataset.id;
    const crew = el.closest<HTMLElement>('[data-crew]')?.dataset.crew;
    let action = '';
    if (crew && !v.replay) action = 'crew';
    else if (
      !v.replay &&
      (k === 'dock' ||
        k === 'flagship' ||
        k === 'ghost' ||
        (k === 'map-ship' && Number(id) === v.slot) ||
        (k === 'map-vessel' && v.state.vessels.find((b) => b.id === Number(id))?.slot === v.slot))
    )
      action = 'sail';
    else if (!v.replay && ['guns', 'aim-handle', 'hold-fire', 'target-vessel'].includes(k)) action = 'aim';
    else if (!v.replay && k === 'pick-upgrade') action = 'refit';
    else if (!v.replay && k === 'pick-build') action = 'build';
    else if (!v.replay && k === 'ready') action = 'ready';
    else if (onMap(p) && !el.closest('.fl-map-tools,.fl-tutorial,.fl-warning')) action = 'pan';
    else return;
    const unit = k === 'map-vessel' || k === 'dock' ? Number(id) : k === 'ghost' ? v.ui.unit : null;
    grab = {
      pointer: e.pointerId,
      start: p,
      last: p,
      id: action === 'sail' ? (unit === null ? undefined : String(unit)) : id,
      item: key?.dataset.item,
      level: key?.dataset.level,
      path: key?.dataset.path,
      crew,
      action,
      moved: false,
      trace: k === 'ghost' ? [...course(v)] : [],
      site: null,
      cameraX: v.ui.camera.x,
      cameraY: v.ui.camera.y,
      pinched: false,
    };
  }
  function move(e: PointerEvent) {
    const p = { x: e.clientX, y: e.clientY };
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    const v = a.play();
    if (!v || !grab) return;
    if (pinch && pointers.size >= 2) {
      const [p1, p2] = [...pointers.values()];
      v.ui.camera.zoom = Math.max(1, Math.min(3.8, (pinch.zoom * distance(p1, p2)) / pinch.dist));
      refreshCamera(v);
      const at = coords({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 });
      if (at) {
        v.ui.camera.x += (pinch.anchor.x - at.x) / 4;
        v.ui.camera.y += (pinch.anchor.y - at.y) / 4;
        refreshCamera(v);
      }
      e.preventDefault();
      return;
    }
    if (e.pointerId !== grab.pointer || grab.pinched) return;
    if (!grab.moved && distance(p, grab.start) < 7) return;
    if (!grab.moved) {
      grab.moved = true;
      root.setPointerCapture(e.pointerId);
      if (grab.action === 'sail') a.select(grab.id === undefined ? null : Number(grab.id));
      root.classList.add('fl-dragging');
    }
    e.preventDefault();
    grab.last = p;
    if (grab.action === 'pan') {
      const board = chart()?.getBoundingClientRect();
      if (board) {
        const extent = Math.min(board.width, board.height);
        v.ui.camera.x = grab.cameraX - ((p.x - grab.start.x) * 100) / extent / v.ui.camera.zoom;
        v.ui.camera.y = grab.cameraY - ((p.y - grab.start.y) * 100) / extent / v.ui.camera.zoom;
        refreshCamera(v);
      }
      return;
    }
    const target = document.elementFromPoint(p.x, p.y),
      key = closestAction(target),
      site = nearest(v, p);
    grab.site = site;
    if (
      grab.action === 'aim' &&
      key?.dataset.action === 'map-ship' &&
      !key.closest('[data-group-site]') &&
      Number(key.dataset.id) !== v.slot &&
      v.ui.rival !== Number(key.dataset.id)
    )
      a.aimAt(Number(key.dataset.id));
    if (grab.action !== 'sail') return;
    const current = a.play() ?? v,
      from = origin(current),
      available = current.game.routes(current.slot, current.ui.unit ?? undefined);
    if (site !== null) {
      if (site === from) grab.trace = [];
      else if (site !== grab.trace.at(-1)) {
        const prefix = [...grab.trace, site];
        if (
          available.some((path) => path.length === prefix.length && path.every((id, i) => id === prefix[i]))
        )
          grab.trace = prefix;
        else {
          const next = available.find((path) => path.at(-1) === site);
          if (next) grab.trace = [...next];
        }
      }
    }
    let trace = svg()?.querySelector<SVGPolylineElement>('.fl-drag-line');
    if (!trace) {
      trace = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      trace.setAttribute('class', 'fl-drag-line');
      svg()?.append(trace);
    }
    const q = coords(p),
      points = [from, ...grab.trace].map((i) => position(current.state.places[i]));
    if (q) points.push(q);
    trace.setAttribute('points', points.map((x) => x.x + ',' + x.y).join(' '));
    root.querySelector('.fl-drag-caption')?.remove();
    const label = document.createElement('span');
    label.className = 'fl-drag-caption';
    const spaceCount = grab.trace.length;
    label.textContent = selectedName(current) + (spaceCount ? ' · ' + spaces(spaceCount) + ' · ' + sailingCost(current,spaceCount) + ' energy' : '');
    label.style.left = Math.max(6, Math.min(innerWidth - 218, p.x + 10)) + 'px';
    label.style.top = p.y - 22 + 'px';
    root.append(label);
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId);
    const v = a.play();
    if (!grab || !v) return;
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      blockClick = performance.now() + 400;
      if (pointers.size === 0) {
        grab = null;
        a.draw();
      }
      return;
    }
    if (grab.pinched) {
      if (!pointers.size) {
        grab = null;
        blockClick = performance.now() + 400;
        a.draw();
      }
      return;
    }
    if (e.pointerId !== grab.pointer) return;
    const g = grab;
    grab = null;
    root.classList.remove('fl-dragging');
    root.querySelector('.fl-drag-caption')?.remove();
    svg()?.querySelector('.fl-drag-line')?.remove();
    if (!g.moved) return;
    blockClick = performance.now() + 400;
    e.preventDefault();
    if (e.type === 'pointercancel') {
      a.draw();
      return;
    }
    if (g.action === 'pan') {
      a.draw();
      return;
    }
    const loc = { x: e.clientX, y: e.clientY },
      site = nearest(v, loc);
    a.drop(g, document.elementFromPoint(loc.x, loc.y), site, g.trace);
  }
  function wheel(e: WheelEvent) {
    const v = a.play();
    if (
      !v ||
      !(e.target instanceof Element) ||
      !chart()?.contains(e.target) ||
      e.target.closest('.fl-chart-picker,.fl-chart-key') ||
      root.querySelector('.fl-scrim')
    )
      return;
    e.preventDefault();
    const p = coords({ x: e.clientX, y: e.clientY });
    v.ui.camera.zoom = Math.max(1, Math.min(3.8, v.ui.camera.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    refreshCamera(v);
    const q = coords({ x: e.clientX, y: e.clientY });
    if (p && q) {
      v.ui.camera.x += (p.x - q.x) / 4;
      v.ui.camera.y += (p.y - q.y) / 4;
    }
    containCamera(v.ui.camera);
    a.draw();
  }
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('wheel', wheel, { passive: false });
  return {
    blocked: () => blockClick > performance.now(),
    destroy: () => {
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', up);
      root.removeEventListener('wheel', wheel);
    },
  };
}
