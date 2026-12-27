import { GOOD_INFO, type Good } from './goods';
import type { RockId, ShipId } from './units';

/** Where help is. Never mixes up "there is none" with "nobody is free to bring it". */
export type Supply =
  /** There is none on this ship. */
  | 'none'
  /** There is some, and it waits for a free bot. */
  | 'waiting'
  /** A bot is bringing it. */
  | 'coming'
  /** There is some, but no way for a bot to bring it now, neither along corridors nor from airlock to airlock. */
  | 'noRoute';

/** One thing that keeps a module from working. Several can hold at once. */
export type Blocker =
  /** Too damaged to work. Bots repair it when they have the materials. */
  | { code: 'damaged'; health: number }
  /** Bots cannot walk there from their quarters. */
  | { code: 'unreachable' }
  | { code: 'off' }
  | { code: 'noOperator'; have: number; need: number; bot: Exclude<Supply, 'none'> | 'none' }
  | { code: 'noEnergy'; stored: number; need: number; supply: Supply }
  /** Loaded, needed for the next batch or shot, and where more is. */
  | { code: 'noMaterial'; good: Good; have: number; need: number; supply: Supply }
  /** Finished goods fill its bin and no storage room has space for them. */
  | { code: 'outputFull'; good: Good; room: boolean }
  | { code: 'stockTarget'; good: Good; have: number; limit: number }
  | { code: 'noRecipe' }
  /** A drill with nothing solid in range, or a gun with nobody to fire at. */
  | { code: 'noTarget' }
  /** Rock or a wreck lies between a gun and what it aims at. It holds its fire. */
  | { code: 'rockInWay'; rock: RockId }
  /** The same with your own ship, a protected one, or one it was not told to attack. */
  | { code: 'shipInWay'; ship: ShipId }
  /** The ship has no working command module. */
  | { code: 'noCommand' }
  /** Something of the ship is right behind the nozzle of a thruster. */
  | { code: 'choked'; clear: number }
  /** So many bots wait for the lift of a storage room. No trouble, only slow. */
  | { code: 'liftBusy'; waiting: number };
export type BlockerCode = Blocker['code'];

export interface Status {
  /**
   * `running`: doing its work right now. `ready`: could work, but there is
   * nothing to do. `blocked`: something is wrong, see `blockers`.
   */
  state: 'running' | 'ready' | 'blocked';
  /** Everything in its way, most important first. The first one belongs on the module's icon. */
  blockers: Blocker[];
}

/** Reasons that are no trouble. The room could work, there is just nothing to do. */
export const quiet = (b: Blocker) => b.code === 'stockTarget' || b.code === 'noTarget' || b.code === 'liftBusy';

/** A fabricator at its limit has no use for these before some of its goods are gone. */
const later: Blocker['code'][] = ['noEnergy', 'noOperator', 'noMaterial'];
/** These would keep it from working below its limit as well. */
const first: Blocker['code'][] = ['off', 'damaged', 'unreachable'];
/** Why a room does not work, most important first. At its limit a fabricator rests because of that and nothing else. */
export function reasonsOf(m: { status: Status }): Blocker[] {
  const { blockers } = m.status;
  const limit = blockers.find((b) => b.code === 'stockTarget');
  if (!limit) return blockers;
  const rest = blockers.filter((b) => b !== limit && !later.includes(b.code));
  return [...rest.filter((b) => first.includes(b.code)), limit, ...rest.filter((b) => !first.includes(b.code))];
}

const more = (supply: Supply, what: string) =>
  supply === 'coming'
    ? `A bot is bringing ${what}.`
    : supply === 'waiting'
      ? `There is some on board. It waits for a free bot.`
      : supply === 'noRoute'
        ? `There is some on board, but bots have no way to bring it here.`
        : `There is none on this ship.`;

/** A short label for the icon, and one or two plain sentences for the panel. */
export function explain(b: Blocker, incoming = 0): { label: string; detail: string } {
  switch (b.code) {
    case 'damaged':
      return {
        label: 'Damaged',
        detail: `Too damaged to work. Bots repair it once the materials are on board.`,
      };
    case 'unreachable':
      return { label: 'No way in', detail: 'Bots cannot get here from their quarters. That takes a corridor, or an airlock on both sides while the ship is slow.' };
    case 'off':
      return { label: 'Switched off', detail: 'You switched this off.' };
    case 'noOperator':
      return {
        label: `Staff ${b.have}/${b.need}`,
        detail:
          b.bot === 'coming'
            ? 'A bot is on its way.'
            : b.bot === 'noRoute'
              ? 'No bot can get here.'
              : b.bot === 'waiting'
                ? 'Every bot is busy with something more important.'
                : 'This ship has no bots.',
      };
    case 'noEnergy':
      return {
        label: 'No energy',
        detail: `${b.stored} of ${b.need} energy loaded. ${
          b.supply === 'none' ? 'The reactors on this ship are empty.' : more(b.supply, 'a packet')
        }`,
      };
    case 'noMaterial': {
      const name = GOOD_INFO[b.good].name.toLowerCase();
      const due = Math.max(0, b.need - b.have);
      const coming = Math.min(due, incoming);
      const left = due - coming;
      return {
        label: left ? (b.have ? `Low on ${name}` : `No ${name}`) : `Waiting for ${name}`,
        detail: `${b.have} ${name} loaded of ${b.need}.` +
          (coming ? ` ${coming} on the way.` : '') +
          (left ? ` ${left} still needed.` + (coming ? '' : ' ' + more(b.supply, 'some')) : ''),
      };
    }
    case 'outputFull':
      return {
        label: 'Output full',
        detail: b.room
          ? `Finished ${GOOD_INFO[b.good].name.toLowerCase()} waits for a bot to take it away.`
          : `No storage room has space for ${GOOD_INFO[b.good].name.toLowerCase()}.`,
      };
    case 'stockTarget':
      return {
        label: 'Production limit reached',
        detail: `This ship has ${b.have} ${GOOD_INFO[b.good].name.toLowerCase()}, and your limit is ${b.limit}. It goes on by itself when there are fewer.`,
      };
    case 'noRecipe':
      return { label: 'No recipe', detail: 'Choose what it should make.' };
    case 'noTarget':
      return { label: 'Nothing in range', detail: 'There is nothing within its reach.' };
    case 'rockInWay':
      return {
        label: 'Rock in the way',
        detail: 'Shots do not go through rock. It fires again when the line to the target is clear.',
      };
    case 'shipInWay':
      return {
        label: 'Ship in the way',
        detail: 'A shot would hit a ship you do not want to hit. It fires again when the line to the target is clear.',
      };
    case 'noCommand':
      return { label: 'No command', detail: 'The ship has no working command module.' };
    case 'choked':
      return {
        label: 'Exhaust blocked',
        detail: `Part of the ship is right behind its nozzle, so it gives no push. It needs ${b.clear} empty cells there.`,
      };
    case 'liftBusy':
      return { label: 'Waiting for the lift', detail: b.waiting > 1 ? `${b.waiting} bots wait for the lift.` : 'A bot waits for the lift.' };
  }
}
