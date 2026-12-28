import { boundsOf, type View } from '../shared';
import { frost } from './atlas';
import { room, surface } from './cutaway';
import { Camera, clamp } from './gestures';
import { doors, rim, skinFor, underbody } from './hull-skin';
import { button, esc, tool } from './icons';
import { openReport } from './report-view';
import { displayTime } from './presentation';

/** The report survives an offline reopen. Negative indices address recorded losses.
 * Never resolve an id against the live map, including when a host extends a match. */
export function finalLayout(v: View, seat: number, index: number) {
  const report = v.result && v.report?.companies[seat];
  if (!report) return;
  const ship = index < 0 ? report.tally?.ships[-index - 1] : report.fleet[index];
  if (!ship?.parts.length) return;
  const status = 'tick' in ship ? 'Lost at ' + displayTime(ship.tick) : ship.health + '% whole';
  return { ...ship, subtitle: v.corps[seat].name + ' · ' + status };
}

export function inspectHull(root: HTMLElement, v: View, seat: number, index: number, signal: AbortSignal) {
  const ship = finalLayout(v, seat, index);
  if (!ship || root.querySelector('.report-view')) return;
  const modal = document.createElement('dialog');
  modal.className = 'final-ship';
  modal.setAttribute('aria-label', ship.name);
  modal.innerHTML = `<header>${button('shipBack', 'Back', 'back')}
    <span><b class="cut">${esc(ship.name)}</b><small class="cut">${esc(ship.subtitle)}</small></span>
    ${tool('shipOut', 'Zoom out', 'minus')}${button('shipFit', 'Fit', 'focus')}${tool('shipIn', 'Zoom in', 'plus')}</header>
    <canvas role="img" aria-label="${esc(ship.name)} · Drag to pan, pinch or scroll to zoom"></canvas>`;
  const canvas = modal.querySelector('canvas')!;
  const cam = new Camera();
  const { parts } = ship;
  const skin = skinFor(parts);
  const { x, y, w, h } = boundsOf(parts);
  function draw(fit = false) {
    if (!modal.open || !canvas.clientWidth || !canvas.clientHeight) return;
    const c = surface(canvas, cam);
    if (fit) {
      cam.min = cam.scale = Math.min(cam.width / (w + 1), cam.height / (h + 1), 64);
      cam.center = { x: x + w / 2, y: y + h / 2 };
    }
    cam.center.x = clamp(cam.center.x, x, x + w);
    cam.center.y = clamp(cam.center.y, y, y + h);
    const origin = cam.project({ x: 0, y: 0 });
    c.translate(origin.x, origin.y);
    underbody(c, skin, cam.scale, frost);
    for (const p of parts) room(c, p, cam.scale);
    doors(c, skin, cam.scale);
    rim(c, skin, cam.scale);
    modal.querySelector<HTMLButtonElement>('[data-do=shipOut]')!.disabled = cam.scale <= cam.min;
    modal.querySelector<HTMLButtonElement>('[data-do=shipIn]')!.disabled = cam.scale >= cam.max;
  }
  openReport(root, modal, signal, cam, 'ship', draw);
}
