import {
  GOOD_INFO,
  MODULES,
  STARTER,
  boxOf,
  cellsOf,
  frontOf,
  inspect,
  type Good,
  type ModuleDef,
  type ModuleType,
  type Placed,
  type Rot,
} from '../../../src/games/belt-foundry/shared';
import { GROWTH, SECOND_GUN } from '../../../src/games/belt-foundry/core/rivals/first/growth';
import { GUARD } from '../../../src/games/belt-foundry/core/rivals/first/guard';

/** Ships for the study of rivals, drawn as text, and what they are made of. */

export const LETTERS: Record<ModuleType, string> = {
  corridor: '.',
  plating: '#',
  wedge: '/',
  airlock: 'A',
  command: 'C',
  automationCore: 'I',
  reactionWheel: '↻',
  radar: 'r',
  quarters: 'Q',
  smallBotBay: 'q',
  reactor: 'R',
  bigReactor: 'P',
  batteryRoom: 'E',
  thruster: 'T',
  mediumThruster: 't',
  largeThruster: 'U',
  drill: 'D',
  bigDrill: 'd',
  fab1: '1',
  fab2: '2',
  fab3: '3',
  oldFab3: '4',
  storage: 'S',
  cannon: 'g',
  heavyCannon: 'G',
  beam: 'b',
  heavyBeam: 'B',
  interceptor: 'i',
  shield: 'o',
  heavyShield: 'O',
  warpCore: 'W',
  manifold: 'M',
  warpGnc: 'N',
  cabin: 'c',
  cafeteria: 'f',
  bathroom: 'w',
  recHall: 'H',
  oxygen: 'x',
  bigOxygen: 'X',
  greenhouse: 'h',
  smallStorage: 's',
  largeStorage: 'L',
  denseStorage: 'Z',
  smallBattery: 'e',
  latticeBattery: 'l',
};
const typeOf = Object.fromEntries(Object.entries(LETTERS).map(([type, c]) => [c, type])) as Record<string, ModuleType>;
export const def = (t: ModuleType) => MODULES[t] as ModuleDef;
/** Reference value of its materials in credits. */
export const cost = (t: ModuleType) => Object.entries(def(t).bom).reduce((sum, [g, n]) => sum + (GOOD_INFO[g as Good].reference * n!) / 100, 0);
export const costOf = (modules: readonly { type: ModuleType }[]) => modules.reduce((n, m) => n + cost(m.type), 0);

/**
 * Reads a ship from a drawing. The front is on the right. Thrusters push it that way (`T`) or brake (`t`).
 * An airlock opens to the first side that is free.
 */
export function read(drawing: string): Placed[] {
  const rows = drawing.split('\n').filter((r) => r.trim());
  const left = Math.min(...rows.map((r) => r.search(/\S/)));
  const at = (x: number, y: number) => rows[y]?.[x + left] ?? ' ';
  const seen = new Set<string>();
  const list: Placed[] = [];
  const dx = -7,
    dy = -Math.floor(rows.length / 2);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length - left; x++) {
      const c = at(x, y);
      if (c === ' ' || seen.has(x + ',' + y)) continue;
      const type = c === 't' ? 'thruster' : typeOf[c];
      if (!type) throw Error(`What is ${c}?`);
      const m: Placed = { type, x, y, rot: c === 'T' ? 2 : 0 };
      for (const cell of cellsOf(m)) {
        if (at(cell.x, cell.y) !== c || seen.has(cell.x + ',' + cell.y)) throw Error(`${type} at ${x}, ${y} does not fit in\n${drawing}`);
        seen.add(cell.x + ',' + cell.y);
      }
      if (type === 'airlock') m.rot = ([0, 1, 3, 2] as Rot[]).find((rot) => frontOf({ ...m, rot }).every((f) => at(f.x, f.y) === ' ')) ?? 0;
      list.push(m);
    }
  });
  return list.map((m) => ({ ...m, x: m.x + dx, y: m.y + dy }));
}
export function draw(modules: readonly Placed[]): string {
  const cells = new Map(modules.flatMap((m) => cellsOf(m).map((c) => [c.x + ',' + c.y, m.type === 'thruster' && m.rot === 0 ? 't' : LETTERS[m.type]] as const)));
  const boxes = modules.map(boxOf);
  const x0 = Math.min(...boxes.map((b) => b.x)),
    x1 = Math.max(...boxes.map((b) => b.x + b.w)),
    y0 = Math.min(...boxes.map((b) => b.y)),
    y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return Array.from({ length: y1 - y0 }, (_, y) => Array.from({ length: x1 - x0 }, (_, x) => cells.get(x + x0 + ',' + (y + y0)) ?? ' ').join('').trimEnd()).join('\n');
}
export const tally = (modules: readonly { type: ModuleType }[]) => {
  const n: Partial<Record<ModuleType, number>> = {};
  for (const { type } of modules) n[type] = (n[type] ?? 0) + 1;
  return n;
};
/** What is wrong with a ship, in words, or nothing. */
export const wrong = (modules: readonly Placed[]) => inspect(modules, { bom: { warpCore: {}, manifold: {}, warpGnc: {} } }).issues.map((i) => i.code + (i.at === undefined ? '' : ' ' + modules[i.at].type + ' ' + modules[i.at].x + ',' + modules[i.at].y));
/** How two lists of parts differ. Empty when both ships are made of the same things. */
export function differ(a: readonly Placed[], b: readonly Placed[]) {
  const x = tally(a),
    y = tally(b);
  return [...new Set([...Object.keys(x), ...Object.keys(y)] as ModuleType[])].flatMap((t) => (x[t] === y[t] ? [] : [`${t} ${x[t] ?? 0} : ${y[t] ?? 0}`]));
}

// --- What rivals fly in 0.13.0 ---

const armedSteps = GROWTH.slice(0, GROWTH.findIndex((s) => s.name === 'a shield') + 1).flatMap((s) => s.modules);
/** Their main ship once it is armed: two light cannons, the light beam of the first ship, a light shield, four fabricators. */
export const MAIN: Placed[] = [...STARTER.modules, ...armedSteps, ...SECOND_GUN.modules];
/** The same with heavy cannons where they fit closest to the light ones. The lower one takes the place of a piece of corridor. */
export const MAIN_HEAVY: Placed[] = MAIN.filter((m) => !(m.type === 'corridor' && m.x === 0 && m.y === 4)).map(
  (m): Placed => (m.type === 'cannon' ? { type: 'heavyCannon', x: m.x, y: m.y === -5 ? -6 : m.y, rot: 0 } : m),
);
/** Their second ship. */
export const WARDEN: Placed[] = GUARD.modules;

// --- The same parts, arranged for a fight ---
// Two long corridors with the rooms between them. Along the front one stand the guns with the shield in their middle,
// and right behind it reactors, storage rooms and the cabin. Every room has a door to a corridor. Part for part the
// same as above, corridors too. Only the heavy one has one piece of corridor more, which is 2 steel.
// The cabin is behind the quarters, and the airlock at the end of the long corridor.

export const MAIN_NEW = read(`
    QQQ
    QQQ
   .......
 TT.SSSRR.DD
 TT.SSSRR.DD
SSS.CCQQQ.gg
SSS.CCQQQ.bb
222.......A
222.SSSRR.o///
  r.SSSRR.DD
 TT.11333.DD
 TT.11333.gg
   .11333
    11`);
export const MAIN_HEAVY_NEW = read(`
    QQQ
    QQQ
   .......DD
 TT.SSSRR.DD
 TT.SSSRR.GGG
SSS.CCQQQ.GGG
SSS.CCQQQ.bb
222.......A
222.SSSRR.o///
  r.SSSRR.GGG
 TT.11333.GGG
 TT.11333.DD
   .11333 DD
    11`);
/** Three pieces of corridor more than the other one, which is 6 steel. Everything stands where the main ship has it too. */
export const WARDEN_NEW = read(`
TT.
  .CCQQQ.gg
  .CCQQQ.bb
  .......A
  .SSSRR.o///
  .SSSRR.DD
TT.      DD`);

// --- The first try, with the airlock at the bow and the cabin in front. It fights a little worse, and the game does not
// always finish such a second ship. See new-ship.mts. ---

export const MAIN_BOW = read(`
    QQQ
    QQQ
   .......
 TT.SSSRR.DD
 TT.SSSRR.DD
SSS.QQQCC.gg
SSS.QQQCC.bb
222.......o///
222.SSSRR.A
  r.SSSRR.DD
 TT.11333.DD
 TT.11333.gg
   .11333
    11`);
export const MAIN_HEAVY_BOW = read(`
    QQQ
    QQQ
   .......DD
 TT.SSSRR.DD
 TT.SSSRR.GGG
SSS.QQQCC.GGG
SSS.QQQCC.bb
222.......o///
222.SSSRR.A
  r.SSSRR.GGG
 TT.11333.GGG
 TT.11333.DD
   .11333 DD
    11`);
export const WARDEN_BOW = read(`
TT.
  .QQQCC.gg
  .QQQCC.bb
  .......o///
  .SSSRR.A
  .SSSRR.DD
TT.      DD`);
