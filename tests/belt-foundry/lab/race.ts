import { MODULES, PROJECT, RAW, expand, isProtected, units, type ModuleType, type OwnShipView, type Stock } from '../../../src/games/belt-foundry/shared';
import { cargoOf, defOf, planOf, steerable, working } from '../../../src/games/belt-foundry/core/hull';
import { STEEL } from '../../../src/games/belt-foundry/core/bag';
import type { Mind } from '../../../src/games/belt-foundry/core/rivals';
import { decide } from '../../../src/games/belt-foundry/core/rivals';
import { GROWTH, type Step } from '../../../src/games/belt-foundry/core/rivals/growth';
import { survey } from '../../../src/games/belt-foundry/core/rivals/survey';
import { force } from '../../../src/games/belt-foundry/core/rivals/war';
import { perform } from '../../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../../src/games/belt-foundry/core/state';
import { playMatch, type MatchReport } from '../matches';
import { lead, type Tried } from './arranged';
import { Watch } from './duel';
import { foresee } from './foresee';
import { PEACEFUL, PLANS, newPlayer, seatPlayer, type Player } from './players';
import { cost } from './ships';

/**
 * One whole match on the game's own rules, with a letter for each seat: `r` today's rival, `H` raider with heavy
 * cannons, `B` heavy beams and shield, `E` early rush, `P` a rival that has no guns and never fights, `N` today's rival
 * with nothing but its ship arranged anew, `G` the same with heavy cannons, and `O` the way
 * these two are played but without arranging anything, which has to give the same match as `r`.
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
}
/** What the next step still waits for, by the step. In looks of 20 seconds. */
export type Waits = Record<string, { ore: number; machines: number; room: number; motion: number; place: number }>;
export interface RaceReport extends MatchReport {
  lineup: string;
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
    /** When `N` or `G` arranged its ship anew, and why the game refused it if it did. */
    arranged: number | null;
    refused: string[];
    /** Average share of bots that rest while the first step waits for machines. */
    resting: number;
  }[];
}
export interface RaceJob {
  seed: number;
  lineup: string;
  minutes?: number;
}
/** Who sits where goes round with the seed, so that nobody always has the first seat. */
const turned = (lineup: string, seed: number) => lineup.slice(seed % lineup.length) + lineup.slice(0, seed % lineup.length);
const SCRIPTS: Record<string, keyof typeof PLANS> = { H: 'raider', B: 'beams', E: 'rush' };
/** Seats whose fights are led by the game's own code. */
const OWN = new Set(['r', 'N', 'G', 'O']);
const typeCost = (t: ModuleType) => cost(t);

export function race({ seed, lineup: seated, minutes }: RaceJob): RaceReport {
  const lineup = turned(seated, seed);
  const players = new Map<number, Player>();
  [...lineup].forEach((c, seat) => {
    if (SCRIPTS[c]) players.set(seat, newPlayer(PLANS[SCRIPTS[c]]));
  });
  const each = [...lineup].map(() => ({ destroyed: 0, value: 0, silenced: 0, back: [] as number[], open: 0, steel: 0, crippled: 0, reliefs: 0, second: 0, raids: 0, guns: 0, firstGun: null as number | null, project: 0, waits: {} as Waits, resting: 0, arranged: null as number | null, refused: [] as string[] }));
  const fights: Fight[] = [];
  const open = new Map<number, { fight: Fight; mine: Watch; other: Watch; since: number }>();
  const could = [...lineup].map(() => false);
  const quiet = [...lineup].map(() => 0);
  let event = 0,
    looks = 0;
  let end: State | null = null;
  const main = (state: State, seat: number) =>
    state.hulls.filter((h) => h.owner === seat && h.parts.length).reduce<Hull | null>((best, h) => (!best || h.parts.length > best.parts.length ? h : best), null);
  const report = playMatch({
    seed,
    seats: lineup.length,
    minutes,
    meddle: (state) => {
      end = state;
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
        const kind = ({ N: 'light', G: 'heavy', O: 'none' } as const)[c];
        if (kind) lead(state, seat, kind, each[seat] as Tried);
        if (c !== 'P') return;
        const corp = state.corps[seat];
        corp.human = true;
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
        const fight: Fight = { seat, against: foe.owner, why: war.why, second: mine !== main(state, seat), tick: state.tick, seconds: 0, odds: -1, score: 0, shots: 0, lost: 0, theirs: 0, armed: planOf(foe).guns.some(working), silenced: false, gone: false };
        if (a && b) {
          const [x, y] = [force([a]), force([b])];
          const through = (hits: number, shields: number) => (hits * hits) / Math.max(1, hits + 20 * shields);
          fight.odds = (through(x.hits, y.shields) * x.takes) / Math.max(1, through(y.hits, x.shields) * y.takes);
          fight.score = foresee(a, b).score;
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
  return { ...report, lineup, fights, each };
}
