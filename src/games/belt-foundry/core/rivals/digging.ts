import { CELL, MODULES, units, type ModuleDef, type OwnShipView, type RockView } from '../../shared';
import { far, type Survey } from './survey';

/** It leaves a rock where its drills got nothing done for this long, */
export const STILL = 450;
/** and one where they cut nothing but bare rock for this long, however fast. The longest that still led to ore was 1,600. */
export const BARE = 2400;
/** Closer to the edge of a rock than this it has as good as arrived. Something may still keep it further off than its drills reach. */
const BESIDE = 40 * CELL;

/** Cells of a rock that are not cut away yet, with ore in them or without. */
export const solidIn = (rock: RockView) => rock.cells.reduce((sum, row) => sum + row.replace(/\./g, '').length, 0);
const drills = (ship: OwnShipView) => Object.values(ship.modules).some((m) => (MODULES[m.type] as ModuleDef).drill && m.status.state === 'running');

/**
 * Whether its drills get on with a rock. The ore in it does not get less all the time: they cut what is in front of them
 * first, and that can be bare rock for a minute. A player sees the hole grow, so cells that are gone count as well as
 * ore. They count only while a drill of its own runs, for others may dig there too. What is aboard says nothing about
 * all this, because the machines use it up meanwhile.
 *
 * Without the second limit it would dig through all of a rock whose ore it never gets at. That one goes on while it moves
 * to another spot beside the same rock, so it does not wait for good either where its drills never get near.
 */
export function getsOn({ mind, view: { tick }, ship }: Survey, rock: RockView): boolean {
  const ore = units(rock.stock ?? {}),
    solid = solidIn(rock);
  const mining = ship.activity === 'mining';
  const beside = far(ship, rock) < ship.radius + rock.radius + BESIDE;
  const { gain } = mind;
  if (!mining && !beside) {
    mind.gain = { ore, tick, solid, fed: tick };
    return true;
  }
  // It has only just begun, or this mind is from before it looked at the cells.
  if (!gain.ore) Object.assign(gain, { ore, tick, fed: tick });
  gain.solid ??= solid;
  gain.fed ??= gain.tick;
  if (!mining) gain.tick = tick;
  else if (rock.stock && drills(ship)) {
    if (ore < gain.ore) gain.tick = gain.fed = tick;
    if (solid < gain.solid) gain.tick = tick;
    Object.assign(gain, { ore, solid });
  }
  return tick - gain.tick <= STILL && tick - gain.fed <= BARE;
}

/** How it was up to rules 38. Only for replaying the last seconds of a match that was saved under those. */
export function getsOn38({ mind, view: { tick }, ship }: Survey, rock: RockView | undefined): boolean {
  const left = rock?.stock ? units(rock.stock) : 0;
  if (ship.activity !== 'mining' || !mind.gain.ore || left < mind.gain.ore) mind.gain = { ore: left, tick };
  return tick - mind.gain.tick <= STILL;
}
