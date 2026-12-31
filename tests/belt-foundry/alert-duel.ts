import { CELL, TURN, type GameMode } from '../../src/games/belt-foundry/shared';
import { hurt, forsake } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';

/** Two real starters and no AI. The victim's phone can be host or guest. */
export function duel(mode: GameMode, seat: number) {
  const state = newMatch({ match: mode + seat, mode, seed: 3,
    players: [{ name: 'Host', human: true }, { name: 'Guest', human: true }] });
  const target = state.hulls[seat], gunner = state.hulls[1 - seat];
  target.name = 'Romik & Co';
  // Starters now leave for a mining target. Stop both before staging the duel.
  for (const h of [target, gunner]) {
    const stopped = perform(state, h.owner, { type: 'stop', ship: h.id });
    if (!stopped.ok) throw Error(stopped.code);
  }
  // Keep both starters clear of the third depot’s safe zone, with the beam aimed across the bow.
  Object.assign(target, { x: 22 * CELL, y: 352 * CELL, heading: TURN / 2, stance: 'hold' });
  Object.assign(gunner, { x: 0, y: 340 * CELL, heading: 0, stance: 'hold' });
  for (let i = 0; i < 80; i++) step(state);
  const view = () => viewFor(state, seat);
  function fire() {
    const last = target.provoked?.tick;
    if (last === undefined) {
      const order = perform(state, gunner.owner, {
        type: 'attack', ship: gunner.id, target: target.id, module: target.parts.find(p => p.type === 'command')!.id,
      });
      if (!order.ok) throw Error(order.code);
    }
    for (let n = 0; n < 400 && target.provoked?.tick === last; n++) step(state);
    if (target.provoked?.tick === last) throw Error('No hostile beam');
    return view();
  }
  function sink() {
    for (const p of [...target.parts]) {
      if ((p.type === 'command' || p.type === 'quarters') && target.parts.includes(p))
        hurt(state, target, p, p.hp, partCentre(target, p), gunner.owner);
    }
    while (state.tick % 10) step(state);
    forsake(state);
    return view();
  }
  return { state, view, fire, sink, target, gunner };
}
