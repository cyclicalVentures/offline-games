import { sample } from '../src/games/belt-foundry/ui/fixture';
import { preview } from '../src/games/belt-foundry/ui/presentation';
import { expect, it, vi } from 'vitest';
import { Camera, heading, line, Pointers } from '../src/games/belt-foundry/ui/gestures';
const a = { x: 42, y: 120 },
  b = { x: 42, y: 180 };
it('anchors a pose at first touch and tolerates imprecise taps', () => {
  const finish = vi.fn(),
    preview = vi.fn();
  const p = new Pointers(new Camera(), vi.fn(), preview, finish);
  p.down(1, a, 'order');
  p.move(1, b);
  expect(preview).toHaveBeenLastCalledWith(a, b);
  expect(finish).not.toHaveBeenCalled();
  p.up(1, b);
  p.up(1, b);
  expect(finish).toHaveBeenCalledExactlyOnceWith('order', a, b);
  expect(heading(a, b)).toBeCloseTo(Math.PI / 2);
  expect(heading(a, { x: 45, y: 126 })).toBeUndefined();
  expect(line(a, b, 3)).toEqual([a, { x: 42, y: 150 }, b]);
});
it('pan, pinch and pointer cancellation cannot commit pending orders', () => {
  const cam = new Camera(),
    finish = vi.fn();
  const p = new Pointers(cam, vi.fn(), vi.fn(), finish);
  p.down(1, a, 'pan');
  p.move(1, b);
  p.up(1, b);
  expect(cam.center.y).toBe(-60);
  p.down(1, a, 'order');
  p.down(2, b, 'order');
  p.move(2, { x: 42, y: 240 });
  expect(cam.scale).toBe(2);
  p.up(1, a);
  p.up(2, b);
  p.down(3, b, 'place');
  p.cancel();
  p.up(3, b);
  expect(finish).not.toHaveBeenCalled();
  const before = cam.world(a);
  cam.zoom(1.5, a);
  expect(cam.world(a)).toEqual(before);
  expect(cam.project(before).x).toBeCloseTo(a.x);
  expect(cam.project(before).y).toBeCloseTo(a.y);
});

import { candles } from '../src/games/belt-foundry/ui/chart';
it('previews 30 steel across the canonical ladder, partial depth, a floor and no asks', () => {
  const book = sample.market.steel;
  expect(preview(book, true, 30, 11)).toEqual({ cost: 310, size: 30, worst: 11, avg: 310 / 30 });
  expect(preview(book, true, 30, 10).size).toBe(20);
  expect(preview(book, false, 30, 9).cost).toBe(153);
  expect(preview(sample.market.core, true, 3, 10).avg).toBeUndefined();
  expect(book.asks[0][1]).toBe(20);
});
it('buckets actual trades in sequence and invents no volume during gaps', () => {
  expect(
    candles([
      [1, 10, 20],
      [1, 11, 10],
      [24, 9, 1],
    ]),
  ).toEqual([
    { index: 0, open: 10, low: 10, high: 11, close: 11, volume: 30 },
    { index: 23, open: 9, low: 9, high: 9, close: 9, volume: 1 },
  ]);
});

import { Draft, inspectLayout, spin } from '../src/games/belt-foundry/ui/draft';
it('distinguishes structural joins, service and double placement, and supports undo before commit', () => {
  const a = { x: 0, y: 0, w: 1, h: 1, glyph: 'lock', turn: 180, part: 'airlock' };
  const plate = { ...a, x: 1, glyph: 'armor', part: 'armor', turn: 0 };
  const hold = { ...a, x: 2, glyph: 'hold', part: 'smallHold', w: 2, turn: 0 };
  const result = inspectLayout([a, plate, hold]);
  expect(result.gaps).toHaveLength(0);
  expect(result.blocked).toEqual([hold]);
  expect(inspectLayout([a, { ...plate, glyph: 'walkway', part: 'corridor' }, hold]).blocked).toHaveLength(0);
  const draft = new Draft();
  draft.ghost = spin(hold);
  expect(draft.place({ x: 0, y: 0 }, [a])).toContain('occupied');
  draft.place({ x: 2.2, y: 0.3 }, [a]);
  expect(draft.pieces[0]).toMatchObject({ x: 2, y: 0, w: 1, h: 2, turn: 90 });
  draft.history(true);
  expect(draft.pieces).toHaveLength(0);
  draft.history(false);
  expect(draft.pieces).toHaveLength(1);
});

import { Flight } from '../src/games/belt-foundry/ui/flight';
import { Exchange } from '../src/games/belt-foundry/ui/exchange';
import { movement, present } from '../src/games/belt-foundry/ui/presentation';
import { message } from '../src/games/belt-foundry/ui/match';
import { parseCommand, TURN, GOODS } from '../src/games/belt-foundry/shared';
it('rotates the camera in portrait while preserving world coordinates and pose heading', () => {
  const f = new Flight(),
    fleet = present(sample).ships;
  f.cam.width = 390;
  f.cam.height = 730;
  f.fit({ x: 400, y: 166 }, 825, 355);
  expect(f.cam.rotated).toBe(true);
  const start = f.cam.project({ x: 188, y: 201 });
  const stop = f.destinations(start, { x: start.x + 46, y: start.y }, fleet);
  const cmd = movement(stop, true);
  expect(cmd).toEqual({
    type: 'move',
    moves: [{ ship: 1, x: 188, y: 201, heading: (3 * TURN) / 4 }],
    queue: true,
  });
  expect(parseCommand(cmd)).toBeTruthy();
  expect(movement(f.destinations(start, start, fleet), false)).toMatchObject({ moves: [{ heading: null }] });
});
it('takes stock from the owned account and previews stops without inventing fills', () => {
  const d = present(sample),
    x = new Exchange();
  expect(d.instruments).toHaveLength(GOODS.length);
  expect(d.cash).toBe(350);
  const iron = d.instruments[0];
  x.open(iron, 'ticket', false, 7);
  expect(x.preview(iron, d.cash, 10).problem).toContain('stock');
  x.open(iron, 'ticket', true, 7);
  expect(x.preview(iron, d.cash, 6).problem).toContain('Depot full');
  x.kind = 'stop';
  x.trigger = 5.23;
  expect(x.preview(iron, d.cash, 10).summary).toContain('trade to cross 5.23');
  expect(message({ ok: false, code: 'unsupported', seq: 1, id: 'x', tick: 0 })).toContain('cannot');
  expect(
    message({
      ok: true,
      seq: 1,
      id: 'x',
      tick: 0,
      made: { type: 'order', cash: 31000, filled: 30, order: null, open: 0 },
    }),
  ).toContain('Avg 10.33');
});

import { Lesson } from '../src/games/belt-foundry/ui/lesson';
import { blueprint } from '../src/games/belt-foundry/ui/builder';
it('keeps first delivery progress on resume and requires actual cargo, sell fill and completed construction', () => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k),
    setItem: (k: string, v: string) => mem.set(k, v),
  });
  try {
    const v = structuredClone(sample),
      s = v.ships[1];
    if (!s.own) throw Error('Missing test ship');
    s.cargo.stock.iron = 0;
    s.depotInReach = false;
    v.me.fills = {};
    let lesson = new Lesson(v);
    s.mining = 1;
    s.activity = 'mining';
    lesson.update(v, v);
    expect(lesson.next).toBe(1);
    s.cargo.stock.iron = 4;
    v.tick += 10;
    lesson.update(v, v);
    expect(lesson.next).toBe(2);
    s.depotInReach = true;
    lesson.update(v, v);
    v.me.depot.stock.iron = 12;
    lesson.update(v, v);
    expect(lesson.next).toBe(3);
    s.cargo.stock.iron = 1;
    lesson.update(v, v);
    lesson = new Lesson(v);
    expect(lesson.next).toBe(4);
    v.me.fills[1] = { order: 1, side: 'buy', qty: 1, price: 20, tick: v.tick, good: 'iron' };
    lesson.update(v, v);
    expect(lesson.next).toBe(4);
    v.me.fills[1].side = 'sell';
    lesson.update(v, v);
    expect(lesson.next).toBe(5);
    v.feed[55] = { tick: v.tick, code: 'moduleBuilt', urgent: false, ship: 1 };
    lesson.update(v, v);
    expect(lesson.completed).toBe(63);
  } finally {
    vi.unstubAllGlobals();
  }
});
it('rejects unbounded rotations from a corrupt saved plan', () => {
  expect(() => blueprint(present(sample).parts, 'corridor', 0, 0, 1e12)).toThrow('Invalid blueprint');
});
