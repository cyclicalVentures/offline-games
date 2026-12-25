/** Fixed practice projection. No ticking, match rules, order processing or saves. */
import {
  BLUEPRINTS,
  CONTRACT,
  CELL,
  GOOD_INFO,
  GOODS,
  PROJECT,
  STARTER,
  PRESET_PRIORITIES,
  inspect,
  moduleId,
  motionOf,
  fromRadians,
  units,
  type View,
  type OwnShipView,
  type Stock,
  type BookView,
  type Good,
  type CorpView,
} from '../shared';

function ship(name: string, x: number, y: number, angle: number, stock: Stock): OwnShipView {
  const layout = inspect(STARTER.modules);
  return {
    own: true,
    owner: 0,
    name,
    x,
    y,
    heading: fromRadians(angle),
    at: 0,
    sighting: 1,
    radius: 4500,
    pivot: { x: 4000, y: 2000 },
    docked: [],
    route: [],
    activity: 'holding',
    motion: motionOf(STARTER.modules, units(stock)),
    mass: layout.mass + units(stock),
    depotInReach: false,
    mining: null,
    stance: 'defend',
    target: null,
    preset: 'industrial',
    priorities: { ...PRESET_PRIORITIES.industrial },
    modules: Object.fromEntries(
      STARTER.modules.map((p) => [
        moduleId(p.x, p.y),
        {
          ...p,
          built: true,
          health: 100,
          on: true,
          priority: null,
          status: p.type === 'miner' ? 'noEnergy' : 'idle',
          energy: ['miner', 'cabin', 'thruster'].includes(p.type)
            ? { stored: p.type === 'miner' ? 0 : 120, capacity: 240, incoming: 0 }
            : undefined,
        },
      ]),
    ),
    cargo: { stock, capacity: layout.hold, held: {}, incoming: 0, unreachable: {} },
    energy: { output: 8, delivered: 5, used: 6, stored: 120, capacity: 480 },
    robots: { total: 4, idle: 2 },
    workers: Object.fromEntries(
      [1, 2, 3, 4].map((id) => [
        id,
        {
          home: 1,
          carrying: id === 1 ? { good: 'iron', n: 2 } : id === 2 ? { energy: 240 } : null,
          task: id === 1 ? 'clear' : id === 2 ? 'energy' : null,
          step: id < 3 ? 'carrying' : null,
          stranded: false,
          at: {
            ship: 1,
            from: { x: (id + 0.5) * CELL, y: 1.5 * CELL },
            to: { x: (id + 0.5) * CELL, y: 1.5 * CELL },
            start: 0,
            end: 0,
          },
        },
      ]),
    ),
    work: [],
    transfers: {},
    rules: {},
    shortage: {},
  };
}
function book(good: Good, i: number): BookView {
  const p = good === 'steel' ? 1000 : GOOD_INFO[good].reference;
  const trades = Array.from({ length: 48 }, (_, j): BookView['trades'][number] => [
    j * 90,
    p + 100 * Math.round(Math.sin((j + i) * 0.85) + Math.cos(j * 0.33 + i)),
    1 + ((j * 3 + i) % 11),
    'buy',
  ]);
  return {
    bids: [0, 1, 2, 3, 4]
      .filter((j) => p > 100 * (j + 1))
      .map((j) => [p - (j + 1) * 100, 3 + ((i * 5 + j * 7) % 16)]),
    asks: good === 'core' ? [] : [0, 1, 2, 3, 4].map((j) => [p + j * 100, 20 - j * 2]),
    last: { tick: trades.at(-1)![0], price: trades.at(-1)![1], qty: trades.at(-1)![2] },
    volume: trades.reduce((n, t) => n + t[2], 0),
    trades,
    candles: [],
  };
}
const project = { variant: 0, bom: BLUEPRINTS[0] };
const sites = [
  [108, 135, 0],
  [208, 64, 1],
  [407, 85, 3],
  [640, 220, 2],
  [350, 275, 4],
  [720, 80, 5],
  [153, 262, 0],
];
export const sample: View = {
  contract: CONTRACT,
  match: 'school',
  seat: 0,
  tick: 4230,
  project,
  corps: Object.fromEntries(
    ['Kestrel Works', 'Solar Forge', 'Deepfield', 'Arc Freight'].map((name, i) => [
      i,
      {
        name,
        human: !i,
        truce: null,
        conceded: false,
        offersDraw: false,
        project: Object.fromEntries(
          PROJECT.map((k, j) => {
            const needed = units(project.bom[k]),
              online = j < i % 3;
            return [k, { online, needed, installed: online ? needed : 0 }];
          }),
        ) as CorpView['project'],
      },
    ]),
  ),
  map: {
    radius: 1000,
    zones: { 0: { x: 224, y: 165, radius: 151 } },
    depot: { x: 580, y: 99, radius: 52, reach: 43, safe: 120 },
    fog: { tile: 20, seen: [] },
  },
  me: {
    cash: 37000,
    cashHeld: 2000,
    depot: {
      capacity: 180,
      stock: { iron: 8, copper: 3, ice: 4, carbon: 6, steel: 3, wire: 2 },
      held: { iron: 2 },
      incoming: 2,
      expansion: null,
    },
    orders: {
      1: {
        good: 'steel',
        side: 'buy',
        qty: 2,
        filled: 0,
        kind: 'limit',
        limit: 1000,
        cash: 0,
        placed: 240,
        state: 'open',
        stop: null,
      },
      2: {
        good: 'iron',
        side: 'sell',
        qty: 2,
        filled: 0,
        kind: 'stop',
        limit: 400,
        cash: 0,
        placed: 600,
        state: 'waiting',
        stop: 500,
      },
    },
    fills: {},
    outside: {},
  },
  ships: {
    1: ship('Kestrel', 275, 188, -0.28, { iron: 8, steel: 6, motor: 1, control: 3, polymer: 1, wire: 1 }),
    2: ship('Piper', 475, 250, 0.4, {}),
  },
  contacts: {},
  shots: {},
  feed: {},
  result: null,
  deposits: Object.fromEntries(
    sites.map(([x, y, index], i) => [
      i,
      {
        x,
        y,
        kind: 'asteroid',
        live: true,
        stock: { [GOODS[index]]: 18 + i * 3 },
        radius: 15,
        at: 0,
        seen: 0,
        vx: 0,
        vy: 0,
        leaves: null,
      },
    ]),
  ),
  market: Object.fromEntries(GOODS.map((g, i) => [g, book(g, i)])) as View['market'],
  news: { 1: { good: 'steel', qty: 24, price: 1800, filled: 0, opens: 3000, closes: 11400, state: 'open' } },
};
