import cutterImage from '../../station-view/signal-cutter.jpg';
import { ACTIONS, type Action, type OpeningWatch, type Order, type RoundReport } from './opening';
import type { OpeningController } from './controller';
import './opening.css';

const COLORS = ['#28668b', '#876012', '#a94435', '#326c49', '#76528c', '#147676'];

type Child = Node | string;

function html<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}, ...children: Child[]): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.append(...children);
  return node;
}

const ICONS = {
  back: 'M19 12H5m6-6-6 6 6 6',
  forward: 'M5 12h14m-6-6 6 6-6 6',
  people: 'M14 20H3v-2c0-3 2-5 5.5-5S14 15 14 18Zm-2.5-13a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM16 5a3 3 0 0 1 0 6m1 3c3 0 4.5 2 4.5 5',
  radio: 'M5.5 4a11 11 0 0 0 0 16m13-16a11 11 0 0 1 0 16M8.5 7a7 7 0 0 0 0 10m7-10a7 7 0 0 1 0 10M12 10a2 2 0 1 0 .01 0ZM12 15v6',
  bot: 'M5 8h14v11H5zM12 8V4m-2 0h4M3 11v5m18-5v5M8.5 12.5h.5m6 0h.5M10 16h4',
  titanium: 'm3 10 5-6h8l5 6-9 10Zm0 0h18M8 4l4 16 4-16',
  energy: 'm14 2-9 12h6l-1 8 9-13h-6z',
  score: 'm12 3 2.5 5.5 6 1-4.5 4.3 1 6.2-5-2.8L7 20l1-6.2-4.5-4.3 6-1Z',
  log: 'M4 5h15v15H4zM8 5v15m3-11h5m-5 4h5',
  down: 'm6 9 6 6 6-6',
  check: 'm4 12 5 5L20 6',
  ship: 'M2 13h20l-3 6H6zm4 0V9h10v4M9 9V6h5v3m-4-3V3M3 21c2 0 2-1 4-1s2 1 5 1 3-1 5-1 2 1 4 1',
} as const;

function icon(name: keyof typeof ICONS) {
  return svg('svg', { class: 'ow-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { d: ICONS[name] }));
}

const FLAG_MARKS = [
  'M5 9h26v4H5z', 'M14 4h6v15h-6z', 'M17 7a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z',
  'm5 5 2-1 23 13-2 2zM29 4l2 2-23 13-3-2z', 'm7 19 15-15h7L14 19z', 'M10 4h3v15h-3zm9 0h3v15h-3z',
];

function pennant(slot: number, className = '') {
  return svg('svg', { class: 'ow-flag ' + className, viewBox: '0 0 36 25', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { d: 'M4 23V3', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
    svg('path', { d: 'M5 4h26v15H5z', fill: COLORS[slot % COLORS.length] }),
    svg('path', { d: FLAG_MARKS[slot % FLAG_MARKS.length], fill: '#fff1c5' }),
    svg('path', { d: 'M5 4h26v15H5z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3 }));
}

function signalFlags() {
  const flags = html('span', 'ow-signals', pennant(0), pennant(2), pennant(1));
  flags.setAttribute('aria-hidden', 'true');
  return flags;
}

function button(label: string, className: string, onClick?: () => void) {
  const node = html('button', className, label);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

function choices(items: readonly (readonly [number, string])[], selected: number) {
  return items.map(([value, label]) => new Option(label, String(value), false, value === selected));
}

function field(id: string, title: string, control: HTMLInputElement | HTMLSelectElement, hint?: string) {
  control.id = id;
  const label = html('label', 'ow-label', title);
  label.htmlFor = id;
  const wrap = html('div', 'ow-field', label, control);
  if (hint) {
    const help = html('p', 'ow-hint', hint);
    help.id = id + '-hint';
    control.setAttribute('aria-describedby', help.id);
    wrap.append(help);
  }
  return wrap;
}

function sectionDetails(label: string, className = '') {
  const details = html('details', 'ow-details ' + className);
  details.append(html('summary', '', html('span', '', label), icon('down')));
  return details;
}

function siteName(game: OpeningWatch, site: number) {
  const loc = game.sites[site];
  if (loc.kind === 'Station') return 'Tidal ' + loc.name.toLowerCase();
  return loc.name;
}

function roster(players: { slot: number; name: string }[], seat: number | null) {
  const list = html('ol', 'ow-roster');
  for (const p of players) {
    const item = html('li', '', pennant(p.slot), html('strong', '', p.name));
    if (p.slot === seat) item.append(html('span', 'ow-roster-aside', 'You'));
    list.append(item);
  }
  return list;
}

interface Point { x: number; y: number }

function chartPositions(n: number): Point[] {
  const polar = (degrees: number, rx: number, ry = rx) => {
    const theta = degrees * Math.PI / 180;
    return { x: 180 + Math.cos(theta) * rx, y: 163 + Math.sin(theta) * ry };
  };
  const points = [];
  for (let slot = 0; slot < n; slot++) {
    const degrees = (n === 2 ? 180 : -90) + 360 * slot / n;
    const spread = Math.min(42, 95 / n);
    points.push(polar(degrees, 147, 132), polar(degrees - spread, 101, 88), polar(degrees + spread, 96, 87));
  }
  return [...points, { x: 180, y: 163 }];
}

function islet(x: number, y: number, size: number, rotation: number) {
  const shape = 'M-20-4C-17-10-9-12-3-10 3-12 13-9 17-5 22-3 23 3 18 6 16 11 5 12-1 10-8 13-18 9-18 5-23 2-23-1-20-4Z';
  return svg('g', { transform: `translate(${x} ${y}) rotate(${rotation}) scale(${size})` },
    svg('path', { d: shape, transform: 'scale(1.36 1.48)', fill: 'none', stroke: '#7cb4a4', 'stroke-width': 0.85 }),
    svg('path', { d: shape, fill: '#d6d79e', stroke: '#578f7d', 'stroke-width': 1.1 }));
}

function beacon() {
  return svg('g', { stroke: '#203d43', 'stroke-width': 1.6, 'stroke-linejoin': 'round' },
    svg('path', { d: 'm-8 11 3-18H5l3 18Z', fill: '#fff3d8' }),
    svg('path', { d: 'm-6-1 11-4 1 5-13 5Z', fill: '#bc4b37', stroke: 'none' }),
    svg('path', { d: 'M-5-8v-7H5v7Z', fill: '#f4be55' }),
    svg('path', { d: 'm-7-15 7-5 7 5zM-8-7H8M-10 12h20', fill: '#283f43', 'stroke-linecap': 'round' }),
    svg('path', { d: 'M-12-13l-4-1m28 1 4-1', fill: 'none', stroke: '#9c601b', 'stroke-linecap': 'round' }));
}

function cutterMark(slot: number, count: number) {
  const mark = svg('g', { class: 'ow-cutter-mark', transform: 'translate(6 10)', stroke: '#193b40', 'stroke-width': 1.4, 'stroke-linejoin': 'round' },
    svg('path', { d: 'M1-1h13l-2 5H4z', fill: COLORS[slot] }),
    svg('path', { d: 'M4-1v-4h5l2 4z', fill: '#fff2ce' }));
  if (count > 1) mark.append(svg('text', { x: 13, y: 5, class: 'ow-map-count' }, String(count)));
  return mark;
}

function seaChart(game: OpeningWatch, seat: number | null, choose?: (id: number) => void) {
  const points = chartPositions(game.ships.length);
  const reachable = new Set(seat !== null && choose ? game.courses(seat) : []);
  const here = seat === null ? -1 : game.ships[seat]?.site ?? -1;
  const title = html('h2', '', 'Sea chart');
  const info = html('span', 'ow-chart-instruction', choose ? 'Tap a linked port to plot' : 'Fleet positions');
  const box = html('figure', 'ow-chart', html('div', 'ow-chart-head', title, info));
  const drawing = svg('svg', { viewBox: '0 0 360 324', class: 'ow-map', role: 'group', 'aria-label': 'Sea chart showing islands, sailing routes, flags and cutters' });
  const defs = svg('defs', {},
    svg('pattern', { id: 'ow-grid', width: 30, height: 30, patternUnits: 'userSpaceOnUse' },
      svg('path', { d: 'M0 30V0h30', fill: 'none', stroke: '#79b4a5', 'stroke-width': 0.8 })),
    svg('pattern', { id: 'ow-ripples', width: 67, height: 47, patternUnits: 'userSpaceOnUse' },
      svg('path', { d: 'M6 12q3 2 6 0m2 0q3 2 6 0m20 22q3 2 6 0', fill: 'none', stroke: '#6da696', 'stroke-width': 1, opacity: 0.65 })));
  drawing.append(defs, svg('rect', { width: 360, height: 324, fill: '#b7daca' }),
    svg('rect', { width: 360, height: 324, fill: 'url(#ow-grid)' }),
    svg('rect', { width: 360, height: 324, fill: 'url(#ow-ripples)' }));
  const ticks = [];
  for (let x = 10; x < 356; x += 10) {
    const length = x % 30 === 0 ? 5 : 2;
    ticks.push(`M${x} 0v${length}M${x} 324v-${length}`);
  }
  for (let y = 10; y < 324; y += 10) {
    const length = y % 30 === 0 ? 5 : 2;
    ticks.push(`M0 ${y}h${length}M360 ${y}h-${length}`);
  }
  drawing.append(svg('path', { d: ticks.join(''), fill: 'none', stroke: '#567e71', 'stroke-width': 1 }));
  drawing.append(svg('g', { transform: 'translate(22 22)', fill: '#385d54', 'aria-hidden': 'true' },
    svg('text', { x: 0, y: 0, 'text-anchor': 'middle', class: 'ow-north' }, 'N'),
    svg('path', { d: 'm0 4-4 13 4-3 4 3Z', fill: '#e9edc9', stroke: '#385d54', 'stroke-width': 1.3 }),
    svg('path', { d: 'M0 4v10l-4 3z' })));
  for (const [i, point] of points.entries()) {
    drawing.append(islet(point.x, point.y + (game.sites[i].kind === 'Lighthouse' ? 8 : 2), game.sites[i].kind === 'Home' ? 1.15 : 0.9, i * 47 % 36 - 18));
  }
  const lines: { a: number; b: number; line: SVGLineElement }[] = [];
  for (const [a, b] of game.edges) {
    const available = (a === here && reachable.has(b)) || (b === here && reachable.has(a));
    const line = svg('line', { class: 'ow-route' + (available ? ' ow-route-open' : ''), x1: points[a].x, y1: points[a].y, x2: points[b].x, y2: points[b].y });
    drawing.append(line);
    lines.push({ a, b, line });
  }

  const nodes = game.sites.map((site, i) => {
    const { x, y } = points[i];
    const ships = game.ships.filter(ship => ship.site === i);
    const name = siteName(game, i);
    const titleText = [name, site.owner === null ? (game.outpost(i) ? 'neutral' : '') : 'held by ' + game.ships[site.owner].name,
      game.outpost(i) ? game.ashore(i).length + ' bots ashore' : '', ships.length ? 'cutters here include ' + ships.map(ship => ship.name).join(', ') : ''].filter(Boolean).join(', ');
    const node = svg('g', { class: 'ow-port' + (reachable.has(i) ? ' ow-can-plot' : ''), transform: `translate(${x} ${y})`, 'aria-label': choose && reachable.has(i) ? 'Plot ' + titleText : titleText });
    node.append(svg('title', {}, titleText), svg('circle', { class: 'ow-map-hit', r: 20 }), svg('circle', { class: 'ow-course-ring', r: site.kind === 'Lighthouse' ? 23 : 19 }));
    if (site.kind === 'Lighthouse') {
      node.append(beacon(), svg('text', { class: 'ow-lighthouse-label', y: 26, 'text-anchor': 'middle' }, name));
    } else {
      const code = site.kind[0] + (Math.floor(i / 3) + 1);
      node.append(svg('rect', { class: 'ow-site-token', x: -12, y: -9, width: 24, height: 17, rx: site.kind === 'Home' ? 2 : 7 }),
        svg('text', { class: 'ow-site-code', y: 4.5, 'text-anchor': 'middle' }, code));
      if (site.owner !== null) {
        node.append(svg('g', { transform: 'translate(-10 -9)', stroke: '#203d43', 'stroke-width': 1.25, 'stroke-linejoin': 'round' },
          svg('path', { d: 'M0 0v-11m0 1h9l-2 3 2 2H0', fill: COLORS[site.owner] })));
      }
    }
    if (ships.length) node.append(cutterMark(ships.find(ship => ship.slot === seat)?.slot ?? ships[0].slot, ships.length));
    if (reachable.has(i) && choose) {
      node.setAttribute('role', 'button');
      node.setAttribute('tabindex', '0');
      node.addEventListener('click', () => choose(i));
      node.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(i); }
      });
    }
    drawing.append(node);
    return node;
  });
  const key = html('figcaption', 'ow-map-key');
  for (const [letter, label] of [['H', 'Home'], ['Y', 'Yard'], ['S', 'Tidal station']]) key.append(html('span', '', html('b', '', letter), label));
  key.append(html('span', '', icon('ship'), 'Cutter'));
  box.append(drawing, key);
  return {
    box,
    select(dest: number) {
      nodes.forEach((node, i) => {
        node.classList.toggle('ow-plotted', i === dest);
        if (reachable.has(i)) node.setAttribute('aria-pressed', String(i === dest));
      });
      for (const { a, b, line } of lines) line.classList.toggle('ow-route-plotted', (a === here && b === dest) || (a === dest && b === here));
    },
  };
}

function publicLedger(game: OpeningWatch) {
  const ledger = sectionDetails('Fleet & outposts');
  const fleet = html('ul', 'ow-fleet');
  for (const ship of game.ships) {
    fleet.append(html('li', '', pennant(ship.slot), html('strong', '', ship.name), html('span', 'ow-fleet-site', siteName(game, ship.site)), html('b', '', ship.vp + ' VP')));
  }
  const holdings = html('ul', 'ow-holdings');
  for (const [i, loc] of game.sites.entries()) {
    if (!game.outpost(i)) continue;
    const owner = loc.owner === null ? 'Neutral' : game.ships[loc.owner].name;
    const resource = loc.kind === 'Yard' ? 'titanium' : 'energy';
    const site = html('div', 'ow-holding-name', html('strong', '', siteName(game, i)));
    if (loc.owner !== null) site.append(pennant(loc.owner));
    site.append(html('span', '', owner));
    const counts = html('div', 'ow-holding-counts', html('span', '', game.ashore(i).length + ' bots ashore'), html('span', '', loc[resource] + ' ' + resource + ' stored'));
    holdings.append(html('li', '', site, counts));
  }
  ledger.append(html('div', 'ow-ledger-body', html('h3', '', 'Cutters'), fleet, html('h3', '', 'Outposts'), holdings));
  return ledger;
}

function manifest(game: OpeningWatch, seat: number) {
  const ship = game.ships[seat];
  const bots = game.onShip(seat);
  const stats = html('dl', 'ow-stats');
  const items: [keyof typeof ICONS, string, number][] = [
    ['titanium', 'Titanium', ship.titanium], ['energy', 'Energy', ship.energy],
    ['bot', 'Aboard', bots.length], ['score', 'VP', ship.vp],
  ];
  for (const [mark, label, value] of items) {
    stats.append(html('div', '', html('dt', '', label), html('dd', '', icon(mark), String(value))));
  }
  const stations = sectionDetails('Bot stations aboard');
  const list = html('ul', 'ow-bot-list');
  for (const bot of bots) list.append(html('li', '', html('strong', '', 'Bot ' + bot.id), html('span', '', bot.room + (bot.cell ? ' · carrying a cell' : ''))));
  stations.append(html('div', 'ow-details-body', html('p', 'ow-note', 'The Hold has ' + ship.energy + ' energy. The Winch socket is ' + (ship.socket ? 'loaded.' : 'empty.')), list));
  return { stats, stations };
}

function roundReport(report: RoundReport, game: OpeningWatch, seat: number | null, open = false) {
  const details = sectionDetails('Round ' + report.round + ' report', 'ow-report');
  details.open = open;
  const events = html('ul', 'ow-events');
  for (const event of report.events) events.append(html('li', '', event));
  const body = html('div', 'ow-details-body', events);
  for (const ship of game.ships) {
    if (seat !== null && seat !== ship.slot) continue;
    const beats = sectionDetails(ship.name + ' · work beats', 'ow-beats');
    const shifts = report.shifts[ship.slot];
    if (!shifts?.length) beats.append(html('p', 'ow-note', 'The crew stood by through all four beats.'));
    else {
      const list = html('ul', 'ow-shifts');
      for (const shift of shifts) list.append(html('li', '', shift));
      beats.append(list);
    }
    body.append(beats);
  }
  details.append(body);
  return details;
}

function buttonRow(label: string, className = 'ow-button ow-primary') {
  const btn = button(label, className);
  btn.append(icon('forward'));
  return btn;
}

const transferOptions = [[0, '0 · All aboard'], [1, '1 bot working ashore'], [2, '2 bots working ashore']] as const;

function newDraft(game: OpeningWatch, seat: number): Order {
  const here = game.ships[seat].site;
  const crew = game.outpost(here) && game.sites[here].owner === seat ? Math.min(2, game.ashore(here).length) : 0;
  return { round: game.round, dest: here, action: 0, leave: crew, post: crew };
}

function ordersPane(game: OpeningWatch, seat: number, draft: Order, commit: (order: Order) => void) {
  const ship = game.ships[seat];
  const panel = html('section', 'ow-orders');
  const head = html('div', 'ow-order-head', html('h2', '', 'Your orders'),
    html('div', 'ow-your-flag', pennant(seat), html('span', '', ship.name)));
  const { stats, stations } = manifest(game, seat);
  const form = html('form', 'ow-order-form');
  const destination = html('select');
  destination.replaceChildren(...choices(game.courses(seat).map(i => [i, i === ship.site ? 'Hold at ' + siteName(game, i) : siteName(game, i)]), draft.dest));
  const action = html('select');
  const departure = html('select');
  departure.replaceChildren(...choices(transferOptions, draft.leave));
  const arrival = html('select');
  const leaveField = field('ow-leave', 'Bots ashore at departure', departure, game.ashore(ship.site).length +
    ' ashore here now. Set the crew for this round. Any extra shore bots board before sailing.');
  const postField = field('ow-post', 'Bots ashore on arrival', arrival);
  const postHint = html('p', 'ow-hint');
  postHint.id = 'ow-post-hint';
  arrival.setAttribute('aria-describedby', postHint.id);
  postField.append(postHint);
  const transfers = html('fieldset', 'ow-transfer', html('legend', '', icon('bot'), 'Shore crew'), leaveField, postField);
  const description = html('p', 'ow-hint');
  description.id = 'ow-action-help';
  action.setAttribute('aria-describedby', description.id);
  const commitButton = buttonRow('Lock orders');
  commitButton.type = 'submit';
  commitButton.dataset.owBusy = '';
  const locked = html('p', 'ow-lock-count');
  locked.dataset.owLocks = '';
  const destinationField = field('ow-destination', 'Destination', destination);
  const actionField = field('ow-action', 'Ship action', action);
  actionField.append(description);
  form.append(destinationField, actionField, transfers, commitButton, locked);
  panel.append(head, html('p', 'ow-docked', icon('ship'), 'At ' + siteName(game, ship.site)), stats, form);
  const chart = seaChart(game, seat, setDestination);

  function syncAction() {
    description.textContent = draft.action === 1 ? 'Spend one energy at the Winch. The earliest lift claims or defends the flag.'
      : draft.action === 2 ? 'Spend one energy at the Winch. A unique first lift lights the beacon for 5 VP.'
      : 'Follow your course and save your energy.';
  }
  function syncPostHint() {
    if (game.round === 1 && game.sites[draft.dest].kind === 'Station' && game.ashore(draft.dest).length === 2) {
      const staffing = ['both bots board your Hold and the station has no energy crew.', 'one bot stays to produce energy and one boards your Hold.', 'both bots stay ashore to produce energy. Leaving one brings a recruit into your Hold.'];
      postHint.textContent = 'On capture, ' + staffing[draft.post] +
        ' A recruit in the Hold can get a cell to the Winch in time for next round’s Lighthouse hoist.';
    } else {
      postHint.textContent = game.ashore(draft.dest).length + ' ashore at ' + siteName(game, draft.dest) +
        '. If you own it after work, fill these berths from shore or ship. Remaining shore bots board.';
    }
  }
  function syncCourse() {
    destination.value = String(draft.dest);
    action.replaceChildren(...choices(game.actions(draft.dest).map(value => [value, ACTIONS[value]]), draft.action));
    syncAction();
    leaveField.hidden = !game.outpost(ship.site) || game.sites[ship.site].owner !== seat;
    postField.hidden = !game.outpost(draft.dest);
    if (!postField.hidden) syncPostHint();
    transfers.hidden = leaveField.hidden && postField.hidden;
    arrival.replaceChildren(...choices(transferOptions, draft.post));
    chart.select(draft.dest);
  }
  function setDestination(dest: number) {
    if (dest !== draft.dest) {
      draft.dest = dest;
      draft.action = game.actions(dest)[0];
      draft.post = game.outpost(dest) ? Math.min(2, game.ashore(dest).length) : 0;
    }
    syncCourse();
  }
  destination.addEventListener('change', () => setDestination(Number(destination.value)));
  action.addEventListener('change', () => { draft.action = Number(action.value) as Action; syncAction(); });
  departure.addEventListener('change', () => { draft.leave = Number(departure.value); });
  arrival.addEventListener('change', () => { draft.post = Number(arrival.value); syncPostHint(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!commitButton.disabled) commit({ ...draft });
  });
  syncCourse();
  return { panel, chart: chart.box, stations };
}

function objective(game: OpeningWatch) {
  const first = game.round === 1;
  const block = html('section', 'ow-objective', html('h1', '', first ? 'Make port' : 'Light the beacon'),
    html('p', '', first ? 'Secure a yard for titanium or a station for energy. A full round of work earns 2 VP for your first production of each.'
      : 'Hoist at the Lighthouse for 5 VP. The earliest lift wins. A tie leaves the beacon dark.'));
  if (first) block.append(html('p', 'ow-next', html('strong', '', 'Next round'), 'Sail from a station to the Lighthouse for a 5 VP hoist.'));
  return block;
}

function cover() {
  const image = html('img');
  image.src = cutterImage;
  image.width = 1440;
  image.height = 480;
  image.alt = 'An orange-striped cutter flies signal flags over green seas.';
  return html('section', 'ow-cover',
    html('h1', '', 'Opening Watch'),
    html('p', 'ow-cover-spec', '2 rounds', html('span', '', '·'), '3–6 captains'),
    html('div', 'ow-cover-art', image),
    html('p', 'ow-cover-copy', 'Put bots to work ashore, then race your cutter to light the beacon.'));
}

export function mountOpening(root: HTMLElement, controller: OpeningController): () => void {
  const shell = html('div', 'ow-app');
  const back = html('a', 'ow-back', icon('back'), 'Table radio');
  back.href = './';
  const phase = html('span', 'ow-phase');
  const mast = html('header', 'ow-mast', html('div', 'ow-mast-inner', back, html('div', 'ow-mast-end', phase, signalFlags())));
  const main = html('main', 'ow-main');
  main.tabIndex = -1;
  const status = html('p', 'ow-status');
  status.setAttribute('role', 'status');
  const errorBox = html('p', 'ow-error');
  errorBox.setAttribute('role', 'alert');
  const messages = html('div', 'ow-messages', status, errorBox);
  shell.append(mast, main);
  root.classList.add('ow-root');
  root.replaceChildren(shell);

  let active = true;
  let pending = false;
  let operation = 0;
  let localError = '';
  let lastScreen = '';
  let setupMode: 'one' | 'nearby' = 'one';
  let localCount = 3;
  let callSign = '';
  let draft: Order | null = null;
  let draftKey = '';

  function run(task: () => void | Promise<void>, interrupt = false) {
    if (!interrupt && (pending || controller.state.busy)) return;
    const current = ++operation;
    pending = true;
    localError = '';
    syncControls();
    const finish = () => {
      if (operation !== current) return;
      pending = false;
      if (active) update();
    };
    const failed = (err: unknown) => {
      if (operation !== current) return;
      localError = err instanceof Error ? err.message : 'The request could not be completed. Try again.';
      finish();
    };
    try { Promise.resolve(task()).then(finish, failed); }
    catch (err) { failed(err); }
  }

  function requestUpdate() {
    const refresh = button('Request update', 'ow-link-button', () => run(() => controller.requestUpdate()));
    refresh.dataset.owBusy = '';
    refresh.prepend(icon('radio'));
    return refresh;
  }

  function setup() {
    const crew = html('section', 'ow-muster', html('h2', '', 'Gather your crew'));
    const tabs = html('div', 'ow-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'How to play together');
    const one = button('One phone', 'ow-tab');
    one.prepend(icon('people'));
    const nearby = button('Nearby phones', 'ow-tab');
    nearby.prepend(icon('radio'));
    tabs.append(one, nearby);
    const local = html('div', 'ow-setup-panel');
    const count = html('select');
    count.replaceChildren(...choices([2, 3, 4, 5, 6].map(n => [n, n === 2 ? '2 captains · practice' : n + ' captains']), localCount));
    count.addEventListener('change', () => { localCount = Number(count.value); });
    const start = buttonRow('Start pass-and-play');
    start.dataset.owBusy = '';
    start.addEventListener('click', () => run(() => controller.local(localCount)));
    local.append(field('ow-count', 'Number of captains', count, 'Pass this phone. Two captains can practice.'), start);
    const linked = html('div', 'ow-setup-panel');
    const name = html('input');
    name.type = 'text';
    name.name = 'callsign';
    name.setAttribute('autocomplete', 'nickname');
    name.placeholder = 'Your name aboard';
    name.value = callSign;
    name.addEventListener('input', () => { callSign = name.value; });
    const host = button('Host a table', 'ow-button ow-primary', () => run(() => controller.host(callSign.trim())));
    const join = button('Join a table', 'ow-button ow-secondary', () => run(() => controller.join(callSign.trim())));
    host.dataset.owBusy = join.dataset.owBusy = '';
    linked.append(field('ow-callsign', 'Call sign', name, 'Use one phone per captain. Place them together with speakers and microphones on.'), html('div', 'ow-pair', host, join));
    const modes = [['one', one, local], ['nearby', nearby, linked]] as const;
    function switchMode(selected: 'one' | 'nearby') {
      setupMode = selected;
      for (const [mode, tab, panel] of modes) {
        const current = mode === selected;
        tab.setAttribute('aria-selected', String(current));
        tab.tabIndex = current ? 0 : -1;
        panel.hidden = !current;
      }
    }
    for (const [mode, tab, panel] of modes) {
      tab.id = 'ow-tab-' + mode;
      panel.id = 'ow-panel-' + mode;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', () => switchMode(mode));
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' || (event.key !== 'End' && mode === 'nearby') ? 'one' : 'nearby';
        switchMode(next);
        (next === 'one' ? one : nearby).focus();
      });
    }
    switchMode(setupMode);
    crew.append(tabs, local, linked);
    return html('div', 'ow-setup', cover(), crew);
  }

  function lobby() {
    const { kind, seat, players } = controller.state;
    const host = kind === 'host';
    const content = html('section', 'ow-lobby', html('h1', '', 'Roll call'),
      html('p', 'ow-intro', host ? 'Gather the captains around the host phone.' : 'Your host will start the watch once the captains are aboard.'),
      html('div', 'ow-roll', html('h2', '', 'Captains aboard'), html('b', '', players.length + ' / 6')), roster(players, seat));
    if (host) {
      const start = buttonRow('Start watch');
      start.dataset.owStart = '';
      start.addEventListener('click', () => run(() => controller.start()));
      content.append(start, html('p', 'ow-hint', 'Start with 3–6 captains, or practice with 2.'));
    }
    if (kind === 'host' || kind === 'crew') {
      content.append(button('Leave table', 'ow-link-button', () => run(() => controller.restart(), true)));
    }
    return content;
  }

  function handoff(seat: number) {
    const ship = controller.game.ships[seat];
    const ready = buttonRow('Show my orders');
    ready.dataset.owBusy = '';
    ready.addEventListener('click', () => run(() => controller.ready()));
    return html('section', 'ow-handoff', pennant(seat, 'ow-big-flag'), html('h1', '', 'Pass to ' + ship.name),
      html('p', 'ow-intro', 'Hand the phone to this captain before revealing their chart and private orders.'), ready);
  }

  function waiting(seat: number) {
    const game = controller.game;
    const progress = html('p', 'ow-wait-count');
    progress.dataset.owLocks = '';
    const message = html('section', 'ow-wait-copy', pennant(seat, 'ow-big-flag'),
      html('h1', '', 'Orders locked'), html('p', 'ow-intro', 'The fleet sails when every captain has locked their orders.'), progress);
    if (controller.state.kind === 'crew') message.append(requestUpdate());
    return html('div', 'ow-waiting', message, seaChart(game, seat).box, publicLedger(game));
  }

  function playing(seat: number) {
    const game = controller.game;
    const key = game.round + '/' + seat;
    if (!draft || draftKey !== key) {
      draft = newDraft(game, seat);
      draftKey = key;
    }
    const { chart, panel, stations } = ordersPane(game, seat, draft, order => run(() => controller.submit(order)));
    if (controller.state.kind === 'crew') panel.append(requestUpdate());
    const page = html('div', 'ow-play', objective(game));
    if (game.reports.length) page.append(roundReport(game.reports[game.reports.length - 1], game, seat));
    page.append(html('div', 'ow-play-layout', chart, panel),
      html('div', 'ow-records', publicLedger(game), stations));
    return page;
  }

  function finalScore() {
    const game = controller.game;
    const ranking = [...game.ships].sort((a, b) => b.vp - a.vp || a.slot - b.slot);
    const winners = ranking.filter(ship => ship.vp === ranking[0].vp);
    const title = winners.length === 1 ? winners[0].name + ' wins' : 'A shared victory';
    const subtitle = winners.length === 1 ? 'The opening watch finishes with ' + winners[0].vp + ' VP.'
      : winners.map(s => s.name).join(' & ') + ' share the win with ' + winners[0].vp + ' VP.';
    const results = html('ol', 'ow-results-list');
    for (const [i, ship] of ranking.entries()) {
      const position = ranking.findIndex(s => s.vp === ship.vp) + 1;
      results.append(html('li', i === 0 || ship.vp === ranking[0].vp ? 'ow-winner' : '',
        html('span', 'ow-position', String(position)), pennant(ship.slot), html('strong', '', ship.name), html('b', '', ship.vp + ' VP')));
    }
    const replay = buttonRow('Play again');
    replay.dataset.owBusy = '';
    replay.addEventListener('click', () => run(() => controller.restart()));
    const summary = html('section', 'ow-score-sheet', html('h2', '', 'Final score'), results, replay);
    const page = html('div', 'ow-final', html('section', 'ow-finish-head', signalFlags(), html('h1', '', title), html('p', 'ow-intro', subtitle)),
      html('div', 'ow-final-layout', summary, seaChart(game, null).box));
    const reports = html('div', 'ow-records');
    const seat = controller.state.kind === 'local' ? null : controller.state.seat;
    for (const report of [...game.reports].reverse()) reports.append(roundReport(report, game, seat, report === game.reports[game.reports.length - 1]));
    reports.append(publicLedger(game));
    page.append(reports);
    return page;
  }

  function syncControls() {
    const { busy, status: message, players, restored } = controller.state;
    const disabled = pending || busy;
    for (const btn of main.querySelectorAll<HTMLButtonElement>('[data-ow-busy]')) btn.disabled = disabled;
    for (const btn of main.querySelectorAll<HTMLButtonElement>('[data-ow-start]')) btn.disabled = disabled || players.length < 2;
    for (const label of main.querySelectorAll<HTMLElement>('[data-ow-locks]')) {
      const game = controller.game;
      label.textContent = game.orders.filter(Boolean).length + ' of ' + game.ships.length + ' captains locked';
    }
    const signal = [restored ? 'Watch restored.' : '', message].filter(Boolean).join(' ');
    if (status.textContent !== signal) status.textContent = signal;
    if (errorBox.textContent !== localError) errorBox.textContent = localError;
  }

  function update() {
    if (!active) return;
    const state = controller.state;
    const game = controller.game;
    const seat = state.seat;
    const screen = state.kind === 'setup' ? 'setup' : game.done && game.ships.length ? 'final'
      : !game.ships.length || seat === null || !game.ships[seat] ? 'lobby'
      : state.kind === 'local' && state.handoff ? 'handoff' : game.orders[seat] ? 'waiting' : 'playing';
    const key = JSON.stringify([screen, state.kind, seat, game.round, game.reports.length,
      screen === 'lobby' ? state.players.map(p => [p.slot, p.name]) : []]);
    phase.textContent = screen === 'setup' ? '' : screen === 'lobby' ? 'Muster station'
      : screen === 'final' ? 'Watch complete' : 'Round ' + game.round + ' of 2';
    if (key !== lastScreen) {
      const oldScreen = lastScreen;
      lastScreen = key;
      if (screen !== 'playing') { draft = null; draftKey = ''; }
      const content = screen === 'setup' ? setup() : screen === 'lobby' ? lobby() : screen === 'final' ? finalScore()
        : screen === 'handoff' ? handoff(seat!) : screen === 'waiting' ? waiting(seat!) : playing(seat!);
      main.replaceChildren(content);
      const controls = content.querySelector('.ow-muster, .ow-orders, .ow-wait-copy, .ow-score-sheet') ?? content;
      controls.append(messages);
      if (oldScreen && screen !== 'lobby') {
        main.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }
    syncControls();
  }
  const before = controller.onChange;
  const onChange = () => { before?.(); update(); };
  controller.onChange = onChange;
  update();
  return () => {
    active = false;
    if (controller.onChange === onChange) controller.onChange = before;
    root.classList.remove('ow-root');
    shell.remove();
  };
}
