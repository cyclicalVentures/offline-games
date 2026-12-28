import {
  CELL,
  RAW,
  addStock,
  units,
  type Cell,
  type MapRegion,
  type RawGood,
  type StartingMap,
  type StartingSite,
  type Stock,
} from '../shared';
import { toStock } from './bag';
import { shapeOf } from './physics';
import { oreIn } from './rocks';
import { FOG_TILE } from './rules';
import type { Corp, State } from './state';

const names: Record<RawGood, string[]> = {
  iron: ['Ferrocious Doldrums', 'Rustwake', 'Anvil Strait', 'Red Kiln'],
  silica: ['Vitreous Drift', 'Mirror Sound', 'Prism Shoals', 'Glassfall'],
  copper: ['Verdigris Reach', 'Patina Run', 'Bronze Tide', 'Pennywake'],
  carbon: ['Obsidian Veil', 'Cinder Strait', 'Sootfall', 'The Inkblot'],
  ice: ['Pale Silence', 'Rimehaven', 'Winterglass', 'White Hush'],
  stellium: ['Astral Embers', 'Violet Echo', 'The Afterglow', 'Eventide'],
};

const tile = (n: number, radius: number) => Math.floor((n + radius) / FOG_TILE);

/** Survey the chosen layout, never the generator's intended recipes. Assign each
 * asteroid to at most one nearby field. Compare shares of ore units, so that
 * plentiful iron does not drown out an unusual concentration of a rarer ore. */
export function nameFields(
  centres: readonly Cell[],
  sites: readonly StartingSite[],
  radius: number,
): MapRegion[] {
  const belt: Stock = {};
  const fields = centres.map(() => ({ stock: {} as Stock, rocks: [] as StartingSite[] }));
  for (const site of sites) {
    if (site.kind !== 'asteroid') continue;
    addStock(belt, site.stock);
    let nearest = -1,
      limit = (150 * CELL) ** 2;
    centres.forEach(({ x, y }, i) => {
      const d = (x - site.x) ** 2 + (y - site.y) ** 2;
      if (d <= limit) {
        nearest = i;
        limit = d;
      }
    });
    if (nearest < 0) continue;
    fields[nearest].rocks.push(site);
    addStock(fields[nearest].stock, site.stock);
  }
  const total = units(belt);
  const used: Partial<Record<RawGood, number>> = {};
  const centre = (n: number) => (tile(n, radius) + 0.5) * FOG_TILE - radius;
  return fields.flatMap(({ stock, rocks }, i) => {
    if (rocks.length < 3) return [];
    const local = units(stock);
    let best: RawGood | undefined,
      score = 1.5;
    for (const g of RAW) {
      const share = (stock[g] ?? 0) / local;
      if (share < 0.1 || rocks.filter((r) => r.stock[g]).length < 2) continue;
      const relative = (share * total) / belt[g]!;
      if (relative > score) {
        score = relative;
        best = g;
      }
    }
    if (!best) return [];
    const number = used[best] ?? 0;
    const name = names[best][number];
    if (!name) return [];
    used[best] = number + 1;
    const { x, y } = centres[i];
    return [{ x: centre(x), y: centre(y), name }];
  });
}

/** Reapply on checkpoint restore. No part of this tree aliases a mutable
 * world object, so the end report can share it without another copy per seat. */
export function freezeMap(map: StartingMap): StartingMap {
  function freeze(o: object) {
    for (const value of Object.values(o)) if (value && typeof value === 'object') freeze(value);
    Object.freeze(o);
  }
  freeze(map);
  return map;
}

export function startingMap({ world, rocks, hulls, corps }: State, centres: readonly Cell[]): StartingMap {
  const { radius, reach, quasar, stations, zones } = world;
  const sites = rocks.map((rock) => ({
    id: rock.id,
    kind: rock.kind,
    x: rock.x,
    y: rock.y,
    heading: rock.heading,
    radius: shapeOf(rock).radius,
    pivot: { ...rock.pivot },
    cells: [...rock.rows],
    stock: toStock(oreIn(rock)),
  }));
  const players = zones.map((_, seat) => {
    const { x, y, heading } = hulls.find((h) => h.owner === seat)!;
    return { seat, name: corps[seat].name, x, y, heading };
  });
  return freezeMap({
    radius,
    ...(reach && { reach }),
    ...(quasar && { quasar: { ...quasar } }),
    stations: stations.map((s) => ({ ...s })),
    zones: zones.map((z) => ({ ...z })),
    players,
    sites,
    regions: nameFields(centres, sites, radius),
  });
}

/** Only a tile the seat has personally uncovered. The fog history survives
 * mining and loss of sight. Never send field membership, ore or density here. */
export function discoveredRegions({ startingMap: map }: State, { fog }: Corp) {
  return map?.regions.filter(({ x, y }) => fog[tile(y, map.radius)]?.[tile(x, map.radius)] === '1');
}
