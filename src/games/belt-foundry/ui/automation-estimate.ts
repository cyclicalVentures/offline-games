import {
  CELL, GOOD_INFO, RATE_TICKS, RECIPES, TICK_RATE, addStock, batchSeconds, distance, expand,
  flightTime, freeAt, stockAboard, stockInReach, units, usedDepot,
  type AutomationEndpoint as End, type AutomationJobView as Job, type AutomationPlan as Plan,
  type Good, type OwnShipView, type RockView, type View,
} from '../shared';
import { spaceFor } from './controls';
import { clock, esc, fmt } from './icons';
import { contents } from './presentation';

type Estimate = { key: string; detail: string[]; warning?: boolean; wait?: string };
const duration = (seconds: number) => clock(Math.ceil(seconds / 5) * 5);
const output = (s: OwnShipView, g: Good, mine: boolean) => {
  const f = s.flow;
  if (!f?.ticks) return { rate: 0, label: 'Measuring ship output…' };
  const rate = ((mine ? f.mined : f.made)[g] ?? 0) * RATE_TICKS / f.ticks;
  const window = f.ticks < RATE_TICKS ? 'warm-up ' + fmt(f.ticks / TICK_RATE) + ' s' : 'last 60 s';
  return { rate, label: `Ship ${mine ? 'mined' : 'made'} ${fmt(rate)}/min · ${window}` };
};

function industry(v: View, ship: number, s: OwnShipView, p: Extract<Plan, { kind: 'industry' }>, job?: Job): Estimate {
  const recipe = RECIPES[p.good];
  const have = job?.progress ?? (p.target === 'make' ? 0 : s.cargo.stock[p.good] ?? 0);
  const remaining = Math.max(0, p.qty - have);
  const batches = Math.ceil(remaining / recipe.output);
  const inputs = addStock({}, recipe.inputs, batches);
  const free = stockInReach(v, ship);
  const detail = [`${batches} batch${batches === 1 ? '' : 'es'} · ${fmt(batches * recipe.output)} units`];
  if (batches) {
    detail.push('Inputs for whole batches · Needed / free in reach');
    for (const g of Object.keys(inputs) as Good[])
      detail.push(`${GOOD_INFO[g].name} · ${fmt(inputs[g]!)} / ${fmt(free[g] ?? 0)}`);
  }
  const { rate, label } = output(s, p.good, false);
  const tier = Object.values(s.modules).find(m => !m.leaving && m.fab?.auto && m.fab.tier >= recipe.tier)?.fab?.tier;
  if (tier) detail.push(`One Fab ${'I'.repeat(tier)} · max ${fmt(recipe.output * 60 / batchSeconds(recipe, tier))}/min`);
  if (!job) {
    const short = expand(inputs, free).raw;
    detail.push(label, 'Estimates exclude other jobs’ future claims.');
    if (!remaining) return { key: 'Target already aboard', detail };
    if (units(short)) {
      // A large request can start with one funded batch. A target shortfall alone is not a blocker.
      const first = expand(recipe.inputs, free).raw;
      const wait = units(first) ? 'First batch needs ' + contents(first) : undefined;
      return { key: 'Est. short ' + contents(short), detail, warning: true, wait };
    }
    return { key: `${batches} batch${batches === 1 ? '' : 'es'} · ${fmt(recipe.output * batches)} units`, detail };
  }
  // A working job may only be funded for its first lot. Show the full
  // planner deficit, even if the next lot can run.
  const missing = job.remainingMissing;
  if (missing) detail.push(units(missing) ? 'Still needed · ' + contents(missing) : 'All inputs covered for this target.');
  else if (remaining) detail.push('Full input forecast unavailable.');
  if (remaining) detail.push('Batch totals above include work in progress.');
  const pace = rate > 0 && remaining && job.active && job.status === 'working' &&
    missing && !units(missing) && job.modules.some(id => s.modules[id]?.fab?.good === p.good);
  return { key: label + (pace ? ' · ≈ ' + duration(60 * remaining / rate) + ' left at this rate' : ''), detail };
}

const own = (v: View, e: End) => {
  const ship = 'ship' in e && v.ships[e.ship];
  return ship && ship.own ? ship : undefined;
};
const location = (v: View, e: End) => 'station' in e ? v.map.stations[e.station] : own(v, e);
const capacity = (v: View, e: End, good: Good) => {
  if ('station' in e) return Math.max(0, v.me.depot.capacity - usedDepot(v.me.depot));
  const receiver = own(v, e);
  return receiver ? spaceFor(receiver, good) : 0;
};
type Point = Pick<OwnShipView, 'x' | 'y' | 'radius'>;
function flight(s: OwnShipView, a: Point, b: Point) {
  const gap = distance(a.x, a.y, b.x, b.y) - a.radius - b.radius;
  const seconds = flightTime(s.handling, gap);
  return seconds === null ? 'ETA unavailable' : seconds <= 0 ? 'nearby' : '≈ ' + duration(seconds);
}

// Match the host's region search using only rocks already on this seat's chart.
function known(v: View, s: OwnShipView, p: Extract<Plan, { kind: 'mine' }>) {
  const region = p.region ? v.map.regions?.[p.region - 1] : v.map.zones[v.seat];
  const radius = p.region ? 150 * CELL : v.map.zones[v.seat]?.radius;
  let nearest: RockView | undefined, best = Infinity, count = 0;
  if (region || p.region === null) for (const rock of Object.values(v.rocks)) {
    if ((rock.kind === 'wreck' && (!rock.live || rock.ship)) || !rock.ores.includes(p.ore) || (rock.live && !rock.stock?.[p.ore])) continue;
    if (p.region !== null && region && distance(rock.x, rock.y, region.x, region.y) > radius) continue;
    count++;
    const gap = distance(rock.x, rock.y, s.x, s.y);
    if (gap < best) { best = gap; nearest = rock; }
  }
  return { nearest, count };
}

export function forecast(v: View, ship: number, s: OwnShipView, p: Plan, job?: Job): Estimate {
  if (p.kind === 'industry') return industry(v, ship, s, p, job);
  const g = p.kind === 'mine' ? p.ore : p.good;
  const room = spaceFor(s, g);
  const to = p.to && location(v, p.to);
  const dest = p.to && capacity(v, p.to, g);
  const detail = [`Ship fits ${fmt(room)} more` + (dest == null ? '' : ` · Destination fits ${fmt(dest)}`)];
  const leg = job?.active && job.status === 'moving' && s.route[0];
  const active = leg && leg.eta > 0 ? 'Current leg ≈ ' + duration(leg.eta / TICK_RATE) : '';
  let key = '', warning = false, wait: string | undefined;
  if (p.kind === 'mine') {
    const { nearest, count } = known(v, s, p);
    const target = nearest ? `${count} known · ${flight(s, s, nearest)}` : 'No known deposit';
    if (nearest && to) detail.push('Deposit to unload point · ' + flight(s, nearest, to));
    detail.push(target);
    if (nearest && !nearest.live) detail.push('Last sighting only. Ore may have changed.');
    const observed = output(s, g, true).label;
    if (!job) detail.push(observed);
    key = job ? active || observed : target + (room ? ` · Fits ${room}` : ' · No room');
    if (job && active) detail.push(observed);
    warning = !job && (!room || !nearest);
    if (!job && !nearest) wait = 'No known deposit';
    else if (!job && !room && !p.to) wait = 'Free space for ' + GOOD_INFO[g].name;
  } else {
    const from = location(v, p.from);
    const stock = 'station' in p.from ? freeAt(v, p.from.station) : stockAboard(v, p.from.ship);
    const source = stock[g] ?? 0;
    const shared = 'station' in p.from && 'station' in p.to;
    // Removing cargo from one depot opens equal space in the shared allowance.
    const maximum = Math.max(0, Math.min(room, source - p.minStock, shared ? Infinity : dest!));
    const ready = maximum >= p.minCargo;
    detail.unshift(`Source free ${fmt(source)} units` + (job ? ` · Keep ${fmt(p.minStock)} · Min load ${fmt(p.minCargo)}` : ''));
    if (shared) detail.push('Both depots share space. Loading frees room for delivery.');
    if (from && to) {
      const first = flight(s, s, from), second = flight(s, from, to);
      detail.push(first === 'ETA unavailable' && first === second ? 'Flight ETA unavailable. Check thrust and power.' :
        `To source · ${first} / Delivery · ${second}`);
    }
    detail.push('New loads only. Existing cargo stays aboard. Other jobs may reserve stock.');
    key = active || (ready ? `Est. next load ≤ ${fmt(maximum)} · Fits ${fmt(room)}` :
      source - p.minStock < p.minCargo ? `Source short ${fmt(p.minCargo + p.minStock - source)} for pickup` :
      room < p.minCargo ? 'Not enough room aboard' : 'Destination short of space');
    warning = !job && !ready;
    if (warning) wait = source - p.minStock < p.minCargo
      ? `Needs ${fmt(p.minCargo + p.minStock - source)} more at source`
      : room < p.minCargo ? 'Free space aboard' : 'Free space at destination';
  }
  detail.push('Direct flights from rest at current load. Excludes stops and detours.');
  return { key, detail, warning, wait };
}

export function readings(data: Estimate, controls = '') {
  return `<div class="auto-readings">${controls}${data.detail.map(line => `<small>${esc(line)}</small>`).join('')}</div>`;
}

export function more(plan: Plan, data: Estimate) {
  const title = plan.kind === 'industry' ? 'Materials &amp; timing' : plan.kind === 'mine' ? 'Flight &amp; capacity' : 'Load limits &amp; flight';
  return `<details class="auto-more" data-key="more-${plan.kind}"><summary>${title}</summary>
    ${readings(data)}</details>`;
}
