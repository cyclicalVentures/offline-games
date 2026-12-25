import { it, expect, vi } from 'vitest';
import { sample } from '../src/games/belt-foundry/ui/fixture';
import { present, piece } from '../src/games/belt-foundry/ui/presentation';
import { Designs } from '../src/games/belt-foundry/ui/designs';
import { PartsReview, stockForBuild } from '../src/games/belt-foundry/ui/parts';
import { construction, type Live } from '../src/games/belt-foundry/ui/match';
import type { Bridge } from '../src/games/belt-foundry/ui/bridge';
import { STARTER, type OwnShipView } from '../src/games/belt-foundry/shared';

it('keeps drawing and preview separate across seats, hulls and matches', () => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k),
    setItem: (k: string, v: string) => items.set(k, v),
    removeItem: (k: string) => items.delete(k),
  });
  try {
    const cache = new Designs(sample),
      { parts } = present(sample);
    const b = cache.open('1', parts);
    b.draft.pieces = STARTER.modules.map(piece);
    b.draft.ghost = b.draft.pieces[2];
    b.newHull = true;
    b.port = 42;
    cache.remember('1', b);
    for (const opts of [{ seat: 1 }, { match: 'other' }])
      expect(new Designs({ ...sample, ...opts }).open('1', parts).draft.pieces).toEqual([]);
    expect(cache.open('2', parts).draft.pieces).toEqual([]);
    expect(new Designs(sample).open('1', parts)).toMatchObject({
      newHull: true,
      port: 42,
      draft: { pieces: b.draft.pieces, ghost: b.draft.ghost },
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('accepts an operational stationary hull with no thruster', () => {
  const all = STARTER.modules.filter((m) => m.type !== 'thruster').map(piece);
  const one = all.pop()!;
  const result = construction({
    build: { newHull: false },
    draft: { pieces: [one] },
    ship: { blocks: all, own: sample.ships[1] },
    view: sample,
  } as unknown as Bridge);
  expect(result.report.mobile).toBe(false);
  expect(result.valid).toBe(true);
});

it('separates ownership and access without counting reservations, open buys or both ends of a haul', () => {
  const v = structuredClone(sample),
    s = v.ships[1] as OwnShipView,
    t = v.ships[2] as OwnShipView;
  s.docked = [2];
  s.cargo = { ...s.cargo, stock: { steel: 7 }, held: { steel: 1 }, unreachable: { steel: 2 } };
  t.cargo = { ...t.cargo, stock: { steel: 5 }, held: { steel: 2 } };
  v.me.depot.stock = { steel: 6 };
  v.me.depot.held = { steel: 1 };
  v.me.orders = {
    1: {
      good: 'steel',
      state: 'open',
      side: 'buy',
      qty: 3,
      filled: 1,
      kind: 'limit',
      placed: 0,
      limit: 100,
      cash: 100,
      stop: null,
    },
  };
  s.work = t.work = [
    {
      good: 'steel',
      task: 'transfer',
      step: 'carrying',
      worker: 2,
      n: 1,
      to: { ship: 1, module: 3 },
      from: { ship: 2, module: 1 },
      blocked: null,
      urgent: false,
      priority: 1,
      since: 1,
    },
  ];
  s.depotInReach = false;
  const line = () => stockForBuild(v, s, 'steel', 19, true);
  expect(line()).toMatchObject({ available: 4, owned: 15, missing: 4, buy: 2 });
  s.depotInReach = true;
  expect(line()).toMatchObject({ available: 9, owned: 15, missing: 4 });
  s.workers = {};
  expect(line().available).toBe(0);
});

it('caps stale prices and quantities and reports partial fills without a second order or any draft change', async () => {
  const view = structuredClone(sample);
  view.market.steel.asks = [
    [100, 1],
    [200, 2],
  ];
  const draft = { pieces: STARTER.modules.map(piece) };
  const original = structuredClone(draft);
  const send = vi.fn(async () => ({ ok: true, made: { type: 'order', filled: 1, cash: 100 } }));
  const live = {
    ship: 1,
    view,
    ui: { view, space: 10, panel: 'parts', render: vi.fn(), draft },
    parts: () => [{ good: 'steel', buy: 4 }],
    session: { mode: 'solo' },
    signal: new AbortController().signal,
    send,
  } as unknown as Live;
  const r = (live.review = new PartsReview(live, false));
  expect(r.html().footer).toContain('Max 6 cr');
  expect(send).not.toHaveBeenCalled();
  view.market.steel.asks = [
    [100, 1],
    [300, 7],
  ];
  await Promise.all([r.confirm(), r.confirm()]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ qty: 3, limit: 200, maxSpend: 600 }),
    undefined,
    true,
  );
  expect(r.html().body).toContain('Partial 1/4');
  expect(draft).toEqual(original);
});
