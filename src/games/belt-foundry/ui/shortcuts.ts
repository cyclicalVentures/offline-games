import { clamp, distance, type Point } from './gestures';
import { icon, type Icon } from './icons';
import './shortcuts.css';

interface Hull {
  id: number;
  visible(): boolean;
  inspect(): void;
  follow(): void;
}
interface Actions {
  context(): string | undefined;
  hull(): Hull | undefined;
  cancelMap(): void;
  run(key: string): void;
}
type Choice = [key: string, label: string, glyph: Icon];
const ship: Choice[] = [['inspectHull', 'Inspect', 'info'], ['followHull', 'Follow', 'ship']];
const groups: Record<string, Choice[]> = {
  move: [['move', 'Move', 'move'], ['queueMove', 'Add stop', 'route']],
  transfer: [['transfer', 'Transfer', 'trade'], ['cargo', 'Cargo', 'cargo']],
  build: [['build', 'Build', 'build'], ['newShip', 'New ship', 'plus']],
  mine: [['mine', 'Now', 'mine'], ['mine:first', 'First', 'route'], ['mine:last', 'Last', 'plus']],
  approach: [['approach', 'Now', 'move'], ['approach:last', 'Last', 'route']],
};

// A short arc opens towards the free side of the screen. Its cells only
// illustrate where to release. The underlying buttons remain the tab stops.
function fan(root: HTMLElement, origin: Point, choices: Choice[]) {
  const wheel = document.createElement('div');
  wheel.className = 'shortcut-wheel';
  wheel.setAttribute('aria-hidden', 'true');
  root.append(wheel);
  const area = wheel.getBoundingClientRect();
  const width = 76, height = 52, step = width + 5;
  const span = step * (choices.length - 1) + width;
  const left = clamp(origin.x - area.left - span / 2, 0, area.width - span);
  const y = origin.y - area.top, direction = y >= area.height / 2 ? -1 : 1;
  const cells = choices.map(([key, label, glyph], i) => {
    const x = left + i * step;
    const dx = Math.abs(x + area.left + width / 2 - origin.x);
    const top = clamp(y + direction * (100 - Math.min(36, dx * .4)) - height / 2, 0, area.height - height);
    const cell = document.createElement('span');
    cell.dataset.shortcut = key;
    cell.style.cssText = `left:${x}px;top:${top}px;width:${width}px;height:${height}px`;
    cell.innerHTML = icon(glyph) + label;
    wheel.append(cell);
    return cell;
  });
  return {
    close: () => wheel.remove(),
    select(p: Point) {
      let key: string | undefined;
      for (const cell of cells) {
        const b = cell.getBoundingClientRect();
        const active = p.x >= b.left && p.x < b.right && p.y >= b.top && p.y < b.bottom;
        cell.classList.toggle('selected', active);
        if (active) key = cell.dataset.shortcut;
      }
      return key;
    },
  };
}

function anchor(el: HTMLElement) {
  const { x, y, width, height } = el.getBoundingClientRect();
  const action = el.dataset.do;
  return () => {
    const b = el.getBoundingClientRect();
    return el.isConnected && el.dataset.do === action && !el.closest(':disabled,[inert]') &&
      b.width === width && b.height === height && b.x === x && b.y === y;
  };
}

interface Hold {
  pointer: number;
  touch: boolean;
  origin: Point;
  hull?: Hull;
  double: boolean;
  choices: Choice[];
  valid(): boolean;
  wheel?: ReturnType<typeof fan>;
}

/** Browse gestures share the map's original hit. The grid, targeting,
 * paint, and a pan or pinch already in progress keep their own input. */
export function bindShortcuts(root: HTMLElement, map: HTMLElement, signal: AbortSignal, api: Actions) {
  const capture = { capture: true, signal };
  let held: Hold | undefined;
  let last: { hull: Hull; at: number; p: Point; context?: string } | undefined;
  let frame = 0, timer = 0;
  let consumed = false;

  function clear() {
    held?.wheel?.close();
    held = undefined;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  function cancel() {
    last = undefined;
    if (!held) return;
    consumed = true;
    if (held.hull) api.cancelMap();
    clear();
  }
  function watch() {
    if (!held?.valid()) return cancel();
    frame = requestAnimationFrame(watch);
  }
  function show() {
    if (!held?.valid()) return cancel();
    if (held.hull) api.cancelMap();
    consumed = true;
    held.wheel = fan(root, held.origin, held.choices);
    // Match the builder's short paint cue. The highlight works without vibration.
    if (held.touch) navigator.vibrate?.(12);
  }

  // A compatibility click can arrive on the captured button *after* it lost
  // capture. Keep this guard until the next press. Keyboard clicks have detail 0.
  window.addEventListener('click', e => {
    if (consumed && e.detail) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, capture);
  window.addEventListener('pointerdown', e => {
    if (held) {
      // Before a map hold has won, leave both fingers to the existing pinch.
      if (held.hull && !held.wheel && e.target === map) clear();
      else {
        cancel();
        e.stopPropagation();
      }
      return;
    }
    if (e.isPrimary) consumed = false;
    if (!e.isPrimary || e.button || !(e.target instanceof Element) || !root.contains(e.target)) last = undefined;
  }, capture);
  // Bubble after bindSurface has picked the room under the finger.
  root.addEventListener('pointerdown', e => {
    const previous = last;
    last = undefined;
    if (!e.isPrimary || e.button || !(e.target instanceof Element)) return;
    const context = api.context();
    if (!context) return;
    const origin = { x: e.clientX, y: e.clientY };
    const again = previous && performance.now() - previous.at < 330 && distance(previous.p, origin) < 24 &&
      previous.context === context && previous.hull.visible();
    // The first tap can reframe the ship beside its sheet, or put the sheet
    // itself under the finger. Follow the original sighting in either case.
    const covered = again && !!e.target.closest('.sheet');
    const hit = e.target === map ? api.hull() : undefined;
    const hull = again && (covered || (e.target === map && !hit)) ? previous.hull : hit;
    const button = e.target.closest<HTMLButtonElement>('.orders button, .sheet footer .split-action > button');
    const key = button?.dataset.do;
    const choices = hull ? ship : key && groups[key];
    if (!choices || (!hull && (!button || button.disabled))) return;
    const source = hull ? (covered ? root : map) : button!;
    const anchors = [anchor(source)];
    const tab = root.querySelector<HTMLElement>('.ship-tabs [aria-current=true]');
    if (tab) anchors.push(anchor(tab));
    if (!hull) {
      // Only offer actions already present on this build of the control.
      for (const [action] of choices.slice(1)) {
        const parent = action === 'newShip' ? root.querySelector('.hud') : button!.parentElement;
        const other = parent?.querySelector<HTMLButtonElement>('[data-do="' + (action === 'queueMove' ? 'route' : action) + '"]');
        if (!other || other.disabled || !other.offsetWidth) return;
        anchors.push(anchor(other));
      }
    }
    if (source !== map) source.setPointerCapture(e.pointerId);
    held = {
      origin, pointer: e.pointerId, touch: e.pointerType === 'touch', hull, choices,
      double: !!again && previous.hull.id === hull?.id,
      valid: () => api.context() === context && (!hull || hull.visible()) && anchors.every(stable => stable()),
    };
    timer = window.setTimeout(show, 370);
    watch();
  }, { signal });

  window.addEventListener('pointermove', e => {
    if (held?.pointer !== e.pointerId) return;
    if (!held.wheel && distance(held.origin, e) >= 7) {
      if (held.hull) return clear();
      show();
    }
    held?.wheel?.select(e);
  }, capture);
  window.addEventListener('pointerup', e => {
    const h = held;
    if (!h || h.pointer !== e.pointerId) return;
    if (!h.valid()) return cancel();
    const key = h.wheel ? h.wheel.select(e) : h.double && distance(h.origin, e) < 7 ? 'followHull' : undefined;
    if (!h.wheel && !h.double) {
      clear();
      if (h.hull && distance(h.origin, e) < 7 && document.elementFromPoint(e.x, e.y) === map) {
        // The normal tap finishes synchronously on the canvas. Record the
        // resulting selection so that changing tabs invalidates a second tap.
        const hull = h.hull;
        map.addEventListener('pointerup', () => {
          last = { hull, at: performance.now(), p: h.origin, context: api.context() };
        }, { once: true, signal });
      } else if (!h.hull && !(e.target as Element).contains(document.elementFromPoint(e.x, e.y))) consumed = true;
      return;
    }
    cancel();
    if (key === 'followHull') h.hull?.follow();
    else if (key === 'inspectHull') h.hull?.inspect();
    else if (key) api.run(key);
  }, capture);
  for (const event of ['pointercancel', 'lostpointercapture'] as const)
    window.addEventListener(event, e => { if (held?.pointer === e.pointerId) cancel(); }, capture);
  root.addEventListener('contextmenu', e => { if (held) e.preventDefault(); }, { signal });
  for (const event of ['resize', 'blur', 'pagehide', 'wheel', 'keydown'])
    window.addEventListener(event, cancel, { signal });
  document.addEventListener('visibilitychange', cancel, { signal });
  signal.addEventListener('abort', clear, { once: true });
}
