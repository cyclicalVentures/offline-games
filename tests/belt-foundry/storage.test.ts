import { describe, expect, it } from 'vitest';
import { Scene, at, g } from './scene';

const rooms = () => {
  const scene = new Scene();
  const hull = scene.hull();
  const row = Array.from({ length: 6 }, (_, i) => at('corridor', -5 + i, 3));
  expect(scene.add(hull, ...row, at('largeStorage', -5, 4))).toMatchObject({ ok: true });
  scene.strip(hull);
  const [first, second] = hull.parts.filter((p) => p.store);
  return { scene, hull, first, second };
};

describe('storage rooms', () => {
  it('hold stacks of one good each and never more than fits', () => {
    const { scene, hull, first, second } = rooms();
    scene.give(hull, { iron: 45, copper: 5 });
    expect(first.store!.filter(Boolean)).toEqual([
      [g('iron'), 20],
      [g('iron'), 20],
      [g('iron'), 5],
      [g('copper'), 5],
    ]);
    expect(scene.own(hull).cargo).toMatchObject({ used: 4, slots: first.store!.length + second.store!.length, size: 20 });
    expect(second.store).toHaveLength(16);
  });

  it('send out what they no longer take when their filter changes', () => {
    const { scene, hull, first, second } = rooms();
    scene.give(hull, { iron: 60, copper: 20 });
    scene.ok({ type: 'setStorage', ship: hull.id, module: first.id, allow: ['copper'] });
    scene.until(() => second.store!.reduce((n, s) => n + (s?.[0] === g('iron') ? s[1] : 0), 0) === 60, 1500);
    expect(first.store!.some((s) => s?.[0] === g('iron'))).toBe(false);
    expect(first.store!.reduce((n, s) => n + (s?.[1] ?? 0), 0)).toBe(20);
  });

  it('keep what no other room takes, and say so', () => {
    const { scene, hull, first, second } = rooms();
    scene.give(hull, { iron: 60 });
    scene.ok({ type: 'setStorage', ship: hull.id, module: second.id, allow: ['copper'] });
    scene.ok({ type: 'setStorage', ship: hull.id, module: first.id, allow: ['copper'] });
    scene.run(300);
    expect(scene.stock(hull, 'iron')).toBe(60);
    expect(scene.state.piles).toEqual([]);
    expect(scene.module(hull, first).status.blockers[0]).toMatchObject({ code: 'outputFull', good: 'iron' });
  });

  it('turn a bot round that is on its way when the filter changes', () => {
    const { scene, hull, first, second } = rooms();
    scene.give(hull, { iron: 40 });
    scene.ok({ type: 'setStorage', ship: hull.id, module: first.id, allow: ['copper'] });
    const { bots } = scene.state.corps[0];
    scene.until(() => bots.some((b) => b.n && b.job?.task === 'sort'));
    // Now the second room stops taking iron as well, and the first takes it again.
    scene.ok({ type: 'setStorage', ship: hull.id, module: second.id, allow: ['copper'] });
    scene.ok({ type: 'setStorage', ship: hull.id, module: first.id, allow: null });
    scene.until(() => !bots.some((b) => b.n), 600);
    expect(scene.stock(hull, 'iron')).toBe(40);
    expect(scene.state.piles).toEqual([]);
  });

  it('reserve space, so that bots never arrive in numbers at a full room', () => {
    const { scene, hull, first, second } = rooms();
    scene.give(hull, { iron: 238 });
    scene.ok({ type: 'setStorage', ship: hull.id, module: second.id, allow: ['copper'] });
    const lock = scene.part(hull, 'airlock');
    for (let i = 0; i < 6; i++) {
      scene.state.piles.push({
        id: scene.state.nextPile++,
        good: g('iron'),
        n: 5,
        x: hull.x,
        y: hull.y + 12000,
        from: { x: hull.x, y: hull.y + 12000 },
        start: 0,
        end: 1,
      });
      scene.state.ledger.start[g('iron')] += 5;
    }
    scene.run(1);
    scene.run(3);
    const coming = scene.state.corps[0].bots.filter((b) => b.job?.task === 'collect');
    // Two more units fit, so one bot goes.
    expect(coming).toHaveLength(1);
    scene.run(400);
    expect(first.store!.reduce((n, s) => n + (s?.[1] ?? 0), 0)).toBe(240);
    expect(scene.state.piles.reduce((n, p) => n + p.n, 0)).toBe(28);
    expect(lock.type).toBe('airlock');
  });

  it('collect loose goods only while the ship is told to', () => {
    const { scene, hull } = rooms();
    scene.give(hull, { steel: 10 });
    scene.ok({ type: 'jettison', ship: hull.id, goods: { steel: 10 } });
    scene.run(300);
    expect(scene.stock(hull, 'steel')).toBe(0);
    scene.ok({ type: 'setCollect', ship: hull.id, on: true });
    scene.until(() => scene.stock(hull, 'steel') === 10, 600);
    expect(scene.state.piles).toEqual([]);
  });
});
