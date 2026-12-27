import { MODULES, type ModuleDef, type RockId, type RockView, type ShipId, type View } from '../shared';
import { button, esc } from './icons';
import { ores, stocks } from './inspection';
import { owned } from './controls';

/** Rooms without which no ship runs. */
const VITAL: [string, (d: ModuleDef, type: string) => unknown][] = [
  ['a command module', (_, type) => type === 'command'],
  ['a reactor', (d) => d.reactor],
  ['bot quarters', (d) => d.bots],
];
const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** The ship that already has a bot on the way to a wreck. */
export const sender = (v: View, rock: RockId) => owned(v).find(({ s }) => s.claim === rock);
/** The ship to send: the chosen one, unless its bots cannot get there and those of another ship can. */
export function claimer(v: View, ship: ShipId, rock: RockId) {
  const near = owned(v).filter(({ s }) => s.near.wrecks?.includes(rock));
  return (near.find(({ id }) => id === ship) ?? near[0])?.id ?? ship;
}
/** What somebody gets with a wreck, and what it still takes to fly it. */
export function wreckBody(v: View, id: RockId, rock: RockView) {
  const { ship, live } = rock;
  if (!ship)
    return (live ? '<p>No airlock on it still works, so no bot can get in. Drills can take it apart.</p>' : '') + ores(rock);
  const missing = VITAL.flatMap(([name, is]) => (ship.rooms.some((r) => is(MODULES[r.type], r.type)) ? [] : [name]));
  const by = sender(v, id);
  const near = by && by.s.near.wrecks?.includes(id);
  return `<p>${
    !by
      ? (v.colony ? '' : 'Nobody is aboard. ') + 'Send a bot in through the airlock, and the ship is yours.'
      : near
        ? `<b>A bot from ${esc(by.s.name)} takes it over.</b>`
        : `<b>${esc(by.s.name)} flies there, and then a bot goes over.</b>`
  }</p>
    ${missing.length ? `<p>To fly again it needs ${list(missing)}. Stay close, so that your bots can build it.</p>` : ''}
    <h3>Cargo aboard</h3>${stocks(ship.cargo, 'None')}
    <h3>As scrap</h3>${ores(rock, '')}`;
}
export function wreckButton(v: View, ship: ShipId, id: RockId, rock: RockView, ready: boolean) {
  if (!rock.ship) return '';
  if (sender(v, id)) return button('callBack', 'Call it off', 'close');
  const by = claimer(v, ship, id);
  const s = v.ships[by];
  return button('claim', 'Claim', 'ship', 'hot', !ready && !(s?.own && s.near.wrecks?.includes(id)));
}
