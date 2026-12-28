import { CELL, STEPS, cellOf, frontOf, toWorld, type Cell } from '../shared';
import { FAR, inPieces, stepsBetween } from './floor';
import { beside, cellNumbers, doorstep, planOf, sound, type Plan } from './hull';
import { blockedCell } from './physics';
import type { Hull, Part, State } from './state';

// Like the flight rules, this switch is scoped to synchronous journal replay.
// Helpers used for path estimates have a hull but not necessarily a match.
let previous: 44 | 45 | undefined;
export const replaying44 = () => previous === 44;
export const replaying45 = () => previous === 45;
function underPorts<T>(rules: 44 | 45, play: () => T): T {
  const before = previous;
  previous = rules;
  try {
    return play();
  } finally {
    previous = before;
  }
}
export const withPorts44 = <T>(play: () => T) => underPorts(44, play);
export const withPorts45 = <T>(play: () => T) => underPorts(45, play);

export type Traveller = 'bot' | 'passenger';
export interface Port {
  part: Part;
  /** Exact floor cell inside the opening. */
  cell: number;
  /** Centre of the adjacent cell in space, in world coordinates. */
  at: Cell;
}
type Edge = { cell: number; outside: Cell };
const edges = new WeakMap<Plan, Map<Part, Edge[]>>();

/** Flood from outside the hull. An empty pocket, even with a diagonal gap, isn't space. */
function exposed(plan: Plan, part: Part): Edge[] {
  if (!edges.has(plan)) {
    const free = new Set<number>();
    const visit = (c: number) => {
      if (c >= 0 && !plan.solid[c]) free.add(c);
    };
    for (let c = 0; c < plan.solid.length; c++)
      if (beside(c, 0) < 0 || beside(c, 1) < 0 || beside(c, 2) < 0 || beside(c, 3) < 0) visit(c);
    for (const cell of free) for (let d = 0; d < 4; d++) visit(beside(cell, d));
    const reserved = plan.parts.flatMap(frontOf);
    const byRoom = new Map<Part, Edge[]>();
    for (const room of plan.commands) {
      const list: Edge[] = [];
      for (const cell of cellNumbers(room)) {
        const c = cellOf(cell);
        STEPS.forEach((step, d) => {
          const next = beside(cell, d);
          if (next >= 0 && !free.has(next)) return;
          const x = c.x + step.x, y = c.y + step.y;
          if (!reserved.some(p => p.x === x && p.y === y)) list.push({ cell, outside: { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL } });
        });
      }
      byRoom.set(room, list);
    }
    edges.set(plan, byRoom);
  }
  return edges.get(plan)!.get(part)!;
}

/** Intact airlocks take precedence on their hallway. The emergency hatch is a
 * physical opening like an airlock. It never powers or staffs the helm. */
export function portsOf(hull: Hull, state?: State, who: Traveller = 'bot'): Port[] {
  const plan = planOf(hull);
  const ports = plan.airlocks.filter(p => sound(p) && (replaying44() || (!p.leaving && plan.doors.some(d => d.b === p))))
    .map(part => ({ part, cell: cellNumbers(part)[0], at: doorstep(hull, part) }));
  if (replaying44() || who === 'passenger' || (ports.length && !inPieces(plan))) return ports;
  for (const part of plan.commands) {
    if (!sound(part) || part.leaving || !plan.doors.some(d => d.b === part && d.kind === 'door')) continue;
    if (ports.some(p => stepsBetween(hull, part, p.part) < FAR)) continue;
    if (plan.quarters.length && !plan.quarters.some(q => stepsBetween(hull, q, part) < FAR)) continue;
    for (const { cell, outside } of exposed(plan, part)) {
      const at = toWorld(hull, hull.pivot, outside);
      if (state && blockedCell(state, hull, at)) continue;
      ports.push({ part, cell, at });
      break;
    }
  }
  return ports;
}
