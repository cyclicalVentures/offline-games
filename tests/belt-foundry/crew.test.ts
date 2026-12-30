import { describe, expect, it } from 'vitest';
import { CELL, PACKET, botAt } from '../../src/games/belt-foundry/shared';
import { Scene, at, g, UNARMED } from './scene';

describe('bots', () => {
  it('only ever move at walking speed along floor, from one place to the next', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.give(hull, { iron: 40 });
    const floor = new Set(
      Object.values(scene.own(hull).modules).flatMap((m) =>
        m.type === 'thruster' || m.type === 'wedge' || m.type === 'plating' ? [] : [m.type],
      ),
    );
    expect(floor.size).toBeGreaterThan(4);
    let last = scene.view().bots;
    let tick = scene.state.tick;
    for (let i = 0; i < 600; i++) {
      scene.run(1);
      const now = scene.view().bots;
      for (const [id, bot] of Object.entries(now)) {
        const a = botAt(last[+id].place, tick),
          b = botAt(bot.place, scene.state.tick);
        if (!a || !b || a.ship === null || a.ship !== b.ship) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1.5);
      }
      last = now;
      tick = scene.state.tick;
    }
  });

  it('carry energy in packets from the reactor to whatever runs low', () => {
    const scene = new Scene();
    const hull = scene.hull();
    const thruster = scene.part(hull, 'thruster');
    scene.drain(thruster);
    expect(scene.module(hull, thruster).status.blockers[0]).toMatchObject({ code: 'noEnergy' });
    scene.until(() => scene.state.corps[0].bots.some((b) => b.packet), 100);
    expect(scene.state.corps[0].bots.find((b) => b.packet)!.packet).toBe(PACKET);
    scene.until(() => thruster.energy > 0, 200);
  });

  it('leave a ship without energy dead in space until the reactor runs again', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.ok({ type: 'move', ship: hull.id, x: hull.x - 300 * CELL, y: hull.y, heading: null, queue: false });
    scene.run(60);
    const reactor = scene.part(hull, 'reactor');
    reactor.on = false;
    for (const part of [reactor, ...hull.parts.filter((p) => p.type === 'thruster')]) scene.drain(part);
    scene.until(() => scene.own(hull).activity === 'noEnergy', 300);
    // It glides on, and only the dust slows it down: by a twentieth of its speed a second, or a little more.
    const speed = () => Math.hypot(hull.vx, hull.vy);
    const before = speed();
    scene.run(600);
    expect(hull.parts.some((p) => p.push || p.swing)).toBe(false);
    expect(speed()).toBeLessThan(before / 15);
    reactor.on = true;
    scene.until(() => !hull.route.length, 3000);
  });

  it('send somebody else when an operator is gone', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.ok({ type: 'move', ship: hull.id, x: hull.x - 300 * CELL, y: hull.y, heading: null, queue: false });
    scene.run(60);
    const command = scene.part(hull, 'command');
    const operator = scene.state.corps[0].bots.find((b) => {
      const to = b.job?.to;
      return b.job?.task === 'operate' && to && 'part' in to && to.part === command.id;
    })!;
    scene.state.corps[0].bots = scene.state.corps[0].bots.filter((b) => b !== operator);
    const status = () => Object.values(scene.view().ships)[0];
    const step = () => (status().own ? (status() as { activity: string }).activity : '');
    scene.state.tick++;
    expect(step()).toBe('noPilot');
    scene.state.corps[0].bots.push({ ...operator, job: null });
    scene.until(() => step() === 'moving', 100);
  });

  it('serve high priorities first', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.give(hull, { wire: 20 });
    const row = Array.from({ length: 5 }, (_, i) => at('corridor', -5 + i, 3));
    expect(scene.add(hull, ...row, at('fab1', -5, 4), at('fab1', -3, 4))).toMatchObject({ ok: true });
    const [slow, fast] = hull.parts.filter((p) => p.fab);
    scene.ok({ type: 'setPriority', ship: hull.id, module: fast.id, priority: 'high' });
    scene.ok({ type: 'setPriority', ship: hull.id, module: slow.id, priority: 'low' });
    for (const fab of [slow, fast])
      scene.ok({ type: 'setRecipe', ship: hull.id, module: fab.id, good: 'wire', limit: null });
    scene.give(hull, { copper: 4 });
    // Not even enough for both.
    scene.until(() => scene.state.ledger.produced[g('wire')] > 0, 900);
    expect(slow.input![g('copper')]).toBe(0);
    expect(slow.fab!.left).toBe(0);
  });
});

describe('moving goods', () => {
  it('between two ships in reach of each other', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.give(hull, { steel: 50, wire: 12 });
    const other = scene.ship(UNARMED.modules, { dy: 14 });
    scene.strip(other);
    scene.run(5);
    expect(scene.own(hull).near.ships).toEqual([other.id]);
    const id = scene.ok({ type: 'transfer', from: hull.id, to: other.id, goods: { steel: 30, wire: 12 } });
    expect(id).toMatchObject({ type: 'transfer' });
    scene.until(() => !scene.state.corps[0].transfers.length, 1500);
    expect(scene.stock(other, 'steel')).toBe(30);
    expect(scene.stock(other, 'wire')).toBe(12);
    expect(scene.stock(hull, 'steel')).toBe(20);
    // Asking for more than is there does nothing.
    const more = scene.do({ type: 'transfer', from: hull.id, to: other.id, goods: { steel: 21 } });
    expect(more).toMatchObject({ ok: false, code: 'noCargo' });
  });

  it('to the depot and back, and waits while the ship is out of reach', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    // Leave more than a full wave of 30 depot workers can collect.
    scene.give(hull, { steel: 160 });
    // Begin near the outer edge of bot range. Docking right next to
    // the depot lets even a second wave finish before a ship can leave.
    Object.assign(hull, { x: 0, y: 60 * CELL });
    expect(scene.own(hull).near.station).toBe(0);
    scene.ok({ type: 'transfer', from: hull.id, to: 'depot', goods: { steel: 160 } });
    scene.until(() => scene.state.corps[0].bots.some(b => b.depot === 0 && b.n > 0), 900);
    scene.ok({ type: 'move', ship: hull.id, x: 0, y: 160 * CELL, heading: null, queue: false });
    scene.until(() => scene.own(hull).near.station === null, 900);
    scene.run(200);
    expect(scene.state.accounts[0].stock[0][g('steel')]).toBeGreaterThan(0);
    expect(Object.values(scene.view().me.transfers)).toMatchObject([{ state: 'outOfRange' }]);
    scene.ok({ type: 'visitDepot', ship: hull.id, station: null, queue: false });
    scene.until(() => scene.state.accounts[0].stock[0][g('steel')] === 160, 3000);
    scene.ok({ type: 'transfer', from: 'depot', to: hull.id, goods: { steel: 40 } });
    scene.until(() => scene.stock(hull, 'steel') === 40, 1500);
  });
});
