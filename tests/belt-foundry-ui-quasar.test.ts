import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOLT } from '../src/games/belt-foundry/core/rules';
import { CELL, MODULES, TURN, boltAt, distance, type OwnShipView, type Placed, type View } from '../src/games/belt-foundry/shared';
import type { Pen } from '../src/games/belt-foundry/ui/atlas';
import { Bolts, boltWarning } from '../src/games/belt-foundry/ui/bolts';
import { Camera } from '../src/games/belt-foundry/ui/gestures';
import { newAttack, noticeText } from '../src/games/belt-foundry/ui/match';
import { Scene, UNARMED, at } from './belt-foundry/scene';

const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const SHIELDED: Placed[] = [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), at('shield', 3, 0)];
const Y = 330 * CELL;
const { rate } = BOLT;

/** Everything that is drawn, as one line for each call. */
function pen() {
  const calls: string[] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) =>
      own[key] ?? ((...args: unknown[]) => (calls.push(key + ' ' + args.filter((a) => typeof a === 'number').map((n) => (n as number).toFixed(2))), { addColorStop() {} })),
  });
  return { c: c as unknown as Pen, calls };
}
function near(modules: readonly Placed[], far = 60) {
  const scene = new Scene();
  scene.state.world.quasar = { x: 0, y: Y, radius: 12 * CELL, reach: 100 * CELL };
  scene.state.streams.quasar = 7;
  scene.hull().stance = 'hold';
  const ship = scene.ship(modules, { cargo: { steel: 20 } });
  Object.assign(ship, { x: far * CELL, y: Y, heading: TURN / 2, stance: 'hold' });
  return { scene, ship };
}
/** Draws the bolts of a view, all of it on the screen at eight points a cell, with one point a world unit to the side. */
function drawn(v: View, tick: number, bolts = new Bolts()) {
  const cam = new Camera();
  Object.assign(cam, { width: 4000, height: 4000, scale: 8 / CELL, center: { x: 0, y: Y } });
  const { c, calls } = pen();
  bolts.draw(c, cam, v, tick, (id) => v.ships[id]);
  /** Where the heads of the bolts and the flashes are, in cells to the right of the quasar. */
  const places = calls.filter((s) => s.startsWith('translate')).map((s) => (parseFloat(s.slice(10)) - 2000) / 8);
  return { calls, places: places.filter((x) => Math.abs(x) > 0.01) };
}

beforeEach(() => {
  BOLT.rate = 0;
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen().c }) });
});
afterEach(() => {
  BOLT.rate = rate;
  vi.unstubAllGlobals();
});

it('draws nothing in a match without a quasar', () => {
  const scene = new Scene();
  scene.run(5);
  const v = scene.view();
  expect(v.map).not.toHaveProperty('quasar');
  expect(drawn(v, v.tick).calls).toEqual([]);
  expect(boltWarning(v, scene.own(scene.hull()), { x: 0, y: 0 })).toBe('');
});

describe('a bolt on the screen', () => {
  const shoot = (scene: Scene) => (scene.state.bolts ??= []).push({ id: 9000, heading: 0, fired: scene.state.tick, damage: BOLT.damage });

  it('flies on between two ticks, and a moment always looks the same', () => {
    const { scene } = near(PLAIN, 90);
    shoot(scene);
    scene.run(10);
    const v = scene.view(),
      { quasar } = v.map;
    const far = (tick: number) => distance(0, Y, ...(Object.values(boltAt(quasar!, v.bolts![9000], tick)) as [number, number])) / CELL;
    for (const tick of [v.tick, v.tick - 0.5, v.tick - 1.25]) {
      const { places, calls } = drawn(v, tick);
      expect(places[0]).toBeCloseTo(far(tick), 1);
      expect(drawn(v, tick).calls).toEqual(calls);
    }
    expect(far(v.tick)).toBeGreaterThan(far(v.tick - 0.5));
  });

  it.each([
    ['ship', PLAIN],
    ['shield', SHIELDED],
  ] as const)('ends on the %s it strikes, and the flash goes along with the ship', (on, modules) => {
    const { scene, ship } = near(modules);
    if (on === 'shield') scene.until(() => scene.part(ship, 'shield').energy > 100 && scene.view().ships[ship.id].own && !status(scene, ship.id).length, 1500);
    shoot(scene);
    scene.until(() => scene.state.bolts![0]?.end, 60);
    const v = scene.view(),
      { end } = v.bolts![9000];
    expect(end!.on).toBe(on);
    const bolts = new Bolts();
    // It is still on its way in the middle of the last step but one, and never gets past the end.
    expect(drawn(v, end!.tick - 1.5, bolts).places[0]).toBeLessThan(end!.x / CELL);
    for (const later of [0, 1, 3]) expect(drawn(v, end!.tick + later, bolts).places[0] ?? end!.x / CELL).toBeCloseTo(end!.x / CELL, 1);
    v.ships[ship.id].x += 5 * CELL;
    expect(drawn(v, end!.tick + 2, bolts).places[0]).toBeCloseTo(end!.x / CELL + 5, 1);
    expect(drawn(v, end!.tick + 8, bolts).places).toEqual([]);
  });
});
const status = (scene: Scene, id: number) => Object.values((scene.view().ships[id] as OwnShipView).modules).flatMap((m) => (m.type === 'shield' ? m.status.blockers : []));

it('tells about a hit once, after an attack, and names the ship', () => {
  const { scene, ship } = near(PLAIN);
  scene.run(1);
  const before = scene.view();
  (scene.state.bolts ??= []).push({ id: 9000, heading: 0, fired: scene.state.tick, damage: BOLT.damage });
  scene.until(() => scene.state.bolts![0]?.end, 60);
  const v = scene.view(),
    notice = newAttack(before, v)!;
  expect(notice).toMatchObject({ code: 'quasarHit', ship: ship.id, urgent: true });
  expect(noticeText(notice, v)).toBe(v.ships[ship.id].name + ' hit by a quasar bolt');
  expect(newAttack(v, v)).toBeUndefined();
  v.feed[99999] = { tick: v.tick, code: 'attacked', ship: ship.id, urgent: true };
  v.feed[99998] = { ...notice };
  expect(newAttack(before, v)!.code).toBe('attacked');
});

it('warns of a place that bolts reach, and says when no shield works', () => {
  const inside = { x: 0, y: Y - 80 * CELL },
    outside = { x: 0, y: Y - 180 * CELL };
  const bare = near(PLAIN, 170);
  bare.scene.run(1);
  const say = ({ scene, ship }: typeof bare, ...places: { x: number; y: number }[]) => boltWarning(scene.view(), scene.own(ship), ...places);
  expect(say(bare, outside)).toBe('');
  expect(say(bare)).toBe('');
  expect(say(bare, outside, inside)).toBe('Quasar bolts reach here · No working shield');
  // The edge of the ship counts, not its middle.
  const { radius } = bare.scene.own(bare.ship);
  expect(say(bare, { x: 100 * CELL + radius - 1, y: Y })).not.toBe('');
  expect(say(bare, { x: 100 * CELL + radius + 1, y: Y })).toBe('');

  const armed = near(SHIELDED, 170);
  const shield = armed.scene.part(armed.ship, 'shield');
  armed.scene.until(() => shield.energy > MODULES.shield.shield!.energyPerDamage, 1500);
  expect(say(armed, inside)).toBe('Quasar bolts reach here');
  shield.on = false;
  expect(say(armed, inside)).toBe('Quasar bolts reach here · No working shield');
});
