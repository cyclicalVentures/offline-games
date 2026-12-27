/** Draws the rooms, people and the town of a colony match on one large canvas, for a look at them. Loaded by the dev server only. */
import { BED_SPOTS, LOCKER_SPOTS, MODULES, SUPPLIES, stackSize, type Doing, type Complaint, type Good, type ModuleType, type OwnModuleView, type TownView } from '../src/games/belt-foundry/shared';
import { packet, print } from '../src/games/belt-foundry/ui/atlas';
import { readout, room } from '../src/games/belt-foundry/ui/cutaway';
import { actuate } from '../src/games/belt-foundry/ui/motion';
import { skinFor, underbody, rim, doors } from '../src/games/belt-foundry/ui/hull-skin';
import { drawPerson } from '../src/games/belt-foundry/ui/colony/placeholder/people';
import type { Figure } from '../src/games/belt-foundry/ui/colony/figures';
import { townArt } from '../src/games/belt-foundry/ui/colony/placeholder/town';

const person = (over: Partial<Figure>): Figure => ({ id: 1, looks: 1, ship: 1, x: 0, y: 0, face: 0, doing: 'idle', moving: false, suit: false, clock: 20, part: 0.4, own: true, ...over });
const live = (type: ModuleType, x: number, y: number, over: Partial<OwnModuleView> = {}): OwnModuleView =>
  ({ type, x, y, rot: 0, health: 100, maxHealth: 100, on: true, running: true, status: { state: 'running', blockers: [] }, ...over }) as unknown as OwnModuleView;
const storage = (type: ModuleType, goods: Good[]) => {
  const d = MODULES[type].storage!;
  return {
    size: d.size,
    allow: null,
    incoming: {},
    stacks: Array.from({ length: d.slots }, (_, i) => {
      const good = goods[i % goods.length];
      return i % 7 === 6 ? null : [good, Math.max(1, Math.round(stackSize(good) * (i % 3 ? 1 : 0.5)))];
    }),
    ...(d.lift ? { lift: { until: 112, waiting: 2 } } : {}),
  } as unknown as OwnModuleView['storage'];
};
export function rooms(el: HTMLCanvasElement, px: number, tick = 100) {
  const goods: Good[] = ['steel', 'water', 'food', 'wire', 'cultures', 'lattice', 'polymer', 'truss'];
  const some = (n: number) => Array.from({ length: n }, (_, i) => i);
  const list: OwnModuleView[] = [
    live('recHall', 0, 0, { living: { users: some(4), queue: [] } }),
    live('cafeteria', 8, 0, { living: { users: some(5), queue: [] }, input: { stock: { food: 8, water: 3 }, incoming: {} } as never }),
    live('cabin', 11, 0, { living: { beds: [1, 2] } }),
    live('cabin', 11, 2, { rot: 2, living: { beds: [1, 2] } }),
    live('bathroom', 8, 2, { living: { users: [1], queue: [2] } }),
    live('bathroom', 8, 3, { living: { users: [null], queue: [] } }),
    live('corridor', 10, 2),
    live('corridor', 10, 3),
    live('oxygen', 0, 4, { energy: { stored: 150, capacity: 225, incoming: 0 } as never, living: { making: 2 } }),
    live('bigOxygen', 2, 4, { energy: { stored: 400, capacity: 600, incoming: 0 } as never, living: { making: 14 } }),
    live('greenhouse', 5, 4, { energy: { stored: 150, capacity: 225, incoming: 0 } as never, living: { opened: 0.4 } }),
    live('smallStorage', 8, 4, { storage: storage('smallStorage', goods) }),
    live('smallBattery', 10, 4, { energy: { stored: 900, capacity: 1500, incoming: 0 } as never }),
    live('latticeBattery', 12, 4, { energy: { stored: 2250, capacity: 3000, incoming: 0 } as never }),
    live('largeStorage', 0, 6, { storage: storage('largeStorage', goods) }),
    live('denseStorage', 4, 6, { storage: storage('denseStorage', goods), energy: { stored: 150, capacity: 225, incoming: 0 } as never }),
    live('greenhouse', 8, 6, { status: { state: 'blocked', blockers: [] } as never, living: { opened: 0 } }),
    live('quarters', 11, 6),
    live('storage', 0, 8, { storage: storage('storage', goods) }),
  ];
  const ratio = 2;
  el.width = 14.4 * px * ratio;
  el.height = 10.4 * px * ratio;
  const c = el.getContext('2d')!;
  c.scale(ratio, ratio);
  c.fillStyle = '#0a1420';
  c.fillRect(0, 0, 9999, 9999);
  c.translate(0.2 * px, 0.2 * px);
  const skin = skinFor(list);
  underbody(c, skin, px, '#63f5c8');
  for (const m of list) room(c, m, px, m, false, true);
  doors(c, skin, px);
  rim(c, skin, px);
  for (const m of list) actuate(c, m, px, tick, []);
  for (const m of list) readout(c, m, px, 0, tick);
  const put = (x: number, y: number, over: Partial<Figure>, id: number) => drawPerson(c, person({ id, looks: id * 31, clock: tick + id * 13, ...over }), x * px, y * px, px);
  const { places, queue } = MODULES.recHall.service!;
  places.forEach(({ x, y }, i) => put(x, y, { doing: 'play', spot: i, face: [0, Math.PI, -Math.PI / 2, -Math.PI / 2][i], lying: i === 3 }, i));
  put(queue[0].x, queue[0].y, { doing: 'queue', face: -Math.PI / 2, says: 'bored' }, 4);
  put(queue[2].x, queue[2].y, { doing: 'queue', face: -Math.PI / 2 }, 5);
  MODULES.cafeteria.service!.places.forEach(({ x, y }, i) => put(8 + x, y, { doing: 'eat', face: -Math.PI / 2, part: i / 5 }, 6 + i));
  put(8.95, 1.72, { doing: 'queue', face: -Math.PI / 2, says: 'hungry' }, 11);
  put(9.5, 1.72, { doing: 'queue', face: -Math.PI / 2, says: 'starving' }, 12);
  BED_SPOTS.forEach(({ x, y }, i) => put(11 + x, y, { doing: 'rest', lying: true }, 13 + i));
  put(11 + LOCKER_SPOTS[0].x - 0.35, LOCKER_SPOTS[0].y, { doing: 'suitUp', suit: true }, 15);
  put(9.5, 2.5, { doing: 'wash', face: Math.PI / 2 }, 16);
  put(8.5, 2.5, { doing: 'queue', says: 'dirty' }, 17);
  put(10.4, 2.6, { doing: 'walk', moving: true, face: Math.PI / 2 }, 18);
  put(10.5, 3.5, { doing: 'walk', moving: true, face: Math.PI / 2, says: 'thirsty' }, 19);
  put(12, 3.2, { doing: 'argue', face: 0, says: 'hurt' }, 20);
  put(12.45, 3.2, { doing: 'argue', face: Math.PI }, 21);
  [...SUPPLIES, 'coolant', 'ice', 'wafer', 'core'].forEach((g, i) => packet(c, g as Good, (3.6 + i * 0.8) * px, 8.6 * px, 0.6 * px));
  (['choking', 'starving', 'parched', 'filthy', 'bored', 'hungry', 'thirsty', 'dirty', 'hurt'] as Complaint[]).forEach((says, i) => put(3.6 + i * 0.9, 9.7, { says, suit: i % 4 === 1, face: i }, 22 + i));
  (['cross', 'chat'] as Doing[]).forEach((doing, i) => put(12 + i, 9.7, { doing, suit: !i, ship: i ? 1 : null, moving: !i }, 33 + i));
}
export function town(el: HTMLCanvasElement, r: number, stages: number[], tick = 100) {
  el.width = stages.length * (2 * r + 20) * 2;
  el.height = (2 * r + 20) * 2;
  const c = el.getContext('2d')!;
  c.scale(2, 2);
  c.fillStyle = '#0a1420';
  c.fillRect(0, 0, 9999, 9999);
  stages.forEach((n, i) => {
    const t = {
      population: n,
      homes: n,
      farms: { built: Math.round(n / 9), working: Math.round(n / 11) },
      works: n ? [{ what: 'homes', done: { steel: 10 }, missing: { steel: 6, wire: 4 } }, { what: 'farm', done: { steel: 3 }, missing: { cultures: 3 } }] : [],
      stock: { steel: 80, food: 12, water: 30, wire: 5, lattice: 4, cultures: 9 },
    } as unknown as TownView;
    townArt(c, (2 * r + 20) * i + r + 10, r + 10, r, t, tick);
    print(c, (2 * r + 20) * i + 40, 14, 'people ' + n, '#fff', 12);
  });
}
