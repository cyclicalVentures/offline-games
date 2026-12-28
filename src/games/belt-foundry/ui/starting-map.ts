import { CELL, GOOD_INFO, RAW, addStock, type StartingMap, type StartingSite, type Stock } from '../shared';
import { badge, stockKinds } from './atlas';
import { surface } from './cutaway';
import { Camera, clamp, distance, type Point } from './gestures';
import { button, esc, fmt, icon, tool } from './icons';
import { openReport } from './report-view';
import { amount, matches, survey, type Filter } from './survey';

function legend(map: StartingMap) {
  const totals = map.sites.reduce<Stock>((all, s) => addStock(all, s.stock), {});
  const option = (key: Filter, mark: string, name: string, value: string) =>
    `<button data-do="filter:${key}" aria-pressed="${key === 'all'}" aria-label="${name}, ${value}">${mark}<span>${name}<b>${value}</b></span></button>`;
  return `<aside class="scroll"><strong>Starting resources</strong>
    <div class="key" role="group" aria-label="Filter deposits">
      ${option('all', icon('layers'), 'All sites', fmt(map.sites.length))}
      ${option('wreck', icon('cargo'), 'Wrecks', fmt(map.sites.filter((s) => s.kind === 'wreck').length))}
      ${RAW.map((g) => option(g, badge(g), GOOD_INFO[g].name.replace(' ore', ''), fmt(totals[g] ?? 0))).join('')}
    </div>
    <div class="browse">${tool('prevSite', 'Previous deposit', 'back')}<span></span>${tool('nextSite', 'Next deposit', 'next')}</div>
    <div class="contents" aria-live="polite"></div>
  </aside>`;
}

/** The only data input is the host's frozen report. No sight, current
 * holdings, poses, session or commands are accessible to this viewer. */
export function inspectStart(root: HTMLElement, map: StartingMap | undefined, signal: AbortSignal) {
  if (root.querySelector('.report-view')) return;
  const modal = document.createElement('dialog');
  modal.className = 'starting-map';
  modal.setAttribute('aria-label', 'Starting map');
  const cam = new Camera();
  const back = button('startMapBack', 'Back', 'back');
  if (!map) {
    modal.innerHTML = `<header>${back}<h2>Starting map</h2></header><div class="absent"><strong>Starting map unavailable</strong><p>This match has no record of its original deposits and starting positions.</p></div>`;
    return openReport(root, modal, signal, cam, 'startMap', () => {});
  }
  const { sites, radius, stations } = map;
  const colony = stations.find((s) => s.colony);
  const places = [...map.players, ...map.regions].map((p) => p.name).join(', ');
  modal.innerHTML = `<header>${back}<h2>Starting map</h2>
    <small class="map-symbols"><span><i></i>Protected zone</span>${map.quasar ? '<span><i class="danger"></i>Quasar range</span>' : ''}</small>
    ${colony ? button('showColony', 'Colony', 'map') : ''}
    ${tool('startMapOut', 'Zoom out', 'minus')}${button('startMapFit', 'Fit', 'focus')}${tool('startMapIn', 'Zoom in', 'plus')}</header>
    <canvas role="img" aria-label="Drag to pan, pinch to zoom, tap a site to see its original contents. ${esc(places)}"></canvas>
    ${legend(map)}`;
  const canvas = modal.querySelector('canvas')!;
  const buttonOf = (key: string) => modal.querySelector<HTMLButtonElement>(`[data-do="${key}"]`)!;
  const zoomIn = buttonOf('startMapIn'),
    zoomOut = buttonOf('startMapOut');
  let filter: Filter = 'all';
  let list = sites;
  let selected: StartingSite | undefined;
  const x0 = Math.min(-radius, colony?.x ?? 0),
    x1 = Math.max(radius, colony?.x ?? 0);
  const y0 = Math.min(-radius, colony?.y ?? 0),
    y1 = Math.max(radius, colony?.y ?? 0);
  const whole = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const beltScale = () => Math.min(Math.max(1, cam.width - 100), cam.height - 16) / (2 * radius);
  function detail() {
    const n = list.length;
    buttonOf('prevSite').disabled = buttonOf('nextSite').disabled = !n;
    modal.querySelector('.browse span')!.textContent = selected
      ? (selected.kind === 'wreck' ? 'Wreck ' : 'Rock ') + (list.indexOf(selected) + 1) + ' / ' + n
      : n + ' sites';
    modal.querySelector('.contents')!.innerHTML = selected
      ? stockKinds(selected.stock)
          .map(
            (g) =>
              `<span aria-label="${GOOD_INFO[g].name} ${selected!.stock[g]}">${badge(g)}${fmt(selected!.stock[g]!)}</span>`,
          )
          .join('')
      : `<small>${n ? 'Tap a site for details' : 'No deposits at the start'}</small>`;
  }
  function draw(fit = false) {
    if (!modal.open || !canvas.clientWidth || !canvas.clientHeight) return;
    const c = surface(canvas, cam);
    cam.max = 20 / CELL;
    cam.min = colony
      ? Math.min(Math.max(1, cam.width - 96) / (x1 - x0), Math.max(1, cam.height - 64) / (y1 - y0))
      : beltScale();
    if (fit) {
      cam.scale = beltScale();
      cam.center = { x: 0, y: 0 };
      selected = undefined;
      detail();
    }
    if (cam.scale <= cam.min && colony) cam.center = { ...whole };
    cam.center.x = clamp(cam.center.x, x0, x1);
    cam.center.y = clamp(cam.center.y, y0, y1);
    zoomIn.disabled = cam.scale >= cam.max;
    zoomOut.disabled = cam.scale <= cam.min;
    survey(c, cam, map!, filter, selected);
  }
  function focus(site?: StartingSite) {
    selected = site;
    if (site) {
      cam.center = { x: site.x, y: site.y };
      cam.scale = clamp((cam.height * 0.22) / site.radius, cam.min, cam.max);
    }
    detail();
    draw();
  }
  function action(key: string) {
    if (key.startsWith('filter:')) {
      const choice = key.slice(7) as Filter;
      filter = choice === filter ? 'all' : choice;
      list = sites.filter((s) => matches(s, filter)).sort((a, b) => amount(b, filter) - amount(a, filter));
      for (const b of modal.querySelectorAll<HTMLButtonElement>('.key button'))
        b.setAttribute('aria-pressed', String(b.dataset.do === 'filter:' + filter));
      draw(true);
    } else if (key === 'showColony' && colony) {
      cam.scale = cam.min;
      focus();
    } else if ((key === 'prevSite' || key === 'nextSite') && list.length) {
      const delta = key === 'nextSite' ? 1 : -1;
      const i = selected ? list.indexOf(selected) : delta > 0 ? -1 : 0;
      focus(list[(i + delta + list.length) % list.length]);
    }
  }
  function tap(p: Point) {
    let closest: StartingSite | undefined,
      nearest = Infinity;
    for (const site of list) {
      const d = distance(p, cam.project(site));
      if (d < nearest && d <= Math.max(22, site.radius * cam.scale)) {
        closest = site;
        nearest = d;
      }
    }
    focus(closest);
  }
  openReport(root, modal, signal, cam, 'startMap', draw, action, tap);
}
