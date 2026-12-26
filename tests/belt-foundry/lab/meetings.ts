import { CELL, MODULES, PROJECT, distance, flightTime, isProtected, type ModuleDef, type ShipView } from '../../../src/games/belt-foundry/shared';
import { total } from '../../../src/games/belt-foundry/core/bag';
import { defOf, planOf, steerable, working } from '../../../src/games/belt-foundry/core/hull';
import { foresee } from '../../../src/games/belt-foundry/core/rivals/foresee';
import { oreIn } from '../../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, Rock, State } from '../../../src/games/belt-foundry/core/state';

/**
 * Watches a match from outside and writes down where companies meet: shots, separate fights, ore away from home,
 * deposits that two of them want, what happens around a leader, retreats, and what a quiet player gets to see.
 * It changes nothing and nobody in the match knows of it.
 */

/** Two companies have a new fight when they have not shot at each other for this long. */
export const PAUSE = 600;
/** Two companies want the same deposit when both are there within this long, and it is another time after twice that. */
export const TOGETHER = 1800;
/** Rocks this far apart are one deposit, and an armed ship this far off is there. */
const PLACE = 60 * CELL;
const CLOSE = 80 * CELL;
/** This near to the leader somebody has come. */
const CAME = 150 * CELL;
/** Rooms it needs at least of the other's strength before it could have come. */
const COULD = 0.1;

export interface Meeting {
  /** Who fired first, and at whom. */
  a: number;
  b: number;
  from: number;
  to: number;
  shots: [number, number];
  lost: [number, number];
  /** How long the one that was shot at had seen the other before, in ticks. -1 when not at all. */
  warned: number;
}
export interface Dispute {
  /** Who was there first. */
  a: number;
  b: number;
  from: number;
  to: number;
  x: number;
  y: number;
  /** One of the two came with guns and did not dig. */
  guards: boolean;
  shots: number;
  /** Who went away under fire while the other one stayed, and whether that one dug there within 5 minutes. */
  drivenOff: number | null;
  tookOver: boolean;
}
export interface Leader {
  seat: number;
  /** When it had two of the three modules of the project. */
  from: number;
  /** When the first armed ship of somebody else came near it, and when somebody first shot at it, or null. */
  came: number | null;
  shot: number | null;
  /** Ticks until the end in which it could be shot at, and in which somebody near enough and strong enough was not there. */
  open: number;
  could: number;
  /** Modules of the project it lost from then on, whether it won, and how long the match went on. */
  lost: number;
  won: boolean;
  left: number;
}
export interface Contacts {
  /** Shots fired, rooms and ships lost by each seat. */
  shots: number[];
  rooms: number[];
  ships: number[];
  firstShot: number | null;
  fights: Meeting[];
  /** Ore dug by each seat: near its own start, near somebody else's, and elsewhere. */
  dug: { home: number; theirs: number; away: number }[];
  disputes: Dispute[];
  leaders: Leader[];
  /** Times it went home under fire, and how often that ship still flew two minutes later. */
  retreats: { began: number; saved: number }[];
  /** Where the ship stood that won: in its own start, in somebody else's, at a station, or where anybody may shoot. */
  finish: 'home' | 'theirs' | 'station' | 'open' | null;
  /** For each seat: how often another ship came into its sight, when first, and the share of the time one was. */
  seen: { times: number; first: number | null; share: number }[];
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => distance(a.x, a.y, b.x, b.y);
const ore = (rock: Rock) => total(oreIn(rock));
const last = <T>(list: readonly T[], is: (x: T) => boolean) => [...list].reverse().find(is);

export class Meetings {
  readonly out: Contacts;
  private shot = 0;
  private event = 0;
  /** Units in the rocks that somebody digs at, and who did since the last look. */
  private rocks = new Map<number, { ore: number; by: Map<number, number> }>();
  /** When each seat was last at a place, digging or with guns. */
  private there: { seat: number; x: number; y: number; tick: number; dug: boolean }[] = [];
  private flying: Map<number, number>[] = [];
  private fled: { seat: number; ship: number; tick: number }[] = [];
  private wasHome: boolean[] = [];
  private sight: Map<number, { since: number; last: number }>[] = [];
  private hit: number[] = [];
  private looks = 0;
  constructor(private readonly seats: number) {
    const each = <T>(f: () => T) => Array.from({ length: seats }, f);
    this.out = { shots: each(() => 0), rooms: each(() => 0), ships: each(() => 0), firstShot: null, fights: [], dug: each(() => ({ home: 0, theirs: 0, away: 0 })), disputes: [], leaders: [], retreats: each(() => ({ began: 0, saved: 0 })), seen: each(() => ({ times: 0, first: null, share: 0 })), finish: null };
    this.flying = each(() => new Map());
    this.sight = each(() => new Map());
    this.wasHome = each(() => false);
    this.hit = each(() => -1e9);
  }

  /** Before every step. */
  look(state: State) {
    this.fighting(state);
    if (state.tick % 10 === 0) this.slowly(state);
    if (state.tick % 50 === 0) this.digging(state);
    if (state.tick % 100 === 0) this.leading(state);
  }

  private fighting(state: State) {
    const { out } = this;
    for (const s of state.shots) {
      if (s.id <= this.shot) continue;
      this.shot = Math.max(this.shot, s.id);
      if (!(MODULES[s.weapon] as ModuleDef).weapon?.damage) continue;
      const b = state.hulls.find((h) => h.id === s.target.hull)?.owner;
      if (b === undefined || b === s.owner) continue;
      out.firstShot ??= state.tick;
      out.shots[s.owner]++;
      this.hit[b] = state.tick;
      let fight = last(out.fights, (f) => (f.a === s.owner && f.b === b) || (f.a === b && f.b === s.owner));
      if (!fight || state.tick - fight.to > PAUSE) {
        const known = this.sight[b].get(s.from.hull);
        fight = { a: s.owner, b, from: state.tick, to: state.tick, shots: [0, 0], lost: [0, 0], warned: known && state.tick - known.last <= 20 ? state.tick - known.since : -1 };
        out.fights.push(fight);
      }
      fight.to = state.tick;
      fight.shots[fight.a === s.owner ? 0 : 1]++;
      for (const l of out.leaders) if (l.seat === b) l.shot ??= state.tick;
    }
    for (const e of state.events?.list ?? []) {
      if (e.id <= this.event) continue;
      this.event = e.id;
      if (e.what !== 'destroyed') continue;
      out.rooms[e.owner]++;
      for (const f of out.fights) if (state.tick - f.to <= 300 && (f.a === e.owner || f.b === e.owner)) f.lost[f.a === e.owner ? 0 : 1]++;
      if (PROJECT.includes(e.type as never)) for (const l of out.leaders) if (l.seat === e.owner) l.lost++;
    }
  }

  private slowly(state: State) {
    const { out } = this;
    this.looks++;
    state.corps.forEach((corp, seat) => {
      // Ships that flew and do not any more.
      const now = new Set(state.hulls.filter((h) => h.owner === seat && !h.foundation && steerable(h)).map((h) => h.id));
      for (const id of now) this.flying[seat].set(id, state.tick);
      for (const [id, tick] of this.flying[seat])
        if (!now.has(id) && state.tick - tick >= 600) {
          this.flying[seat].delete(id);
          if (this.hit[seat] > tick - 1200) out.ships[seat]++;
        }
      // Away from a fight, for a rival by what it says it does.
      const mind = corp.mind as { ship: number; errand: { kind: string } } | null;
      const home = mind?.errand.kind === 'home';
      if (home && !this.wasHome[seat] && state.tick - this.hit[seat] < 300) {
        out.retreats[seat].began++;
        this.fled.push({ seat, ship: mind!.ship, tick: state.tick });
      }
      this.wasHome[seat] = home;
      // What it has in sight.
      const sight = this.sight[seat];
      let any = false;
      for (const c of corp.contacts) {
        if (!c.live) continue;
        any = true;
        const old = sight.get(c.hull);
        if (old && state.tick - old.last <= PAUSE) old.last = state.tick;
        else {
          sight.set(c.hull, { since: state.tick, last: state.tick });
          out.seen[seat].times++;
          out.seen[seat].first ??= state.tick;
        }
      }
      if (any) out.seen[seat].share++;
    });
    for (const f of this.fled.filter((f) => state.tick - f.tick >= 1200)) {
      this.fled.splice(this.fled.indexOf(f), 1);
      const ship = state.hulls.find((h) => h.id === f.ship);
      if (ship && steerable(ship)) out.retreats[f.seat].saved++;
    }
  }

  private digging(state: State) {
    const { out } = this;
    const { tick, world } = state;
    this.there = this.there.filter((t) => tick - t.tick <= TOGETHER);
    const now: typeof this.there = [];
    for (const [id, was] of this.rocks) {
      const rock = state.rocks.find((r) => r.id === id);
      const left = rock ? ore(rock) : 0;
      const all = [...was.by.values()].reduce((a, b) => a + b, 0);
      const place = rock ?? null;
      for (const [seat, share] of was.by) {
        const n = ((was.ore - left) * share) / all;
        const zone = place && world.zones.findIndex((z) => near(z, place) <= z.radius + 25 * CELL);
        const kind = zone === null || zone < 0 ? 'away' : zone === seat ? 'home' : 'theirs';
        out.dug[seat][kind] += n;
      }
    }
    this.rocks.clear();
    for (const hull of state.hulls) {
      if (!hull.parts.length) continue;
      const seat = hull.owner;
      for (const part of hull.parts) {
        if (part.type !== 'drill' || !part.dig) continue;
        const rock = state.rocks.find((r) => r.id === part.dig!.rock);
        if (!rock) continue;
        const r = this.rocks.get(rock.id) ?? { ore: ore(rock), by: new Map<number, number>() };
        r.by.set(seat, (r.by.get(seat) ?? 0) + 1);
        this.rocks.set(rock.id, r);
        if (!now.some((t) => t.seat === seat && t.dug)) now.push({ seat, x: rock.x, y: rock.y, tick, dug: true });
      }
      if (!now.some((t) => t.seat === seat && t.dug) && !hull.route.length && planOf(hull).guns.some((g) => g.type !== 'beam' && working(g)) && !isProtected(this.map(state), hull)) now.push({ seat, x: hull.x, y: hull.y, tick, dug: false });
    }
    for (const t of now)
      for (const o of [...this.there, ...now]) {
        if (o.seat === t.seat || (!o.dug && !t.dug) || isProtected(this.map(state), t)) continue;
        if (near(o, t) > (o.dug && t.dug ? PLACE : CLOSE)) continue;
        const old = last(out.disputes, (d) => ((d.a === o.seat && d.b === t.seat) || (d.a === t.seat && d.b === o.seat)) && near(d, t) <= PLACE * 1.5);
        if (old && tick - old.to <= TOGETHER * 2) old.to = tick;
        else if (o.tick <= t.tick) out.disputes.push({ a: o.seat, b: t.seat, from: tick, to: tick, x: t.x, y: t.y, guards: !(o.dug && t.dug), shots: 0, drivenOff: null, tookOver: false });
      }
    this.there.push(...now);
    for (const d of out.disputes) {
      if (tick - d.to > TOGETHER * 2) continue;
      d.shots = out.fights.filter((f) => ((f.a === d.a && f.b === d.b) || (f.a === d.b && f.b === d.a)) && f.to >= d.from - 600 && f.from <= d.to + 600).reduce((n, f) => n + f.shots[0] + f.shots[1], 0);
      const away = (seat: number) => !state.hulls.some((h) => h.owner === seat && h.parts.length && near(h, d) < CLOSE * 1.5);
      if (d.drivenOff === null && d.shots)
        for (const [one, other] of [[d.a, d.b], [d.b, d.a]]) if (this.hit[one] > d.from - 600 && away(one) && !away(other)) d.drivenOff = one;
      if (d.drivenOff !== null && now.some((t) => t.dug && t.seat === (d.drivenOff === d.a ? d.b : d.a) && near(t, d) <= PLACE)) d.tookOver = true;
    }
  }
  private map(state: State) {
    const { stations, zones } = state.world;
    return { stations, zones } as unknown as Parameters<typeof isProtected>[0];
  }

  private leading(state: State) {
    const { out } = this;
    const best = (seat: number): Hull | null => {
      const own = state.hulls.filter((h) => h.owner === seat && h.parts.length);
      const score = (h: Hull) => h.parts.filter((p) => defOf(p).group === 'project').length * 1000 + h.parts.length;
      return own.length ? own.reduce((a, b) => (score(b) > score(a) ? b : a)) : null;
    };
    for (let seat = 0; seat < this.seats; seat++) {
      const ship = best(seat);
      const has = ship?.parts.filter((p) => defOf(p).group === 'project').length ?? 0;
      let l = out.leaders.find((x) => x.seat === seat);
      if (!l && has >= 2) {
        l = { seat, from: state.tick, came: null, shot: null, open: 0, could: 0, lost: 0, won: false, left: 0 };
        out.leaders.push(l);
      }
      if (!l || !ship) continue;
      const free = !isProtected(this.map(state), ship);
      if (free) l.open += 100;
      let view: ReturnType<typeof viewFor> | null = null;
      let could = false;
      for (const h of state.hulls) {
        if (h.owner === seat || !h.parts.length || h.foundation || !steerable(h) || !planOf(h).guns.some(working)) continue;
        const far = near(h, ship);
        if (far <= CAME) l.came ??= state.tick;
        else if (free && !could) {
          view = viewFor(state, h.owner);
          const we = view.ships[h.id];
          if (we?.own && (flightTime(we.handling, far) ?? 1e9) < 60) could = foresee([we], [viewFor(state, seat).ships[ship.id] as ShipView]).score >= COULD;
        }
      }
      if (could) l.could += 100;
    }
  }

  end(state: State): Contacts {
    for (const l of this.out.leaders) Object.assign(l, { won: !!state.result?.winners.includes(l.seat), left: state.tick - l.from });
    const [winner] = state.result?.winners ?? [];
    if (winner !== undefined) {
      const ship = state.hulls.filter((h) => h.owner === winner).reduce((a, b) => (b.parts.filter((p) => defOf(p).group === 'project').length > a.parts.filter((p) => defOf(p).group === 'project').length ? b : a));
      const zone = state.world.zones.findIndex((z) => near(z, ship) <= z.radius);
      this.out.finish = zone === winner ? 'home' : zone >= 0 ? 'theirs' : isProtected(this.map(state), ship) ? 'station' : 'open';
    }
    for (const s of this.out.seen) s.share /= Math.max(1, this.looks);
    for (const d of this.out.dug) for (const k of ['home', 'theirs', 'away'] as const) d[k] = Math.round(d[k]);
    return this.out;
  }
}
