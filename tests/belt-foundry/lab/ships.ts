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
import { GROWTH, SECOND_GUN } from '../../../src/games/belt-foundry/core/rivals/growth';
import { GUARD } from '../../../src/games/belt-foundry/core/rivals/guard';

/** Ships for the study of rivals, drawn as text, and what they are made of. */

export const LETTERS: Record<ModuleType, string> = {
  corridor: '.',
  plating: '#',
  wedge: '/',
  airlock: 'A',
  command: 'C',
  radar: 'r',
  quarters: 'Q',
  reactor: 'R',
  batteryRoom: 'E',
  thruster: 'T',
  drill: 'D',
  fab1: '1',
  fab2: '2',
  fab3: '3',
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
      if (type === 'airlock') m.rot = ([1, 3, 0, 2] as Rot[]).find((rot) => frontOf({ ...m, rot }).every((f) => at(f.x, f.y) === ' ')) ?? 0;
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

// --- What rivals fly today ---

const armedSteps = GROWTH.slice(0, GROWTH.findIndex((s) => s.name === 'a shield') + 1).flatMap((s) => s.modules);
/** Their main ship once it is armed: two light cannons, a light shield, four fabricators. */
export const MAIN: Placed[] = [...STARTER.modules, ...armedSteps, ...SECOND_GUN.modules];
/** The same with heavy cannons in the same places, as in the audit, and the shield where it still fits. */
export const MAIN_HEAVY: Placed[] = MAIN.map((m): Placed =>
  m.type === 'cannon' ? { type: 'heavyCannon', x: m.x, y: m.y === -5 ? -6 : m.y, rot: 0 } : m.type === 'shield' ? { ...m, x: -5, y: -4 } : m,
);
/** Their second ship. */
export const WARDEN: Placed[] = GUARD.modules;

// --- The same parts, arranged for a fight ---
// Guns and shield stand together at the front with a reactor and a storage room right behind them. The little
// armour there is hangs in front of the guns, with the free cell every gun needs in between. The cabin is deep inside.

export const MAIN_NEW = read(`
TT.QQQ.333.DD
TT.QQQ.333.DD
  .QQQ.333.gg /
  .QQQ.RR .o#//
  .....RR..gg /
TT.11.CCRR.DD
TT.11.CCRR.DD
  .11.SSSSSS
  A11.SSSSSS
   222SSSr
   222SSS`);
export const MAIN_HEAVY_NEW = read(`
TT.QQQ.333.DD
TT.QQQ.333.DD
  .QQQ.333.GGG
  .QQQ.RR .GGG /
  .....RR..o#///
TT.11.CCRR.GGG
TT.11.CCRR.GGG
  .11.SSSSSSDD
  A11.SSSSSSDD
   222SSSr
   222SSS`);
export const WARDEN_NEW = read(`
TT.QQQ.DD
 /.QQQ.DD
  ..CC.o#//
  ..CC.gg /
TT.RRSSS
  ARRSSS`);

// --- One change at a time, to see what makes the difference ---

const move = (modules: readonly Placed[], from: string, x: number, y: number) =>
  modules.map((m) => (`${m.type} ${m.x} ${m.y}` === from ? { ...m, x, y } : m));
/** Today's ship with the shield and the one piece of plating swapped, so that the shield covers both guns and the cabin. */
export const MAIN_SHIELD = move(move(MAIN, 'shield 2 -6', 1, -1), 'plating 1 -1', 2, -6);
/** Today's ship with its armour in front of the lower gun instead of at the corners. */
export const MAIN_ARMOUR = move(move(move(move(move(MAIN, 'wedge 2 1', 3, 1), 'wedge -6 -1', 3, 2), 'wedge -6 1', 3, 3), 'wedge 1 -2', 3, 4), 'plating 1 -1', 2, 1);
/** The new arrangement without anything in front of the guns. */
export const MAIN_BARE = read(`
TT.QQQ.333.DD
TT.QQQ.333.DD
 /.QQQ.333.gg
 /.QQQ.RR .o
 /.....RR..gg
TT.11.CCRR.DD
TT.11.CCRR.DD
  .11.SSSSSS/
  A11.SSSSSS#
   222SSSr
   222SSS`);
/** The new arrangement with reactors and storage at the far end, so that everything has a long way to the guns. */
export const MAIN_FAR = read(`
TT.RRSSS.333.DD
TT.RRSSS.333.DD
  .RRSSS.333.gg /
  .RRSSS   ..o#//
  ...........gg /
TT.SSS QQQ CC.DD
TT.SSS QQQ CC.DD
  .1111QQQr
  A1111QQQ
       222
       222`);
