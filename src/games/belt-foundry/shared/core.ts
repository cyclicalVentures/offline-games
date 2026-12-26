import { GOOD_INFO, addStock, type Good, type Stock } from './goods';
import { doorsOf, type Placed } from './layout';
import { MODULES, type ModuleDef, type ModuleType } from './modules';
import { bomOf, type ProjectSpec } from './project';

/**
 * What a ship cannot work without: a command module, an airlock, quarters, a reactor, and a thruster if the design has
 * one at all, which a station does not. Bots need a way between them, so the corridors that join them belong to it.
 * In the order in which they are built: bots can come and go before the first one moves in.
 */
const CORE: readonly ((d: ModuleDef, t: ModuleType) => unknown)[] = [
  (_, t) => t === 'command',
  (_, t) => t === 'airlock',
  (d) => d.bots,
  (d) => d.reactor,
  (d) => d.thrust,
];
const worth = (t: ModuleType) =>
  Object.entries((MODULES[t] as ModuleDef).bom).reduce((sum, [good, n]) => sum + GOOD_INFO[good as Good].reference * n!, 0);

/**
 * The core of a design, as positions in the list and in the order in which it can be built, so that everything always
 * hangs together. It is the cheapest one that corridors join. What stands already costs nothing. Null when the design
 * lacks one of the rooms, or when no corridors lead from one to the other.
 */
export function coreOf(modules: readonly Placed[], stands: ReadonlySet<number> = new Set()): number[] | null {
  const kind = modules.map((m) => CORE.findIndex((is) => is(MODULES[m.type] as ModuleDef, m.type)));
  const wanted = CORE.map((_, k) => k).filter((k) => k < 4 || kind.includes(k));
  if (wanted.some((k) => !kind.includes(k))) return null;
  /** Corridors beside each corridor and each room. */
  const halls = modules.map((): number[] => []);
  for (const { a, b, kind } of doorsOf(modules)) {
    halls[b].push(a);
    if (kind === 'open') halls[a].push(b);
  }
  const cost = modules.map((m, i) => (stands.has(i) ? 0 : worth(m.type)));
  /** What it takes to get to each corridor from those in the set, and the one before it on the way there. */
  const ways = (from: ReadonlySet<number>, first: readonly number[]) => {
    const far = new Map<number, number>();
    const back = new Map<number, number>();
    for (const i of from) far.set(i, 0);
    if (!from.size) for (const i of first) far.set(i, cost[i]);
    const open = new Set(far.keys());
    while (open.size) {
      let next = -1;
      for (const i of open) if (next < 0 || far.get(i)! < far.get(next)! || (far.get(i) === far.get(next) && i < next)) next = i;
      open.delete(next);
      for (const i of halls[next]) {
        const n = far.get(next)! + cost[i];
        if (n >= (far.get(i) ?? Infinity)) continue;
        far.set(i, n);
        back.set(i, next);
        open.add(i);
      }
    }
    return { far, back };
  };
  let best: { rooms: number[]; ways: Set<number>; sum: number } | null = null;
  modules.forEach((_, command) => {
    if (kind[command] !== 0 || !halls[command].length) return;
    const joined = new Set<number>();
    const rooms = [command];
    let sum = cost[command];
    const left = new Set(wanted.slice(1));
    while (left.size) {
      const { far, back } = ways(joined, halls[command]);
      let pick: { room: number; hall: number; way: number; all: number } | null = null;
      for (const k of left)
        modules.forEach((_, room) => {
          if (kind[room] !== k) return;
          for (const hall of halls[room]) {
            const way = far.get(hall);
            if (way === undefined) continue;
            const all = way + cost[room];
            // The nearest kind first, and of that kind the cheapest.
            const same = pick && kind[pick.room] === k;
            if (!pick || (same ? all < pick.all : way < pick.way)) pick = { room, hall, way, all };
          }
        });
      if (!pick) return;
      const { room, hall, all } = pick as { room: number; hall: number; all: number };
      for (let i: number | undefined = hall; i !== undefined; i = back.get(i)) joined.add(i);
      rooms.push(room);
      sum += all;
      left.delete(kind[room]);
    }
    if (!best || sum < best.sum) best = { rooms, ways: joined, sum };
  });
  if (!best) return null;
  const { rooms, ways: joined } = best as { rooms: number[]; ways: Set<number> };
  rooms.sort((a, b) => kind[a] - kind[b]);
  // Corridors go down from the command module outwards, as far as the next room needs them.
  const order = [rooms[0]];
  const laid = new Set<number>();
  for (const room of rooms.slice(1)) {
    const back = new Map<number, number | null>();
    const queue = laid.size ? [...laid] : halls[rooms[0]].filter((i) => joined.has(i));
    for (const i of queue) back.set(i, null);
    for (const i of queue)
      for (const n of halls[i])
        if (joined.has(n) && !back.has(n)) {
          back.set(n, i);
          queue.push(n);
        }
    const way: number[] = [];
    for (let i: number | null | undefined = queue.find((i) => halls[room].includes(i)); i !== null && i !== undefined; i = back.get(i)) way.unshift(i);
    for (const i of way) if (!laid.has(i)) order.push(i), laid.add(i);
    order.push(room);
  }
  return order;
}

/** What the core of a design takes. The whole design takes more. */
export function coreBill(modules: readonly Placed[], project: Pick<ProjectSpec, 'bom' | 'prices'>, core = coreOf(modules)): Stock {
  const bill: Stock = {};
  for (const i of core ?? []) addStock(bill, bomOf(modules[i].type, project));
  return bill;
}
