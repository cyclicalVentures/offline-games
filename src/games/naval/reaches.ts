import type { Site, SiteKind } from './model';

const bays = ['Lantern', 'Quarry', 'Plover', 'South Hook'];
const reaches = ['Cutwater', 'Kelp', 'Cinder', 'Tern'];
const layout: ReadonlyArray<readonly [SiteKind, number, number, string, number]> = [
  ['home', 15, 85, 'Home', 0],
  ['yard', 3, 80, 'Yard', 2],
  ['station', 20, 97, 'Station', 2],
  ['yard', 27, 88, 'Expansion', 1],
  ['station', 31, 71, 'Cove', 0],
  ['yard', 9, 60, 'Reach Yard', 0],
  ['station', 9, 40, 'Reach Station', 0],
  ['yard', 3, 50, 'Outer Isle', 0],
  ['station', 30, 50, 'Inner Isle', 0],
];
export function regionName(key: string) {
  if (key === 'inner') return 'Inner Sea';
  const sector = Number(key.at(-1));
  return key.startsWith('bay') ? bays[sector] + ' Bay' : reaches[sector] + ' Reach';
}
export function regionStandings(sites: readonly Site[], slot: number) {
  const homeBay = sites.find(site => site.kind === 'home' && site.owner === slot)?.regionId;
  const regions = new Map<string, { id: string; owned: number; total: number }>();
  for (const site of sites) {
    const id = site.regionId;
    if (!id || id === homeBay || (site.kind !== 'yard' && site.kind !== 'station')) continue;
    const region = regions.get(id) ?? { id, owned: 0, total: 0 };
    region.total++;
    if (site.owner === slot) region.owned++;
    regions.set(id, region);
  }
  return [...regions.values()];
}

export function reachesSites(n: number, chart: number): Site[] {
  const sites: Site[] = [];
  for (let sector = 0; sector < n; sector++) {
    for (const [i, [kind, x, y, label, startingBots]] of layout.entries()) {
      // The small tables keep the same local coastline and center each reach between its bays.
      const degrees = (sector * 360) / n + (i >= 5 ? 180 / n - 45 : 0);
      const angle = (degrees * Math.PI) / 180,
        scale = n === 4 ? 1 : 0.84;
      const position = {
        x: 50 + scale * ((x - 50) * Math.cos(angle) - (y - 50) * Math.sin(angle)),
        y: 50 + scale * ((x - 50) * Math.sin(angle) + (y - 50) * Math.cos(angle)),
      };
      const regionId = i < 5 ? 'bay' + sector : i < 8 ? 'reach' + sector : 'inner';
      const name = i === 0 ? bays[sector] + ' Bay' : (i < 5 ? bays[sector] : reaches[sector]) + ' ' + label;
      sites.push({
        id: sites.length,
        kind,
        name,
        shortName:
          i === 0
            ? bays[sector]
            : ['', 'Yard', 'Station', 'Expansion', 'Cove', 'Yard', 'Station', 'Outer', 'Inner'][i],
        sector,
        position,
        startingBots,
        regionId,
        region: i < 5 ? 'sheltered' : 'frontier',
        owner: i < 2 ? (sector + n - ((chart - 1) % n)) % n : null,
      });
    }
  }
  sites.push({
    id: sites.length,
    kind: 'lighthouse',
    name: 'Lighthouse',
    sector: null,
    owner: null,
    position: { x: 50, y: 50 },
  });
  return sites;
}
export function reachesEdges(n: number): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const h = i * 9,
      next = ((i + 1) % n) * 9;
    const bay: [number, number][] = [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 2],
      [2, 3],
      [3, 4],
    ];
    const reach: [number, number][] = [
      [4, 5],
      [5, 6],
      [5, 7],
      [6, 7],
      [5, 8],
      [6, 8],
    ];
    for (const [a, b] of [...bay, ...reach]) edges.push([h + a, h + b]);
    edges.push([h + 6, next + 4], [h + 8, n * 9]);
    if (n > 2 || i === 0) edges.push([h + 8, next + 8]);
  }
  return edges;
}
export function isInnerArc(n: number, a: Site, b: Site) {
  return n === 2 && a.regionId === 'inner' && b.regionId === 'inner';
}
export function innerArcControl(a: { x: number; y: number }, b: { x: number; y: number }) {
  // The bulge must stay on the same side when the edge is sailed in reverse.
  const sign = a.x < b.x ? 1 : -1;
  return { x: (a.x + b.x) / 2 - (b.y - a.y) * 0.64 * sign, y: (a.y + b.y) / 2 + (b.x - a.x) * 0.64 * sign };
}
