import { CELL, toRadians, units, type RawGood, type StartingMap, type StartingSite } from '../shared';
import {
  box,
  brass,
  deckFont,
  disc,
  frost,
  hue,
  ink,
  lettering,
  line,
  mint,
  poly,
  print,
  stockKinds,
  type Pen,
} from './atlas';
import { colonyMark } from './colony/art/town';
import { depotArt } from './depot';
import { clamp, type Camera, type Point } from './gestures';
import { drawCore, drawDisc, rose } from './quasar';
import { asteroid } from './rocks';
import { stopName } from './station';

export type Filter = 'all' | 'wreck' | RawGood;
export const matches = (s: StartingSite, f: Filter) =>
  f === 'all' || (f === 'wreck' ? s.kind === 'wreck' : !!s.stock[f]);
export const amount = (s: StartingSite, f: Filter) =>
  f === 'all' || f === 'wreck' ? units(s.stock) : (s.stock[f] ?? 0);
const tau = Math.PI * 2;

function circle(c: Pen, p: Point, r: number, stroke: string, fill?: string) {
  if (fill) disc(c, p.x, p.y, r, fill);
  c.strokeStyle = stroke;
  c.lineWidth = 1.3;
  c.beginPath();
  c.arc(p.x, p.y, r, 0, tau);
  c.stroke();
}

/** At belt scale, a mixed deposit has a slice in each of its materials.
 * Up close use the same original grid, pivot and terrain art as during play. */
function deposit(c: Pen, site: StartingSite, p: Point, px: number, f: Filter, selected: boolean) {
  const r = (site.radius * px) / CELL;
  const { x, y } = p;
  if (r >= 12) asteroid(c, { ...site, live: true }, p, site, px, selected);
  else {
    const size = clamp(px * 25, 1.5, clamp(px * 9, 4, 7));
    if (site.kind === 'wreck') {
      box(c, x - size - 1, y - size - 1, size * 2 + 2, size * 2 + 2, ink, 2);
      box(c, x - size, y - size, size * 2, size * 2, brass, 2);
      box(c, x - size / 2, y - size / 2, size, size, ink, 1);
    } else {
      disc(c, x, y, size + 1, ink);
      if (f !== 'all' && f !== 'wreck') disc(c, x, y, size, hue(f));
      else {
        let start = -Math.PI / 2;
        const total = units(site.stock);
        for (const g of stockKinds(site.stock)) {
          const end = start + (tau * site.stock[g]!) / total;
          c.beginPath();
          c.moveTo(x, y);
          c.arc(x, y, size, start, end);
          c.fillStyle = hue(g);
          c.fill();
          start = end;
        }
      }
    }
  }
  if (selected) circle(c, p, Math.max(8, r) + 4, '#fff');
}

type Callout = { at: Point; name: string; player: boolean };
/** On a landscape phone the space beside the belt stays clear. Keep names
 * ordered north to south there, with leaders back to their actual places. */
function callouts(c: Pen, cam: Camera, labels: Callout[], rim: number) {
  const small = cam.width < 495;
  const font = small ? lettering.grid : lettering.label;
  const edge = Math.min(145, Math.max(small ? 72 : 108, cam.width / 2 - rim - 6));
  const gap = small ? 28 : 21;
  const middle = cam.width / 2;
  c.font = deckFont(font, false);
  for (const side of [-1, 1]) {
    const list = labels
      .filter(({ at }) => (at.x < middle ? -1 : 1) === side)
      .sort((a, b) => Number(b.player) - Number(a.player))
      .slice(0, Math.floor(cam.height / gap))
      .sort((a, b) => a.at.y - b.at.y);
    let last = -gap / 2;
    list.forEach(({ at, name, player }, i) => {
      const color = player ? frost : '#dfd8f6';
      const y = clamp(at.y, last + gap, cam.height - (list.length - i - 0.5) * gap);
      last = y;
      const x = side < 0 ? edge : cam.width - edge;
      const lines =
        small && name.includes(' ')
          ? [name.slice(0, name.indexOf(' ')), name.slice(name.indexOf(' ') + 1)]
          : [name];
      if (!player) c.setLineDash([3, 3]);
      line(c, player ? '#7edfffba' : '#c7bce09c', 1, at.x, at.y, x - side * 6, y, x, y);
      c.setLineDash([]);
      if (!player) circle(c, at, 2.4, '#ece7ff', ink);
      c.textAlign = side < 0 ? 'right' : 'left';
      c.textBaseline = 'middle';
      c.fillStyle = color;
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.lineJoin = 'round';
      for (const [i, word] of lines.entries()) {
        const v = y + (i - (lines.length - 1) / 2) * font;
        c.strokeText(word, x + side * 5, v, edge - 7);
        c.fillText(word, x + side * 5, v, edge - 7);
      }
    });
  }
}

export function survey(c: Pen, cam: Camera, map: StartingMap, filter: Filter, selected?: StartingSite) {
  const origin = cam.project({ x: 0, y: 0 });
  const rim = map.radius * cam.scale,
    px = CELL * cam.scale;
  const visible = ({ x, y }: Point, r = 0) => x >= -r && y >= -r && x <= cam.width + r && y <= cam.height + r;
  const overview = rim <= cam.height * 0.57 && rim >= cam.height * 0.28;
  const distant = rim < cam.height * 0.28;
  const labels: Callout[] = [];
  circle(c, origin, rim, '#829fbcad', '#091d3899');
  c.setLineDash([5, 4]);
  if (map.reach) circle(c, origin, map.reach * cam.scale, '#829fbc88');
  const protect = (at: Point, r: number) =>
    circle(c, cam.project(at), r * cam.scale, mint + 'c4', mint + '16');
  for (const zone of map.zones) protect(zone, zone.radius);
  for (const station of map.stations) protect(station, station.safe);
  const q = map.quasar;
  if (q) {
    const p = cam.project(q);
    circle(c, p, q.reach * cam.scale, rose + '9f', rose + '0e');
    if (distant) disc(c, p.x, p.y, 3, rose);
    else {
      drawDisc(c, p, q.radius * cam.scale, 0);
      drawCore(c, p, q.radius * cam.scale, 0);
    }
  }
  c.setLineDash([]);
  if (distant) print(c, origin.x, origin.y - rim - 11, 'Belt', frost, lettering.label);
  if (overview) {
    for (const place of [...map.players, ...map.regions]) {
      const at = cam.project(place);
      if (visible(at)) labels.push({ at, name: place.name, player: 'seat' in place });
    }
    callouts(c, cam, labels, rim);
  }
  const taken: (Point & { w: number; h: number })[] = [];
  for (const site of map.sites) {
    if (!matches(site, filter)) continue;
    const p = cam.project(site),
      r = Math.max(5, site.radius * cam.scale);
    if (visible(p, r)) taken.push({ ...p, w: r, h: r });
  }
  for (const mark of [...map.stations, ...map.players]) taken.push({ ...cam.project(mark), w: 8, h: 8 });
  const label = (at: Point, r: number, text: string, color: string, essential = false) => {
    c.font = deckFont(lettering.grid, false);
    const w = c.measureText(text).width / 2 + 2;
    const places = [
      [0, r + 11],
      [0, -r - 11],
      [w + r + 3, 0],
      [-w - r - 3, 0],
    ];
    const options = places
      .map(([x, y]) => ({ x: x + at.x, y: y + at.y }))
      .filter((p) => p.y >= 9 && p.y <= cam.height - 9 && p.x >= w && p.x <= cam.width - w);
    const place =
      options.find(
        (p) => !taken.some((t) => Math.abs(t.x - p.x) < t.w + w && Math.abs(t.y - p.y) < t.h + 8),
      ) ?? (essential ? options[0] : undefined);
    if (!place) return;
    print(c, place.x, place.y, text, color, lettering.grid);
    taken.push({ ...place, w, h: 9 });
  };
  for (const s of map.sites) {
    const p = cam.project(s);
    if (!visible(p, Math.max(s.radius * cam.scale, 10))) continue;
    if (!matches(s, filter)) disc(c, p.x, p.y, 2, '#96a6bb66');
    else deposit(c, s, p, px, filter, s === selected);
  }
  const markets = map.stations.filter((s) => !s.colony).length;
  map.stations.forEach((s, i) => {
    const p = cam.project(s),
      r = Math.max(distant && !s.colony ? 4 : 8, s.radius * cam.scale);
    if (!visible(p, r)) return;
    if (s.colony) colonyMark(c, p.x, p.y, r);
    else depotArt(c, p.x, p.y, r);
    if (!distant || s.colony) label(p, r, stopName(s, i, markets), brass, true);
  });
  for (const player of map.players) {
    const at = cam.project(player);
    if (!visible(at)) continue;
    c.save();
    c.translate(at.x, at.y);
    c.rotate(toRadians(player.heading));
    if (distant) c.scale(0.5, 0.5);
    disc(c, 0, 0, 7, ink);
    poly(c, frost, 8, 0, -6, -6, -4, 0, -6, 6);
    c.restore();
    if (!overview && px > 0.25) label(at, 9, player.name, frost, true);
  }
  for (const region of map.regions) {
    const at = cam.project(region);
    if (!visible(at)) continue;
    if (!overview && px > 0.25 && px < 1.6) label(at, 22, region.name, '#dfd8f6');
  }
  if (!distant && (filter !== 'all' || px > 0.75)) {
    const sites = map.sites
      .filter((s) => matches(s, filter))
      .sort((a, b) => amount(b, filter) - amount(a, filter));
    for (const s of sites) {
      const p = cam.project(s);
      if (visible(p)) label(p, Math.max(6, s.radius * cam.scale), String(amount(s, filter)), '#fff');
    }
  }
}
