import { cosine, sine, type Stock } from '../../shared';
import { pour } from '../bag';
import { abandon, remove } from '../damage';
import { hullOf, hullsOf } from '../hull';
import { insideOf } from '../industry';
import { assemble } from '../match';
import { notify } from '../notices';
import { perform } from '../orders';
import { blockedAt, shapeOf } from '../physics';
import { below } from '../random';
import { GIVES_UP, RAIDS, decidePirates, entries, newPirateMind, shipOfWave, waveAt, type PirateMind } from '../rivals/colony/pirates';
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

/** Ticks between two looks at the view, as for every rival. */
const LOOK = 20;
/** Steel for the guns. */
const AMMO: Stock = { steel: 30 };

export function runRaiders(state: State, colony: ColonyState) {
  const corp = state.corps.find((c) => c.raider);
  if (!corp) return;
  const wave = waveAt(state.tick, colony.clock.ends);
  if (wave !== null) come(state, corp, wave);
  if ((state.tick + corp.seat * 7) % LOOK || !hullsOf(state, corp.seat).length) return;
  const mind = (corp.mind ??= newPirateMind()) as PirateMind;
  const { orders, gone } = decidePirates(viewFor(state, corp.seat), mind);
  for (const order of orders) perform(state, corp.seat, order);
  for (const id of gone) leave(state, corp, id);
  // A ship that cannot get away any more is given up in the end. What is left of it is a wreck like any other.
  for (const hull of hullsOf(state, corp.seat)) if (state.tick - (mind.raids[hull.id]?.began ?? state.tick) > GIVES_UP) abandon(state, hull);
}

/** One ship for every company that is still in the race, all at the same moment. If there is no place for all of them, none comes. */
function come(state: State, corp: Corp, wave: number) {
  const racing = state.corps.filter((c) => !c.conceded);
  if (racing.length + hullsOf(state, corp.seat).length > RAIDS.most) return;
  const homes = racing.map(({ seat }) => state.world.zones[seat]);
  const side = below(state.streams, 'raiders', 2) ? 1 : -1;
  const spots = entries({ map: state.world }, homes, side) ?? entries({ map: state.world }, homes, side === 1 ? -1 : 1);
  if (!spots) return;
  const { name, modules } = shipOfWave(wave);
  for (const { x, y, heading } of spots) {
    const hull = assemble(state, corp.seat, name, modules, AMMO);
    const shape = shapeOf(hull);
    // Further in along its way until there is no rock.
    for (let i = 0; i < 40; i++) {
      Object.assign(hull, { x: Math.round(x + cosine(heading) * i * 4000), y: Math.round(y + sine(heading) * i * 4000), heading, moved: state.tick });
      if (!blockedAt(state, hull, shape)) break;
    }
    for (const part of hull.parts) {
      pour(state.ledger.arrived, part.made);
      insideOf(part, state.ledger.arrived);
      countGift(corp, insideOf(part));
    }
  }
  for (const { seat } of racing) notify(state, seat, { code: 'raidersSighted', urgent: true, n: spots.length });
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
