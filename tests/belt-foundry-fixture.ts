/** Projection for isolated controls and gesture tests only. No production imports. */
import { UNARMED } from './belt-foundry/unarmed';
import {
  CONTRACT,
  BLUEPRINTS,
    GOODS,
  MODULES,
  PROJECT,
  inspect,
  pivotOf,
  spotIn,
  BUNK_SPOTS,
  type BotView,
  type OwnModuleView,
  type OwnShipView,
  type View,
} from '../src/games/belt-foundry/shared';

const modules: Record<number, OwnModuleView> = {};
const bots: Record<number, BotView> = {};
const parts = UNARMED.modules;
const home = parts.findIndex((p) => p.type === 'quarters') + 1;
let slot = 0;
parts.forEach((p, i) => {
  const m: OwnModuleView = (modules[i + 1] = {
    ...p,
    health: 100,
    on: true,
    status: { state: 'running', blockers: [] },
    priority: 'medium',
  });
  const d = MODULES[p.type];
  if (d.energy) m.energy = { stored: d.energy.store / 2, capacity: d.energy.store, incoming: 0 };
  if (d.storage)
    m.storage = {
      allow: null,
      stacks: [
        ['steel', 18],
        ['wire', 10],
        ['wafer', 4],
        null,
        null,
        null,
        ['steel', 20],
        ['coolant', 7],
        ['polymer', 6],
        null,
        null,
        null,
      ],
      size: 20,
      incoming: {},
      held: {},
    };
  if (d.posts) {
    m.staff = { have: d.posts.length, need: d.posts.length, coming: 0 };
    for (const post of d.posts) {
      const point = spotIn(m, post);
      bots[++slot] = {
        home: { ship: 1, module: home },
        place: { ship: 1, path: [[point.x, point.y]], start: 0 },
        carrying: null,
        task: 'operate',
        step: 'working',
        good: null,
        from: null,
        to: { ship: 1, module: i + 1 },
        act: { do: 'operate', good: null, n: 0, at: { ship: 1, module: i + 1 }, start: 0, end: null },
      };
    }
  }
});
const operators = slot;
bots[++slot] = {
  home: { ship: 1, module: home },
  place: {
    ship: 1,
    path: [
      [-2.5, 0.5],
      [-1.5, 0.5],
    ],
    start: 0,
  },
  carrying: 'energy',
  task: 'energy',
  step: 'toTarget',
  good: null,
  from: null,
  to: null,
  act: null,
};
while (slot < 10) {
  const point = spotIn(modules[home], BUNK_SPOTS[slot]);
  bots[++slot] = {
    home: { ship: 1, module: home },
    place: { ship: 1, path: [[point.x, point.y]], start: 0 },
    carrying: null,
    task: null,
    step: 'resting',
    good: null,
    from: null,
    to: null,
    act: null,
  };
}
const stock = { steel: 38, wire: 10, wafer: 4, coolant: 7, polymer: 6 };
const ship: OwnShipView = {
  own: true,
  owner: 0,
  name: 'Prospector',
  x: 100000,
  y: 0,
  heading: 0,
  at: 0,
  sighting: 1,
  derelict: false,
  pivot: pivotOf(parts),
  radius: 6100,
  activity: 'holding',
  handling: inspect(parts).handling,
  still: true,
  collect: true,
  route: [],
  near: { ships: [], station: null },
  stance: 'defend',
  target: null,
  modules,
  ghosts: {},
  shortfall: {},
  crew: { bots: slot, resting: slot - operators - 1, staffed: operators, posts: operators },
  cargo: { stock, held: {}, incoming: {}, used: 5, slots: 12, size: 20 },
  energy: { stored: 240, capacity: 400, output: 20, used: 11 },
};
const project = Object.fromEntries(
  PROJECT.map((t) => [t, { installed: 0, needed: 10, built: false, running: false }]),
) as View['corps'][number]['project'];
export const sample: View = {
  contract: CONTRACT,
  match: 'ui-only',
  seat: 0,
  practice: false,
  mode: 'warp',
  tick: 0,
  project: { bom: BLUEPRINTS[0], variant: 0 },
  corps: {
    0: { name: 'Lantern', human: true, project, conceded: false, offersDraw: false, truce: null },
    1: { name: 'North', human: false, project, conceded: false, offersDraw: false, truce: null },
  },
  map: {
    radius: 500000,
    stations: [{ x: 0, y: 0, radius: 10000, safe: 50000 }],
    zones: { 0: { x: 100000, y: 0, radius: 60000 } },
    fog: { tile: 100000, seen: Array(10).fill('1111111111') },
  },
  me: {
    cash: 35000,
    cashHeld: 0,
    relief: null,
    owned: stock,
    depot: { stations: [{ stock: {}, held: {} }], incoming: 0, capacity: 100, expansion: null },
    orders: {},
    fills: {},
    transfers: {},
  },
  ships: { 1: ship },
  bots,
  others: {},
  contacts: {},
  piles: { 4: { good: 'iron', n: 4, start: 0, end: 1, from: { x: 107000, y: 1200 }, x: 106500, y: 900 } },
  rocks: {
    2: {
      kind: 'asteroid',
      x: 112000,
      y: 0,
      heading: 0,
      at: 0,
      sighting: 1,
      pivot: { x: 4000, y: 3500 },
      radius: 5200,
      live: true,
      seen: 0,
      stock: { iron: 160, copper: 20 },
      ores: ['iron', 'copper'],
      cells: ['..####..', '.###aa#.', '##aaaa##', '##aaa###', '##a###b#', '.###bb#.', '...###..'],
    },
  },
  news: {},
  feed: {},
  shots: {},
  events: {},
  result: null,
  market: Object.fromEntries(
    GOODS.map((g) => [
      g,
      {
        bids: [[900, 17, 0]],
        asks: [
          [1000, 20, 0],
          [1100, 10, 0],
        ],
        depth: { bids: [17], asks: [30] },
        last: null,
        volume: 0,
        trades: [],
        candles: [],
      },
    ]),
  ) as unknown as View['market'],
};
