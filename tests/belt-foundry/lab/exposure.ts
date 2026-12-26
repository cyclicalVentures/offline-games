import { CELL, GOODS, MODULES, PROJECT, distance, isProtected, type ModuleDef } from '../../../src/games/belt-foundry/shared';
import { defOf, planOf, steerable, working } from '../../../src/games/belt-foundry/core/hull';
import { oreIn } from '../../../src/games/belt-foundry/core/rocks';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';

/**
 * Counts when a company can be attacked: every time its main ship leaves protection until it is back in it, what it
 * did out there, and where the winner stood in the last part of the match. Looks at the match from outside, changes
 * nothing, and needs nothing from the rivals, so it can be used on any map and with any player.
 *
 *   const exposure = new Exposure(seats); while (!state.result) { exposure.look(state); step(state); } exposure.end(state)
 */

export type Place = 'home' | 'theirs' | 'station' | 'open';
export interface Trip {
  seat: number;
  from: number;
  /** When it was under protection again, or when the match ended. */
  to: number;
  /** Where it came from and where it got to. */
  start: Place;
  end: Place;
  /** It dug stellium, or something else, on this trip. */
  stellium: boolean;
  ore: boolean;
  /** Ticks with an armed ship of somebody else within 150 cells of it, and whose ships those were. */
  near: number;
  who: number[];
  /** Who shot at it. */
  shotBy: number[];
}
export interface Exposures {
  trips: Trip[];
  /** Ticks each company had a ship in the match, for the shares. */
  time: number[];
  /** When it had each part of the project for the first time, and where its ship stood then. */
  parts: { seat: number; n: number; tick: number; place: Place }[];
  winner: {
    seat: number;
    place: Place;
    /** From its second part of the project to the win: how long that took, and how much of it in the open. */
    last: number;
    open: number;
    /** The same with somebody armed within 150 cells, and who shot at it then. */
    near: number;
    shotBy: number[];
  } | null;
}
const EVERY = 10;
const NEAR = 150 * CELL;
const STELLIUM = GOODS.indexOf('stellium');

export class Exposure {
  readonly out: Exposures;
  private readonly open: (Trip | null)[];
  private readonly was: (Place | null)[];
  private readonly had: number[];
  private shot = 0;
  /** What was true at each look since a company had its second part of the project. */
  private readonly late: { open: number; near: number; since: number | null; shotBy: Set<number> }[];
  constructor(seats: number) {
    const each = <T>(f: () => T) => Array.from({ length: seats }, f);
    this.open = each(() => null);
    this.was = each(() => null);
    this.had = each(() => 0);
    this.late = each(() => ({ open: 0, near: 0, since: null, shotBy: new Set() }));
    this.out = { trips: [], time: each(() => 0), parts: [], winner: null };
  }

  /** The ship that carries the project, or else the biggest one that is not a building site. */
  private main(state: State, seat: number): Hull | null {
    const worth = (h: Hull) => partsOf(h) * 1000 + h.parts.length;
    return state.hulls.filter((h) => h.owner === seat && h.parts.length && !h.foundation).reduce<Hull | null>((a, b) => (!a || worth(b) > worth(a) ? b : a), null);
  }
  private place(state: State, seat: number, at: { x: number; y: number }): Place {
    const zone = state.world.zones.findIndex((z) => distance(z.x, z.y, at.x, at.y) <= z.radius);
    if (zone >= 0) return zone === seat ? 'home' : 'theirs';
    return isProtected(state.world as unknown as Parameters<typeof isProtected>[0], at) ? 'station' : 'open';
  }

  /** Before every step. */
  look(state: State) {
    for (const s of state.shots) {
      if (s.id <= this.shot) continue;
      this.shot = s.id;
      if (!(MODULES[s.weapon] as ModuleDef).weapon?.damage) continue;
      const seat = state.hulls.find((h) => h.id === s.target.hull)?.owner;
      if (seat === undefined || seat === s.owner || seat >= this.open.length) continue;
      const trip = this.open[seat];
      if (trip && !trip.shotBy.includes(s.owner)) trip.shotBy.push(s.owner);
      if (this.late[seat].since !== null) this.late[seat].shotBy.add(s.owner);
    }
    if (state.tick % EVERY) return;
    const armed = state.hulls.filter((h) => h.parts.length && !h.foundation && steerable(h) && planOf(h).guns.some(working));
    for (let seat = 0; seat < this.open.length; seat++) {
      const ship = this.main(state, seat);
      if (!ship) continue;
      this.out.time[seat] += EVERY;
      const place = this.place(state, seat, ship);
      const n = partsOf(ship);
      for (; this.had[seat] < n; this.had[seat]++) this.out.parts.push({ seat, n: this.had[seat] + 1, tick: state.tick, place });
      const late = this.late[seat];
      if (n >= 2) late.since ??= state.tick;
      const about = armed.filter((h) => h.owner !== seat && distance(h.x, h.y, ship.x, ship.y) <= NEAR).map((h) => h.owner);
      let trip = this.open[seat];
      if (place === 'open') {
        if (!trip) {
          trip = this.open[seat] = { seat, from: state.tick, to: state.tick, start: this.was[seat] ?? 'open', end: 'open', stellium: false, ore: false, near: 0, who: [], shotBy: [] };
          this.out.trips.push(trip);
        }
        trip.to = state.tick;
        if (about.length) trip.near += EVERY;
        for (const o of about) if (!trip.who.includes(o)) trip.who.push(o);
        for (const p of ship.parts) {
          const rock = p.type === 'drill' && p.dig ? state.rocks.find((r) => r.id === p.dig!.rock) : undefined;
          if (!rock) continue;
          if (oreIn(rock)[STELLIUM]) trip.stellium = true;
          else trip.ore = true;
        }
        if (late.since !== null) {
          late.open += EVERY;
          if (about.length) late.near += EVERY;
        }
      } else if (trip) {
        Object.assign(trip, { to: state.tick, end: place });
        this.open[seat] = null;
      }
      this.was[seat] = place;
    }
  }

  end(state: State): Exposures {
    const [seat] = state.result?.winners ?? [];
    const ship = seat === undefined ? null : this.main(state, seat);
    if (ship) {
      const { since, open, near, shotBy } = this.late[seat];
      this.out.winner = { seat, place: this.place(state, seat, ship), last: since === null ? 0 : state.tick - since, open, near, shotBy: [...shotBy] };
    }
    return this.out;
  }
}
const partsOf = (h: Hull) => h.parts.filter((p) => PROJECT.includes(p.type as never) && defOf(p).group === 'project').length;

/** Many matches put together, in shares of the time a company was in the match. */
export function summary(all: readonly Exposures[]) {
  const winners = all.flatMap(({ winner }) => (winner ? [winner] : []));
  const trips = all.flatMap((e) => e.trips);
  const time = all.reduce((n, e) => n + e.time.reduce((a, b) => a + b, 0), 0);
  const share = (is: (t: Trip) => unknown) => trips.reduce((n, t) => n + (is(t) ? t.to - t.from : 0), 0) / Math.max(1, time);
  const at = (place: Place) => winners.filter((w) => w.place === place).length;
  const toStation = (t: Trip) => t.start === 'station' || t.end === 'station';
  return {
    matches: all.length,
    won: winners.length,
    /** Winners that nobody could shoot at from their second part to the win, and where they stood at the win. */
    neverOpen: winners.filter((w) => !w.open).length,
    stood: { home: at('home'), theirs: at('theirs'), station: at('station'), open: at('open') },
    /** Of the time between the second part and the win: in the open, and that with somebody armed near. */
    lastOpen: winners.reduce((n, w) => n + w.open, 0) / Math.max(1, winners.reduce((n, w) => n + w.last, 0)),
    lastNear: winners.reduce((n, w) => n + w.near, 0) / Math.max(1, winners.reduce((n, w) => n + w.last, 0)),
    lastShot: winners.filter((w) => w.shotBy.length).length,
    /** Share of the whole time in the open: all, on trips with stellium, on trips from or to a station, on trips for other ore. */
    open: share(() => true),
    stellium: share((t) => t.stellium),
    station: share(toStation),
    ore: share((t) => t.ore && !t.stellium),
    /** Trips by kind, how many of them came near somebody armed, and how many were shot at. */
    trips: (['stellium', 'station'] as const).map((kind) => {
      const list = trips.filter((t) => (kind === 'stellium' ? t.stellium : toStation(t)));
      return { kind, n: list.length, near: list.filter((t) => t.near).length, shot: list.filter((t) => t.shotBy.length).length, seconds: list.reduce((n, t) => n + t.to - t.from, 0) / 10 / Math.max(1, list.length) };
    }),
  };
}
