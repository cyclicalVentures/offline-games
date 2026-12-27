/** Fills the sample view of the control tests, so that every panel has something to show: rooms of all
 * kinds with typical troubles, plans, orders, transfers, a second ship and a rival. */
import {
  GOODS,
  MODULES,
  boxOf,
  type Blocker,
  type ModuleType,
  type OwnModuleView,
  type OwnShipView,
  type RivalModuleView,
  type View,
} from '../src/games/belt-foundry/shared';

/** Adds the rooms and returns their numbers by type. */
export function furnish(v: View) {
  const s = v.ships[1] as OwnShipView;
  const ids: Partial<Record<ModuleType, number>> = {};
  for (const [id, m] of Object.entries(s.modules)) {
    ids[m.type] ??= +id;
    if (m.storage) ids.storage ??= +id;
  }
  let y = 4;
  const trouble = (state: 'blocked' | 'ready', ...blockers: Blocker[]) => ({ state, blockers });
  const add = (type: ModuleType, more: Partial<OwnModuleView> = {}) => {
    const d = MODULES[type];
    const id = 50 + y;
    const m: OwnModuleView = { type, x: -8, y, rot: 0, health: 100, on: true, priority: 'medium', status: { state: 'running', blockers: [] }, ...more };
    if (d.energy) m.energy ??= { stored: d.energy.store / 2, capacity: d.energy.store, incoming: 0 };
    if (d.posts) m.staff ??= { have: d.posts.length, need: d.posts.length, coming: 0 };
    y += boxOf(m).h;
    s.modules[id] = m;
    ids[type] = id;
  };
  add('fab1', {
    status: trouble(
      'blocked',
      { code: 'noMaterial', good: 'iron', have: 2, need: 6, supply: 'none' },
      { code: 'noEnergy', stored: 10, need: 60, supply: 'coming' },
    ),
    fab: { good: 'steel', set: 'steel', tier: 1, changing: null, limit: 20, have: 12, batch: { done: 0.4, at: 0, pace: 0 }, rate: 18, bestRate: 60 },
    input: { stock: { iron: 2, carbon: 4 }, want: { iron: 12, carbon: 4 }, incoming: {} },
    output: { steel: 6 },
  });
  add('fab2', { status: trouble('blocked', { code: 'noRecipe' }), fab: { good: null, set: null, tier: 2, changing: null, limit: 20, have: 0, batch: null, rate: 0, bestRate: 0 } });
  add('fab3', {
    status: trouble('ready', { code: 'stockTarget', good: 'steel', have: 20, limit: 20 }),
    fab: { good: 'steel', set: 'steel', tier: 3, changing: null, limit: 20, have: 20, batch: null, rate: 0, bestRate: 60 },
    input: { stock: { iron: 6 }, want: { iron: 12, carbon: 4 }, incoming: { iron: 4 } },
  });
  const drill = s.modules[ids.drill!] ?? undefined;
  if (drill) {
    drill.drill = { rock: 2, x: 3, y: 1, cut: { done: 0.3, at: 0, pace: 0 } };
    drill.health = 62;
    drill.lacks = { steel: 4 };
  } else add('drill', { drill: { rock: 2, x: 3, y: 1, cut: { done: 0.3, at: 0, pace: 0 } } });
  add('cannon', {
    status: trouble('blocked', { code: 'noMaterial', good: 'steel', have: 0, need: 4, supply: 'coming' }, { code: 'noTarget' }),
    input: { stock: {}, want: { steel: 40 }, incoming: { steel: 20 } },
  });
  add('beam', { on: false, status: trouble('blocked', { code: 'off' }) });
  add('shield');
  add('interceptor', { input: { stock: { steel: 12 }, want: { steel: 20 }, incoming: {} } });
  add('heavyCannon', { status: trouble('blocked', { code: 'noOperator', have: 1, need: 3, bot: 'waiting' }) });
  s.ghosts[90] = { type: 'warpCore', x: 4, y: 6, rot: 0, delivered: { steel: 10 }, wanting: { steel: 30, truss: 8, motor: 8 }, incoming: { steel: 5 }, waits: 'materials' };
  s.ghosts[90].supply = { available: { steel: 25 }, owned: { steel: 25 } };
  s.ghosts[91] = { type: 'corridor', x: 4, y: 5, rot: 0, delivered: {}, wanting: {}, incoming: {}, waits: 'stop' };
  s.route = [
    { kind: 'move', x: 160000, y: 20000, eta: 240 },
    { kind: 'mine', x: 112000, y: 0, eta: 600 },
  ] as unknown as OwnShipView['route'];
  s.cargo.stock = { steel: 38, wire: 10, wafer: 4, coolant: 7, polymer: 6, iron: 22, copper: 9 };
  s.cargo.held = { steel: 12 };
  s.cargo.incoming = { iron: 6 };
  const { quarters, command, storage } = ids;
  v.ships[3] = {
    ...structuredClone(s),
    name: 'Courier',
    x: 130000,
    route: [],
    ghosts: {},
    modules: Object.fromEntries([quarters, command, storage].map((id) => [id, structuredClone(s.modules[id!])])),
  };
  const rival = (type: ModuleType, x: number, health = 100): RivalModuleView => ({ type, x, y: 0, rot: 0, health, running: true });
  v.ships[7] = {
    ...structuredClone(s),
    own: false,
    owner: 1,
    name: 'Wayfarer',
    sighting: 4,
    x: 330000,
    y: 150000,
    modules: { 1: rival('command', 0), 2: rival('reactor', 3, 74), 3: rival('thruster', 6), 4: rival('cannon', 8, 38), 5: rival('quarters', 9) },
  } as unknown as View['ships'][number];
  v.me.depot.stations[0].stock = { steel: 60, wire: 24, iron: 40, wafer: 12 };
  v.me.depot.stations[0].held = { steel: 20 };
  v.me.depot.incoming = 15;
  v.me.depot.expansion = { cost: { steel: 40, truss: 6 }, adds: 200 };
  v.me.transfers = { 1: { from: 'depot', to: 1, left: { wire: 8 }, carried: { wire: 4 }, moved: 12, state: 'moving' } };
  const order = (n: number, state: string, filled: number) => ({ side: 'buy', kind: 'limit', good: GOODS[n], qty: 20, filled, limit: 900 + n * 100, stop: null, state, why: null, placed: n * 100, cash: 0 });
  v.me.orders = { 1: order(0, 'filled', 20), 2: order(2, 'open', 5) } as unknown as View['me']['orders'];
  v.me.fills = { 1: { tick: 300, side: 'buy', qty: 20, good: 'iron', price: 900 } } as unknown as View['me']['fills'];
  v.feed = {
    1: { tick: 100, code: 'moduleBuilt', urgent: false, ship: 1, module: 50, type: 'fab1' },
    2: { tick: 220, code: 'missingParts', urgent: true, ship: 1, module: 90, type: 'warpCore' },
    3: { tick: 260, code: 'orderFilled', urgent: false, good: 'iron', n: 20 },
  };
  return ids;
}
