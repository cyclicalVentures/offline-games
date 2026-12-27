import { sample } from './belt-foundry-fixture';
import { expect, it, vi } from 'vitest';
import { Camera, heading, line, Pointers } from '../src/games/belt-foundry/ui/gestures';
import { candles } from '../src/games/belt-foundry/ui/chart';
import { Entry } from '../src/games/belt-foundry/ui/number-pad';
import { Exchange } from '../src/games/belt-foundry/ui/exchange';
import { preview } from '../src/games/belt-foundry/ui/presentation';
import { DeckLayer, type HullSkin } from '../src/games/belt-foundry/ui/hull-skin';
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
it('keeps the view where it was after a phone was turned up and back, whatever covered it meanwhile', () => {
  for (const rotated of [false, true]) {
    const cam = new Camera();
    Object.assign(cam, { width: 568, height: 320, scale: 0.02, center: { x: 5000, y: -7000 }, rotated });
    cam.cover(392, 77);
    const before = { ...cam.center };
    const corner = cam.world({ x: 0, y: 0 });
    // The panel is wider than the upright phone for a moment.
    cam.width = 320;
    cam.height = 568;
    cam.cover(392, 90);
    cam.cover(205, 90);
    cam.width = 568;
    cam.height = 320;
    cam.cover(392, 77);
    expect(cam.center.x).toBeCloseTo(before.x, 6);
    expect(cam.center.y).toBeCloseTo(before.y, 6);
    // What covers more or less moves nothing on the screen.
    cam.cover(0, 0);
    expect(cam.world({ x: 0, y: 0 }).x).toBeCloseTo(corner.x, 6);
    expect(cam.world({ x: 0, y: 0 }).y).toBeCloseTo(corner.y, 6);
  }
});

it('tells a push from a pinch, says when that is over, and how far both fingers moved together', () => {
  const told = vi.fn();
  const p = new Pointers(new Camera(), told, vi.fn(), vi.fn());
  p.down(1, a, 'pan');
  p.move(1, b);
  expect(told.mock.calls).toEqual([['pan']]);
  p.up(1, b);
  told.mockClear();
  p.down(1, a, 'pan');
  p.down(2, b, 'pan');
  expect(told).not.toHaveBeenCalled();
  p.move(1, { x: a.x + 30, y: a.y });
  p.move(2, { x: b.x + 30, y: b.y });
  expect(told.mock.calls).toEqual([['zoom'], ['zoom']]);
  p.up(2, b);
  expect(told).toHaveBeenLastCalledWith('end', 30);
  // The finger that is left does nothing any more.
  p.move(1, b);
  p.up(1, b);
  expect(told).toHaveBeenCalledTimes(3);
  // A phone that takes the fingers away ends it too.
  p.down(1, a, 'pan');
  p.down(2, b, 'pan');
  p.move(2, { x: 42, y: 240 });
  p.cancel();
  expect(told).toHaveBeenLastCalledWith('end', 30);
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

it('previews 30 steel across the canonical ladder, partial depth, a floor and no asks', () => {
  const book = sample.market.steel;
  expect(preview(book, true, 30, 11)).toEqual({ cost: 310, apart: 0, size: 30, worst: 11, avg: 310 / 30 });
  expect(preview(book, true, 30, 10).size).toBe(20);
  expect(preview(book, false, 30, 9).cost).toBe(153);
  expect(preview({ ...book, asks: [] }, true, 3, 10).avg).toBeUndefined();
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

it('keeps full-sized quantity keys integral and caps prices at cents without placing orders', () => {
  const m = new Exchange();
  const qty = new Entry(String(m.qty), false, 100000);
  for (const key of ['3', '.', '0']) qty.typeDigit(key);
  expect(qty.digits).toBe('30');
  expect(m.qty).toBe(1);
  const price = new Entry(String(m.price), true, 1000000);
  for (const key of ['1', '0', '.', '0', '5', '7']) price.typeDigit(key);
  expect(price.digits).toBe('10.05');
  expect(m.review).toBe(false);
});

it('counts occupied operating posts separately from the courier and resting bots', () => {
  const s = sample.ships[1];
  if (!s.own) throw Error('Fixture missing player ship');
  const all = Object.values(sample.bots);
  const occupied = Object.values(s.modules).reduce((n, m) => n + (m.staff?.have ?? 0), 0);
  expect(s.crew.bots).toBe(all.length);
  expect(s.crew.resting).toBe(all.filter((b) => b.step === 'resting').length);
  expect(s.crew.staffed).toBe(occupied);
  expect(occupied).toBe(all.filter((b) => b.task === 'operate' && b.step === 'working').length);
  expect(occupied).toBeLessThan(s.crew.bots);
  expect(s.crew.posts).toBe(Object.values(s.modules).reduce((n, m) => n + (m.staff?.need ?? 0), 0));
});

import { CanvasResolution } from '../src/games/belt-foundry/ui/cutaway';

it('reuses the passenger deck at overview zoom within the original pixel budget', () => {
  const skin = { bounds: { x: 0, y: 0, w: 58, h: 14 } } as HullSkin;
  const image = { width: 0, height: 0, getContext: () => ({ translate() {}, scale() {} }) };
  const screen = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
  const deck = new DeckLayer();
  const paint = vi.fn();
  vi.stubGlobal('document', { createElement: () => image });
  try {
    for (const s of [22, 22, 24, 24]) deck.draw(screen, skin, s, paint, true);
    expect(image.width * image.height).toBeLessThanOrEqual(2_000_000);
    expect(screen.drawImage).toHaveBeenCalledTimes(4);
    expect(paint).toHaveBeenCalledTimes(2); // the corridor detail changes at 23
    deck.draw(screen, skin, 22, paint, false);
    deck.draw(screen, skin, 70, paint, true);
    expect(paint).toHaveBeenCalledTimes(4);
    expect(paint).toHaveBeenLastCalledWith(screen);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('adapts the world canvas only after sustained frame pressure, ignoring suspended tabs', () => {
  const scale = new CanvasResolution();
  let now = 1000;
  const frames = (n: number, gap: number) => {
    for (let i = 0; i < n; i++) scale.sample((now += gap));
  };
  frames(60, 17);
  frames(1, 100);
  frames(1, 30000);
  frames(21, 65);
  expect(scale.limit).toBe(2);
  frames(10, 65);
  expect(scale.limit).toBe(1.25);
  frames(100, 39);
  expect(scale.limit).toBe(1.25);
  frames(450, 16);
  expect(scale.limit).toBe(2);
});
