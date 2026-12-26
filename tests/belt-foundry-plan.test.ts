import { describe, it, expect, vi } from 'vitest';
import {
  Plan,
  hitLine,
  stamp,
  rotated,
  changes,
  refusal,
  validate,
  type Piece,
} from '../src/games/belt-foundry/ui/plan';

const parent: Piece[] = [
  { type: 'corridor', id: 42, x: 0, y: 0, rot: 0 },
  { type: 'plating', id: 57, x: 1, y: 0, rot: 0 },
];
it('keeps identities through swaps and charges only additions', () => {
  const next = [
    rotated({ ...parent[0], x: 1 }),
    { ...parent[1], x: 0 },
    { ...parent[0], id: undefined, x: 2 },
  ];
  const diff = changes(parent, next);
  expect(diff.move.map((m) => m.id)).toEqual([42, 57]);
  expect(diff.add).toEqual([{ type: 'corridor', x: 2, y: 0, rot: 0 }]);
  expect(diff.remove).toEqual([]);
  expect(changes(parent, next.slice(1)).remove).toEqual([42]);
});
it('joins fast swipes, ignores occupied cells and undoes a stroke in one step', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (s: string) => store.get(s),
    setItem: (s: string, v: string) => store.set(s, v),
  });
  try {
    const open = (seat = 1) => new Plan({ seat, match: 'x' }, 1, 'refit', parent);
    const d = open(),
      path = hitLine({ x: 0, y: 0 }, { x: -6, y: 5 });
    const tiles = stamp(parent, path, 'corridor').next;
    expect(tiles).toHaveLength(13);
    expect(validate(tiles, 'refit').report.issues.map((i) => i.code)).not.toContain('detached');
    d.edit(tiles);
    expect(open().pieces).toEqual(tiles);
    d.history(true);
    expect(d.pieces).toEqual(parent);
    d.history(false);
    expect(d.pieces).toEqual(tiles);
    d.edit([...parent, { ...parent[0], id: undefined, x: 15 }]);
    expect(validate(open().pieces, 'refit').problem).toMatch(/Join/);
    expect(open(2).pieces).toEqual(parent);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('says why a place is left out of a stroke', () => {
  const ship: Piece[] = [{ type: 'corridor', x: 4, y: 0, rot: 0 }, { type: 'mediumThruster', x: 5, y: 0, rot: 0 }];
  const behind = stamp(ship, [{ x: 8, y: 1 }], 'plating');
  expect([behind.added, behind.skipped]).toEqual([[], [{ type: 'plating', x: 8, y: 1, rot: 0 }]]);
  expect(refusal(ship, behind.skipped[0])).toMatch(/^Keep \d cells behind the thruster free/);
  expect(refusal(ship, { type: 'plating', x: 4, y: 0, rot: 0 })).toMatch(/in the way/);
  expect(refusal(ship, { type: 'plating', x: 99, y: 0, rot: 0 })).toMatch(/inside the grid/);
});

import { Exchange, sweep } from '../src/games/belt-foundry/ui/exchange';
import { instruments } from '../src/games/belt-foundry/ui/presentation';
import { sample } from './belt-foundry-fixture';

it('quotes full market depth in cents until the explicit total budget is exhausted', () => {
  const good = instruments(sample)[0].id,
    book = sample.market[good];
  const asks: typeof book.asks = [
    [600, 4, 0],
    [800, 3, 0],
  ];
  const [item] = instruments({ ...sample, market: { ...sample.market, [good]: { ...book, asks, depth: { ...book.depth, asks: [7] } } } });
  expect(sweep(item, true, 8, 60)).toMatchObject({ size: 7, cost: 48, reason: 'No more offers.' });
  expect(sweep(item, true, 8, 32)).toMatchObject({ size: 5, cost: 32, reason: 'Budget is too low.' });
  const market = new Exchange();
  market.open(item, 'ticket', true, 8, 60);
  market.budget = 32;
  expect(market.command(item, [])).toMatchObject({ maxSpend: 3200, kind: 'market' });
  expect(market.ticket(item, 60, 8)).toContain('5/8');
  expect(market.ticket(item, 60, 8)).not.toContain('Cap each');
});

import { choked, boxOf, GRID_MAX, inspect, MODULES, STARTER, type ModuleType } from '../src/games/belt-foundry/shared';
import { intersects, shift, suggested, touched, withinGrid } from '../src/games/belt-foundry/ui/plan';

describe('painting', () => {
  const start: Piece[] = [{ type: 'corridor', id: 1, x: 0, y: 0, rot: 0 }];
  const clear = (list: Piece[]) => list.every((p, i) => list.every((q, j) => j <= i || !intersects(p, q)));
  const joined = (list: Piece[]) =>
    list.every((p, i) => {
      if (!i) return true;
      const [a, b] = [boxOf(p), boxOf(list[i - 1])];
      return Math.abs(a.x - b.x) / a.w + Math.abs(a.y - b.y) / a.h === 1;
    });
  it('leaves no hole, however fast and crooked the finger goes', () => {
    const points = [{ x: 2, y: 0 }, { x: 9, y: 0 }, { x: 14, y: 7 }, { x: 3, y: 9 }, { x: 12, y: 2 }, { x: 2, y: 0 }];
    const path = points.flatMap((p, i) => (i ? hitLine(points[i - 1], p).slice(1) : [p]));
    const { added, skipped } = stamp(start, path, 'corridor');
    expect(skipped).toEqual([]);
    expect(clear([...start, ...added])).toBe(true);
    // Going back over the way adds nothing twice.
    expect(new Set(added.map((p) => p.x + ',' + p.y)).size).toBe(added.length);
    expect(new Set(added.map((p) => p.x + ',' + p.y))).toEqual(new Set(path.map((p) => p.x + ',' + p.y)));
  });
  it.each([0, 1, 2, 3] as const)('repeats whole rooms edge to edge, turned by %i quarters', (rot) => {
    for (const type of ['storage', 'quarters', 'batteryRoom', 'fab3'] as const) {
      const { w, h } = boxOf({ type, x: 0, y: 0, rot });
      const across = stamp(start, hitLine({ x: 5, y: 5 }, { x: 5 + 4 * w, y: 5 }), type, rot);
      expect(across.added, type).toHaveLength(MODULES[type].w === MODULES[type].h || w % 2 ? 5 : across.added.length);
      expect(across.added.length).toBeGreaterThanOrEqual(4);
      expect(clear(across.added) && joined(across.added)).toBe(true);
      expect(across.added.every((p) => p.rot === rot && p.type === type && p.y === across.added[0].y)).toBe(true);
      const slanted = stamp(start, hitLine({ x: 5, y: 5 }, { x: 5 + 3 * w, y: 5 + 3 * h }), type, rot);
      expect(clear(slanted.added) && joined(slanted.added)).toBe(true);
    }
  });
  it('leaves out what is taken, outside, or in front of a nozzle, and says where', () => {
    const ship: Piece[] = [
      { type: 'storage', id: 1, x: 3, y: -1, rot: 0 },
      { type: 'thruster', id: 2, x: -4, y: 0, rot: 2 },
    ];
    const { w } = MODULES.storage;
    const row = stamp(ship, hitLine({ x: 0, y: 0 }, { x: 3 + w + 1, y: 0 }), 'corridor');
    expect(row.added.map((p) => p.x)).toEqual([0, 1, 2, 3 + w, 4 + w]);
    expect(row.skipped).toHaveLength(w);
    const behind = stamp(ship, hitLine({ x: -5, y: 0 }, { x: -9, y: 0 }), 'corridor');
    expect(behind.skipped.length).toBe(MODULES.thruster.clear);
    expect(choked(behind.next).size).toBe(0);
    // A second row of thrusters behind the first would blow into it.
    const column = stamp(ship.slice(0, 1), hitLine({ x: -6, y: 0 }, { x: -12, y: 0 }), 'thruster', 2);
    expect(column.added.length).toBeGreaterThan(1);
    expect(choked(column.next).size).toBe(0);
    const edge = stamp(start, hitLine({ x: 30, y: 3 }, { x: 40, y: 3 }), 'storage');
    expect(edge.skipped.length).toBeGreaterThan(0);
    expect(edge.added.every((p) => boxOf(p).x + boxOf(p).w - 1 <= 32)).toBe(true);
  });
  it('starts on a corridor that is there without a complaint, and stops at the most a design can hold', () => {
    expect(stamp(start, hitLine({ x: 0, y: 0 }, { x: 3, y: 0 }), 'corridor')).toMatchObject({ skipped: [], full: false });
    const many = Array.from({ length: 399 }, (_, i): Piece => ({ type: 'corridor', x: (i % 40) - 20, y: Math.floor(i / 40) - 20, rot: 0 }));
    const last = stamp(many, hitLine({ x: 0, y: 5 }, { x: 5, y: 5 }), 'corridor');
    expect([last.added.length, last.full, last.next.length]).toEqual([1, true, 400]);
  });
});

describe('moving several rooms', () => {
  const ship: Piece[] = [
    { type: 'corridor', id: 1, x: 0, y: 0, rot: 0 },
    { type: 'corridor', id: 2, x: 1, y: 0, rot: 0 },
    { type: 'storage', id: 3, x: 0, y: 1, rot: 1 },
    { type: 'thruster', id: 4, x: -2, y: 0, rot: 2 },
    { type: 'quarters', x: 3, y: 0, rot: 3 },
  ];
  const some = new Set([ship[1], ship[2], ship[4]]);
  it('may stand loose or behind a nozzle for now, which is said and cannot be applied', () => {
    const short = ship.slice(0, 4);
    const behind = shift(short, new Set([short[1]]), { x: -4, y: 0 });
    expect(behind.problem).toBe('');
    expect(validate(behind.next, 'refit', short).problem).toMatch(/^Keep 2 cells behind the thruster free/);
    const loose = shift(ship, some, { x: 4, y: 6 });
    expect(validate(loose.next, 'refit', ship).problem).toMatch(/Join/);
  });
  it('keeps every room, its turn, its place in the group and its order', () => {
    const { next, moved, problem } = shift(ship, some, { x: 4, y: 6 });
    expect(problem).toBe('');
    expect(next.map(({ id, type, rot }) => ({ id, type, rot }))).toEqual(ship.map(({ id, type, rot }) => ({ id, type, rot })));
    expect(next.map((p, i) => [p.x - ship[i].x, p.y - ship[i].y])).toEqual([[0, 0], [4, 6], [4, 6], [0, 0], [4, 6]]);
    expect([next[0], next[3]]).toEqual([ship[0], ship[3]]);
    expect(next[0]).toBe(ship[0]);
    expect([...moved]).toEqual([next[1], next[2], next[4]]);
    // A move costs nothing. Only the room that never was built is still new.
    const diff = changes(ship, next);
    expect([diff.move.map((m) => m.id), diff.remove, diff.add.length]).toEqual([[2, 3], [], 1]);
  });
  it('may go to where the group itself stands now, but not onto anything else or off the grid', () => {
    expect(shift(ship, new Set(ship), { x: 1, y: 0 }).problem).toBe('');
    const onto = shift(ship, new Set([ship[4]]), { x: -3, y: 0 });
    expect(onto.problem).toMatch(/^In the way: /);
    expect(onto.blockers.length).toBeGreaterThan(0);
    expect(onto.blockers.every((p) => p !== ship[4])).toBe(true);
    expect(shift(ship, some, { x: 60, y: 0 }).problem).toMatch(/outside/);
  });
  it('names the damaged room instead of leaving it behind', () => {
    const { problem, blockers } = shift(ship, some, { x: 1, y: 9 }, (p) => p.id === 3);
    expect(problem).toMatch(/Damaged: Storage.*Repair to 100%/i);
    expect(blockers).toEqual([ship[2]]);
  });
  it('draws a box around everything it touches, from any corner', () => {
    expect(touched(ship, { x: -0.5, y: -0.5 }, { x: 0.4, y: 0.4 })).toEqual([ship[0], ...ship.filter((p) => p.id === 4 && boxOf(p).x + boxOf(p).w > -0.5)]);
    expect(touched(ship, { x: 40, y: 40 }, { x: -40, y: -40 })).toEqual(ship);
    expect(touched(ship, { x: 10, y: 10 }, { x: 12, y: 12 })).toEqual([]);
  });
});

describe('the spot that is suggested for a new room', () => {
  /** Judges the whole design again for every place, as it was done until 0.15.0. */
  const slowly = (type: ModuleType, list: Piece[]): Piece => {
    const { bounds: b, issues } = inspect(list);
    const options: { m: Piece; score: number }[] = [];
    for (const rot of [0, 1, 3, 2] as const) {
      const { w, h } = boxOf({ type, x: 0, y: 0, rot });
      for (let x = b.x - w; x <= b.x + b.w; x++)
        for (let y = b.y - h; y <= b.y + b.h; y++) {
          const m = { type, x, y, rot };
          if (!withinGrid(m) || list.some((p) => intersects(m, p))) continue;
          options.push({ m, score: Math.hypot(x + w / 2 - b.x - b.w / 2, y + h / 2 - b.y - b.h / 2) + rot * 0.05 });
        }
    }
    options.sort((p, q) => p.score - q.score);
    return options.slice(0, 160).find((o) => inspect([...list, o.m]).issues.length <= issues.length)?.m ?? options[0].m;
  };
  it('is the same as with judging every place, also in loose and broken designs', () => {
    let seed = 5;
    const roll = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const types = Object.keys(MODULES) as ModuleType[];
    for (let round = 0; round < 18; round++) {
      // The first ship with some rooms gone, some more put anywhere, and sometimes nearly nothing.
      const list: Piece[] = STARTER.modules.filter(() => roll(round % 3 ? 9 : 2) > 0).map((m) => ({ ...m }));
      for (let i = roll(14); i > 0; i--) {
        const m: Piece = { type: types[roll(types.length)], x: roll(18) - 9, y: roll(12) - 6, rot: roll(4) as 0 };
        if (!list.some((p) => intersects(p, m))) list.push(m);
      }
      if (!list.length) continue;
      for (let i = 0; i < 5; i++) {
        const type = types[roll(types.length)];
        expect([round, type, suggested(type, list)]).toEqual([round, type, slowly(type, list)]);
      }
    }
  }, 60_000);
  it('is the same in a design of 200 rooms, and at the edge of the grid', () => {
    const list: Piece[] = [];
    // Rows of corridors with rooms between them, up to the edge.
    for (const y of [16, 20, 24, 28]) for (let x = 0; x <= GRID_MAX; x++) list.push({ type: 'corridor', x, y, rot: 0 });
    for (const y of [18, 22, 26, 30]) for (let x = 0; x < GRID_MAX; x += 3) list.push({ type: x % 2 ? 'storage' : 'reactor', x, y, rot: 0 });
    const whole = list.filter((p, i) => withinGrid(p) && !list.slice(0, i).some((o) => intersects(o, p)));
    expect(whole.length).toBeGreaterThan(150);
    for (const type of ['corridor', 'thruster', 'quarters', 'plating'] as const)
      expect([type, suggested(type, whole)]).toEqual([type, slowly(type, whole)]);
  });
});
