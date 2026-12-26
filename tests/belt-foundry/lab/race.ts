import { GOODS, MODULES, PROJECT, RAW, bomOf, expand, isProtected, units, type Good, type ModuleType, type OwnShipView, type Stock } from '../../../src/games/belt-foundry/shared';
import { cargoOf, defOf, planOf, steerable, working } from '../../../src/games/belt-foundry/core/hull';
import { STEEL } from '../../../src/games/belt-foundry/core/bag';
import { decide, newMind, type Mind } from '../../../src/games/belt-foundry/core/rivals/first';
import { GROWTH, type Step } from '../../../src/games/belt-foundry/core/rivals/first/growth';
import { survey } from '../../../src/games/belt-foundry/core/rivals/first/survey';
import { force } from '../../../src/games/belt-foundry/core/rivals/first/war';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { playMatch, type MatchReport } from '../matches';
import { Watch } from './duel';
import { Meetings, type Contacts } from './meetings';
import { Exposure, type Exposures } from './exposure';
import { Orders, type OrderReport } from './orders';
import { Spoils, type Account } from './spoils';
import { PACE } from '../../../src/games/belt-foundry/core/rivals/purse';
import { Supplies, atHome, type Arm, type Supply } from './supplies';
import * as present from '../../../src/games/belt-foundry/core/rivals';
import { foresee } from '../../../src/games/belt-foundry/core/rivals/foresee';
import { PEACEFUL, PLANS, newPlayer, seatPlayer, type Player } from './players';
import { cost } from './ships';

/**
 * One whole match on the game's own rules, with a letter for each seat: `r` the rival of 0.13.0, `n` the present one,
 * `H` raider with heavy cannons, `B` heavy beams and shield, `E` early rush, `P` a rival of 0.13.0 that has no guns
 * besides the beam of its first ship and never picks a fight.
 */

export interface Fight {
  seat: number;
  against: number;
  why: string;
  /** It fights with its second ship. */
  second: boolean;
  tick: number;
  seconds: number;
  /** Today's odds and the forecast when it began. */
  odds: number;
  score: number;
  shots: number;
  /** Value each side lost, and whether the target could not shoot any more at the end, though it could at the start. */
  lost: number;
  theirs: number;
  armed: boolean;
  silenced: boolean;
  gone: boolean;
  /** Gain and loss for whoever picked the fight. */
  account: Account;
}
/** What the next step still waits for, by the step. In looks of 20 seconds. */
export type Waits = Record<string, { ore: number; machines: number; room: number; motion: number; place: number }>;
export interface RaceReport extends MatchReport {
  lineup: string;
  contacts: Contacts;
  exposure: Exposures;
  /** The seat that was held to an arm, and where everybody got their ore. Only in matches with an arm. */
  tested?: number;
  supply?: Supply;
  /** What each seat ordered, in matches with a pace. Null for seats that are led in another way. */
  orders?: (OrderReport | null)[];
  fights: Fight[];
  seats: number;
  each: {
    /** Modules shot away, their value, and how often its best ship was left without a working gun or cabin. */
    destroyed: number;
    value: number;
    silenced: number;
    /** Ticks from each such moment until a ship of its could shoot again, or -1 when that never came. */
    back: number[];
    /** Share of the time at which its best ship was in the open, and what was aboard for its guns, in steel. */
    open: number;
    steel: number;
    /** Ticks without a ship that flies, and ships it was sent because it had none left. */
    crippled: number;
    reliefs: number;
    /** Share of the match with a second ship, share of its shots by that one. */
    second: number;
    /** Raids of a scripted player. */
    raids: number;
    /** Most gun value it had at once, and when it had the first gun. */
    guns: number;
    firstGun: number | null;
    /** Project modules it had at the end, and the most it ever had. */
    project: number;
    waits: Waits;
    /** When it first had a machine, a gun, a module of the project and so on, in ticks. */
    stages: Record<string, number>;
    /** Every 5 minutes: all it owns in units of ore, how much of that is in the project and how much in arms. */
    wealth: { all: number; project: number; arms: number }[];
    /** By 10 minutes: share of the time its fabricators ran, its drills cut, and its ship flew. */
    phases: { looks: number; fabs: number; running: number; cutting: number; flying: number }[];
    /** Seconds in which a second ship was next and still lacked something for its core, and the same split of what went on meanwhile. */
    company: { waited: number; running: number; fabs: number; cutting: number; flying: number; still: number };
  }[];
}
export interface RaceJob {
  seed: number;
  lineup: string;
  minutes?: number;
  /** What one seat, the one that goes round with the seed, may do: stay at home, that and trade, or everything. */
  arm?: Arm;
  /** Orders a minute that the present rivals can give, 0 for any number. They are led from outside then, and every order is written down. */
  pace?: number;
  /** The present rivals see every seat with a `P` as if it still had its truce, so none of them aims at it. Only with a pace. */
  spare?: boolean;
  /** Looks on before each step, for finding out why something happens. */
  peek?: (state: State) => void;
}
/** Who sits where goes round with the seed, so that nobody always has the first seat. */
const turned = (lineup: string, seed: number) => lineup.slice(seed % lineup.length) + lineup.slice(0, seed % lineup.length);
const SCRIPTS: Record<string, keyof typeof PLANS> = { H: 'raider', B: 'beams', E: 'rush' };
/** Seats whose fights are led by the game's own code. */
const OWN = new Set(['r', 'n']);
const typeCost = (t: ModuleType) => cost(t);
/** Ore that goes into one unit of a good. Twelve at a time, so that no part of a batch gets lost. */
const IN_ORE = Object.fromEntries(GOODS.map((g) => [g, units(expand({ [g]: 12 }).raw) / 12])) as Record<Good, number>;
const inOre = (stock: Stock) => (Object.entries(stock) as [Good, number][]).reduce((n, [g, k]) => n + k * IN_ORE[g], 0);
const ARMS = new Set<string>(['cannon', 'heavyCannon', 'beam', 'heavyBeam', 'shield', 'heavyShield', 'interceptor', 'plating', 'wedge']);

export function race({ seed, lineup: seated, minutes, arm, pace, spare, peek }: RaceJob): RaceReport {
  const lineup = turned(seated, seed);
  const players = new Map<number, Player>();
  [...lineup].forEach((c, seat) => {
    if (SCRIPTS[c]) players.set(seat, newPlayer(PLANS[SCRIPTS[c]]));
  });
  const each = [...lineup].map(() => ({ destroyed: 0, value: 0, silenced: 0, back: [] as number[], open: 0, steel: 0, crippled: 0, reliefs: 0, second: 0, raids: 0, guns: 0, firstGun: null as number | null, project: 0, waits: {} as Waits, stages: {} as Record<string, number>, wealth: [] as RaceReport['each'][number]['wealth'], phases: [] as RaceReport['each'][number]['phases'], company: { waited: 0, running: 0, fabs: 0, cutting: 0, flying: 0, still: 0 } }));
  const fights: Fight[] = [];
  const open = new Map<number, { fight: Fight; mine: Watch; other: Watch; since: number }>();
  const could = [...lineup].map(() => false);
  const quiet = [...lineup].map(() => 0);
  let event = 0,
    looks = 0;
  let end: State | null = null;
  const meetings = new Meetings(lineup.length);
  const exposure = new Exposure(lineup.length);
  const spoils = new Spoils();
  PACE.each = pace === undefined ? 40 : pace ? Math.round(600 / pace) : 0;
  const orders = pace === undefined ? null : new Orders(lineup.length);
  const tested = arm ? seed % lineup.length : -1;
  const seen = (state: State, seat: number) => {
    const view = viewFor(state, seat);
    if (!spare) return view;
    const corps = Object.fromEntries(Object.entries(view.corps).map(([i, corp]) => [i, lineup[Number(i)] === 'P' ? { ...corp, truce: 1e9 } : corp]));
    return { ...view, corps } as typeof view;
  };
  const views = (state: State, seat: number) => (seat === tested && arm !== 'C' ? atHome(viewFor(state, seat)) : viewFor(state, seat));
  const supplies = arm ? new Supplies(lineup.length, views) : null;
  const main = (state: State, seat: number) =>
    state.hulls.filter((h) => h.owner === seat && h.parts.length).reduce<Hull | null>((best, h) => (!best || h.parts.length > best.parts.length ? h : best), null);
  /** How far one of them has come. */
  const stage = (state: State, seat: number, e: (typeof each)[0]) => {
    const own = state.hulls.filter((h) => h.owner === seat && h.parts.length);
    const best = main(state, seat);
    const count = new Map<string, number>();
    for (const p of best?.parts ?? []) count.set(p.type, (count.get(p.type) ?? 0) + 1);
    const has = (t: string) => count.get(t) ?? 0;
    const first = (name: string, is: unknown) => is && (e.stages[name] ??= state.tick);
    const project = PROJECT.filter((t) => has(t)).length;
    first('first fabricator', has('fab1'));
    first('fabricator II', has('fab2'));
    first('fabricator III', has('fab3'));
    first('4 fabricators', has('fab1') + has('fab2') + has('fab3') >= 4);
    first('second reactor', has('reactor') >= 2);
    first('20 bots', has('quarters') >= 2);
    first('second drill', has('drill') >= 2);
    first('gun and shield', (has('cannon') || has('heavyCannon')) && has('shield'));
    first('armor and two guns', has('cannon') + has('heavyCannon') >= 2 && has('plating') >= 8);
    first('second ship', own.filter((h) => !h.foundation).length > 1);
    for (const n of [1, 2, 3]) first(`project ${n}`, project >= n);
    const phase = (e.phases[Math.floor(state.tick / 6000)] ??= { looks: 0, fabs: 0, running: 0, cutting: 0, flying: 0 });
    const fabs = best?.parts.filter((p) => p.fab) ?? [];
    const running = fabs.filter((p) => p.fab!.left).length;
    const cutting = best?.parts.some((p) => p.type === 'drill' && p.dig) ? 1 : 0;
    const flying = !cutting && best?.route.length ? 1 : 0;
    const add = (to: { fabs: number; running: number; cutting: number; flying: number }) => {
      to.fabs += fabs.length;
      to.running += running;
      to.cutting += cutting;
      to.flying += flying;
    };
    phase.looks++;
    add(phase);
    const { wish } = (state.corps[seat].mind ?? {}) as { wish?: number };
    if (wish) {
      e.company.waited++;
      add(e.company);
      if (!cutting && !flying) e.company.still++;
    }
    if (state.tick % 3000 && !state.result) return;
    const worth = { all: 0, project: 0, arms: 0 };
    for (const h of own) {
      const cargo = cargoOf(h);
      worth.all += inOre(Object.fromEntries(GOODS.map((g, i) => [g, cargo[i]])));
      for (const p of h.parts) {
        const n = inOre(bomOf(p.type, state.project));
        worth.all += n;
        if (PROJECT.includes(p.type as never)) worth.project += n;
        if (ARMS.has(p.type)) worth.arms += n;
      }
    }
    e.wealth.push({ all: Math.round(worth.all), project: Math.round(worth.project), arms: Math.round(worth.arms) });
  };
  const report = playMatch({
    seed,
    seats: lineup.length,
    minutes,
    meddle: (state) => {
      end = state;
      peek?.(state);
      meetings.look(state);
      exposure.look(state);
      spoils.look(state);
      supplies?.look(state);
      // What happened in the last step.
      for (const e of state.events?.list ?? []) {
        if (e.id <= event) continue;
        event = e.id;
        if (e.what !== 'destroyed') continue;
        each[e.owner].destroyed++;
        each[e.owner].value += MODULES[e.type] && PROJECT.includes(e.type as never) ? 2000 : typeCost(e.type);
      }
      for (const [seat, f] of open) {
        f.mine.tick();
        f.other.tick();
        const war = (state.corps[seat].mind as Mind).war;
        if (war && war.since === f.since) continue;
        const { fight } = f;
        const a = f.mine.end(),
          b = f.other.end();
        const foe = f.other.hull;
        fight.seconds = (state.tick - fight.tick) / 10;
        Object.assign(fight, { shots: a.shots, lost: Math.round(a.value), theirs: Math.round(b.value), gone: !state.hulls.includes(foe) });
        fight.silenced = fight.armed && (fight.gone || !steerable(foe) || !planOf(foe).guns.some(working));
        spoils.over(state, seat);
        open.delete(seat);
      }
      if (state.tick % 10 === 0) {
        looks++;
        state.corps.forEach((corp, seat) => {
          const e = each[seat];
          const own = state.hulls.filter((h) => h.owner === seat && h.parts.length && !h.foundation);
          if (own.length > 1) e.second++;
          if (!own.some(steerable)) e.crippled++;
          e.reliefs = corp.reliefs;
          const guns = own.flatMap((h) => planOf(h).guns);
          e.guns = Math.max(e.guns, guns.reduce((n, p) => n + cost(p.type), 0));
          if (guns.length) e.firstGun ??= state.tick;
          const best = main(state, seat);
          const can = !!best && steerable(best) && planOf(best).guns.some(working);
          if (could[seat] && !can) {
            e.silenced++;
            quiet[seat] = state.tick;
            e.back.push(-1);
          }
          if (can && quiet[seat]) {
            e.back[e.back.length - 1] = state.tick - quiet[seat];
            quiet[seat] = 0;
          }
          if (best && !isProtected(state.world, best)) e.open++;
          if (best) e.steel += cargoOf(best)[STEEL];
          could[seat] = can;
          stage(state, seat, e);
        });
      }
      // Every 20 seconds: what does the next step wait for?
      if (state.tick % 200 === 0)
        state.corps.forEach((corp, seat) => {
          if (lineup[seat] !== 'r' || !corp.mind) return;
          const s = survey(viewFor(state, seat), structuredClone(corp.mind) as Mind);
          const [next] = s?.steps ?? [];
          if (!s || !next) return;
          const w = (each[seat].waits[next.step.name] ??= { ore: 0, machines: 0, room: 0, motion: 0, place: 0 });
          const { raw, batches } = expand(next.bill as Stock, s.stock);
          if (s.slots <= 1) w.room++;
          else if (RAW.some((g) => raw[g])) w.ore++;
          else if (units(batches as Stock)) w.machines++;
          else if (!(s.ship as OwnShipView).still) w.motion++;
          else w.place++;
        });
      for (const [seat, p] of players) seatPlayer(state, seat, p);
      [...lineup].forEach((c, seat) => {
        if (c === 'r' && !state.tick) state.corps[seat].mind = newMind();
        const corp = state.corps[seat];
        if (orders && c === 'n') {
          corp.human = true;
          if (!corp.conceded && state.tick && (state.tick + seat * 7) % 20 === 0) orders.lead(state, seat, seen(state, seat), corp.mind as present.Mind);
          return;
        }
        if (seat === tested) {
          // The same judgement as everybody else's, on what somebody sees who stays at home, or on all of it.
          corp.human = true;
          if (corp.conceded || !state.tick || (state.tick + seat * 7) % 20) return;
          const mind = corp.mind as present.Mind;
          if (arm !== 'C') mind.peace = 1e12;
          if (arm === 'A') mind.shut = 1e12;
          for (const command of (c === 'r' ? (decide as unknown as typeof present.decide) : present.decide)(views(state, seat), mind)) {
            const answer = perform(state, seat, command);
            if (command.type === 'refit') mind.blocked = answer.ok ? 0 : answer.code === 'obstructed' ? mind.blocked + 1 : mind.blocked;
            if (command.type !== 'buildShip') continue;
            if (answer.ok) Object.assign(mind, { guards: mind.guards + 1, laid: state.tick, tries: 0 });
            else mind.tries++;
          }
          return;
        }
        if (c !== 'P') return;
        corp.human = true;
        if (!state.tick) corp.mind = newMind();
        if (corp.conceded || !state.tick || (state.tick + seat * 7) % 20) return;
        const list = GROWTH as Step[];
        const was = list.splice(0, list.length, ...PEACEFUL);
        const mind = corp.mind as Mind;
        Object.assign(mind, { peace: 1e12, guards: 99 });
        try {
          for (const command of decide(viewFor(state, seat), mind)) perform(state, seat, command);
        } finally {
          list.splice(0, list.length, ...was);
        }
      });
      // Fights that rivals picked in the last step.
      state.corps.forEach((corp, seat) => {
        const war = OWN.has(lineup[seat]) ? (corp.mind as Mind).war : null;
        if (!war || open.has(seat)) return;
        const mine = state.hulls.find((h) => h.id === war.ship),
          foe = state.hulls.find((h) => h.id === war.target);
        if (!mine || !foe) return;
        const view = viewFor(state, seat);
        const [a, b] = [view.ships[war.ship], view.ships[war.target]];
        const fight: Fight = { seat, against: foe.owner, why: war.why, second: mine !== main(state, seat), tick: state.tick, seconds: 0, odds: -1, score: 0, shots: 0, lost: 0, theirs: 0, armed: planOf(foe).guns.some(working), silenced: false, gone: false, account: spoils.begin(state, mine, foe) };
        if (a && b) {
          const [x, y] = [force([a]), force([b])];
          const through = (hits: number, shields: number) => (hits * hits) / Math.max(1, hits + 20 * shields);
          fight.odds = (through(x.hits, y.shields) * x.takes) / Math.max(1, through(y.hits, x.shields) * y.takes);
          fight.score = foresee([a], [b]).score;
        }
        fights.push(fight);
        open.set(seat, { fight, mine: new Watch(state, mine), other: new Watch(state, foe), since: war.since });
      });
    },
  });
  const state = end as State | null;
  if (state)
    state.corps.forEach((_, seat) => {
      const e = each[seat];
      e.project = Math.max(0, ...state.hulls.filter((h) => h.owner === seat).map((h) => h.parts.filter((p) => defOf(p).group === 'project').length));
      e.second /= Math.max(1, looks);
      e.open /= Math.max(1, looks);
      e.steel /= Math.max(1, looks);
      e.crippled /= Math.max(1, looks);
      e.raids = players.get(seat)?.raids ?? 0;
      e.value = Math.round(e.value);
    });
  return { ...report, lineup, fights, each, contacts: meetings.end(state!), exposure: exposure.end(state!), ...(supplies && { tested, supply: supplies.end(state!) }), ...(orders && { orders: orders.out.map((o, i) => (lineup[i] === 'n' ? o : null)) }) };
}
