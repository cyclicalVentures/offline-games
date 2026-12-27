// An isolated canvas, loaded only by scripts/belt-colony-art.ts. These are
// hand-authored drawing inputs, never a match, blueprint, save or public view.
import { MODULES, type Placed, type ModuleType } from '../../../src/games/belt-foundry/shared';
import { DeckLayer, doors, rim, skinFor, underbody } from '../../../src/games/belt-foundry/ui/hull-skin';
import { room, surface } from '../../../src/games/belt-foundry/ui/cutaway';
import { Camera } from '../../../src/games/belt-foundry/ui/gestures';
import { drawBot } from '../../../src/games/belt-foundry/ui/crew-art';
import { box, mint, type Pen } from '../../../src/games/belt-foundry/ui/atlas';
import { FLOOR, Shop } from '../../../src/games/belt-foundry/ui/metal';
import {
  colonyDrawings, colonyRooms, drawColony, drawColonyDetails, drawColonist, drawColonySilhouette, isColonyRoom,
  drawPerson, furnish, type ColonistArt, type ColonyRoom, type RoomArt, type TownArt,
} from '../../../src/games/belt-foundry/ui/colony/art';
import { cargo } from '../../../src/games/belt-foundry/ui/colony/art/cargo';

const canvas = document.querySelector('canvas')!;
const camera = new Camera();
const stamps = new Map<ColonyRoom, HTMLCanvasElement>();
for (const type of Object.keys(colonyRooms) as ColonyRoom[]) {
  const [w, h] = colonyRooms[type];
  // Supply just the missing test envelopes to the signed game's hull geometry.
  // With the integrated catalogue, verify it and use the real dimensions.
  if (!Object.hasOwn(MODULES, type)) Object.assign(MODULES, { [type]: { w, h, floor: 'room' } });
  const actual = MODULES[type as string as ModuleType];
  if (actual.w !== w || actual.h !== h) throw Error('Wrong envelope for ' + type);
  const el = document.createElement('canvas');
  el.width = 128 * w;
  el.height = 128 * h;
  const ctx = el.getContext('2d')!;
  ctx.scale(1.28, 1.28);
  colonyDrawings[type](new Shop(ctx));
  stamps.set(type, el);
}

type Part = [type: ModuleType | ColonyRoom, x: number, y: number, rot?: Placed['rot']];
const parts: Part[] = [
  ['cabin', 0, 0], ['cafeteria', 2, 0], ['bathroom', 5, 0, 3], ['bathroom', 6, 0, 3],
  ['oxygen', 7, 0], ['bigOxygen', 9, 0], ['greenhouse', 12, 0], ['cabin', 15, 0, 2],
  ['recHall', 0, 3], ['denseStorage', 9, 3], ['smallStorage', 13, 3], ['command', 15, 3],
  ['largeStorage', 9, 6], ['smallBattery', 13, 6], ['latticeBattery', 15, 6],
  ['mediumThruster', -4, 0, 2], ['mediumThruster', -4, 3, 2], ['reactor', -3, 5],
  ['corridor', -1, 0], ['corridor', -1, 1],
  ['airlock', 17, 2], ['wedge', 17, 1], ['wedge', 17, 3, 1],
];
for (let x = -2; x < 17; x++) parts.push(['corridor', x, 2]);
for (let y = 3; y < 7; y++) parts.push(['corridor', 8, y]);
for (let y = 3; y < 7; y++) parts.push(['corridor', -1, y]);
for (let x = 9; x < 17; x++) parts.push(['corridor', x, 5]);
const hull = parts.map(([type, x, y, rot = 0]) => ({ type, x, y, rot })) as Placed[];
const skin = skinFor(hull);
const deck = new DeckLayer();

const stacks: NonNullable<RoomArt['storage']>['stacks'] = [
  ['food', 5], ['cultures', 3], ['water', 5], ['lattice', 8], ['steel', 12], null, ['wire', 17], ['food', 1],
];
const served: RoomArt = { input: { stock: { water: 3, food: 8 } }, living: { users: [1, 2, 3, 4, 5] } };
const lift = { stacks: [...stacks, ...stacks, null, null, ...stacks], lift: { until: 54, waiting: 2 } };
const active: Partial<Record<ColonyRoom, RoomArt>> = {
  cabin: { living: { beds: [0, 8] }, suitsAway: [false, true] },
  cafeteria: served,
  bathroom: { living: { users: [0], opened: 0.5 } },
  recHall: { living: { users: [0, 1, 2, 3] } },
  smallStorage: { storage: { stacks } },
  largeStorage: { storage: { stacks: [...stacks, ...stacks] } },
  denseStorage: { storage: lift },
  oxygen: { input: { stock: {} }, living: { making: 2, opened: 0.8 } },
  bigOxygen: { input: { stock: { water: 1 } }, living: { making: 9, opened: 0.3 } },
  greenhouse: { input: { stock: { water: 1 } }, output: { food: 2 }, status: { state: 'running' } },
};

const occupied: [number, number, ColonistArt, number?][] = [
  [0.5, 0.45, { looks: 2, doing: 'rest' }], [1.6, 1.6, { looks: 12, doing: 'suitUp' }],
  [6.5, 0.5, { looks: 4, doing: 'wash' }], [6.5, 1.5, { looks: 8, doing: 'queue' }],
  [1.5, 2.5, { looks: 43, doing: 'walk', suit: 520 }], [2.35, 1.72, { looks: 11, doing: 'queue' }],
  [3.35, 2.5, { looks: 18, doing: 'chat' }], [4.1, 2.5, { looks: 1, doing: 'chat' }, Math.PI],
  [6, 2.5, { looks: 3, doing: 'walk', says: 'thirsty' }], [10.5, 2.5, { looks: 25, doing: 'walk' }],
  [1, 6.5, { looks: 41, doing: 'queue' }], [4.6, 6.5, { looks: 23, doing: 'argue' }],
  [5.32, 6.5, { looks: 9, doing: 'argue' }, Math.PI],
];
for (let i = 0; i < 5; i++) occupied.push([2.4 + i * 0.55, 1.02, { looks: i + 21, doing: 'eat', at: { spot: i } }]);
for (const [spot, x] of [1, 3.6, 5.4, 7.1].entries())
  occupied.push([x, spot === 2 ? 4.5 : 4.4, { looks: spot + 3, doing: 'play', at: { spot } }]);

function bot(c: Pen, x: number, y: number, tick: number, s: number, loaded: boolean) {
  drawBot(c, {
    b: { x, y, dx: 1, dy: 0, ship: 1, moving: false }, act: loaded ? 'haul' : 'wait', rival: false,
    load: loaded ? { good: 'steel', n: 3 } : null, clock: tick, id: 1, face: 0,
    reach: 0, stance: 0, priority: 0, stride: 0, contact: undefined,
  }, x * s, y * s, s);
}

function base(c: Pen, s: number) {
  underbody(c, skin, s, mint);
  for (const m of hull) {
    const type: string = m.type;
    if (!isColonyRoom(type)) {
      room(c, m, s);
      continue;
    }
    const [w, h] = colonyRooms[type];
    const [across, down] = m.rot % 2 ? [h, w] : [w, h];
    box(c, m.x * s, m.y * s, across * s, down * s, FLOOR);
    c.save();
    c.translate((m.x + across / 2) * s, (m.y + down / 2) * s);
    c.rotate(m.rot * Math.PI / 2);
    c.translate(-w * s / 2, -h * s / 2);
    if (s < 6) drawColonySilhouette(c, type, s);
    else c.drawImage(stamps.get(type)!, 0, 0, w * s, h * s);
    c.restore();
  }
  doors(c, skin, s);
  rim(c, skin, s);
}
function ship(c: Pen, s: number, tick: number, busy = true, deckOnly = false) {
  deck.draw(c, skin, s, pen => base(pen, s));
  if (s < 6 || deckOnly) return;
  for (const [type, x, y, rot = 0] of parts) {
    if (!isColonyRoom(type)) continue;
    const [w, h] = colonyRooms[type];
    c.save();
    c.translate((x + (rot % 2 ? h : w) / 2) * s, (y + (rot % 2 ? w : h) / 2) * s);
    c.rotate(rot * Math.PI / 2);
    c.translate(-w * s / 2, -h * s / 2);
    const show = busy && !(type === 'bathroom' && x === 5) && x !== 15;
    drawColonyDetails(c, type, s, tick, (show && active[type]) || {}, rot * Math.PI / 2);
    c.restore();
  }
  if (!busy) return;
  for (const [x, y, person, face] of occupied) drawColonist(c, x * s, y * s, s, tick, person, face);
  if (s >= 10) onLift(c, s, tick);
}

function onLift(c: Pen, s: number, tick: number) {
  for (const x of [12, 11.3, 10.7]) bot(c, x, 4, tick, s, x === 12);
}

const seed: TownArt = { homes: 0, population: 0, healthy: 0, farms: { built: 0, working: 0 },
  stock: {}, makes: {}, works: [], short: [] };
const midway: TownArt = { ...seed, homes: 32, population: 30, healthy: 17, farms: { built: 2, working: 1 },
  works: [{ what: 'homes', done: { steel: 2 }, missing: { wire: 2 } }], short: ['food'] };
const settled: TownArt = { ...seed, homes: 112, population: 107, healthy: 99, farms: { built: 16, working: 16 },
  stock: { cultures: 3, lattice: 2 }, makes: { cultures: 4, lattice: 1 } };

const samples: ColonistArt[] = (['idle', 'walk', 'work', 'repair', 'eat', 'rest', 'wash', 'queue',
  'argue', 'hurt', 'chat', 'suitUp', 'cross'] as const).map((doing, i) =>
  ({ doing, looks: i + 3, suit: doing === 'cross' ? true : undefined }));
for (const spot of [0, 1, 2, 3]) samples.push({ looks: 6 + spot, doing: 'play', at: { spot } });
for (const says of ['hungry', 'thirsty', 'choking', 'bored', 'filthy', 'starving', 'parched', 'dirty', 'hurt'] as const)
  samples.push({ looks: samples.length, doing: 'walk', says });
for (const carrying of ['food', 'water', 'lattice', 'cultures'] as const) samples.push({ looks: samples.length, doing: 'work', carrying });
const crowd = Array.from({ length: 100 }, (_, i) => ({ ...samples[i % samples.length], looks: 100 + i }));

export function scene(which: string, tick = 33, resolution = 2) {
  const c = surface(canvas, camera, resolution), w = camera.width, h = camera.height;
  const frame = (s: number, cx: number, cy: number, x = w / 2, y = h / 2, busy = true) => {
    c.save();
    c.translate(x - s * cx, y - s * cy);
    ship(c, s, tick, busy, which === 'control');
    if (which === 'control') onLift(c, s, tick);
    c.restore();
  };
  switch (which) {
    case 'overview': frame(Math.floor(Math.min((w - 32) / 22, (h - 32) / 8)), 7, 4); break;
    case 'far':
      frame(5, 7, 4, w * 0.15, 55);
      frame(10, 7.5, 4, w * 0.65, 63);
      frame(18, 7.5, 4, w / 2, h - 105); break;
    case 'close': frame(Math.floor(w / 7.7), 3.5, 1.5); break;
    case 'empty': frame(Math.floor(w / 7.7), 3.5, 1.5, w / 2, h / 2, false); break;
    case 'hall': frame(Math.floor(Math.min(w / 8.5, h / 4.2)), 4, 5); break;
    case 'machines': frame(Math.floor(w / 8.4), 11, 1.5); break;
    case 'lift': frame(Math.floor(w / 6.6), 12, 4.3); break;
    case 'town': drawColony(c, w / 2, h / 2, h * 0.49, tick, settled); break;
    case 'harbour': drawColony(c, w / 2, h * 0.86, h * 0.84, tick, midway); break;
    case 'growth':
      for (const [i, town] of [seed, midway, settled].entries())
        drawColony(c, (i + 0.5) * w / 3, h / 2, w / 6.4, tick, town);
      break;
    case 'people':
      samples.forEach((person, i) => drawColonist(c, (i % 10 + 0.5) * w / 10, (Math.floor(i / 10) + 0.52) * h / 3,
        Math.min(w / 10, h / 3), tick, person, Math.PI / 2)); break;
    case 'control':
    case 'stress':
      frame(26, 7.5, 4);
      if (which === 'stress') for (const [i, person] of crowd.entries())
        drawColonist(c, (i % 25 + 0.5) * w / 25, (i % 4 < 2 ? 0 : h - 64) + 16 + (i % 2) * 30, 32, tick, person);
      for (let i = 0; i < 20; i++) bot(c, i % 2 ? 1 : w / 30 - 1, 1.6 + (i % 10), tick, 30, i % 3 === 0);
      break;
    default: throw Error('Unknown art scene');
  }
}

export function probes() {
  const tile = document.createElement('canvas');
  tile.width = 800;
  tile.height = 400;
  const c = tile.getContext('2d', { willReadFrequently: true })!;
  const marks = (draw: () => void) => {
    c.clearRect(0, 0, 800, 400);
    draw();
    const pixels = new Uint32Array(c.getImageData(0, 0, 800, 400).data.buffer);
    let n = 0;
    for (const p of pixels) n = Math.imul(n ^ p, 31) | 0;
    if (!n) throw Error('Unexpected empty canvas');
    return n;
  };
  const pose = (person: ColonistArt, tick: number) => marks(() => drawColonist(c, 200, 200, 115, tick, person, 0));
  const count = new Set(samples.map(p => pose({ ...p, looks: 4 }, 3))).size;
  if (count !== samples.length) throw Error('Indistinguishable poses or complaints ' + count);
  const moving = samples.filter(p => !p.says && !p.carrying && !['rest', 'idle', 'hurt'].includes(p.doing));
  for (const person of moving) {
    const phases = new Set([3, 7, 12, 18, 24].map(tick => pose(person, tick)));
    if (phases.size < 2) throw Error('No movement for ' + person.doing);
  }
  const f = { id: 5, looks: 9, part: 0, clock: 33, face: 0, doing: 'walk', own: false, suit: false } as const;
  const bare = marks(() => drawPerson(c, f, 200, 200, 34));
  const suit = marks(() => drawPerson(c, { ...f, suit: true }, 200, 200, 34));
  if (bare === suit) throw Error('Missing suit');
  for (const own of [true, false]) {
    const cue = marks(() => drawPerson(c, { ...f, own, says: 'hungry' }, 200, 200, 34));
    if ((bare !== cue) !== own) throw Error('Complaint visibility');
  }
  const cabin = (away: boolean) => marks(() => furnish(c, {
    x: 1, y: 0, rot: 3, type: 'cabin', living: { beds: [0, 2] },
  }, 85, 12, [false, away]));
  if (cabin(true) === cabin(false)) throw Error('Missing empty suit hook');
  // Keep the instruments readable after the existing bot pass. Change
  // only the cue under test, with the same loaded rider and two waiting.
  for (const s of [28, 100]) {
    const panel = (waiting: number, floor = -1) => marks(() => {
      const stacks: (['water', number] | null)[] = Array(40).fill(null);
      if (floor >= 0) for (let i = 0; i < 8; i++) stacks[floor * 8 + i] = ['water', 2];
      c.drawImage(stamps.get('denseStorage')!, 0, 0, s * 4, s * 2);
      furnish(c, { x: 0, y: 0, rot: 0, type: 'denseStorage', storage: { stacks, lift: { waiting, until: 54 } } }, s, 33);
      c.save();
      c.translate(-9 * s, -3 * s);
      onLift(c, s, 33);
      c.restore();
    });
    if (new Set([0, 1, 2, 3, 4].map(n => panel(n))).size !== 5) throw Error('Hidden lift queue');
    if (new Set([-1, 0, 1, 2, 3, 4].map(n => panel(2, n))).size !== 6) throw Error('Hidden floor gauge');
  }
  const fingerprints = new Set<number>();
  const far = new Set<number>();
  for (const type of stamps.keys()) {
    const stamp = stamps.get(type)!;
    fingerprints.add(marks(() => c.drawImage(stamp, 0, 0, stamp.width / 1.28, stamp.height / 1.28)));
    far.add(marks(() => drawColonySilhouette(c, type, 5)));
  }
  if (fingerprints.size !== 12 || far.size !== 12) throw Error('Missing room silhouette');
  const supplies = new Set((['food', 'water', 'lattice', 'cultures'] as const).map(g =>
    marks(() => cargo(c, g, 200, 200, 60))));
  if (supplies.size !== 4) throw Error('Missing cargo silhouette');
  const view = (type: ColonyRoom, data: RoomArt, tick: number) => marks(() => {
    c.drawImage(stamps.get(type)!, 0, 0, colonyRooms[type][0] * 100, colonyRooms[type][1] * 100);
    drawColonyDetails(c, type, 100, tick, data);
  });
  for (const type of Object.keys(active) as ColonyRoom[]) {
    const live = active[type]!;
    if (view(type, live, 15) === view(type, {}, 15)) throw Error('No active state for ' + type);
    if (view(type, live, 15) !== view(type, live, 15)) throw Error('Changed on pause ' + type);
    if (view(type, {}, 15) !== view(type, {}, 18)) throw Error('Unpowered motion in ' + type);
  }
  for (const type of ['recHall', 'greenhouse', 'oxygen', 'bigOxygen', 'denseStorage'] as const)
    if (view(type, active[type]!, 15) === view(type, active[type]!, 16)) throw Error('No motion in ' + type);
  for (const type of ['greenhouse', 'oxygen', 'bigOxygen'] as const) {
    const stopped = { ...active[type], on: false };
    if (view(type, stopped, 15) !== view(type, stopped, 16)) throw Error('Motion with power off in ' + type);
  }
  const towns = new Set([seed, midway, settled].map(t => marks(() => drawColony(c, 200, 200, 198, 23, t))));
  if (towns.size !== 3) throw Error('Unchanged town');
  return { rooms: fingerprints.size, far: far.size, poses: count, moving: moving.length, supplies: supplies.size, towns: towns.size,
    people: occupied.length + crowd.length, bots: 3 + 20 };
}
