import { CELL, cellsOf, frontOf, toWorld, type Cell } from '../shared';
import { bag, pour, type Bag } from './bag';
import { carryOver, turnOut } from './colony/survivors';
import { defOf, sound } from './hull';
import { insideOf } from './industry';
import { EMPTY, goodIn, rockCell, spill, unitsIn } from './rocks';
import type { Part, Relic, Rock, State } from './state';

/** The cell of the wreck where a cell of the ship it was is now. */
const cellOf = ({ dx, dy }: Relic, c: Cell) => ({ x: c.x - dx, y: c.y - dy });
const placeOf = (rock: Rock, relic: Relic, c: Cell): Cell => {
  const { x, y } = cellOf(relic, c);
  return toWorld(rock, rock.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL });
};
/** Airlocks through which a bot gets into a wreck: whole enough to work, with nothing in front of them. */
export function locksOf(rock: Rock): { part: Part; at: Cell }[] {
  const relic = rock.ship;
  if (!relic) return [];
  return relic.parts.flatMap((part) => {
    if (part.type !== 'airlock' || !sound(part)) return [];
    const [front] = frontOf(part);
    const { x, y } = cellOf(relic, front);
    return (rock.rows[y]?.[x] ?? EMPTY) === EMPTY ? [{ part, at: placeOf(rock, relic, front) }] : [];
  });
}

/** Whether a room lasts when its ship becomes a wreck. Nobody finds bots in quarters that somebody left. */
export const lasts = (part: Part) => !defOf(part).bots;
/** What a room is like once nobody is left aboard. `rest` is what of its materials found no cell of the wreck. */
export function lay(state: State, part: Part, rest: Bag) {
  state.ledger.energyLost += part.energy;
  Object.assign(part, { made: rest, energy: 0, drain: 0, timer: 0, dig: null, push: 0, swing: 0, busy: 0, move: null, leaving: false });
  if (part.fab) delete part.fab.gives;
}

/** What was kept in a room floats free. */
function burst(state: State, rock: Rock, relic: Relic, part: Part) {
  spill(state, placeOf(rock, relic, cellsOf(part)[0]), pour(insideOf(part), part.made));
}
/** Without a way in there is nothing to take over, and the wreck is only scrap. */
export function settle(state: State, rock: Rock) {
  const relic = rock.ship;
  if (!relic || locksOf(rock).length) return;
  turnOut(state, rock, relic, relic.parts);
  for (const part of relic.parts) burst(state, rock, relic, part);
  delete rock.ship;
}
/** A drill took a cell out of a wreck. The room it was part of is gone. */
export function crack(state: State, rock: Rock, cell: Cell) {
  const relic = rock.ship;
  const hit = relic?.parts.find((p) => cellsOf(p).some((c) => {
    const { x, y } = cellOf(relic, c);
    return x === cell.x && y === cell.y;
  }));
  if (!relic || !hit) return;
  turnOut(state, rock, relic, [hit]);
  relic.parts = relic.parts.filter((p) => p !== hit);
  burst(state, rock, relic, hit);
  settle(state, rock);
}
/**
 * The rooms of a wreck that fell to pieces go with the piece they are in. `cells` are the cells of a piece in the grid
 * of the old wreck, and `dx`, `dy` is where its own grid begins in that. Without a piece they fell to dust.
 */
export function divide(state: State, old: Rock, relic: Relic, cells: readonly Cell[], piece?: { rock: Rock; dx: number; dy: number }) {
  const inside = new Set(cells.map((c) => rockCell(c.x, c.y)));
  const parts = relic.parts.filter((p) => {
    const { x, y } = cellOf(relic, cellsOf(p)[0]);
    return inside.has(rockCell(x, y));
  });
  if (!piece) {
    turnOut(state, old, relic, parts);
    for (const part of parts) burst(state, old, relic, part);
    return;
  }
  carryOver(state, old, piece.rock, parts);
  piece.rock.ship = { ...(relic.air && { air: shareOf(relic, parts) }), name: relic.name, owner: relic.owner, dx: relic.dx + piece.dx, dy: relic.dy + piece.dy, parts, plans: piece.rock === old ? relic.plans : [] };
  settle(state, piece.rock);
}

/** The air of a wreck that falls to pieces goes with its rooms, in shares that never come to more than there was. */
function shareOf(relic: Relic, parts: readonly Part[]): number {
  const n = parts.length === relic.parts.length ? relic.air! : Math.floor((relic.air! * parts.flatMap(cellsOf).length) / Math.max(1, relic.parts.flatMap(cellsOf).length));
  return n;
}

/** Puts the materials of the rooms back from the cells into the rooms. What lay in other cells is returned with its place. */
export function gather(rock: Rock, relic: Relic): { at: Cell; stock: Bag }[] {
  const owner = new Map<number, Part>();
  for (const part of relic.parts)
    for (const c of cellsOf(part)) {
      const { x, y } = cellOf(relic, c);
      owner.set(rockCell(x, y), part);
    }
  const loose: { at: Cell; stock: Bag }[] = [];
  rock.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const good = goodIn(row.charCodeAt(x));
      if (good < 0) continue;
      const cell = rockCell(x, y);
      const part = owner.get(cell);
      const n = unitsIn(rock, cell);
      if (part) part.made[good] += n;
      else {
        const stock = bag();
        stock[good] = n;
        loose.push({ at: toWorld(rock, rock.pivot, { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL }), stock });
      }
    }
  });
  return loose;
}
