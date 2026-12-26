import { CELL, GOODS, MODULES, PROJECT, RAW, bomOf, distance, expand, units, type Good, type ModuleDef, type ModuleType } from '../../../src/games/belt-foundry/shared';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';

/**
 * What a fight brought whoever picked it and what it cost them, in units of ore. Read from the state, which no rival
 * can do. Goods count as brought in when a bot picks them up near the place of the fight, up to two minutes after it.
 */
export interface Account {
  /** Place in the match when it began, 1 for the company that is furthest: whoever picked the fight, and the other. */
  rank: number;
  theirRank: number;
  /** What the other one had aboard, and what of it all floated about at the end of the fight. */
  aboard: number;
  adrift: number;
  /** What its bots picked up, and how many units that were. */
  got: number;
  units: number;
  /** Rooms and steel for the guns that it lost, and what the other one lost, rooms without what was in them. */
  lost: number;
  steel: number;
  theirs: number;
  /** Seconds from the decision until its bots had picked up the last of it. */
  seconds: number;
}
const AFTER = 1200;
const NEAR = 90 * CELL;
const IN_ORE = GOODS.map((g) => units(expand({ [g]: 12 }).raw) / 12);
const oreOf = (type: ModuleType, state: State) => (Object.entries(bomOf(type, state.project)) as [Good, number][]).reduce((n, [g, k]) => n + k * IN_ORE[GOODS.indexOf(g)], 0);
const steelOf = (type: ModuleType) => (MODULES[type] as ModuleDef).weapon?.steel ?? 0;

interface Open {
  out: Account;
  seat: number;
  other: number;
  ship: number;
  x: number;
  y: number;
  begin: number;
  /** Ticks after which nothing counts any more, once the fight is over. */
  end: number | null;
}
export class Spoils {
  private open: Open[] = [];
  private event = 0;
  private shots = new Set<number>();
  /** When each bot began to pick up what it picked up last. */
  private readonly picked = new Map<number, number>();

  /** How far each company is: the project first, and the ore in its rooms after that. */
  private ranks(state: State): number[] {
    const far = state.corps.map((_, seat) => {
      const parts = state.hulls.filter((h) => h.owner === seat).flatMap((h) => h.parts);
      const project = PROJECT.filter((t) => parts.some((p) => p.type === t)).length;
      return project * 1e6 + parts.reduce((n, p) => n + oreOf(p.type, state), 0);
    });
    return far.map((x) => 1 + far.filter((y) => y > x).length);
  }

  begin(state: State, mine: Hull, other: Hull): Account {
    const ranks = this.ranks(state);
    let aboard = 0;
    for (const p of other.parts) for (const stack of p.store ?? []) if (stack) aboard += stack[1] * IN_ORE[stack[0]];
    const out: Account = { rank: ranks[mine.owner], theirRank: ranks[other.owner], aboard: Math.round(aboard), adrift: 0, got: 0, units: 0, lost: 0, steel: 0, theirs: 0, seconds: 0 };
    // Another fight ends the time in which the last one can still bring something.
    this.open = this.open.filter((o) => o.seat !== mine.owner);
    this.open.push({ out, seat: mine.owner, other: other.owner, ship: mine.id, x: other.x, y: other.y, begin: state.tick, end: null });
    return out;
  }
  over(state: State, seat: number) {
    const o = this.open.find((o) => o.seat === seat && o.end === null);
    if (!o) return;
    o.end = state.tick + AFTER;
    o.out.seconds = (state.tick - o.begin) / 10;
    o.out.adrift = Math.round(state.piles.reduce((n, p) => n + (distance(p.x, p.y, o.x, o.y) < NEAR ? p.n * IN_ORE[p.good] : 0), 0));
  }

  /** Before every step. */
  look(state: State) {
    this.open = this.open.filter((o) => o.end === null || state.tick < o.end);
    for (const e of state.events?.list ?? []) {
      if (e.id <= this.event) continue;
      this.event = e.id;
      if (e.what !== 'destroyed') continue;
      for (const o of this.open) {
        const ore = Math.round(oreOf(e.type, state));
        if (e.owner === o.seat) o.out.lost += ore;
        else if (e.owner === o.other) o.out.theirs += ore;
      }
    }
    for (const s of state.shots) {
      if (this.shots.has(s.id)) continue;
      this.shots.add(s.id);
      for (const o of this.open) if (s.owner === o.seat) o.out.steel += steelOf(s.weapon) * IN_ORE[GOODS.indexOf('steel')];
    }
    if (this.shots.size > 5000) this.shots = new Set([...this.shots].slice(-1000));
    for (const o of this.open) {
      const ship = state.hulls.find((h) => h.id === o.ship);
      if (!ship) continue;
      const target = o.end === null ? state.hulls.find((h) => h.owner === o.other && h.parts.length && distance(h.x, h.y, ship.x, ship.y) < NEAR) : null;
      if (target) Object.assign(o, { x: target.x, y: target.y });
      const digs = ship.parts.some((p) => p.dig);
      for (const bot of state.corps[o.seat].bots) {
        const { act, job } = bot;
        if (bot.home !== o.ship || act?.do !== 'pickUp' || act.good === null || act.start < o.begin || this.picked.get(bot.id) === act.start) continue;
        this.picked.set(bot.id, act.start);
        if (!job?.from || typeof job.from === 'string' || !('pile' in job.from)) continue;
        // What its own drill knocks off is not booty.
        if (digs && act.good < RAW.length) continue;
        if (distance(ship.x, ship.y, o.x, o.y) > NEAR * 1.5) continue;
        o.out.got += act.n * IN_ORE[act.good];
        o.out.units += act.n;
        o.out.seconds = (state.tick - o.begin) / 10;
      }
    }
  }
}
