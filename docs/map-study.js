import seaArt from '../src/games/naval/art/sea.webp';
import siteArt from '../src/games/naval/art/sites.webp';
import { CAPTAINS as flagNames } from '../src/games/naval/fleet/model';
import { colors } from '../src/games/naval/fleet/ui/visuals';
import { makeMap, isStrait, regionName } from '../src/games/naval/fleet/map';
function fleetStudy(count) {
  const {places,edges} = makeMap(count);
  return {
    name:'The Reaches', rounds:'10, 14 or 18',
    description:'Every home port is four legs from the lighthouse. Landing craft capture outposts. ROVs mine the reefs on the inner ring.',
    nodes:places.map(p=>({
      ...p,flag:p.owner,region:p.double?'frontier':p.region?'sheltered':'',
      regionName:p.region?regionName(p.region):'',rate:(p.kind==='scrapyard'?10:5)*(p.double?2:1),
      bots:p.id%10===1||p.id%10===2?2:p.id%10===3?1:0,
      kind:p.kind==='lighthouse'?'light':p.kind==='scrapyard'?(p.double?'frontier-yard':'yard'):p.kind==='power'?(p.double?'frontier-station':'station'):p.kind
    })),
    routes:edges.map(([a,b])=>({a,b,strait:isStrait(a,b)}))
  };
}
const art = new Image(),
  sea = new Image(),
  cv = document.getElementById('chart'),
  ctx = cv.getContext('2d'),
  $ = (id) => document.getElementById(id);
let count = 4, map = fleetStudy(count),
  origin = 0,
  flag = 0,
  steps = 1,
  points = [];
function neighbors(id) {
  return map.routes.flatMap(({a, b}) => (a === id ? [b] : b === id ? [a] : []));
}
function paths() {
  const m = map,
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
  if (n.kind === 'home') return flagNames[n.flag] + ' home port';
  if (n.kind === 'reef') return 'Reef · each ROV here mines 1 ruby per round';
  if (n.kind === 'light') return 'Shared Lighthouse';
  const area = n.regionName || (n.region === 'frontier' ? 'Frontier' : n.region === 'sheltered' ? 'Sheltered bay' : 'Outpost');
  return area + ' · ' + (n.flag === null ? 'neutral' : flagNames[n.flag]) + ' · ' + n.bots + ' bots ashore · '
    + n.rate + (n.kind.endsWith('yard') ? ' titanium' : ' energy') + ' per bot each round';
}
function refresh() {
  const m = map,
    n = m.nodes[origin],
    dist = paths();
  $('title').textContent = m.name;
  $('desc').textContent = m.description;
  $('counts').textContent = m.nodes.length + ' places · ' + m.routes.length + ' routes · ' + m.rounds + ' rounds';
  $('loc').textContent = n.name;
  $('kind').textContent = labels(n) + ' · ' + flagNames[flag] + ' sailing range';
  const names = [...dist].filter(([i, d]) => d > 0 && d <= steps).map(([i]) => m.nodes[i].name);
  $('reach').textContent =
    (steps === 1 ? 'One leg' : 'Full speed along two legs') +
    ' reaches ' +
    names.length +
    ' places from here. ' +
    names.join(', ') +
    '.';
  for (const [id, val] of [
    ...[2,3,4].map(n => ['count' + n, count === n]),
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
  const n = map.nodes[i];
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
  const m = map,
    distance = paths(),
    pad = width < 560 ? 14 : 22,
    small = width < 560;
  const pixel = n => ({
    x: pad + ((width - 2 * pad) * n.x) / 100,
    y: pad + ((height - 2 * pad) * n.y) / 100,
  });
  points = m.nodes.map(pixel);
  for (const {a, b, strait} of m.routes) {
    const u = points[a],
      v = points[b],
      d = distance.get(a),
      e = distance.get(b),
      active = d !== undefined && e !== undefined && Math.max(d, e) <= steps && Math.abs(d - e) === 1;
    ctx.beginPath();
    ctx.moveTo(u.x, u.y);
    ctx.lineTo(v.x, v.y);
    ctx.setLineDash([]);
    if (strait) {
      ctx.strokeStyle = '#f5bf69';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.strokeStyle = active ? '#c2fff0' : strait ? '#2b5c54' : 'rgba(186,223,200,.70)';
    ctx.lineWidth = active || strait ? 2.5 : 1.3;
    if (!active && !strait) ctx.setLineDash([2,4]);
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
      r = small ? 11 : 17;
    if (n.kind.startsWith('frontier')) ellipse(p, r + 2, r * 0.65, '#d8a755', 2);
    if (inRange) ellipse(p, r + (chosen ? 6 : 4), r + 2, chosen ? '#fff5c7' : '#f0b95f', chosen ? 3 : 1.8);
    if(n.kind==='reef') {
      ellipse(p, r, r*.6,'#e79b87',3);
      ctx.fillStyle='#ee6c83';ctx.beginPath();ctx.moveTo(p.x,p.y-7);ctx.lineTo(p.x+5,p.y-2);ctx.lineTo(p.x,p.y+4);ctx.lineTo(p.x-5,p.y-2);ctx.closePath();ctx.fill();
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
    if (small && !chosen && m.nodes.length > 28 && !inRange && n.kind !== 'home' && n.kind !== 'light') return;
    const label = n.name;
    ctx.font = 'bold ' + (small ? 11 : 15) + 'px Condensed, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#103c3b';
    const y = p.y + r + (small ? 9 : 12),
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
function setCaptains(seats) {
  count = seats;
  map = fleetStudy(count);
  origin = 0;
  flag = 0;
  refresh();
}
for (const n of [2,3,4]) $('count' + n).onclick = () => setCaptains(n);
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
