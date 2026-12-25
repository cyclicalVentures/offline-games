import {
  GOODS,
  MODULES,
  PROJECT,
  RAW,
  bomOf,
  isProject,
  quote,
  type Command,
  type MadeGood,
  type ModuleId,
  type ModuleType,
  type Placed,
  type Stock,
} from '../../shared';
import { BATCHES, KINDS, REFERENCE, STEEL, bag, indexOf, pour, total, type Bag } from '../bag';
import { owing } from './deals';
import { SECTORS, partsFor } from './forecast';
import { fit } from './fit';
import { hold, waits, type Errand, type Mind } from './mind';
import { workBack, type Needs } from './needs';
import { expendable } from './revive';
import { expected } from './rocks';
import { scout, searchValue } from './scout';
import { billOf, canMake, flight, placeOf, reach, toRock, type Survey } from './survey';
import { trace } from './trace';

const RAWS = RAW.length;
const worth = REFERENCE.map((cents) => cents / 100);

/** What the works is after right now. Worked out once a look and shared by every decision. */
export interface Orders {
  /** Everything it means to make: the project, open building sites and the next modules. */
  bill: Bag;
  /** That bill worked back to batches and ore, after all it owns. */
  needs: Needs;
  /** Parts of the modules it wants first. Factories leave these alone. */
  next: Bag;
  /** Batches and ore for those alone, or for the project once there is nothing else to build. */
  soon: Needs;
  /** Ore to take along beyond that, because one missing unit costs a whole flight. */
  reserve: Bag;
  /** How much of each good belongs aboard. More than this is better off at the depot. */
  keep: Bag;
  /** Parts it needs now, has none of and cannot make. Only the exchange can help. */
  stuck: Bag;
  /** Goods to sell for that, even though it could use them later. */
  raise: Bag;
  /** Goods it still has to bring to the exchange for a buyer. */
  due: Bag;
}

/** How much of the plan it gathers parts for. The rest may still change. */
const AHEAD = 3;
const RESERVE = 5;
/** The most it pays for something it cannot do without, next to the usual price. */
export const DESPERATE = 3;
/** Units aboard to aim for, round by round, until the holds are spoken for. */
const ROUNDS: readonly { raw: number; basic: number; advanced: number }[] = [
  { raw: 6, basic: 4, advanced: 2 },
  { raw: 12, basic: 8, advanced: 4 },
  { raw: 20, basic: 12, advanced: 8 },
  { raw: 36, basic: 20, advanced: 16 },
  { raw: 80, basic: 30, advanced: 40 },
  { raw: 300, basic: 60, advanced: 60 },
];
const LAST_BASIC = indexOf.wafer;

export function ordersFor(s: Survey, mind: Mind): Orders {
  const bill = billOf(s),
    next = bag(),
    due = bag();
  const last = [...bill];
  const lot = owing(s, mind.deal);
  if (lot) {
    due[lot.good] = lot.n;
    bill[lot.good] += lot.n;
  }
  for (const site of s.sites) {
    pour(bill, site.missing);
    pour(next, site.missing);
  }
  mind.plan.forEach((type, i) => {
    if (i < AHEAD) pour(bill, partsFor(type));
    if (!i || firstOfItsKind(s, type)) pour(next, partsFor(type));
  });
  const needs = workBack(
    bill,
    s.aboard.map((n, g) => n + s.depot[g]),
  );
  const soon = workBack(mind.plan.length ? next : next.map((n, g) => n + last[g]), s.aboard);

  const reserve = bag();
  // Stellium is too rare for that.
  for (let g = RAWS; g < KINDS; g++)
    if (needs.batches[g]) for (let i = 0; i < RAWS - 1; i++) if (BATCHES[g]!.inputs[i]) reserve[i] = RESERVE;

  const keep = bag();
  let room = s.means.hold - 8;
  const grant = (g: number, n: number) => {
    const more = Math.min(room, Math.min(n, needs.want[g] + reserve[g]) - keep[g]);
    if (more <= 0) return;
    keep[g] += more;
    room -= more;
  };
  for (let g = 0; g < KINDS; g++) grant(g, Math.min(16, next[g]));
  for (let g = 0; g < KINDS; g++) grant(g, Math.min(g < RAWS ? 14 : 10, soon.want[g]));
  for (const round of ROUNDS)
    for (let g = 0; g < KINDS; g++)
      grant(g, g < RAWS ? round.raw : g <= LAST_BASIC ? round.basic : round.advanced);

  const stuck = bag();
  let price = 0;
  for (let g = RAWS; g < KINDS; g++) {
    if (canMake(s, g) || soon.want[g] <= s.aboard[g] + s.depot[g]) continue;
    stuck[g] = Math.ceil(soon.want[g] - s.aboard[g] - s.depot[g]);
    const now = quote(s.view.market[GOODS[g]], 'buy', stuck[g], REFERENCE[g] * DESPERATE);
    price += now.cash / 100 + (stuck[g] - now.filled) * worth[g] * 1.3;
  }
  const raise = bag();
  // Money in its own bids is there for the same parts.
  let owed = price - s.view.me.cash / 100;
  // Part with whatever it has the most of, but not with anything that it needs right away.
  const spares = Array.from({ length: KINDS }, (_, g) =>
    stuck[g] ? 0 : Math.max(0, s.aboard[g] + s.depot[g] - Math.max(next[g], soon.want[g])),
  );
  const rich = spares.map((_, g) => g).sort((a, b) => spares[b] * worth[b] - spares[a] * worth[a] || a - b);
  for (const g of rich.slice(0, 5)) {
    if (owed <= 0) break;
    const n = Math.min(Math.floor(spares[g] / 2), Math.ceil(owed / (worth[g] * 0.6)), 24);
    if (n <= 0) continue;
    raise[g] = n;
    keep[g] = Math.max(0, Math.min(keep[g], s.aboard[g] - Math.max(0, n - s.depot[g])));
    owed -= n * worth[g] * 0.6;
  }
  return { bill, needs, next, soon, reserve, keep, stuck, raise, due };
}
/** A factory for a sector it cannot work in yet. */
const firstOfItsKind = (s: Survey, type: ModuleType) => {
  const { factory } = MODULES[type];
  return !!factory && !s.means.lines[SECTORS.indexOf(factory.sector)];
};
/** Units nothing in the bill will ever use, counting the depot. */
export const surplus = (s: Survey, { needs, reserve }: Orders, good: number) =>
  Math.max(0, Math.floor(s.aboard[good] + s.depot[good] - needs.want[good] - reserve[good]));

/** Ticks a factory keeps a recipe that is still needed. */
const SETTLE = 300;
/**
 * Picks what each factory makes from what is short, what is at hand and what
 * comes next. No factory uses up what the crew needs to get the ship going again.
 */
export function recipes(s: Survey, mind: Mind, orders: Orders, vital = bag()): Command[] {
  const { needs, soon, next, keep } = orders;
  const commands: Command[] = [];
  const spare = s.loose.map((n, g) => Math.max(0, n - next[g]));
  const left = [...needs.batches];
  for (const id of jammed(s, mind)) hold(mind, 'rest' + id, s.tick + REST);
  for (const { id, module, def } of s.parts) {
    if (!def.factory || !module.built) continue;
    const { sector, scale } = def.factory;
    const now = module.factory?.good ?? null;
    if (waits(mind, 'rest' + id, s.tick)) {
      if (now) commands.push({ type: 'setRecipe', ship: s.id, module: id, good: null, limit: null });
      continue;
    }
    let pick: number | null = null,
      best = -Infinity,
      going = false;
    for (let g = RAWS; g < KINDS; g++) {
      const batch = BATCHES[g]!;
      if (batch.sector !== sector || left[g] <= 0) continue;
      if (batch.inputs.some((n, i) => n && vital[i])) continue;
      const urgent = soon.batches[g] > 0;
      if (s.aboard[g] >= keep[g] + (now === GOODS[g] ? batch.output : 0) && !urgent) continue;
      const mine = now === GOODS[g];
      let runs = Infinity,
        robs = false;
      for (let i = 0; i < KINDS; i++) {
        if (!batch.inputs[i]) continue;
        const bin = mine ? (module.input?.[GOODS[i]] ?? 0) : 0;
        runs = Math.min(runs, (spare[i] + bin) / batch.inputs[i]);
        // Parts another module waits for, that it has no way to make more of.
        if (next[i] > s.sites.length && spare[i] + bin < batch.inputs[i] && !canMake(s, i)) robs = true;
      }
      if (robs && !urgent) continue;
      let score = 1 - s.aboard[g] / Math.max(1, keep[g]);
      if (urgent) score += 1.5;
      if (runs < 1) score -= 3;
      else score += Math.min(4, runs) * 0.15;
      if (mine) {
        going = true;
        score += runs >= 1 ? 0.6 : 0.3;
      } else if (now && runs < 2) score -= 1;
      // Later goods wait on this one, so it goes first when everything else is even.
      score += (g - RAWS) * 0.02;
      if (score > best) {
        best = score;
        pick = g;
      }
    }
    // Changing over costs time, so it gives every recipe a fair run.
    if (going && s.tick - (mind.changed[id] ?? -SETTLE) < SETTLE) pick = indexOf[now!];
    const good = pick === null ? null : (GOODS[pick] as MadeGood);
    if (good !== now) mind.changed[id] = s.tick;
    let limit: number | null = null;
    if (pick !== null) {
      const { output } = BATCHES[pick]!;
      if (left[pick] <= 3) limit = Math.max(1, counted(s, pick) + left[pick] * output);
      left[pick] -= 4 * scale;
    }
    const old = module.factory?.limit ?? null;
    // A limit that is too low stops the last batch. One that is a little high does no harm.
    const off = (limit ?? Infinity) > (old ?? Infinity) || (limit ?? Infinity) < (old ?? Infinity) - 1;
    if (good !== now || (good && off))
      commands.push({ type: 'setRecipe', ship: s.id, module: id, good, limit });
  }
  return commands;
}
/** Ticks a factory rests after giving its ingredients back. */
const REST = 450;
/**
 * Two factories can each hold what the other still lacks. Picks the ones that
 * should give their ingredients back, so that another can finish a batch.
 */
function jammed(s: Survey, mind: Mind): ModuleId[] {
  const waiting = s.parts.flatMap(({ id, module }) =>
    module.built && module.factory?.good && module.status === 'noInput'
      ? [{ id, bin: bag(module.input), good: indexOf[module.factory.good] }]
      : [],
  );
  const covers = (have: Bag, good: number) => BATCHES[good]!.inputs.every((n, g) => n <= have[g]);
  const pool = [...s.loose];
  let flowing = false;
  for (const { bin, good } of waiting) {
    pour(pool, bin);
    flowing ||= covers(
      bin.map((n, g) => n + s.loose[g]),
      good,
    );
  }
  const lead = flowing
    ? undefined
    : waiting.filter((w) => covers(pool, w.good)).sort((a, b) => b.good - a.good || a.id - b.id)[0];
  if (!lead) {
    mind.jam = null;
    return [];
  }
  mind.jam ??= s.tick;
  // Robots may still be on their way with the rest.
  if (s.tick - mind.jam < 100) return [];
  mind.jam = null;
  const missing = BATCHES[lead.good]!.inputs.map((n, g) => n - lead.bin[g] - s.loose[g]);
  return waiting.flatMap(({ id, bin }) => {
    if (id === lead.id || !missing.some((n, g) => n > 0 && bin[g] > 0)) return [];
    pour(missing, bin, -1);
    return [id];
  });
}
/** What the stock limit of a recipe counts: this ship and the depot account. */
function counted(s: Survey, good: number): number {
  const name = GOODS[good];
  let n = (s.view.me.depot.stock[name] ?? 0) + (s.ship.cargo.stock[name] ?? 0);
  for (const { module, def } of s.parts) if (!def.hold) n += module.output?.[name] ?? 0;
  return n;
}

/** Ticks before it looks again for a place for something that fits nowhere. */
const NO_ROOM = 3000;
/** Orders modules whose parts are all there. Robots do the rest. */
export function builds(s: Survey, mind: Mind, { needs }: Orders): Command[] {
  const near = s.ship.depotInReach;
  const free = s.loose.map((n, g) => n + (near ? s.depot[g] : 0));
  for (const site of s.sites) pour(free, site.missing, -1);
  const covers = (parts: Bag) => parts.every((n, g) => !n || n <= free[g]);
  const place = (type: ModuleType, whole: boolean): Command[] | null => {
    if (waits(mind, type, s.tick)) return null;
    let modules = fit(s.ship, type, s.view.project);
    const ready = () => modules && covers(partsOf(modules, s, whole ? null : type));
    // The last steps should not wait for steel, so a worse place that takes less walkway will do.
    if (modules && isProject(type) && !ready()) {
      const steel = free[STEEL] - (whole ? bag(bomOf(type, s.view.project))[STEEL] : 0);
      if (steel < modules.length - 1)
        modules = fit(s.ship, type, s.view.project, Math.max(0, steel)) ?? modules;
    }
    if (modules && ready()) return [{ type: 'build', ship: s.id, modules }];
    hold(mind, type, s.tick + 100);
    if (!modules) hold(mind, 'room' + type, s.tick + NO_ROOM);
    return null;
  };

  // Project modules go in once their parts are there, or while the last of them are being made.
  const last = !mind.plan.length && !needs.batches[indexOf.core] && !needs.batches[indexOf.nav];
  for (const type of PROJECT) {
    if (s.parts.some((p) => p.module.type === type)) continue;
    const bom = bag(bomOf(type, s.view.project));
    const whole = covers(bom);
    if (!whole && !last) continue;
    const done = place(type, whole);
    if (done) return done;
  }
  // Every part is there and only the steel for a walkway is missing. Something it no longer needs has that.
  if (total(s.project) && covers(s.project)) {
    if (s.parts.some(({ module }) => module.status === 'removing')) return [];
    const spare = expendable(s, bag({ steel: 1 }));
    if (spare) return [{ type: 'remove', ship: s.id, modules: [spare.id] }];
  }
  if (s.sites.length >= Math.max(3, Math.floor(s.means.robots / 2))) return [];
  for (const [i, type] of mind.plan.slice(0, 4).entries()) {
    const parts = partsFor(type);
    if (!covers(parts)) {
      // Later modules may go first, but not with parts that this one waits for.
      if (!i || firstOfItsKind(s, type)) pour(free, parts, -1);
      continue;
    }
    const done = place(type, true);
    if (!done) continue;
    mind.plan.splice(i, 1);
    return done;
  }
  return [];
}
function partsOf(modules: readonly Placed[], s: Survey, except: ModuleType | null): Bag {
  const parts = bag();
  for (const { type } of modules) if (type !== except) pour(parts, bag(bomOf(type, s.view.project)));
  return parts;
}

/**
 * With the whole project aboard, every robot should bring it energy, because
 * all three modules must run at once. Rests everything else and keeps still.
 */
export function finale(s: Survey): Command[] | null {
  const project = s.parts.filter((p) => isProject(p.module.type));
  if (project.length < PROJECT.length || project.some((p) => !p.module.built)) return null;
  const commands: Command[] = s.ship.route.length ? [{ type: 'stop', ship: s.id }] : [];
  for (const { id, module, def } of s.parts)
    if (isProject(module.type)) {
      if (module.priority !== 9) commands.push({ type: 'setPriority', ship: s.id, module: id, priority: 9 });
    } else if (module.on && (def.factory || def.mining || def.assist || def.group === 'sensors'))
      commands.push({ type: 'setActive', ship: s.id, module: id, on: false });
  return commands;
}
/** Turns modules back on that it rested for a finish that did not come. */
export const wake = (s: Survey): Command[] =>
  s.parts.flatMap(({ id, module }): Command[] =>
    module.built && !module.on ? [{ type: 'setActive', ship: s.id, module: id, on: true }] : [],
  );

/** Ticks the slowest ship may take to the depot. */
const SLOWEST = 3000;
/** Sends the ship where it gains the most in the least time. */
export function errand(s: Survey, mind: Mind, orders: Orders): Command[] {
  const { errand } = mind;
  const { ship, view } = s;
  const { needs, keep } = orders;
  if (!ship.motion.speed) return [];
  const go = (next: Errand, command: Command): Command[] => {
    mind.errand = next;
    return [command];
  };
  const under = ship.route.length > 0;
  const useful = (g: number) => Math.max(0, Math.min(keep[g], needs.want[g] - s.depot[g]) - s.aboard[g]);
  // A change of plan does not make it turn around as long as the works need that ore at all.
  const wanted = (g: number) => Math.max(0, needs.want[g] - s.depot[g] - s.aboard[g]);
  // While it is at a rock anyway, it digs a little more than it has to.
  const spare = (g: number) =>
    Math.max(0, Math.min(keep[g], needs.want[g] + orders.reserve[g] - s.depot[g]) - s.aboard[g]);
  // Ore is worth more the sooner it runs out, whatever it costs on the exchange.
  const hunger = (g: number) => {
    const low = 1 - Math.min(1, s.aboard[g] / Math.max(1, Math.min(24, needs.want[g] * 0.3)));
    return (g < RAWS - 1 ? 7 : worth[g]) * (1 + 4 * low * low);
  };

  // Parked beside a rock with nothing to show for it: no arm gets there, so pick another.
  if (errand.kind === 'mine' && ship.mining === errand.deposit && ship.activity === 'holding')
    hold(mind, 'rock' + errand.deposit, s.tick + 3000);

  const known = Object.entries(view.deposits).flatMap(([key, deposit]) => {
    const id = Number(key);
    if (waits(mind, 'rock' + id, s.tick)) return [];
    const at = placeOf(deposit, s.tick);
    const travel = ship.mining === id ? 0 : toRock(s, deposit);
    if (deposit.leaves !== null && s.tick + (travel + 15) * 10 > deposit.leaves) return [];
    const lies = expected(view, mind, deposit, travel);
    const there = under && errand.kind === 'mine' && errand.deposit === id && ship.mining !== id;
    let units = 0,
      value = 0;
    for (let g = 0; g < KINDS; g++) {
      const n = Math.min(lies[g], there ? wanted(g) : useful(g));
      const more = n > 0 || ship.mining === id ? Math.max(0, Math.min(lies[g], spare(g)) - n) : 0;
      units += n + more;
      value += n * hunger(g) + more * 5;
    }
    return units ? [{ id, at, travel, units, each: value / units }] : [];
  });
  const room = Math.max(0, s.space - 4),
    dig = 3 / Math.max(1, s.means.arms);
  const rocks = known.flatMap((rock) => {
    const take = Math.min(rock.units, room);
    if (take <= 0) return [];
    // Other useful rocks close by make a long flight worth it.
    let more = 0,
      left = room - take;
    for (const other of known)
      if (other !== rock && left > 0 && reach(rock.at, other.at) < 45) {
        const n = Math.min(left, other.units) * 0.6;
        more += n * other.each;
        left -= n;
      }
    return [{ id: rock.id, rate: (rock.each * take + more) / (rock.travel + (room - left) * dig + 4) }];
  });
  rocks.sort((a, b) => b.rate - a.rate || a.id - b.id);
  const mining = rocks.find((r) => errand.kind === 'mine' && r.id === errand.deposit);
  const rock = rocks[0] as (typeof rocks)[number] | undefined;

  if (errand.kind === 'depot') {
    const busy = Object.keys(ship.transfers).length > 0;
    if (ship.depotInReach && !ship.route.length) {
      if (!errand.loading) {
        errand.loading = true;
        errand.since = s.tick;
        return swap(s, orders);
      }
      const waited = s.tick - errand.since;
      if (waited < 30 || (busy && waited < 600)) return [];
      const more = busy ? [] : swap(s, orders);
      if (more.length && waited < 900) return more;
    } else if (s.tick - errand.since < SLOWEST && (ship.route.length || ship.activity === 'moving'))
      return [];
    hold(mind, 'depot', s.tick + 450);
    mind.errand = { kind: 'idle', since: s.tick };
  }
  const trip = waits(mind, 'depot', s.tick) ? 0 : depotTrip(s, mind, orders);
  const search = searchValue(s, mind, orders);
  const best = rock?.rate ?? 0;
  const decide = (choice: string | null, commands: Command[]) => {
    trace.listen?.({
      seat: view.seat,
      tick: s.tick,
      about: 'errand',
      options: [
        ...rocks.slice(0, 4).map((r) => ({ name: 'mine ' + r.id, score: r.rate })),
        { name: 'depot', score: trip },
        { name: 'scout', score: search },
      ],
      choice,
    });
    return commands;
  };
  if (trip > Math.max(mining?.rate ?? best, search) * 0.8)
    return decide(
      'depot',
      go({ kind: 'depot', since: s.tick, loading: false }, { type: 'visitDepot', ship: s.id, queue: false }),
    );

  // It changes its mind on the way only for something clearly better.
  if (errand.kind === 'scout' && under && best < Math.max(6, search * 1.6)) return decide(null, []);
  if (mining && under && mining.rate * 1.6 >= Math.max(best, search)) return decide(null, []);
  if (search > best || !rock) {
    // Factories work off the hold while it looks for more.
    const away = scout(s, mind, orders);
    if (away.length) return decide('scout', away);
  }
  if (rock)
    return decide(
      'mine ' + rock.id,
      go(
        { kind: 'mine', deposit: rock.id, since: s.tick },
        { type: 'mine', ship: s.id, deposit: rock.id, queue: false },
      ),
    );
  if (errand.kind === 'mine' && under)
    return decide('stop', go({ kind: 'idle', since: s.tick }, { type: 'stop', ship: s.id }));
  return decide(null, []);
}

/** Goods to carry both ways on this visit. */
function swap(s: Survey, orders: Orders): Command[] {
  const { keep, next, due } = orders;
  const { stock, incoming, capacity } = s.view.me.depot;
  const load = bag(),
    unload = bag();
  let room = s.space - 4,
    shelf = capacity - total(bag(stock)) - incoming;
  // It only leaves behind what it can sell, or what it has no room for.
  const full = s.space < 10;
  for (let g = KINDS - 1; g >= 0; g--) {
    const over = s.aboard[g] - keep[g];
    const spare = full ? over : Math.min(over, surplus(s, orders, g) + orders.raise[g]);
    const n = Math.min(Math.max(spare, deliverable(s, orders, g)), s.loose[g], shelf);
    if (n <= 0) continue;
    unload[g] = n;
    room += n;
    shelf -= n;
  }
  const order = Array.from({ length: KINDS }, (_, g) => g).sort(
    (a, b) => Number(next[b] > s.aboard[b]) - Number(next[a] > s.aboard[a]) || worth[b] - worth[a],
  );
  for (const g of order) {
    const n = Math.min(s.depot[g] - due[g], keep[g] - s.aboard[g], room);
    if (n <= 0) continue;
    load[g] = n;
    room -= n;
  }
  if (!total(load) && !total(unload)) return [];
  return [{ type: 'transfer', ship: s.id, with: 'depot', load: stockOf(load), unload: stockOf(unload) }];
}
const stockOf = (b: Bag): Stock =>
  Object.fromEntries(b.flatMap((n, g): [string, number][] => (n > 0 ? [[GOODS[g], n]] : [])));

/** Goods on board that a buyer is waiting for. The next modules go first. */
const deliverable = (s: Survey, { due, next, soon }: Orders, g: number) =>
  Math.max(0, Math.min(due[g] - s.depot[g], s.aboard[g] - Math.max(next[g], soon.want[g])));

/** Credits it is worth to get a part that it cannot make and that holds up the next module. */
const VITAL = 1200;
/** What a visit to the depot is worth, in credits a second. */
function depotTrip(s: Survey, mind: Mind, orders: Orders): number {
  const { keep, next, soon, due } = orders;
  const { view } = s;
  const away = flight(s, Math.max(0, reach(s.ship, view.map.depot) - 20));
  // Money that comes in after the project is done is worth nothing.
  const late = away > mind.finish;
  let value = 0,
    held = false;
  for (let g = 0; g < KINDS; g++) {
    // Goods to fetch, first of all those the next module or product waits for.
    const there = Math.max(0, s.depot[g] - due[g]);
    const fetch = Math.min(there, Math.max(0, keep[g] - s.aboard[g]));
    const waiting = Math.min(there, Math.max(0, Math.max(next[g], soon.want[g]) - s.aboard[g]));
    value += fetch * worth[g] * 0.5 + waiting * worth[g] * 2;
    if (waiting) {
      value += canMake(s, g) ? 60 : VITAL;
      held = true;
    }
    // Goods to sell for a part that holds everything up.
    if (Math.min(orders.raise[g], s.loose[g]) > s.depot[g]) value += VITAL;
    const over = Math.min(s.loose[g], Math.max(0, s.aboard[g] - keep[g]));
    // A full ship cannot take in what it needs, so room is worth a trip as well.
    if (s.space < 8) value += over * 10;
    let extra = late ? 0 : Math.min(surplus(s, orders, g), over);
    for (const [price, n] of view.market[GOODS[g]].bids) {
      if (extra <= 0) break;
      value += (Math.min(extra, n) * price) / 100;
      extra -= n;
    }
  }
  if (mind.deal && !late) {
    // One visit with everything beats several with a little.
    const { good, price } = mind.deal;
    const n = deliverable(s, orders, good);
    if (n && n >= Math.min(due[good], 12)) value += (n * price) / 100;
  }
  if (!value) return 0;
  // Small change can wait, unless there is nothing better to do.
  return (value < 80 && !held ? value * 0.2 : value) / (away * 1.6 + 25);
}
