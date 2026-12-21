import seaArt from '../src/games/naval/art/sea.webp';
import siteArt from '../src/games/naval/art/sites.webp';
import { makeChart } from '../src/games/naval/chart';
import { CAPTAINS } from '../src/games/naval/model';
import { chartPosition } from '../src/games/naval/ui/chart';
import { flagColors as colors } from '../src/games/naval/ui/kit';
const flagNames = CAPTAINS;
function node(x, y, name, kind, flag = null, short = name) {
  return { x, y, name, kind, flag, short };
}

const coast = [
  node(12, 75, 'Lantern Bay', 'home', 0),
  node(11, 58, 'Timber Yard', 'yard', 0, 'Timber'),
  node(27, 83, 'Eelgrass Station', 'station', null, 'Eelgrass'),
  node(12, 21, 'Quarry Haven', 'home', 1),
  node(26, 13, 'Slate Yard', 'yard', 1, 'Slate'),
  node(19, 38, 'Salt Station', 'station', null, 'Salt'),
  node(79, 12, 'Plover Cove', 'home', 2),
  node(61, 14, 'Dune Yard', 'yard', 2, 'Dune'),
  node(85, 29, 'Windward Station', 'station', null, 'Windward'),
  node(89, 82, 'South Hook', 'home', 3),
  node(91, 63, 'Keel Yard', 'yard', 3, 'Keel'),
  node(75, 87, 'Cattail Station', 'station', null, 'Cattail'),
  node(27, 49, 'Cutwater Yard', 'frontier-yard', null, 'Cutwater'),
  node(43, 18, 'Kelp Station', 'frontier-station', null, 'Kelp'),
  node(79, 48, 'Cinder Yard', 'frontier-yard', null, 'Cinder'),
  node(53, 82, 'Tern Station', 'frontier-station', null, 'Tern'),
  node(32, 67, 'Bay Mouth', 'water'),
  node(34, 34, 'North Sound', 'water'),
  node(61, 31, 'East Narrows', 'water'),
  node(69, 70, 'Silt Channel', 'water'),
  node(43, 53, 'Needle Pass', 'water'),
  node(62, 55, 'Lee Passage', 'water'),
  node(49, 40, 'Lighthouse', 'light'),
];
const homeRoutes = [0, 3, 6, 9].flatMap((home) => [
  [home, home + 1],
  [home, home + 2],
  [home + 1, home + 2],
]);
const coastRoutes = [
  ...homeRoutes,
  [1, 12],
  [5, 12],
  [4, 13],
  [7, 13],
  [8, 14],
  [10, 14],
  [2, 15],
  [11, 15],
  [1, 16],
  [2, 16],
  [12, 16],
  [5, 17],
  [12, 17],
  [13, 17],
  [7, 18],
  [8, 18],
  [13, 18],
  [10, 19],
  [11, 19],
  [15, 19],
  [16, 20],
  [17, 20],
  [14, 21],
  [18, 21],
  [19, 21],
  [20, 22],
  [21, 22],
];
const open = makeChart(
  CAPTAINS.map((name, slot) => ({ name, slot })),
  1,
  {},
  'open',
);
const maps = [
  {
    name: 'Tern Sound',
    nodes: coast,
    edges: coastRoutes,
    description:
      'Four regional economies share four frontier outposts and six sea passages. Two channels lead to the Lighthouse, four routes from any Home. Frontier berths start empty.',
  },
  {
    name: 'Open Sea',
    nodes: open.sites.map((site) => {
      const p = chartPosition(site, CAPTAINS.length, 0, true);
      return node(p.x, p.y, site.name, site.kind === 'lighthouse' ? 'light' : site.kind, site.owner);
    }),
    edges: open.edges,
    description:
      'The playable chart. The Lighthouse is two routes from every Home, and each sector has one Yard and one Station.',
  },
];
const art = new Image(),
  sea = new Image(),
  cv = document.getElementById('chart'),
  ctx = cv.getContext('2d'),
  $ = (id) => document.getElementById(id);
let chart = 0,
  origin = 0,
  flag = 0,
  steps = 1,
  points = [];
function neighbors(id) {
  return maps[chart].edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
}
function paths() {
  const m = maps[chart],
    distance = new Map([[origin, 0]]),
    queue = [origin];
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i];
    for (const b of neighbors(a)) {
      if (distance.has(b) || (m.nodes[b].kind === 'home' && m.nodes[b].flag !== flag)) continue;
      distance.set(b, distance.get(a) + 1);
      queue.push(b);
    }
  }
  return distance;
}
function labels(n) {
  if (n.kind === 'home') return flagNames[n.flag] + ' Home';
  if (n.kind === 'light') return 'Shared Lighthouse';
  if (n.kind === 'water') return 'Open water · no production';
  return (
    (n.kind.startsWith('frontier')
      ? 'Frontier · empty berths'
      : n.flag === null
        ? 'Neutral outpost'
        : flagNames[n.flag] + ' outpost') +
    ' · ' +
    (n.kind.endsWith('yard') ? 'titanium' : 'energy')
  );
}
function refresh() {
  const m = maps[chart],
    n = m.nodes[origin],
    dist = paths();
  $('title').textContent = m.name;
  $('desc').textContent = m.description;
  $('counts').textContent = m.nodes.length + ' locations · ' + m.edges.length + ' routes';
  $('loc').textContent = n.name;
  $('kind').textContent = labels(n) + ' · ' + flagNames[flag] + ' sailing range';
  const names = [...dist].filter(([i, d]) => d > 0 && d <= steps).map(([i]) => m.nodes[i].name);
  $('reach').textContent =
    (steps === 1 ? 'One sail' : 'A Boost of up to two routes') +
    ' reaches ' +
    names.length +
    ' sites from here. ' +
    names.join(', ') +
    '.';
  for (const [id, val] of [
    ['wide', chart === 0],
    ['open', chart === 1],
    ['one', steps === 1],
    ['two', steps === 2],
  ])
    $(id).setAttribute('aria-pressed', String(val));
  const list = $('list');
  list.replaceChildren();
  m.nodes.forEach((n, i) => {
    const b = document.createElement('button');
    b.textContent = n.name;
    b.setAttribute('aria-pressed', String(i === origin));
    b.onclick = () => select(i);
    list.append(b);
  });
  draw();
}
function select(i) {
  origin = i;
  const n = maps[chart].nodes[i];
  if (n.kind === 'home') flag = n.flag;
  refresh();
}
function draw() {
  const width = Math.max(250, cv.parentElement.clientWidth),
    height = Math.round(Math.min(650, width < 560 ? width * 1.15 : width * 0.9)),
    dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(width * dpr);
  cv.height = Math.round(height * dpr);
  cv.style.height = height + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#185b54';
  ctx.fillRect(0, 0, width, height);
  if (sea.complete && sea.naturalWidth) ctx.drawImage(sea, 0, 0, width, height);
  ctx.fillStyle = 'rgba(3,46,49,.23)';
  ctx.fillRect(0, 0, width, height);
  const m = maps[chart],
    distance = paths(),
    pad = width < 560 ? 14 : 22,
    small = width < 560;
  points = m.nodes.map((n) => ({
    x: pad + ((width - 2 * pad) * n.x) / 100,
    y: pad + ((height - 2 * pad) * n.y) / 100,
  }));
  for (const [a, b] of m.edges) {
    const u = points[a],
      v = points[b],
      d = distance.get(a),
      e = distance.get(b),
      active = d !== undefined && e !== undefined && Math.max(d, e) <= steps && Math.abs(d - e) === 1;
    ctx.strokeStyle = active ? '#ffe09a' : 'rgba(186,223,200,.70)';
    ctx.lineWidth = active ? 3 : 1.3;
    ctx.setLineDash(active ? [] : [2, 4]);
    ctx.beginPath();
    ctx.moveTo(u.x, u.y);
    ctx.lineTo(v.x, v.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  function ellipse(p, rx, ry, c, l) {
    ctx.strokeStyle = c;
    ctx.lineWidth = l;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  m.nodes.forEach((n, i) => {
    const p = points[i],
      chosen = i === origin,
      inRange = distance.has(i) && distance.get(i) <= steps,
      water = n.kind === 'water',
      r = small ? 11 : 17;
    if (n.kind.startsWith('frontier')) ellipse(p, r + 2, r * 0.65, '#d8a755', 2);
    if (inRange) ellipse(p, r + (chosen ? 6 : 4), r + 2, chosen ? '#fff5c7' : '#f0b95f', chosen ? 3 : 1.8);
    if (water) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, chosen ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = chosen ? '#ffe69b' : '#b9eadc';
      ctx.fill();
    } else {
      const kind = n.kind.endsWith('yard') ? 1 : n.kind.endsWith('station') ? 2 : n.kind === 'light' ? 3 : 0;
      if (art.complete && art.naturalWidth) {
        const sw = art.naturalWidth / 2,
          sh = art.naturalHeight / 2;
        ctx.drawImage(
          art,
          (kind % 2) * sw,
          Math.floor(kind / 2) * sh,
          sw,
          sh,
          p.x - r,
          p.y - r,
          r * 2,
          r * 2,
        );
      }
      if (n.flag !== null) {
        ctx.fillStyle = colors[n.flag];
        ctx.fillRect(p.x + r * 0.5, p.y - r, small ? 9 : 13, small ? 11 : 14);
        ctx.font = 'bold ' + (small ? 9 : 12) + 'px Condensed, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#143532';
        ctx.fillText(n.flag + 1, p.x + r * 0.5 + (small ? 4.5 : 6.5), p.y - r + (small ? 9 : 11));
      }
    }
    if (water && !chosen && small) return;
    const label = water ? n.name : n.short;
    ctx.font = 'bold ' + (small ? 11 : 15) + 'px Condensed, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#103c3b';
    const y = p.y + (water ? 14 : r + (small ? 9 : 12)),
      x = Math.max(
        3 + ctx.measureText(label).width / 2,
        Math.min(width - 3 - ctx.measureText(label).width / 2, p.x),
      );
    ctx.strokeText(label, x, y);
    ctx.fillStyle = chosen ? '#fff2ae' : water ? '#c1d9cc' : '#fff0c5';
    ctx.fillText(label, x, y);
  });
}
cv.onclick = (e) => {
  const r = cv.getBoundingClientRect(),
    x = e.clientX - r.left,
    y = e.clientY - r.top;
  let best = -1,
    d = 26;
  points.forEach((p, i) => {
    const dist = Math.hypot(p.x - x, p.y - y);
    if (dist < d) {
      best = i;
      d = dist;
    }
  });
  if (best >= 0) select(best);
};
$('wide').onclick = () => {
  chart = 0;
  origin = 0;
  flag = 0;
  refresh();
};
$('open').onclick = () => {
  chart = 1;
  origin = 0;
  flag = 0;
  refresh();
};
$('one').onclick = () => {
  steps = 1;
  refresh();
};
$('two').onclick = () => {
  steps = 2;
  refresh();
};
sea.onload = art.onload = draw;
sea.src = seaArt;
art.src = siteArt;
new ResizeObserver(draw).observe(cv.parentElement);
document.fonts.ready.then(draw);
refresh();
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('../sw.js').catch(error => console.warn('Offline installation unavailable',error));
}
