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

import { sweep, candles } from '../src/games/belt-foundry/ui/chart';
it('previews 30 steel across the canonical ladder, partial depth, a floor and no asks', () => {
  const levels: [number, number][] = [
    [10, 20],
    [11, 20],
  ];
  expect(sweep(levels, 30, true, 11)).toEqual({ cost: 310, size: 30, worst: 11, avg: 310 / 30 });
  expect(sweep(levels, 30, true, 10).size).toBe(20);
  expect(sweep([...levels].reverse(), 30, false, 11).cost).toBe(220);
  expect(sweep([], 3, true, 11).avg).toBeUndefined();
  expect(levels[0][1]).toBe(20);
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
  const a = { x: 0, y: 0, w: 1, h: 1, glyph: 'lock', turn: 0, part: 'a' };
  const plate = { ...a, x: 1, glyph: 'armor' };
  const hold = { ...a, x: 2, glyph: 'hold', w: 2 };
  const result = inspectLayout([a, plate, hold]);
  expect(result.gaps).toHaveLength(0);
  expect(result.blocked).toEqual([hold]);
  expect(inspectLayout([a, { ...plate, glyph: 'walkway' }, hold]).blocked).toHaveLength(0);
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
