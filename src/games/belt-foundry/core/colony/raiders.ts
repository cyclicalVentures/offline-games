import { cosine, isProtected, sine, type Stock } from '../../shared';
import { pour } from '../bag';
import { abandon, remove } from '../damage';
import { hullOf, hullsOf } from '../hull';
import { insideOf } from '../industry';
import { assemble } from '../match';
import { notify } from '../notices';
import { perform } from '../orders';
import { blockedAt, shapeOf } from '../physics';
import { below, streamSeed } from '../random';
import { GIVES_UP, PIRATE_LOOK, RAIDS, decidePirates, entries, newPirateMind, raidTier, shipOfWave, waveAt, type PirateMind } from '../rivals/colony/pirates';
import { viewFor } from '../seat';
import type { Corp, State } from '../state';
import { countGift } from '../tally';
import type { ColonyState } from './state';

/**
 * The pirates' ships come and go here. What they do is in `core/rivals/colony/pirates.ts`. This file belongs to the rivals lane.
 *
 * The pirates have a seat of their own after those of all companies, see `newMatch`. Its mark is `raider`. They are no
 * company: they have left the race before it began, have no money, are in no list and in no result. But they have a view
 * with fog like everybody, and their ships do nothing that a player could not order. Colony matches from before there were
 * any pirates have no such seat and go on without them.
 */

// A saved journal is synchronous. Its last ticks must use the original
// target choices even if the next live tick will use the new pursuit policy.
let oldPursuit = false;
export function withPirates51<T>(play: () => T): T {
  const previous = oldPursuit;
  oldPursuit = true;
  try {
    return play();
  } finally {
    oldPursuit = previous;
  }
}

/** Steel for the guns. */
const AMMO: Stock = { steel: 30 };

/** Five of eight stacks at most, including both ammo stacks. The crew can
 * spend, repair with or lose all of it. Every ship in one wave gets the same
 * manifest, without consuming any of the simulation's other random draws. */
export function raidCargo(tier: 0 | 1 | 2, seed: number, wave: number): Stock {
  if (tier === 0) return { ...AMMO, wire: 8, polymer: 4, wafer: 4 };
  if (tier === 1) return { ...AMMO, control: 4, motor: 4, battery: 3 };
  const rare = streamSeed(seed, 'raidCargo' + wave) % 3 === 0 ? 'core' : 'radar';
  return { ...AMMO, motor: 6, exchanger: 4, [rare]: 1 };
}

export function runRaiders(state: State, colony?: ColonyState) {
  const corp = state.corps.find((c) => c.raider);
  if (!corp) return;
  const wave = waveAt(state.tick, colony?.clock.ends ?? Infinity, state.pirates);
  if (wave !== null) come(state, corp, wave);
  if ((state.tick + corp.seat * 7) % PIRATE_LOOK || !hullsOf(state, corp.seat).length) return;
  const mind = (corp.mind ??= newPirateMind()) as PirateMind;
  const level = oldPursuit ? undefined : state.pirates;
  const { orders, gone } = decidePirates(viewFor(state, corp.seat), mind, level, state.seed);
  for (const order of orders) perform(state, corp.seat, order);
  for (const id of gone) leave(state, corp, id);
  // A stranded patrol must not donate an intact ship for waiting by a station.
  for (const hull of hullsOf(state, corp.seat)) {
    if (state.tick - (mind.raids[hull.id]?.began ?? state.tick) <= GIVES_UP) continue;
    if (state.pirates && (!hull.provoked || isProtected(state.world, hull))) leave(state, corp, hull.id);
    else abandon(state, hull);
  }
}

/** Up to four live pirates. Rotate sectors when there are more companies
 * than slots so adding a fifth company doesn't turn off every raid. */
function come(state: State, corp: Corp, wave: number) {
  const racing = state.corps.filter((c) => !c.conceded);
  const room = RAIDS.most - hullsOf(state, corp.seat).length;
  if (!racing.length || room <= 0 || (!state.pirates && racing.length > room)) return;
  const offset = racing.length > room ? wave * RAIDS.most % racing.length : 0;
  const homes = racing.slice(0, room).map((_, i) => state.world.zones[racing[(i + offset) % racing.length].seat]);
  const side = below(state.streams, 'raiders', 2) ? 1 : -1;
  const spots = entries({ map: state.world }, homes, side) ?? entries({ map: state.world }, homes, side === 1 ? -1 : 1);
  if (!spots) return;
  const tier = state.pirates && raidTier(wave, state.pirates);
  const { name, modules } = shipOfWave(tier ?? wave);
  const cargo = tier === undefined ? AMMO : raidCargo(tier, state.seed, wave);
  let count = 0;
  for (const { x, y, heading } of spots) {
    const hull = assemble(state, corp.seat, name, modules, cargo);
    const shape = shapeOf(hull);
    // An inward offset can enter a protected zone even if the rim was clear.
    let placed = false;
    for (let i = 0; i < 40; i++) {
      Object.assign(hull, { x: Math.round(x + cosine(heading) * i * 4000), y: Math.round(y + sine(heading) * i * 4000), heading, moved: state.tick });
      if (blockedAt(state, hull, shape) || (state.pirates && isProtected(state.world, hull))) continue;
      placed = true;
      break;
    }
    for (const part of hull.parts) {
      pour(state.ledger.arrived, part.made);
      insideOf(part, state.ledger.arrived);
      countGift(corp, insideOf(part));
    }
    if (state.pirates && !placed) leave(state, corp, hull.id);
    else count++;
  }
  if (count) for (const { seat } of racing) notify(state, seat, { code: 'raidersSighted', urgent: true, n: count });
}

/** It is out at the edge of the belt again, with everything that it has and everybody who lives on it. */
function leave(state: State, corp: Corp, id: number) {
  const hull = hullOf(state, id);
  if (!hull) return;
  const { ledger } = state;
  for (const part of hull.parts) {
    pour(ledger.exported, part.made);
    insideOf(part, ledger.exported);
    ledger.energyLost += part.energy;
  }
  for (const ghost of hull.ghosts) pour(ledger.exported, ghost.made);
  for (const bot of corp.bots) {
    if (bot.home !== id || !bot.n) continue;
    ledger.exported[bot.good!] += bot.n;
    bot.good = null;
    bot.n = 0;
  }
  hull.parts = [];
  hull.ghosts = [];
  remove(state, hull);
}
