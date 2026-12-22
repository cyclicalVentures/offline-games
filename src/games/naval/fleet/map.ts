import { isOutpost, type Place, type State, type Vessel } from './model';
const coordinates = [
  [15, 85],
  [3, 80],
  [20, 97],
  [27, 88],
  [31, 71],
  [9, 60],
  [9, 40],
  [3, 50],
  [30, 50],
  [40, 40],
];
const names = [
  [
    'Lantern Bay',
    'Saltworks',
    'Eelgrass Point',
    'Shell Bank',
    'Tidepool Cove',
    'Cutwater Dock',
    'Gull Rock',
    'Pelican Key',
    'Bell Island',
    'Coral Crown',
  ],
  [
    'Quarry Bay',
    'Iron Wharf',
    'Mill Point',
    'Scrapper’s Rest',
    'Needle Cove',
    'Copper Dock',
    'Kelp Head',
    'Puffin Key',
    'Compass Island',
    'Rose Reef',
  ],
  [
    'Plover Bay',
    'Rivet Wharf',
    'Spark Point',
    'Anchor Bank',
    'Pearl Cove',
    'Cinder Dock',
    'Storm Rock',
    'Gannet Key',
    'Drum Island',
    'Crescent Reef',
  ],
  [
    'South Hook',
    'Chain Wharf',
    'Steam Point',
    'Keel Bank',
    'Seaglass Cove',
    'Tern Dock',
    'Beacon Rock',
    'Otter Key',
    'Whistle Island',
    'Ribbon Reef',
  ],
];
const bays = ['Lantern Bay', 'Quarry Bay', 'Plover Bay', 'South Hook Bay'],
  frontiers = ['Cutwater', 'Kelp', 'Cinder', 'Tern'];
export function regionName(key: string) {
  return key === 'inner'
    ? 'Inner sea'
    : key[0] === 'b'
      ? bays[Number(key.slice(1))]
      : frontiers[Number(key.slice(1))] + ' frontier';
}
export function makeMap(n: number, voyage = 1) {
  const places: Place[] = [],
    edges: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 10; k++) {
      const [x, y] = coordinates[k],
        sector = (i * 360) / n + (k >= 5 ? 180 / n - 45 : 0);
      let angle = (sector * Math.PI) / 180,
        dx = x - 50,
        dy = y - 50;
      if (k === 9 && n !== 4) {
        angle = ((sector + 180 / n) * Math.PI) / 180;
        dx = -14.142135624;
        dy = 0;
      }
      const scale = n === 4 ? 1 : 0.84;
      const kind: Place['kind'] = (
        [
          'home',
          'scrapyard',
          'power',
          'scrapyard',
          'power',
          'scrapyard',
          'power',
          'scrapyard',
          'power',
          'reef',
        ] as const
      )[k];
      places.push({
        id: 10 * i + k,
        name: names[i][k],
        kind,
        x: 50 + scale * (dx * Math.cos(angle) - dy * Math.sin(angle)),
        y: 50 + scale * (dx * Math.sin(angle) + dy * Math.cos(angle)),
        region: k < 5 ? 'b' + i : k < 8 ? 'f' + i : k === 8 ? 'inner' : null,
        owner: k <= 1 ? (i + n - ((voyage - 1) % n)) % n : null,
        double: k >= 5 && k <= 8,
        pile: k === 7 || k === 8 ? 0 : null,
      });
    }
    const base = i * 10,
      next = ((i + 1) % n) * 10;
    for (const [a, b] of [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [5, 7],
      [6, 7],
      [5, 8],
      [6, 8],
      [8, 9],
    ])
      edges.push([base + a, base + b]);
    edges.push([base + 6, next + 4], [base + 9, next + 8], [base + 8, n * 10]);
  }
  places.push({
    id: n * 10,
    name: 'Lighthouse',
    kind: 'lighthouse',
    x: 50,
    y: 50,
    region: null,
    owner: null,
    double: false,
    pile: 2,
  });
  return { places, edges };
}
const adjacency = new WeakMap<State['edges'], number[][]>();
export function neighbors(s: Pick<State, 'edges'>, id: number) {
  let list = adjacency.get(s.edges);
  if (!list) {
    list = [];
    for (const [a, b] of s.edges) {
      (list[a] ??= []).push(b);
      (list[b] ??= []).push(a);
    }
    adjacency.set(s.edges, list);
  }
  return list[id] ?? [];
}
export const rivalPort = (s: State, slot: number, id: number) =>
  s.places[id].kind === 'home' && s.places[id].owner !== slot;
export function routesFrom(s: State, slot: number, origin: number, legs: number, flagship = false) {
  const paths: number[][] = [[]];
  let front: number[][] = [[]];
  for (let depth = 1; depth <= legs; depth++) {
    front = front.flatMap((path) =>
      (path.length && rivalPort(s, slot, path.at(-1)!) ? [] : neighbors(s, path.at(-1) ?? origin))
        .filter((id) => id !== origin && !path.includes(id) && (flagship || !rivalPort(s, slot, id)))
        .map((id) => [...path, id]),
    );
    paths.push(...front);
  }
  return paths;
}
const distancesByMap = new WeakMap<State, Map<string, number[]>>();
export function distances(s: State, from: number, slot?: number) {
  let cache = distancesByMap.get(s);
  if (!cache) {
    cache = new Map();
    distancesByMap.set(s, cache);
  }
  const key = from + '/' + (slot ?? '');
  const known = cache.get(key);
  if (known) return known;
  const dist = Array<number>(s.places.length).fill(Infinity),
    queue = [from];
  dist[from] = 0;
  for (let i = 0; i < queue.length; i++)
    for (const id of neighbors(s, queue[i])) {
      if (
        dist[id] !== Infinity ||
        (slot !== undefined && s.places[id].kind === 'home' && s.places[id].owner !== slot)
      )
        continue;
      dist[id] = dist[queue[i]] + 1;
      queue.push(id);
    }
  cache.set(key, dist);
  return dist;
}
export const isStrait = (a: number, b: number) =>
  Math.floor(a / 10) === Math.floor(b / 10) && Math.min(a, b) % 10 === 5 && Math.max(a, b) % 10 === 6;
export function regions(s: State, slot: number) {
  const home = s.places[s.ships[slot].home].region,
    groups = new Map<string, Place[]>();
  for (const p of s.places) {
    if (isOutpost(p) && p.region && p.region !== home) {
      const a = groups.get(p.region) ?? [];
      a.push(p);
      groups.set(p.region, a);
    }
  }
  return [...groups].map(([id, places]) => ({
    id,
    name: regionName(id),
    owned: places.filter((p) => p.owner === slot).length,
    total: places.length,
  }));
}
export const vesselLegs = (s: State, v: Vessel) =>
  v.kind === 'patrol' || (v.kind === 'sub' && s.ships[v.slot].levels.submarines >= 1) ? 2 : 1;
export function inRange(s: State, a: number, b: number, range: number) {
  return (
    a === b ||
    (range > 0 && neighbors(s, a).some((id) => id === b || (range > 1 && neighbors(s, id).includes(b))))
  );
}
