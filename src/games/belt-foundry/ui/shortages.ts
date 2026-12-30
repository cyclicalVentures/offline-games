import {
  GOODS, GOOD_INFO, MODULES, RAW, addStock, distance, ghostBill, remaining, units,
  type Good, type OwnShipView, type Stock, type View,
} from '../shared';
import { Haul, owned, ready, spaceFor } from './controls';
import { recipeOf } from './goods';
import { button, esc } from './icons';
import { contents } from './presentation';
import { stationName } from './station';

type Bill = { missing: Stock; next?: Stock; incoming: Stock };
/** Reference a committed task by hull and stable room/order ID, never by row position. */
export function shortageBill(s: OwnShipView, ref: string): Bill | undefined {
  const id = Number(ref.slice(1));
  if (ref === 'build') return s.materials;
  if (ref.startsWith('g')) {
    const g = s.ghosts[id];
    if (!g || g.waits === 'support' || g.waits === 'space') return;
    const missing = remaining(ghostBill(g), g.supply?.available ?? {});
    // The site forecast has already counted earmarked purchases, transfers
    // to stores and running batches. Never propose more than the whole site lacks.
    if (s.materials) for (const good of GOODS) {
      if (!missing[good] || !s.materials.incoming[good]) continue;
      const n = Math.min(missing[good]!, s.materials.missing[good] ?? 0);
      if (n) missing[good] = n;
      else delete missing[good];
    }
    return { missing, incoming: g.incoming };
  }
  const o = s.production?.find(p => p.id === id);
  if (!o || o.paused || o.status === 'done') return;
  const job = o.job === undefined ? undefined : s.automation?.jobs.find(j => j.id === o.job);
  const incoming: Stock = {};
  for (const part of o.machines) addStock(incoming, s.modules[part]?.input?.incoming ?? {});
  return { missing: job?.remainingMissing ?? o.missing, next: o.nextMissing, incoming };
}

/** A receipt is still needed after review. These helpers never dispatch a command. */
function nearby(v: View, id: number, ship: OwnShipView, good: Good, needed: number) {
  const sources = [...ship.near.ships, ...(ship.near.station === null || v.map.stations[ship.near.station]?.colony ? [] : ['depot' as const])];
  for (const peer of sources) {
    const other = peer === 'depot' ? undefined : v.ships[peer];
    if (other && (!other.own || (!ship.crew.bots && !other.crew.bots))) continue;
    const draft = new Haul();
    draft.receive = true;
    draft.peer = peer;
    if (peer === 'depot') draft.station = ship.near.station!;
    draft.select(good, id);
    const n = Math.min(needed, draft.maximum(v, id));
    if (!n || draft.active(v, id)) continue;
    draft.sync(id, [{ good, max: n }]);
    draft.edit(n);
    return { draft, name: other?.name ?? stationName(v, draft.station!) };
  }
}

export function supplyOptions(v: View, id: number, ref: string, good: Good) {
  const ship = v.ships[id];
  if (!ship?.own || v.result) return;
  const n = shortageBill(ship, ref)?.missing[good];
  if (!n) return;
  // Paid parcels without a carrier are not in a machine's forecast yet.
  // Loading units are already in cargo claims. Only trim the purchase draft.
  const paid = ref.startsWith('p') ? Object.values(v.me.purchases ?? {}).reduce((sum, p) =>
    p.ship === id && p.good === good && !p.lost ?
      sum + p.transit + p.available.reduce((q, a) => q + a.qty, 0) : sum, 0) : 0;
  const stock = nearby(v, id, ship, good, n);
  const recipe = recipeOf(good, v.mode);
  const fleet = owned(v).sort((a, b) => Number(b.id === id) - Number(a.id === id));
  const factory = recipe && fleet.find(({ id: other, s }) =>
    (other === id || (ship.near.ships.includes(other) && !s.privateStock)) &&
    !s.production?.some(o => o.good === good && o.status !== 'done') &&
    Object.values(s.modules).some(m => m.fab && m.fab.tier >= recipe.tier && m.fab.auto && m.on && !m.leaving));
  const miner = RAW.some(g => g === good) && fleet.find(({ s }) => ready(s) && spaceFor(s, good) &&
    Object.values(s.modules).some(m => MODULES[m.type].drill && !m.leaving && m.on));
  let mine: { ship: number; rock: number; name: string } | undefined;
  if (miner) {
    let best = Infinity;
    for (const [key, rock] of Object.entries(v.rocks)) {
      if ((rock.kind === 'wreck' && (!rock.live || rock.ship)) || !rock.ores.includes(good) || (rock.live && !rock.stock?.[good])) continue;
      const gap = distance(miner.s.x, miner.s.y, rock.x, rock.y);
      if (gap < best) {
        best = gap;
        mine = { ship: miner.id, rock: +key, name: miner.s.name };
      }
    }
  }
  return { n, stock, factory, mine, paid, buy: v.practice ? 0 : Math.max(0, n - paid), miner: !!miner };
}

export function shortageActions(v: View, ship: number, ref: string) {
  const s = v.ships[ship];
  const bill = s?.own && shortageBill(s, ref);
  if (!bill || !s.own) return '';
  const { missing, next, incoming } = bill;
  const work = ref.startsWith('p');
  const transit = work && units(incoming) ? '<small>To fabricators · ' + esc(contents(incoming)) + '</small>' : '';
  if (!units(missing)) return transit;
  const rows = GOODS.filter(g => missing[g]).map(g => {
    const options = supplyOptions(v, ship, ref, g);
    if (!options) return '';
    const { n, stock, mine, factory, buy, paid, miner } = options;
    const suffix = ':' + g + ':' + ref;
    const hold = s.cargo.incoming[g];
    const detail = [next && 'Next batch short ' + (next[g] ?? 0), hold && hold + ' to hold', paid && paid + ' paid for this ship',
      !mine && miner && 'No known deposit'].filter(Boolean).join(' · ');
    return `<div class="need-good"><b>${GOOD_INFO[g].name} · ${n} short</b>${detail ? '<small>' + detail + '</small>' : ''}
      <div class="need-actions">
      ${stock ? button('needStock' + suffix, 'Use nearby stock · ' + stock.draft.n + ' from ' + stock.name, 'cargo') : ''}
      ${factory ? button('needMake' + suffix, 'Make · ' + factory.s.name, 'build') : ''}
      ${mine ? button('needMine' + suffix, 'Mine · ' + mine.name, 'mine') : ''}
      ${buy ? button('needBuy' + suffix, 'Review buy', 'trade') : ''}</div></div>`;
  }).join('');
  const job = work && s.production?.find(o => o.id === Number(ref.slice(1)))?.job;
  const title = !work ? 'Source parts' : job !== undefined ? 'Target short' : 'Short for target';
  return transit + `<details class="need-inputs" data-key="needs-${ship}-${ref}">
    <summary>${title} · ${esc(contents(missing))}</summary>${rows}</details>`;
}
