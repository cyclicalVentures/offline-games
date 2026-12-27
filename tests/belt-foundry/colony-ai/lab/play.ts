import { problems } from '../../../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../../../src/games/belt-foundry/core/match';
import { perform } from '../../../../src/games/belt-foundry/core/orders';
import { decideColony, newColonyMind, type ColonyMind } from '../../../../src/games/belt-foundry/core/rivals/colony';
import { viewFor } from '../../../../src/games/belt-foundry/core/seat';
import type { State } from '../../../../src/games/belt-foundry/core/state';
import { step } from '../../../../src/games/belt-foundry/core/step';
import type { Command } from '../../../../src/games/belt-foundry/shared';

/**
 * A timed match on the game's own rules, with a letter for each seat: `w` the rival of the race for the warp drive, `a` the
 * colony rival that looks ahead, `s` the same one that takes what pays best at once.
 */
export interface Job {
  seed: number;
  lineup: string;
  minutes: number;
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

export function play({ seed, lineup, minutes }: Job, watch?: (state: State, minds: (ColonyMind | null)[]) => void, log?: (tick: number, seat: number, command: Command, ok: boolean, code?: string) => void): Report {
  const kinds = [...lineup];
  const state = newMatch({ match: 'study', seed, players: kinds.map((_, i) => ({ name: 'Rival ' + (i + 1), human: false })) });
  const minds = kinds.map((k) => (k === 'w' ? null : newColonyMind(k === 'a' ? 'ahead' : 'simple')));
  // The game itself does not look after these.
  kinds.forEach((k, i) => k !== 'w' && (state.corps[i].human = true));
  const ends = minutes * 600;
  const seats: Seat[] = kinds.map((kind) => ({ kind, cash: 0, curve: [], parts: 0, orders: 0, refused: {}, jobs: {}, chosen: [], think: [0, 0, 0, 0] }));
  const times: number[][] = kinds.map(() => []);
  const audit: string[] = [];
  const began = performance.now();
  while (state.tick < ends) {
    step(state);
    // Nobody wins by a warp drive here.
    state.result = null;
    minds.forEach((mind, seat) => {
      if (!mind || (state.tick + seat * 7) % LOOK) return;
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
    });
    watch?.(state, minds);
    if (state.tick % 3000 === 0) {
      seats.forEach((s, i) => s.curve.push(Math.round(state.accounts[i].cash / 100)));
      if (audit.length < 5) audit.push(...problems(state));
    }
  }
  seats.forEach((s, i) => {
    s.cash = Math.round(state.accounts[i].cash / 100);
    s.parts = state.hulls.filter((h) => h.owner === i).reduce((n, h) => n + h.parts.length, 0);
    s.chosen = minds[i]?.colony.chosen ?? [];
    const t = times[i].sort((a, b) => a - b);
    if (t.length) s.think = [t.reduce((a, b) => a + b, 0) / t.length, t[Math.floor(t.length * 0.95)], t[Math.floor(t.length * 0.99)], t[t.length - 1]].map((n) => Math.round(n * 100) / 100) as Seat['think'];
  });
  return { seats, audit, ms: Math.round(performance.now() - began) };
}
