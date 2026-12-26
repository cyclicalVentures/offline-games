import { CELL, GOODS, PROJECT, RAW, RECIPES, bomOf, distance, type Good, type MadeGood, type RawGood, type Stock, type View } from '../../../src/games/belt-foundry/shared';
import { shapeOf } from '../../../src/games/belt-foundry/core/physics';
import { bag, pour, type Bag } from '../../../src/games/belt-foundry/core/bag';
import { planOf } from '../../../src/games/belt-foundry/core/hull';
import { insideOf } from '../../../src/games/belt-foundry/core/industry';
import * as first from '../../../src/games/belt-foundry/core/rivals/first/survey';
import { survey, type Mind } from '../../../src/games/belt-foundry/core/rivals/survey';
import { oreIn } from '../../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, Rock, State } from '../../../src/games/belt-foundry/core/state';

/**
 * Follows ore from where a company got it to the module it ends up in, and writes down what was missing, for how long
 * and where it came from in the end. Watches from outside and changes nothing.
 */

/** What one company may do: dig at home only, that and trade at the depot, or everything. */
export type Arm = 'A' | 'B' | 'C';

/**
 * The view of somebody who stays at home: rocks and loose goods outside of its start are not in it, and there is
 * nothing left to look for. All else is as it is.
 */
export function atHome(view: View): View {
  const { x, y, radius } = view.map.zones[view.seat];
  const inside = <T extends { x: number; y: number }>(list: Record<number, T>) =>
    Object.fromEntries(Object.entries(list).filter(([, p]) => distance(p.x, p.y, x, y) <= radius)) as Record<number, T>;
  const fog = { ...view.map.fog, seen: view.map.fog.seen.map((line) => '1'.repeat(line.length)) };
  return { ...view, rocks: inside(view.rocks), piles: inside(view.piles), map: { ...view.map, fog } };
}

/** Where ore came from: the first ship, a rock at home, at somebody else's start or outside, a wreck, other people's ships, the market maker, other traders, other companies. */
export const SOURCES = ['start', 'home', 'theirs', 'outside', 'wreck', 'fight', 'maker', 'traders', 'companies'] as const;
export type Source = (typeof SOURCES)[number];
type BySource = Record<Source, number>;
const none = (): BySource => Object.fromEntries(SOURCES.map((s) => [s, 0])) as BySource;

/** Ore in one unit of every good, all batches full. */
export const ORE_IN: Record<Good, Record<RawGood, number>> = (() => {
  const known = new Map<Good, Record<RawGood, number>>();
  const of = (g: Good): Record<RawGood, number> => {
    const old = known.get(g);
    if (old) return old;
    const sum = Object.fromEntries(RAW.map((r) => [r, r === g ? 1 : 0])) as Record<RawGood, number>;
    const recipe = RECIPES[g as MadeGood];
    if (recipe) for (const [i, n] of Object.entries(recipe.inputs) as [Good, number][]) for (const r of RAW) sum[r] += (n * of(i)[r]) / recipe.output;
    known.set(g, sum);
    return sum;
  };
  return Object.fromEntries(GOODS.map((g) => [g, of(g)])) as Record<Good, Record<RawGood, number>>;
})();
const oreOf = (bill: Stock, r: RawGood) => (Object.entries(bill) as [Good, number][]).reduce((n, [g, k]) => n + k * ORE_IN[g][r], 0);

/** Something the next two steps need more of than there is at home, now or ever. */
export interface Lack {
  good: RawGood;
  /** For which step, how much, from when to when. Null when it never came. */
  step: string;
  n: number;
  from: number;
  to: number | null;
  /** Where ore of that kind came from meanwhile. */
  by: Partial<BySource>;
  /** When it began: units with the market makers, units others had bought and had dug away from their homes by then. */
  maker: number;
  bought: number;
  dug: number;
}
export interface Trade {
  side: 'buy' | 'sell';
  good: Good;
  with: 'maker' | 'traders' | 'companies' | 'contract';
  n: number;
  cash: number;
}
export interface Supply {
  seats: {
    lacks: Lack[];
    /** All ore that came in, by kind and by source, and the same for what went into modules of the project. */
    got: Record<RawGood, BySource>;
    project: Record<RawGood, BySource>;
    trades: Trade[];
    cash: number;
    /** Most stellium it had at one time, with what is in modules of the project. */
    stellium: number;
  }[];
  /** Every minute: the best offer and the units with the market makers. Null when nobody offers any. */
  prices: Partial<Record<Good, [price: number | null, stock: number][]>>;
  /** When the market makers had none of a good left for the first time. */
  out: Partial<Record<Good, number>>;
  /** Rocks with stellium: how much there was, where, who dug how much of it, and who set off for it. */
  rare: { rock: number; ore: number; place: 'home' | 'outside'; drifted: boolean; dug: Record<number, number>; wanted: number[] }[];
}
/** Goods whose price is written down. */
const PRICED: readonly Good[] = ['stellium', 'iron', 'copper', 'silica', 'ice', 'carbon', 'steel', 'truss', 'control', 'motor', 'battery', 'radar', 'exchanger', 'core', 'nav'];

type Origin = { of: 'rock'; rock: number; x: number; y: number; wreck: boolean } | { of: 'ship'; owner: number };
interface Load {
  good: number;
  n: number;
  x: number;
  y: number;
  origin: Origin;
}

export class Supplies {
  readonly out: Supply;
  private piles = new Map<number, Load>();
  private rocks = new Map<number, Pick<Rock, 'x' | 'y' | 'kind'> & { radius: number; drilled: boolean }>();
  private fills: number[] | null = null;
  /** What a company has aboard and at the depot, by where it came from, and what came in since the last count. */
  private pool: Record<RawGood, BySource>[];
  private news: Record<RawGood, BySource>[];
  private done: Set<number>[];
  /** Units of each good that each company has bought, and has dug away from home, so far. */
  private taken: { bought: Bag; dug: Bag }[];
  /** What it had got of a good when it began to lack it. */
  private before = new Map<Lack, BySource>();
  /** `views` gives the view that a seat decides on, if that is not the usual one. */
  constructor(
    seats: number,
    private readonly views: (state: State, seat: number) => View = viewFor,
  ) {
    const each = <T>(f: () => T) => Array.from({ length: seats }, f);
    const sheet = () => Object.fromEntries(RAW.map((r) => [r, none()])) as Record<RawGood, BySource>;
    this.pool = each(sheet);
    this.news = each(sheet);
    this.done = each(() => new Set());
    this.taken = each(() => ({ bought: bag(), dug: bag() }));
    this.out = { seats: each(() => ({ lacks: [], got: sheet(), project: sheet(), trades: [], cash: 0, stellium: 0 })), prices: {}, out: {}, rare: [] };
  }

  /** Before every step. */
  look(state: State) {
    if (!this.fills) {
      this.fills = state.accounts.map((a) => a.nextFill - 1);
      state.corps.forEach((_, seat) => {
        const held = this.held(state, seat);
        for (const r of RAW) this.pool[seat][r].start = held[r];
      });
    }
    this.loose(state);
    this.trades(state, this.fills);
    if (state.tick % 600 === 0) this.price(state);
    for (const good of PRICED) if (this.out.out[good] === undefined && this.out.prices[good]![0][1] && !this.stock(state, good)) this.out.out[good] = state.tick;
    if (state.tick % 20 === 0) this.rare(state);
    if (state.tick % 50 === 0) state.corps.forEach((_, seat) => this.count(state, seat));
    if (state.tick % 100 === 0) state.corps.forEach((_, seat) => this.lacking(state, seat));
  }

  private stock(state: State, good: Good) {
    const g = GOODS.indexOf(good);
    return state.accounts.reduce((n, a) => n + (a.kind === 'maker' ? a.stock.reduce((k, here) => k + here[g], 0) : 0), 0);
  }
  private place(state: State, seat: number, at: { x: number; y: number }): 'home' | 'theirs' | 'outside' {
    const zone = state.world.zones.findIndex((z) => distance(z.x, z.y, at.x, at.y) <= z.radius);
    return zone < 0 ? 'outside' : zone === seat ? 'home' : 'theirs';
  }
  private take(seat: number, good: number, n: number, source: Source) {
    for (const r of RAW) {
      const ore = n * ORE_IN[GOODS[good]][r];
      this.news[seat][r][source] += ore;
      this.out.seats[seat].got[r][source] += ore;
    }
  }

  /** Loose goods: what is new and where it came from, and what somebody picked up. */
  private loose(state: State) {
    const now = new Map<number, Load>();
    for (const p of state.piles) {
      const load = this.piles.get(p.id) ?? { good: p.good, n: p.n, x: p.x, y: p.y, origin: this.origin(state, p) };
      if (p.n < load.n) this.picked(state, load, load.n - p.n);
      now.set(p.id, Object.assign(load, { n: p.n, x: p.x, y: p.y }));
    }
    for (const [id, load] of this.piles) if (!now.has(id)) this.picked(state, load, load.n);
    this.piles = now;
    // A rock that is gone by the time its last chips are seen is still known from the step before.
    const drilled = new Set(state.hulls.flatMap((h) => h.parts.flatMap((p) => (p.type === 'drill' && p.dig ? [p.dig.rock] : []))));
    this.rocks = new Map(state.rocks.map((r) => [r.id, { x: r.x, y: r.y, radius: shapeOf(r).radius, kind: r.kind, drilled: drilled.has(r.id) }]));
  }
  /** What a drill cuts out of a rock begins there. Everything else fell out of a ship or was let go. */
  private origin(state: State, { from }: { from: { x: number; y: number } }): Origin {
    const by = <T extends { x: number; y: number; radius: number }>(list: Iterable<T>) => [...list].map((r) => ({ r, d: distance(r.x, r.y, from.x, from.y) - r.radius })).sort((x, y) => x.d - y.d)[0];
    const rock = by([...this.rocks].filter(([, r]) => r.drilled).map(([id, r]) => ({ ...r, id })));
    if (rock && rock.d <= 2 * CELL) return { of: 'rock', rock: rock.r.id, x: rock.r.x, y: rock.r.y, wreck: rock.r.kind !== 'asteroid' };
    return { of: 'ship', owner: by(state.hulls.filter((h) => h.parts.length).map((h: Hull) => ({ x: h.x, y: h.y, owner: h.owner, radius: planOf(h).radius })))?.r.owner ?? -1 };
  }
  private picked(state: State, { good, x, y, origin }: Load, n: number) {
    let seat = -1,
      least = 150 * CELL;
    for (const h of state.hulls) {
      const d = distance(h.x, h.y, x, y);
      if (h.parts.length && d < least) [seat, least] = [h.owner, d];
    }
    if (seat < 0 || seat >= this.pool.length) return;
    // What it dropped itself was its own before.
    if (origin.of === 'ship') {
      if (origin.owner !== seat) this.take(seat, good, n, 'fight');
      return;
    }
    const place = this.place(state, seat, origin);
    this.take(seat, good, n, origin.wreck ? 'wreck' : place);
    if (place !== 'home') this.taken[seat].dug[good] += n;
    const rare = this.out.rare.find((r) => r.rock === origin.rock);
    if (rare && GOODS[good] === 'stellium') rare.dug[seat] = (rare.dug[seat] ?? 0) + n;
  }

  private trades(state: State, seen: number[]) {
    const fresh = state.accounts.map((a, i) => a.fills.filter((f) => f.id > seen[i]));
    this.fills = state.accounts.map((a) => a.nextFill - 1);
    state.corps.forEach((_, seat) => {
      for (const f of fresh[seat]) {
        const other = fresh.findIndex((list, i) => i !== seat && list.some((o) => o.tick === f.tick && o.good === f.good && o.price === f.price && o.qty === f.qty && o.side !== f.side));
        // Buyers from outside keep no list of their trades.
        const kind = other < 0 ? 'institution' : state.accounts[other].kind;
        const partner: Trade['with'] = kind === 'maker' ? 'maker' : kind === 'quant' ? 'traders' : kind === 'corp' ? 'companies' : 'contract';
        const good = GOODS[f.good];
        const { trades } = this.out.seats[seat];
        let sum = trades.find((t) => t.side === f.side && t.good === good && t.with === partner);
        if (!sum) trades.push((sum = { side: f.side, good, with: partner, n: 0, cash: 0 }));
        sum.n += f.qty;
        sum.cash += f.qty * f.price;
        if (f.side !== 'buy') continue;
        this.taken[seat].bought[f.good] += f.qty;
        this.take(seat, f.good, f.qty, partner === 'contract' ? 'traders' : partner);
      }
    });
  }

  /** Ore in everything it has that is not in a module yet. */
  private held(state: State, seat: number): Record<RawGood, number> {
    const all = bag();
    for (const h of state.hulls)
      if (h.owner === seat) {
        for (const p of h.parts) insideOf(p, all);
        for (const g of h.ghosts) pour(all, g.made);
      }
    for (const b of state.corps[seat].bots) if (b.n) all[b.good!] += b.n;
    for (const here of state.accounts[seat].stock) pour(all, here);
    return Object.fromEntries(RAW.map((r) => [r, all.reduce((n, k, g) => n + k * ORE_IN[GOODS[g]][r], 0)])) as Record<RawGood, number>;
  }
  private count(state: State, seat: number) {
    const pool = this.pool[seat],
      news = this.news[seat],
      out = this.out.seats[seat];
    const held = this.held(state, seat);
    const parts = state.hulls.filter((h) => h.owner === seat).flatMap((h) => h.parts.filter((p) => PROJECT.includes(p.type as never)));
    const fresh = parts.filter((p) => !this.done[seat].has(p.id));
    for (const r of RAW) {
      let sum = 0;
      for (const s of SOURCES) {
        pool[r][s] += news[r][s];
        news[r][s] = 0;
        sum += pool[r][s];
      }
      if (!sum) continue;
      // Whatever is built takes from all of it alike.
      const n = fresh.reduce((a, p) => a + oreOf(bomOf(p.type, state.project) as Stock, r), 0);
      for (const s of SOURCES) {
        out.project[r][s] += (n * pool[r][s]) / sum;
        pool[r][s] *= held[r] / sum;
      }
    }
    for (const p of fresh) this.done[seat].add(p.id);
    const inside = parts.reduce((n, p) => n + oreOf(bomOf(p.type, state.project) as Stock, 'stellium'), 0);
    out.stellium = Math.max(out.stellium, Math.round(held.stellium + inside));
    out.cash = state.accounts[seat].cash;
  }

  private lacking(state: State, seat: number) {
    const { lacks, got } = this.out.seats[seat];
    const mind = state.corps[seat].mind as Mind | null;
    if (!mind || state.corps[seat].conceded) return;
    const look = ('brain' in mind ? survey : first.survey) as typeof survey;
    const s = look(this.views(state, seat), structuredClone(mind));
    if (!s) return;
    const home = bag();
    for (const r of state.rocks) if (this.place(state, seat, r) === 'home') oreIn(r, home);
    for (const l of lacks) {
      if (l.to !== null || s.soon[l.good]) continue;
      l.to = state.tick;
      l.by = {};
      const before = this.before.get(l)!;
      for (const k of SOURCES) {
        const more = Math.round(got[l.good][k] - before[k]);
        if (more > 0) l.by[k] = more;
      }
    }
    for (const good of RAW) {
      const n = s.soon[good] ?? 0;
      const g = GOODS.indexOf(good);
      if (n <= home[g]) continue;
      const [old] = lacks.filter((l) => l.good === good).slice(-1);
      // A plan that changes its mind for a moment has not found any.
      if (old && (old.to === null || state.tick - old.to < 1200)) {
        old.to = null;
        continue;
      }
      const others = this.taken.filter((_, i) => i !== seat);
      const lack: Lack = { good, step: s.steps[0]?.step.name ?? '', n, from: state.tick, to: null, by: {}, maker: this.stock(state, good), bought: others.reduce((a, t) => a + t.bought[g], 0), dug: others.reduce((a, t) => a + t.dug[g], 0) };
      this.before.set(lack, { ...got[good] });
      lacks.push(lack);
    }
  }

  private rare(state: State) {
    const g = GOODS.indexOf('stellium');
    for (const r of state.rocks) {
      if (this.out.rare.some((x) => x.rock === r.id)) continue;
      const ore = oreIn(r)[g];
      if (ore) this.out.rare.push({ rock: r.id, ore, place: 'outside', drifted: state.tick > 0, dug: {}, wanted: [] });
    }
    for (const x of this.out.rare) {
      const r = state.rocks.find((o) => o.id === x.rock);
      if (r) x.place = state.world.zones.some((z) => distance(z.x, z.y, r.x, r.y) <= z.radius) ? 'home' : 'outside';
      state.corps.forEach((c, seat) => {
        const errand = (c.mind as Mind | null)?.errand;
        if (errand?.kind === 'mine' && errand.target === x.rock && !x.wanted.includes(seat)) x.wanted.push(seat);
      });
    }
  }
  private price(state: State) {
    for (const good of PRICED) (this.out.prices[good] ??= []).push([state.books[GOODS.indexOf(good)].asks[0]?.limit ?? null, this.stock(state, good)]);
  }

  end(state: State): Supply {
    state.corps.forEach((_, seat) => {
      this.count(state, seat);
      const s = this.out.seats[seat];
      for (const sheet of [s.got, s.project]) for (const r of RAW) for (const k of SOURCES) sheet[r][k] = Math.round(sheet[r][k] * 10) / 10;
    });
    return this.out;
  }
}
