import type { Command, View } from '../../../src/games/belt-foundry/shared';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { decide, type Mind } from '../../../src/games/belt-foundry/core/rivals';
import { PACE } from '../../../src/games/belt-foundry/core/rivals/purse';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';

/**
 * Leads rivals from outside of the match and writes down every order: how many, which of them came to nothing, and
 * which had to wait because there were none left. What waits is found by asking the same rival at the same look what it
 * would order if it could give any number. Leading them from here changes nothing in how they play.
 */
export interface OrderReport {
  /** Orders by kind, and in each minute. */
  by: Record<string, number>;
  minutes: number[];
  /** Most in any look, and the ones that the game turned down. */
  most: number;
  refused: Record<string, number>;
  /**
   * Orders for nothing, replaced within a minute: a recipe before one batch of it had begun, a filter, and a way to
   * somewhere that the ship was still on.
   */
  vain: { recipe: number; filter: number; way: number };
  /** Orders that had to wait and were given later, those it did not want any more by then, and how long that took in ticks. */
  waited: { given: number; dropped: number; ticks: number; longest: number };
  /** The most orders that waited at the same moment. */
  waiting: number;
  /** The same for orders to attack, to run home and to get a ship ready while it fights. */
  fight: { given: number; dropped: number; ticks: number; longest: number };
  /** How long orders of each kind waited in all, and the longest time, in ticks. */
  kinds: Record<string, { n: number; ticks: number; longest: number; inFight: number }>;
  /** Milliseconds for one look. */
  looks: number;
  ms: number;
}
const WAYS = new Set<Command['type']>(['move', 'mine', 'visitDepot', 'attack', 'stop']);
const keyOf = (c: Command) => [c.type, 'ship' in c ? c.ship : '', 'module' in c && !WAYS.has(c.type) ? c.module : '', 'good' in c && c.type === 'placeOrder' ? c.side + c.good : ''].join(' ');
/** A new way for a ship is the same wish as another one a moment ago. */
const wishOf = (c: Command) => (WAYS.has(c.type) ? 'way ' + ('ship' in c ? c.ship : '') : keyOf(c));

export class Orders {
  readonly out: OrderReport[];
  private readonly recipes = new Map<string, number>();
  private readonly filters = new Map<string, number>();
  private readonly ways = new Map<string, number>();
  private readonly waits: Map<string, { since: number; fight: boolean; kind: string }>[];
  constructor(seats: number) {
    this.out = Array.from({ length: seats }, () => ({ by: {}, minutes: [], most: 0, refused: {}, vain: { recipe: 0, filter: 0, way: 0 }, waited: { given: 0, dropped: 0, ticks: 0, longest: 0 }, fight: { given: 0, dropped: 0, ticks: 0, longest: 0 }, waiting: 0, kinds: {}, looks: 0, ms: 0 }));
    this.waits = Array.from({ length: seats }, () => new Map());
  }

  /** One look of one rival, when it is its turn. */
  lead(state: State, seat: number, view: View, mind: Mind) {
    const out = this.out[seat];
    if (PACE.each) this.wishes(state, seat, view, structuredClone(mind));
    const from = performance.now();
    const list = decide(view, mind);
    out.ms += performance.now() - from;
    out.looks++;
    out.most = Math.max(out.most, list.length);
    const minute = Math.floor(state.tick / 600);
    for (const c of list) {
      const wait = this.waits[seat].get(wishOf(c));
      if (wait) this.over(seat, wishOf(c), state.tick, 'given');
      this.vain(state, seat, c);
      out.by[c.type] = (out.by[c.type] ?? 0) + 1;
      out.minutes[minute] = (out.minutes[minute] ?? 0) + 1;
      const answer = perform(state, seat, c);
      if (!answer.ok) out.refused[c.type + ' ' + answer.code] = (out.refused[c.type + ' ' + answer.code] ?? 0) + 1;
      if (c.type === 'refit') mind.blocked = answer.ok ? 0 : answer.code === 'obstructed' ? mind.blocked + 1 : mind.blocked;
      if (c.type !== 'buildShip') continue;
      if (answer.ok) Object.assign(mind, { guards: mind.guards + 1, laid: state.tick, tries: 0 });
      else mind.tries++;
    }
    out.waiting = Math.max(out.waiting, this.waits[seat].size);
    for (let i = 0; i <= minute; i++) out.minutes[i] ??= 0;
  }

  private wishes(state: State, seat: number, view: View, mind: Mind) {
    const { each } = PACE;
    PACE.each = 0;
    let all: Command[];
    try {
      all = decide(view, mind);
    } finally {
      PACE.each = each;
    }
    const danger = !!mind.war || mind.errand.kind === 'home';
    const now = new Set(all.map(wishOf));
    for (const key of [...this.waits[seat].keys()]) if (!now.has(key)) this.over(seat, key, state.tick, 'dropped');
    for (const c of all) if (!this.waits[seat].has(wishOf(c))) this.waits[seat].set(wishOf(c), { since: state.tick, kind: c.type, fight: danger && (WAYS.has(c.type) || c.type === 'setActive' || c.type === 'setPriority') });
  }
  private over(seat: number, key: string, tick: number, how: 'given' | 'dropped') {
    const { since, fight, kind } = this.waits[seat].get(key)!;
    this.waits[seat].delete(key);
    if (tick === since) return;
    const all = (this.out[seat].kinds[kind] ??= { n: 0, ticks: 0, longest: 0, inFight: 0 });
    Object.assign(all, { n: all.n + 1, ticks: all.ticks + tick - since, longest: Math.max(all.longest, tick - since), inFight: all.inFight + (fight ? 1 : 0) });
    for (const sum of [this.out[seat].waited, ...(fight ? [this.out[seat].fight] : [])]) {
      sum[how]++;
      sum.ticks += tick - since;
      sum.longest = Math.max(sum.longest, tick - since);
    }
  }

  private vain(state: State, seat: number, c: Command) {
    const { vain } = this.out[seat];
    const again = (map: Map<string, number>, key: string) => {
      const was = map.get(key);
      map.set(key, state.tick);
      return was !== undefined && state.tick - was < 600;
    };
    const hull: Hull | undefined = 'ship' in c ? state.hulls.find((h) => h.id === c.ship) : undefined;
    if (!hull) return;
    if (c.type === 'setRecipe') {
      const fab = hull.parts.find((p) => p.id === c.module)?.fab;
      // The counter of finished units begins at nothing with every recipe.
      const idle = !!fab && !fab.left && !fab.recent.some((n) => n);
      if (again(this.recipes, seat + ' ' + c.module) && idle) vain.recipe++;
    } else if (c.type === 'setStorage') {
      if (again(this.filters, seat + ' ' + c.module)) vain.filter++;
    } else if (WAYS.has(c.type)) {
      const under = hull.route.length > 0;
      if (again(this.ways, seat + ' ' + hull.id) && under) vain.way++;
    }
  }
}
