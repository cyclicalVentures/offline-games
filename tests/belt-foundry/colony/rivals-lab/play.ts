import { problems } from '../../../../src/games/belt-foundry/core/audit';
import { dealingsOf } from '../../../../src/games/belt-foundry/core/colony/town';
import { newMatch } from '../../../../src/games/belt-foundry/core/match';
import { perform } from '../../../../src/games/belt-foundry/core/orders';
import { decideColony, newColonyMind, type ColonyMind } from '../../../../src/games/belt-foundry/core/rivals/colony';
import { viewFor } from '../../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../../src/games/belt-foundry/core/state';
import { step } from '../../../../src/games/belt-foundry/core/step';
import type { Command, OwnShipView } from '../../../../src/games/belt-foundry/shared';

/**
 * A colony match on the game's own rules, with a letter for each seat: `a` the rival that looks ahead, `s` the same one that
 * takes what pays best at once.
 */
export interface Job {
  seed: number;
  lineup: string;
  minutes: 30 | 40 | 50;
  /** Stops here instead, to look at the beginning of a match. */
  until?: number;
}
export interface Seat {
  kind: string;
  cash: number;
  /** Cash after each five minutes, in credits. */
  curve: number[];
  parts: number;
  orders: number;
  refused: Record<string, number>;
  jobs: Record<string, number>;
  /** People it brought to the colony, what it was paid for them, and its trade there, in credits. */
  people: { boarded: number; delivered: number; dead: number; fares: number; health: number; happiness: number };
  trade: { earned: number; paid: number };
  /** Times that it came to the colony, and minutes that its ship did nothing at all. */
  visits: number;
  idle: number;
  chosen: string[];
  /** Milliseconds for one look: on average, 95 of 100 below, 99 of 100 below, and the longest. */
  think: [number, number, number, number];
}
export interface Report {
  seats: Seat[];
  audit: string[];
  ms: number;
}
/** Ticks between two looks, as in the game. */
const LOOK = 20;

export function play({ seed, lineup, minutes, until = minutes }: Job, watch?: (state: State, minds: ColonyMind[]) => void, log?: (tick: number, seat: number, command: Command, ok: boolean, code?: string) => void): Report {
  const kinds = [...lineup];
  const state = newMatch({ match: 'study', seed, mode: 'colony', minutes, players: kinds.map((_, i) => ({ name: 'Rival ' + (i + 1), human: false })) });
  const minds = kinds.map((k) => newColonyMind(k === 'a' ? 'ahead' : 'simple'));
  // The game itself does not look after these, so that the time they take can be measured.
  for (const corp of state.corps) corp.human = true;
  const ends = minutes * 600;
  const seats: Seat[] = kinds.map((kind) => ({ kind, cash: 0, curve: [], parts: 0, orders: 0, refused: {}, jobs: {}, people: { boarded: 0, delivered: 0, dead: 0, fares: 0, health: 0, happiness: 0 }, trade: { earned: 0, paid: 0 }, visits: 0, idle: 0, chosen: [], think: [0, 0, 0, 0] }));
  const times: number[][] = kinds.map(() => []);
  const audit: string[] = [];
  const there = kinds.map(() => false);
  const began = performance.now();
  while (state.tick < until * 600) {
    step(state);
    if (state.result) break;
    minds.forEach((mind, seat) => {
      if ((state.tick + seat * 7) % LOOK) return;
      const view = viewFor(state, seat);
      const t0 = performance.now();
      const orders = decideColony(view, mind, ends);
      times[seat].push(performance.now() - t0);
      for (const command of orders) {
        const answer = perform(state, seat, command);
        const s = seats[seat];
        s.orders++;
        if (!answer.ok) s.refused[command.type + ' ' + answer.code] = (s.refused[command.type + ' ' + answer.code] ?? 0) + 1;
        if (command.type === 'refit' && !answer.ok && answer.code === 'obstructed') mind.blocked++;
        if (command.type === 'refit' && answer.ok) mind.blocked = 0;
        log?.(state.tick, seat, command, answer.ok, answer.ok ? undefined : answer.code);
      }
      const what = mind.colony.job?.act.do ?? mind.duty.main;
      seats[seat].jobs[what] = (seats[seat].jobs[what] ?? 0) + 1;
      const ship = Object.values(view.ships).find((o): o is OwnShipView => o.own && !o.derelict);
      const at = ship?.near.station === view.colony!.station;
      if (at && !there[seat]) seats[seat].visits++;
      there[seat] = at;
      if (ship && !mind.colony.job && !ship.route.length && !Object.keys(ship.ghosts).length) seats[seat].idle += LOOK / 600;
    });
    watch?.(state, minds);
    if (state.tick % 3000 === 0) {
      seats.forEach((s, i) => s.curve.push(Math.round(state.accounts[i].cash / 100)));
      if (audit.length < 5) audit.push(...problems(state));
    }
  }
  seats.forEach((s, i) => {
    s.cash = Math.round(state.accounts[i].cash / 100);
    const { boarded, delivered, dead, fares, health, happiness } = state.colony!.people.tallies[i];
    s.people = { boarded, delivered, dead, fares: Math.round(fares / 100), health: Math.round(health / Math.max(1, delivered)), happiness: Math.round(happiness / Math.max(1, delivered)) };
    const { earned, paid } = dealingsOf(state, state.colony!, i);
    s.trade = { earned: Math.round(earned / 100), paid: Math.round(paid / 100) };
    s.idle = Math.round(s.idle * 10) / 10;
    s.parts = state.hulls.filter((h) => h.owner === i).reduce((n, h) => n + h.parts.length, 0);
    s.chosen = minds[i].colony.chosen;
    const t = times[i].sort((a, b) => a - b);
    if (t.length) s.think = [t.reduce((a, b) => a + b, 0) / t.length, t[Math.floor(t.length * 0.95)], t[Math.floor(t.length * 0.99)], t[t.length - 1]].map((n) => Math.round(n * 100) / 100) as Seat['think'];
  });
  return { seats, audit, ms: Math.round(performance.now() - began) };
}
