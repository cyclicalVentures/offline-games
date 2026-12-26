import { type ModuleType, type Placed } from '../../../src/games/belt-foundry/shared';
import { cost, def, read, wrong } from './ships';

/** Ships with other guns, shields, interceptors and armour, on hulls that are the same for everybody. */

export interface Mix {
  cannon?: number;
  heavyCannon?: number;
  beam?: number;
  heavyBeam?: number;
  shield?: number;
  heavyShield?: number;
  interceptor?: number;
  /** At most one, beside the way to the front. */
  batteryRoom?: number;
  /** Cells of armour in front of the guns. Angled plating has the most strength for its steel. */
  wedge?: number;
  plating?: number;
}
const at = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
const GUNS = ['heavyCannon', 'heavyBeam', 'cannon', 'beam'] as const;

/**
 * A big hull with 20 bots, two reactors and ten rows along the front, and a small one with 10 bots, one reactor and
 * six rows. The rooms stand between two long corridors, so that bots reach every one of them.
 */
export const HULLS = {
  big: {
    modules: read(`
  .......
TT.QQQRR.
TT.QQQRR.
  .     .
  .     .
  .......
  .QQQRR.
TT.QQQRR.
TT.SSSCC.
  .SSSCC.
  A`),
    front: 2,
    rows: [-5, 4],
    // The first ones cover the most of the front.
    inner: [[0, -1], [0, -2], [-1, -1], [-2, -1]],
    heavy: [-1, -2],
    battery: [-4, -2],
  },
  small: {
    modules: read(`
TT.QQQRR.
  .QQQRR.
  .......
  .SSSCC.
TT.SSSCC.
  A     .`),
    front: 2,
    rows: [-3, 2],
    inner: [],
    heavy: null,
    battery: null,
  },
} as const;

/** The hull with as much of a mix as fits. Null when something does not. */
export function outfit(hull: 'big' | 'small', mix: Mix): Placed[] | null {
  const list = [...(hull === 'big' ? BIG : SMALL)];
  const { front, rows, inner, heavy, battery } = SLOTS[hull];
  const sizes = GUNS.flatMap((t) => Array.from({ length: mix[t] ?? 0 }, () => t as ModuleType));
  const width = sizes.reduce((n, t) => n + def(t).h, 0);
  const extra = [...Array.from({ length: mix.interceptor ?? 0 }, () => 'interceptor' as const)];
  let light = mix.shield ?? 0;
  const armour = [...Array.from({ length: mix.plating ?? 0 }, () => 'plating' as const), ...Array.from({ length: mix.wedge ?? 0 }, () => 'wedge' as const)];
  if (mix.heavyShield) {
    if (!heavy || mix.heavyShield > 1) return null;
    list.push(at('heavyShield', heavy[0], heavy[1]));
  }
  if (mix.batteryRoom) {
    if (!battery || mix.batteryRoom > 1) return null;
    list.push(at('batteryRoom', battery[0], battery[1]));
  }
  const free = inner.filter(([x, y]) => !mix.heavyShield || !(x >= heavy![0] && x < heavy![0] + 2 && y >= heavy![1] && y < heavy![1] + 2));
  for (const [x, y] of free) {
    if (!light) break;
    light--;
    list.push(at('shield', x, y));
  }
  // Guns in the middle of the front, then shields and interceptors that found no room inside, then the arm that holds the armour.
  const all = rows[1] - rows[0] + 1;
  const small: ModuleType[] = [...Array.from({ length: light }, () => 'shield' as const), ...extra];
  const arm = armour.length ? 1 : 0;
  if (width + small.length + arm > all) return null;
  let y = rows[0] + arm + Math.floor((all - arm - width - small.length) / 2) + Math.floor(small.length / 2);
  small.slice(0, Math.floor(small.length / 2)).forEach((t, i) => list.push(at(t, front, y - 1 - i)));
  const first = y;
  for (const t of sizes) {
    list.push(at(t, front, y));
    y += def(t).h;
  }
  small.slice(Math.floor(small.length / 2)).forEach((t, i) => list.push(at(t, front, y + i)));
  if (arm) {
    const out = sizes.some((t) => def(t).w === 3) ? 4 : 3;
    const cells: [number, number][] = [];
    const row = first - 1 - Math.floor(small.length / 2);
    for (let x = 0; x < out; x++) cells.push([front + x, row]);
    for (let layer = 0; layer < 3; layer++) for (let r = row; r < first + width; r++) cells.push([front + out + layer, r]);
    if (armour.length > cells.length || armour.length < out + 1) return null;
    armour.forEach((t, i) => list.push(at(t, cells[i][0], cells[i][1])));
  }
  return wrong(list).length ? null : list;
}
const BIG = HULLS.big.modules;
const SMALL = HULLS.small.modules;
const SLOTS: Record<'big' | 'small', { front: number; rows: readonly number[]; inner: readonly (readonly number[])[]; heavy: readonly number[] | null; battery: readonly number[] | null }> = HULLS;

export const worth = (mix: Mix) => Object.entries(mix).reduce((n, [t, k]) => n + cost(t as ModuleType) * k!, 0);
export const named = (mix: Mix) => Object.entries(mix).filter(([, n]) => n).map(([t, n]) => `${n} ${def(t as ModuleType).name.toLowerCase()}`).join(', ');
