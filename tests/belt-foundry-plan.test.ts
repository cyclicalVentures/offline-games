import { it, expect, vi } from 'vitest';
import {
  Plan,
  hitLine,
  paintTiles,
  rotated,
  changes,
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
    const tiles = paintTiles(parent, path, 'corridor');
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

import { Exchange, sweep } from '../src/games/belt-foundry/ui/exchange';
import { instruments } from '../src/games/belt-foundry/ui/presentation';
import { sample } from './belt-foundry-fixture';

it('quotes full market depth in cents until the explicit total budget is exhausted', () => {
  const item = instruments(sample)[0];
  item.book = {
    ...item.book,
    depth: { ...item.book.depth, asks: 7 },
    asks: [
      [600, 4],
      [800, 3],
    ],
  };
  expect(sweep(item, true, 8, 60)).toMatchObject({ size: 7, cost: 48, reason: 'No more offers.' });
  expect(sweep(item, true, 8, 32)).toMatchObject({ size: 5, cost: 32, reason: 'Budget is too low.' });
  const market = new Exchange();
  market.open(item, 'ticket', true, 8, 60);
  market.budget = 32;
  expect(market.command(item)).toMatchObject({ maxSpend: 3200, kind: 'market' });
  expect(market.ticket(item, 60, 8)).toContain('5/8');
  expect(market.ticket(item, 60, 8)).not.toContain('Cap each');
});
