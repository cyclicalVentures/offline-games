/** Test profile only. Puts two ships nose to nose into a saved solo match: the player's with all four guns, and
 * one of a rival without any, with or without shields. The fight itself is the real one, from the rules. */
import { perform } from '../src/games/belt-foundry/core/orders';
import { runSight } from '../src/games/belt-foundry/core/sight';
import { shipOfWave, type PirateMind } from '../src/games/belt-foundry/core/rivals/colony/pirates';
import { assemble } from '../src/games/belt-foundry/core/match';
import { defOf } from '../src/games/belt-foundry/core/hull';
import { Authority } from '../src/games/belt-foundry/net/authority';
import { BrowserStore } from '../src/games/belt-foundry/net/store';
import { CELL, TURN, inspect, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';

const at = (type: Placed['type'], x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const row = (from: number, to: number, y: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', from + i, y));
const down = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at('corridor', x, from + i));

const GUNS: Partial<Record<ModuleType, number>> = { heavyBeam: -5, beam: -3, cannon: 1, heavyCannon: 2 };
/** Guns in front, a hall behind them, everything else along the way to the back. */
export const armed = (guns: readonly ModuleType[] = ['heavyBeam', 'beam', 'cannon', 'heavyCannon']): readonly Placed[] => [
  ...row(-10, 0, 0),
  at('corridor', -10, -1),
  ...down(0, -5, -1),
  ...down(0, 1, 3),
  ...guns.map((g) => at(g, 1, GUNS[g]!)),
  at('shield', 1, -1),
  at('radar', 1, 0),
  at('command', -3, -2),
  at('quarters', -6, -2),
  at('quarters', -9, -2),
  at('reactor', -3, 1),
  at('reactor', -5, 1),
  at('storage', -8, 1),
  at('airlock', -10, 1, 1),
  at('thruster', -12, -1, 2),
  at('thruster', -12, 0, 2),
];
export const target = (shielded: boolean): readonly Placed[] => [
  ...row(-6, 0, 0),
  ...down(0, -4, -1),
  ...down(0, 1, 4),
  at('storage', 1, -4),
  at('reactor', 1, -2),
  at('reactor', 1, 0),
  at('storage', 1, 2),
  ...[-4, -3, -2, -1, 0, 1, 2, 3].map((y) => at('plating', y < -2 || y > 1 ? 4 : 3, y)),
  at('airlock', -7, 0, 2),
  at('command', -2, -2),
  at('quarters', -5, -2),
  at('reactor', -2, 1),
  at('storage', -5, 1),
  ...(shielded ? [at('heavyShield', -2, -4), at('shield', 1, 4)] : []),
];

export async function saveBattle({ shielded = false, guns, far = 27, health = 100, steer = false }: {
  shielded?: boolean; guns?: ModuleType[]; far?: number; health?: number; steer?: boolean;
} = {}) {
  for (const design of [armed(guns), target(shielded)]) {
    // Installed rooms of a saved hull retain their legacy 3×2 storage.
    const { issues } = inspect(design.map((room, id) => ({ ...room, id })));
    if (issues.length) throw Error('No good ship: ' + JSON.stringify(issues));
  }
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const old = state.hulls.filter((h) => h.owner < 2);
    // Far from any home, where nobody is protected, and with nothing in the way.
    const [x, y] = [0, 330 * CELL];
    const a = assemble(state, 0, 'Warden', armed(guns), { steel: 200 });
    const b = assemble(state, 1, 'Target', target(shielded), {});
    Object.assign(a, { x, y, heading: 0, stance: steer ? 'hold' : 'attack', collect: false });
    Object.assign(b, { x: x + far * CELL, y, heading: TURN / 2, stance: 'hold', collect: false });
    state.hulls = state.hulls.filter((h) => !old.includes(h));
    for (const corp of state.corps.slice(0, 2)) corp.bots = corp.bots.filter((bot) => bot.home === (corp.seat ? b : a).id);
    state.rocks = state.rocks.filter((r) => Math.hypot(r.x - x, r.y - y) > 90 * CELL);
    // The other side only holds still. Nobody plays it.
    state.corps[1].human = true;
    if (!steer) for (const part of a.parts) if (part.type === 'thruster') part.on = false;
    if (health < 100) for (const part of b.parts) if (part.type !== 'command') part.hp = Math.round((defOf(part).integrity * health) / 100);
    await game.flush(true);
  } finally {
    unlock();
  }
}

/** Place an outbound ship near the starter fleet in a disposable browser save.
 * From Resume onward the actual pilot, visibility and display code run. */
export async function saveOutbound(pirate: boolean) {
  const store = new BrowserStore();
  const [slot, ...more] = await store.list();
  if (!slot || more.length || slot.mode !== 'solo') throw Error('Expected an isolated solo test');
  const unlock = await store.hold(slot.match);
  try {
    const game = await Authority.restore(store, slot.match);
    const { state } = game;
    const [pilot, courier] = state.hulls.filter(h => h.owner === 0);
    const x = 330 * CELL, y = 0;
    Object.assign(pilot, { x, y, heading: 0, stance: 'hold' });
    Object.assign(courier, { x: x - 21 * CELL, y, heading: 0, stance: 'hold' });
    state.rocks = state.rocks.filter(r => Math.abs(r.y) > 60 * CELL || r.x < x - 100 * CELL);
    const side = pirate ? state.corps.find(c => c.raider)! : state.corps[1];
    const design = shipOfWave(0);
    const ship = pirate ? assemble(state, side.seat, design.name, design.modules, { steel: 30 }) :
      state.hulls.find(h => h.owner === side.seat)!;
    Object.assign(ship, { x: x + 22 * CELL, y, heading: 0, stance: 'hold', vx: CELL, moved: state.tick });
    if (pirate) {
      side.mind = { raids: { [ship.id]: { began: state.tick, strength: 1, prey: null, aim: null,
        since: state.tick, had: 30, leaves: true } } } satisfies PirateMind;
    } else {
      side.human = true;
      if (!perform(state, side.seat, { type: 'move', ship: ship.id, x: x + 70 * CELL, y: y + 26 * CELL, heading: null, queue: false }).ok)
        throw Error('Failed to start the rival ship');
    }
    runSight(state, true);
    await game.flush(true);
    return { pilot: pilot.id, courier: courier.id, target: ship.id };
  } finally {
    unlock();
  }
}
