import { expect } from 'vitest';
import {
  CELL,
  GOODS,
  STARTER,
  type Command,
  type DesignPart,
  type Good,
  type ModuleType,
  type OwnModuleView,
  type OwnShipView,
  type Placed,
  type Stock,
  type View,
} from '../../src/games/belt-foundry/shared';
import { UNARMED } from './unarmed';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { assign } from '../../src/games/belt-foundry/core/crew';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform, type Answer } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { isFree } from '../../src/games/belt-foundry/core/looks';
import { crewOf } from '../../src/games/belt-foundry/core/staff';
import { FIRST_MAP, KEEP_OFF, MAP, START_CARGO, type MapPlan } from '../../src/games/belt-foundry/core/rules';
import type { Hull, Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { put } from '../../src/games/belt-foundry/core/store';

export const at = (type: ModuleType, x: number, y: number, rot: Placed['rot'] = 0): Placed => ({ type, x, y, rot });
export const g = (good: Good) => GOODS.indexOf(good);

export { UNARMED };
/** One station in the middle of the belt and plenty of room beside it, for tests where the layout does not matter. */
export const ONE_STATION: MapPlan = { radius: MAP.radius, ring: 450 * CELL, zone: MAP.zone, home: MAP.home, fields: FIRST_MAP.fields, off: KEEP_OFF };
/**
 * The old single-miner test rig. Its refit coordinates and limited resources are
 * deliberate. A second donor within reach would invalidate those experiments.
 * Keep the actual map, cash and cargo, accounting for the different built rooms.
 * Fleet and player entry tests call newMatch directly.
 */
function singleMiner(state: State) {
  const fleet = state.hulls;
  state.hulls = [];
  for (const hull of fleet) {
    for (const part of hull.parts) {
      pour(state.ledger.start, part.made, -1);
      state.ledger.energyMade -= part.energy;
    }
    if (hull.courier) continue;
    const { owner, x, y, heading } = hull;
    state.corps[owner].bots = [];
    const miner = assemble(state, owner, STARTER.name, STARTER.modules, START_CARGO);
    Object.assign(miner, { x, y, heading });
    for (const part of miner.parts) pour(state.ledger.start, part.made);
  }
}
/** A match with nothing in the way, for trying out one rule at a time. */
export class Scene {
  readonly state: State;
  constructor({ players = 1, seed = 3, mode = 'warp' as 'warp' | 'colony', empty = true, practice = false, plan = undefined as MapPlan | undefined, recipes = undefined as number | undefined } = {}) {
    this.state = newMatch({
      match: 'scene',
      mode,
      seed,
      practice,
      recipes,
      players: Array.from({ length: players }, (_, i) => ({ name: 'P' + i, human: true })),
    }, plan ?? (practice ? FIRST_MAP : mode === 'colony' ? MAP : ONE_STATION));
    if (!practice) singleMiner(this.state);
    if (!empty) return;
    const { state } = this;
    for (const rock of state.rocks) this.forget(rock);
    state.rocks = [];
    state.arrivals = [];
    for (const corp of state.corps) corp.finds = [];
  }
  private forget(rock: State['rocks'][number]) {
    rock.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const good = row.charCodeAt(x) - 97;
        if (good >= 0) this.state.ledger.start[good] -= rock.odd[y * 64 + x] ?? 5;
      }
    });
  }
  hull(seat = 0): Hull {
    return this.state.hulls.find((h) => h.owner === seat)!;
  }
  /** Another finished ship, placed in cells relative to the first one of that seat. */
  ship(modules: readonly Placed[] = UNARMED.modules, { seat = 0, dx = 0, dy = 30, heading = 0, cargo = {} as Stock } = {}) {
    const near = this.hull(seat);
    const hull = assemble(this.state, seat, 'Extra', modules, cargo);
    hull.x = near.x + dx * CELL;
    hull.y = near.y + dy * CELL;
    hull.heading = heading;
    for (const part of hull.parts) pour(this.state.ledger.start, part.made);
    pour(this.state.ledger.start, bag(cargo));
    return hull;
  }
  /** Puts goods into the storage rooms as if they had always been there. */
  give(hull: Hull, stock: Stock) {
    bag(stock).forEach((n, good) => {
      let left = n;
      for (const part of hull.parts) if (left && part.store) left -= put(part, good, left);
      expect(left, 'room for ' + GOODS[good]).toBe(0);
      this.state.ledger.start[good] += n;
    });
  }
  /** Empties every storage room. */
  strip(hull: Hull) {
    cargoOf(hull).forEach((n, good) => (this.state.ledger.start[good] -= n));
    for (const part of hull.parts) if (part.store) part.store = part.store.map(() => null);
  }
  drain(part: Part) {
    this.state.ledger.energyLost += part.energy;
    part.energy = 0;
  }
  part(hull: Hull, type: ModuleType, nth = 0): Part {
    return hull.parts.filter((p) => p.type === type)[nth];
  }
  do(command: Command, seat = 0): Answer {
    return perform(this.state, seat, command);
  }
  /** Expects the order to be accepted. */
  ok(command: Command, seat = 0) {
    const answer = this.do(command, seat);
    expect(answer).toMatchObject({ ok: true });
    return answer.ok ? answer.made : null;
  }
  run(ticks: number) {
    for (let i = 0; i < ticks; i++) step(this.state);
    this.check();
  }
  /** Runs until something is true and returns how many ticks that took. */
  until(done: () => unknown, most = 3000): number {
    for (let i = 0; i < most; i++) {
      if (done()) {
        this.check();
        return i;
      }
      step(this.state);
    }
    this.check();
    throw Error(`Not within ${most} ticks.`);
  }
  check() {
    expect(problems(this.state)).toEqual([]);
  }
  view(seat = 0): View {
    return viewFor(this.state, seat);
  }
  own(hull: Hull): OwnShipView {
    return this.view(hull.owner).ships[hull.id] as OwnShipView;
  }
  module(hull: Hull, part: Part): OwnModuleView {
    return this.own(hull).modules[part.id];
  }
  stock(hull: Hull, good: Good) {
    return cargoOf(hull)[g(good)];
  }
  /** The present design, ready to be changed and sent back. */
  design(hull: Hull): DesignPart[] {
    return [...hull.parts, ...hull.ghosts].map(({ id, type, x, y, rot }) => ({ id, type, x, y, rot }));
  }
  refit(hull: Hull, change: (design: DesignPart[]) => DesignPart[]) {
    return this.do({ type: 'refit', ship: hull.id, modules: change(this.design(hull)) });
  }
  add(hull: Hull, ...placed: Placed[]) {
    return this.refit(hull, (d) => [...d, ...placed.map((p) => ({ ...p, id: null }))]);
  }
}

/** Free bots that would get a job if somebody looked now. */
export function overlooked(state: State, hull: Hull): number {
  const twin = structuredClone(state);
  const own = twin.hulls.find((h) => h.id === hull.id)!;
  const crew = crewOf(twin, own);
  const free = () => crew.filter(isFree).length;
  const before = free();
  assign(twin, twin.corps[hull.owner], own, crew);
  return before - free();
}
