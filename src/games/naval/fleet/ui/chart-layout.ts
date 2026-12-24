import { isOutpost, ownVessels, type Place } from '../model';
import type { ChartPiece } from './chart-symbols';
import { canCapture, destination, sailingOptions, siteOutput, type Play } from './view';

export type Point = { x: number; y: number };
type Box = Point & { w: number; h: number };
export const position = (p: Place): Point => ({ x: 20 + p.x * 3.6, y: 20 + p.y * 3.6 });
export const cameraBox = (camera: Play['ui']['camera']) => {
  const size = 400 / camera.zoom;
  return { x: camera.x * 4 - size / 2, y: camera.y * 4 - size / 2, size };
};
export function containCamera(camera: Play['ui']['camera']) {
  const min = 50 / camera.zoom;
  camera.x = Math.min(100 - min, Math.max(min, camera.x));
  camera.y = Math.min(100 - min, Math.max(min, camera.y));
}

export interface ChartUnit {
  slot: number;
  vessel: number | null;
  kind: ChartPiece;
  site: number;
  prior?: number;
  damage: boolean;
  sinking: boolean;
  rubies: number;
  route?: number[];
}
export function visibleFleets(v: Play) {
  const { state, slot, frame, previous } = v,
    mask = v.shared ? (1 << state.ships.length) - 1 : 1 << slot;
  const units: ChartUnit[] = (frame?.ships ?? state.ships).map((sh) => ({
    slot: sh.slot,
    vessel: null,
    kind: state.ships[sh.slot].hull,
    site: sh.site,
    prior: previous?.ships[sh.slot]?.site,
    damage: false,
    sinking: false,
    rubies: sh.rubies,
  }));
  const vessels = frame
    ? frame.vessels.filter((b) => (b.viewers & mask) === mask)
    : state.vessels.filter((b) => v.game.visible(slot, b));
  for (const b of vessels) {
    const sinking = !!v.events?.some((e) => e.kind === 'sink' && e.targetVessel === b.id);
    if (v.replay && b.damage && !sinking && b.site !== state.ships[b.slot].home) continue;
    // A new sonar contact has no public track leading back to its previous position.
    const prior = previous?.vessels.find((p) => p.id === b.id && (p.viewers & mask) === mask);
    units.push({
      slot: b.slot,
      vessel: b.id,
      kind: b.kind,
      site: b.site,
      prior: prior?.site,
      damage: !!b.damage,
      sinking,
      rubies: b.rubies,
    });
  }
  return units;
}
export function plannedArrivals(v: Play, units: ChartUnit[]) {
  if (v.replay) return [];
  const boats = ownVessels(v.state, v.slot);
  const routes = new Map(boats.map((b, i) => [b.id, v.draft.vessels[i]?.path]));
  return units.flatMap((u) => {
    if (u.slot !== v.slot) return [];
    const route = u.vessel === null ? v.draft.path : routes.get(u.vessel);
    return route?.length ? [{ ...u, site: route.at(-1)!, prior: u.site, route }] : [];
  });
}
export function bySite(units: ChartUnit[]) {
  const groups = new Map<number, ChartUnit[]>();
  for (const u of units) {
    const group = groups.get(u.site);
    if (group) group.push(u);
    else groups.set(u.site, [u]);
  }
  return groups;
}
export const leadUnit = (v: Play, units: ChartUnit[]) =>
  (!v.replay && units.find((u) => u.slot === v.slot && u.vessel === v.ui.unit)) || units[0];

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const around = (p: Point, w: number, h: number): Box => ({ x: p.x - w / 2, y: p.y - h / 2, w, h });
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const locations = [
  [0, -1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [1, 1],
  [-1, 1],
];

export function chartLayout(
  v: Play,
  width: number,
  height: number,
  units: ChartUnit[],
  measure = (s: string) => s.length * 5.4,
) {
  const b = cameraBox(v.ui.camera),
    scale = Math.min(width, height) / b.size,
    span = 400 * scale;
  const screen: Box = {
    x: b.x * scale - (width - Math.min(width, height)) / 2,
    y: b.y * scale - (height - Math.min(width, height)) / 2,
    w: width,
    h: height,
  };
  const illustrated = span >= 505,
    close = span >= 735,
    siteSize = illustrated ? clamp(span * 0.052, 29, 43) : clamp(span * 0.052, 14, 23),
    shipSize = illustrated ? clamp(span * 0.068, 39, 53) : clamp(span * 0.09, 24, 35);
  const centers = v.state.places.map((p) => {
    const at = position(p);
    return { x: at.x * scale, y: at.y * scale };
  });
  const sizes = v.state.places.map(
    (p) => siteSize * (p.kind === 'lighthouse' ? 1.25 : p.kind === 'home' ? 1.12 : 1),
  );
  const fleet = bySite(units),
    arrivals = bySite(plannedArrivals(v, units));
  const anchored = new Map<number, number>();
  const footprints = centers.map((at, i) => {
    if (!fleet.has(i)) return sizes[i];
    const clearance = Math.min(
      ...centers.map((p, j) => (j === i ? Infinity : Math.max(Math.abs(at.x - p.x), Math.abs(at.y - p.y)))),
    );
    return Math.max(sizes[i], Math.min(30, clearance - 4));
  });
  const used = centers.map((p, i) => around(p, footprints[i] + 3, footprints[i] + 3));
  const isOnscreen = (p: Point) =>
    p.x >= screen.x && p.x <= screen.x + width && p.y >= screen.y && p.y <= screen.y + height;
  // Reserve the visible tool strip before mooring boats or writing names in its water.
  used.push(
    { x: screen.x, y: screen.y, w: 81, h: 41 },
    { x: screen.x + width - 78, y: screen.y, w: 78, h: 41 },
  );

  if (v.ui.aim && !v.replay) used.push({ x: screen.x + width / 2 - 62, y: screen.y, w: 124, h: 40 });

  function moor(site: number, w: number, h: number, allowAnchor = false) {
    const at = centers[site],
      r = footprints[site] / 2;
    let best = at,
      bestScore = Infinity,
      free = false;
    for (const extra of [0, 10, 22, 36]) {
      for (const [dx, dy] of locations) {
        const p = {
          x: at.x + dx * (w / 2 + r + 2 + extra) * (dy && dx ? 0.77 : 1),
          y: at.y + dy * (h / 2 + r + 2 + extra) * (dy && dx ? 0.86 : 1),
        };
        const rect = around(p, w + 3, h + 3),
          covered = used.reduce((total, other) => total + overlap(rect, other), 0),
          outside = isOnscreen(at) ? rect.w * rect.h - overlap(screen, rect) : 0;
        const score = (covered + Math.max(0, outside)) * 300 + Math.hypot(p.x - at.x, p.y - at.y);
        if (score < bestScore) {
          best = p;
          bestScore = score;
          free = covered < 0.01 && outside < 0.01;
        }
      }
    }
    if (allowAnchor && !free) {
      // A full fleet on a short phone can exhaust the nearby water. One contact
      // on the place then opens both the fleet and the landmark in the picker.
      anchored.set(site, footprints[site]);
      return at;
    }
    used.push(around(best, w + 3, h + 3));
    return best;
  }
  const tokenHeight = illustrated ? shipSize + 6 : 32;
  const berths = new Map<number, Point & { w: number; h: number }>(),
    ghosts = new Map<number, Point>();
  const activeSite = destination(v);
  const sortSites = (a: number, b: number) =>
    Number(isOnscreen(centers[b])) - Number(isOnscreen(centers[a])) ||
    Number(b === activeSite) - Number(a === activeSite) ||
    a - b;
  let capture: Point | null = null;
  if (!v.replay && canCapture(v))
    capture = moor(activeSite, v.state.places[activeSite].kind === 'home' ? 100 : v.state.places[activeSite].kind === 'lighthouse' ? 93 : 67, 34);
  for (const site of [...arrivals.keys()].sort(sortSites)) {
    const active = arrivals.get(site)!.some((u) => u.vessel === v.ui.unit);
    ghosts.set(site, moor(site, active ? shipSize + 8 : 28, active ? shipSize * 0.75 + 12 : 23));
  }
  for (const site of [...fleet.keys()].sort(sortSites)) {
    const width = shipSize + (fleet.get(site)!.length > 1 ? 15 : 0) + 5;
    const center = moor(site, width, tokenHeight, true),
      side = anchored.get(site);
    berths.set(site, { ...center, w: side ?? width, h: side ?? tokenHeight });
  }

  const moves = sailingOptions(v);
  const nearby = new Set([...moves.keys()].filter(id => moves.get(id)!.length));
  for (const id of nearby) {
    const at = centers[id], r = sizes[id] * .4;
    used.push(around({x: at.x - r, y: at.y - r}, 18, 18));
  }
  const labels = new Map<number, Point>();
  const yields = new Map<number, Point & { width: number, output: ReturnType<typeof siteOutput> }>();
  const priority = (p: Place) => {
    if (p.id === v.ui.place || (!v.replay && p.id === activeSite)) return 0;
    if (p.kind === 'lighthouse') return 1;
    if (p.kind === 'home') return 2;
    if (nearby.has(p.id)) return 3;
    return 4;
  };
  const ordered = [...v.state.places].sort((a, b) => priority(a) - priority(b) || a.id - b.id);
  if (!v.replay) for (const p of ordered) {
    const at = centers[p.id];
    if (!isOnscreen(at) || (!isOutpost(p) && p.kind !== 'home' && p.kind !== 'lighthouse')) continue;
    const own = p.owner === v.slot || (p.kind === 'lighthouse' && v.state.keeper === v.slot);
    if (!own && p.id !== activeSite && !nearby.has(p.id) && !close) continue;
    const output = siteOutput(v, p);
    if (!own && !output.count && p.id !== activeSite) continue;
    const w = 25 + (isOutpost(p) ? 34 : 0) + (output.ruby ? 27 : 0);
    const r = Math.max(footprints[p.id], sizes[p.id]) / 2 + 12;
    const offsets = [[0, r], [0, -r], [-w*.32, r], [w*.32, r], [-w*.32,-r], [w*.32,-r],
      [r+w/2-8,0], [-r-w/2+8,0], [0,r+17], [0,-r-17]];
    for (const [x,y] of offsets) {
      const point = {x: at.x+x, y:at.y+y};
      const box = around(point, w+2, 17);
      if (overlap(screen,box) < box.w*box.h-.1 || used.some(u=>overlap(box,u)>.1)) continue;
      yields.set(p.id, {...point, width:w, output});
      used.push(box);
      break;
    }
  }
  for (const p of ordered) {
    const at = centers[p.id],
      r = (anchored.get(p.id) ?? sizes[p.id]) / 2;
    if (!isOnscreen(at) || (!illustrated && priority(p) > (v.ui.camera.zoom > 1.25 ? 3 : 2))) continue;
    // Condensed chart lettering is kept at a physical reading size. If it cannot
    // fit beside its landmark, that name stays available by tapping the place.
    const w = measure(p.name) + 4,
      h = 13;
    const candidates = [
      { x: at.x, y: at.y + r + 9 },
      { x: at.x, y: at.y - r - 9 },
      { x: at.x + w * 0.24, y: at.y + r + 9 },
      { x: at.x - w * 0.24, y: at.y + r + 9 },
      { x: at.x + w * 0.24, y: at.y - r - 9 },
      { x: at.x - w * 0.24, y: at.y - r - 9 },
      { x: at.x + r + w / 2 + 4, y: at.y },
      { x: at.x - r - w / 2 - 4, y: at.y },
    ];
    for (const point of candidates) {
      const rect = around(point, w, h);
      if (overlap(screen, rect) < w * h - 0.1 || used.some((u) => overlap(rect, u) > 0.2)) continue;
      labels.set(p.id, point);
      used.push(rect);
      break;
    }
  }
  return {
    scale,
    illustrated,
    close,
    centers,
    sizes,
    shipSize,
    fleet,
    arrivals,
    berths,
    anchored,
    ghosts,
    capture,
    nearby,
    moves,
    yields,
    labels,
  };
}
export type ChartLayout = ReturnType<typeof chartLayout>;
