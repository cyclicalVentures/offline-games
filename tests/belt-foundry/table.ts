import type {
  Blueprint,
  Command,
  Good,
  ModuleType,
  OwnShipView,
  Placed,
  Rot,
  Stock,
} from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { bag, indexOf } from '../../src/games/belt-foundry/core/bag';
import { holdSpace, hullOf, planOf } from '../../src/games/belt-foundry/core/hull';
import { assemble, newHull, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';

export const put = (type: ModuleType, x: number, y: number, rot: Rot = 0): Placed => ({ type, x, y, rot });
export const walk = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => put('corridor', from + i, y));

/** A match with helpers that never go around the rules, except to hand out extra goods for a scene. */
export function table({ seed = 7, seats = 2, state }: { seed?: number; seats?: number; state?: State } = {}) {
  const s =
    state ??
    newMatch({
      match: 'test',
      seed,
      skill: 'normal',
      players: Array.from({ length: seats }, (_, i) => ({ name: 'Seat ' + i, human: true })),
    });
  const self = {
    state: s,
    /** Sends a command and expects it to work. */
    order(seat: number, command: Command) {
      const answer = perform(s, seat, command);
      if (!answer.ok) throw Error(command.type + ' refused: ' + answer.code + ' ' + (answer.module ?? ''));
      return answer.made;
    },
    refuse: (seat: number, command: Command) => {
      const answer = perform(s, seat, command);
      return answer.ok ? 'accepted' : answer.code;
    },
    /** Runs the match and checks every unit, coin and bit of energy along the way. */
    run(ticks: number, each?: () => void) {
      for (let i = 0; i < ticks; i++) {
        step(s);
        each?.();
        if (s.tick % 7 && i < ticks - 1) continue;
        const found = problems(s);
        if (found.length) throw Error('Tick ' + s.tick + ': ' + found.join('; '));
      }
    },
    /** Runs until something is true, and says how long that took. */
    until(done: () => unknown, most = 6000) {
      const start = s.tick;
      while (!done()) {
        if (s.tick - start >= most) throw Error('Still waiting after ' + most + ' ticks');
        self.run(1);
      }
      return s.tick - start;
    },
    hull: (seat: number, n = 1) => hullOf(s, seat * 1000 + n)!,
    ship: (seat: number, n = 1) => viewFor(s, seat).ships[n] as OwnShipView,
    view: (seat: number) => viewFor(s, seat),
    crew: (seat: number) => s.corps[seat].workers,
    /** Adds goods to a depot account or a hold, and to the ledger. */
    give(seat: number, stock: Stock, hull?: Hull) {
      const extra = bag(stock);
      extra.forEach((n, g) => (s.ledger.start[g] += n));
      if (!hull) extra.forEach((n, g) => (s.accounts[seat].stock[g] += n));
      else {
        for (const hold of planOf(hull).holds)
          for (let g = 0; g < extra.length; g++) {
            const n = Math.min(extra[g], holdSpace(hold));
            hold.hold![g] += n;
            extra[g] -= n;
          }
        if (extra.some((n) => n)) throw Error('That does not fit in the holds');
      }
    },
    /** Places a finished ship, with its parts in the ledger. */
    spawn(seat: number, blueprint: Blueprint, x: number, y: number, heading = 0) {
      const hull = newHull(s.corps[seat], blueprint.name, blueprint.modules);
      Object.assign(hull, { x, y, heading, building: false });
      s.hulls.push(hull);
      assemble(s, hull);
      for (const part of hull.parts) part.made.forEach((n, g) => (s.ledger.start[g] += n));
      return hull;
    },
    stock: (seat: number, good: Good) => s.accounts[seat].stock[indexOf[good]],
  };
  return self;
}
