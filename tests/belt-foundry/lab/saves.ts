import { hashOf } from '../../../src/games/belt-foundry/core/audit';
import { pour } from '../../../src/games/belt-foundry/core/bag';
import { assemble, newMatch } from '../../../src/games/belt-foundry/core/match';
import * as first from '../../../src/games/belt-foundry/core/rivals/first';
import type { Mind } from '../../../src/games/belt-foundry/core/rivals';
import { PACE } from '../../../src/games/belt-foundry/core/rivals/purse';
import { START_CARGO } from '../../../src/games/belt-foundry/core/rules';
import type { State } from '../../../src/games/belt-foundry/core/state';
import { step } from '../../../src/games/belt-foundry/core/step';
import { startTallies } from '../../../src/games/belt-foundry/core/tally';
import { Authority, RULES } from '../../../src/games/belt-foundry/net/authority';
import { MemoryStore, type Slot } from '../../../src/games/belt-foundry/net/store';
import { former } from '../former';
import { FIRST_SHIP } from '../unarmed';

/** A letter for each seat: `n` a rival of a new match, `r` one of a match that began with 0.15.0 or before. */
export function begin(lineup: string, seed: number): State {
  const state = newMatch({ match: 'saved', seed, players: [...lineup].map((_, i) => ({ name: 'R' + i, human: false })) });
  if (lineup.includes('r')) former(state);
  // An old save has the original ship as well as the original rival. Keep both the
  // 3×2 hold and the empty space where the rival fits a shield, with no braking nozzle.
  for (const [seat, kind] of [...lineup].entries()) {
    if (kind !== 'r') continue;
    const corp = state.corps[seat];
    corp.mind = first.newMind();
    const current = state.hulls.find((h) => h.owner === seat)!;
    corp.bots = [];
    for (const p of current.parts) {
      pour(state.ledger.start, p.made, -1);
      state.ledger.energyMade -= p.energy;
    }
    const ship = assemble(state, seat, FIRST_SHIP.name, FIRST_SHIP.modules, START_CARGO);
    Object.assign(ship, { x: current.x, y: current.y, heading: current.heading });
    state.hulls.pop();
    state.hulls[state.hulls.indexOf(current)] = ship;
    for (const p of ship.parts) pour(state.ledger.start, p.made);
  }
  if (lineup.includes('r')) startTallies(state);
  return state;
}
const thoughts = (state: State, seat: number) => state.corps[seat].mind as Mind;
const own = (state: State, seat: number) => state.hulls.filter((h) => h.owner === seat);
/** Moments in the middle of something. A save there has the most to forget. */
export const MOMENTS: Record<string, (state: State, seat: number) => unknown> = {
  'in a fight': (s, seat) => thoughts(s, seat).war,
  'shots in the air': (s, seat) => s.shots.some((shot) => shot.owner === seat),
  'on the way somewhere': (s, seat) => own(s, seat).some((h) => h.route.length && h.vx * h.vx + h.vy * h.vy > 1e6),
  'on the way home': (s, seat) => thoughts(s, seat).errand.kind === 'home',
  'at the depot': (s, seat) => thoughts(s, seat).errand.kind === 'depot',
  'a batch half made': (s, seat) => own(s, seat).some((h) => h.parts.some((p) => p.fab?.left)),
  'rooms planned': (s, seat) => own(s, seat).some((h) => !h.foundation && h.ghosts.length),
  // It has said what it can for now, and more would follow. Rivals from before that have no limit.
  'no order left': (s, seat) => thoughts(s, seat).purse?.have < PACE.each,
  'an order waits': (s, seat) => thoughts(s, seat).purse?.late > 0,
  'a second ship half built': (s, seat) => own(s, seat).some((h) => h.foundation),
};

export interface Along {
  tick: number;
  winners: number[];
  /** The tick when the two were first found to differ, or null. */
  differs: number | null;
  /** How often it was saved and opened at each moment. */
  saves: Record<string, number>;
  /** The most bytes one rival remembered. */
  memory: number;
  hash: string;
}
/**
 * Plays a match without a break, and beside it the same match that is stored as a phone stores it, closed and opened
 * again up to `each` times a seat at every one of the moments. Every second time only the steps since the last
 * full copy are stored, so opening it has to play them again.
 */
export async function playedAlong(lineup: string, seed: number, { each = 2, minutes = 75 } = {}): Promise<Along> {
  const straight = begin(lineup, seed);
  const store = new MemoryStore();
  const slot: Slot = { match: 'saved', title: 'Saved', mode: 'solo', names: [], updated: 0, tick: 0, phase: 'playing', devices: [], rules: RULES };
  let other = new Authority(begin(lineup, seed), [...lineup].map(() => ({ last: 0, receipts: [] })), slot, store);
  await other.flush(true);
  const met: Record<string, number> = {};
  const saves: Record<string, number> = {};
  let differs: number | null = null,
    last = 0,
    count = 0,
    memory = 0;
  while (!straight.result && straight.tick < minutes * 600 && differs === null) {
    step(straight);
    other.tick();
    for (const [name, is] of Object.entries(MOMENTS))
      for (let seat = 0; seat < lineup.length; seat++) {
        const key = name + seat;
        if ((met[key] ?? 0) >= each || straight.tick < last + 13 || !is(other.state, seat)) continue;
        met[key] = (met[key] ?? 0) + 1;
        saves[name] = (saves[name] ?? 0) + 1;
        last = straight.tick;
        await other.flush(count++ % 2 === 0);
        other = await Authority.restore(store, 'saved');
        // What came after the last stored step had not happened for the phone. It happens again.
        while (other.state.tick < straight.tick) other.tick();
      }
    if (straight.tick % 150 === 0) {
      await other.flush();
      for (const { mind } of straight.corps) memory = Math.max(memory, JSON.stringify(mind).length);
      if (hashOf(straight) !== hashOf(other.state)) differs = straight.tick;
    }
  }
  if (differs === null && hashOf(straight) !== hashOf(other.state)) differs = straight.tick;
  return { tick: straight.tick, winners: straight.result?.winners ?? [], differs, saves, memory, hash: hashOf(straight) };
}
