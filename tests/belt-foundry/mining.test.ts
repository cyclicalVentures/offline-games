import { describe, expect, it } from 'vitest';
import { CELL } from '../../src/games/belt-foundry/shared';
import { bag, pour, total } from '../../src/games/belt-foundry/core/bag';
import { inventory } from '../../src/games/belt-foundry/core/audit';
import { cellNumbers, partCentre } from '../../src/games/belt-foundry/core/hull';
import { stand } from '../../src/games/belt-foundry/core/moves';
import { drop, makeAsteroid, makeWreck, oreIn, spread } from '../../src/games/belt-foundry/core/rocks';
import { PILES, PILES_KEPT } from '../../src/games/belt-foundry/core/rules';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { shapeOf } from '../../src/games/belt-foundry/core/physics';
import type { Rock } from '../../src/games/belt-foundry/core/state';
import { Scene, at, g } from './scene';

function rockAhead(scene: Scene, radius: number, share: number, far = 30, seed = 5) {
  const { state } = scene;
  const hull = scene.hull();
  Object.assign(hull, { x: 0, y: 400 * CELL, heading: 0 });
  const streams = { rock: streamSeed(seed, 'rock') };
  const rock = makeAsteroid(streams, 'rock', state.nextBody++, far * CELL, 400 * CELL, radius, share, { iron: 1 });
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  scene.run(2);
  return { hull, rock };
}
const cells = (rock: Rock) => rock.rows.reduce((n, row) => n + row.replace(/\./g, '').length, 0);

describe('mining', () => {
  it('brakes at drill range without pushing a stationary asteroid away', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 8, 0.9, 65);
    scene.strip(hull);
    const before = cells(rock);
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    scene.until(() => cells(rock) < before - 3, 1200);
    expect(hull.touched).toBeNull();
    expect([rock.vx, rock.vy, rock.spin]).toEqual([0, 0, 0]);
    expect(Math.hypot(hull.vx, hull.vy)).toBeLessThan(CELL / 10);
  });

  it('cuts the nearest cells first, wastes plain rock and brings the ore in through an airlock', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 5, 0.4);
    scene.strip(hull);
    const ore = oreIn(rock)[g('iron')];
    const all = total(inventory(scene.state));
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    const drill = scene.part(hull, 'drill');
    scene.until(() => drill.dig, 900);
    // The first cell lies on the edge towards the ship.
    const first = drill.dig!;
    const shape = shapeOf(rock);
    expect(shape.rim.some((c) => Math.floor(c.y / CELL) * 64 + Math.floor(c.x / CELL) === first.cell)).toBe(true);
    const from = partCentre(hull, drill);
    expect(Math.hypot(from.x - rock.x, from.y - rock.y)).toBeLessThan(shape.radius + 15 * CELL);

    let piles = 0,
      left = cells(rock);
    const outside = new Set<number>();
    scene.until(() => {
      const now = scene.state.rocks.reduce((n, r) => n + cells(r), 0);
      expect(now).toBeLessThanOrEqual(left);
      left = now;
      piles = Math.max(piles, scene.state.piles.length);
      for (const bot of scene.state.corps[0].bots) if (bot.at.on !== 'hull') outside.add(bot.id);
      return !scene.state.rocks.length;
    }, 9000);
    expect(piles).toBeGreaterThan(0);
    expect(outside.size).toBeGreaterThan(1);
    // Every bit of ore is aboard in the end, and plain rock gave nothing.
    scene.until(() => !scene.state.piles.length && scene.stock(hull, 'iron') === ore, 900);
    expect(total(inventory(scene.state))).toBe(all);
    scene.run(2);
    expect(hull.route).toEqual([]);
  });

  it('stops when too much floats outside, and goes on when bots collect again', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 8, 0.9);
    scene.ok({ type: 'setCollect', ship: hull.id, on: false });
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    const drill = scene.part(hull, 'drill');
    scene.until(() => scene.module(hull, drill).status.blockers[0]?.code === 'outputFull', 4000);
    const { length } = scene.state.piles;
    scene.run(200);
    expect(scene.state.piles.length).toBeLessThanOrEqual(length + 1);
    scene.ok({ type: 'setCollect', ship: hull.id, on: true });
    scene.until(() => scene.state.piles.length < length / 2, 900);
  });

  it('goes on past ore that no storage room takes, and leaves it in a few heaps', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 9, 0.6);
    const { state } = scene;
    const ore = oreIn(rock)[g('iron')];
    // More than enough to stop the drill for good if it waited for somebody to fetch it.
    expect(ore / 5).toBeGreaterThan(PILES_KEPT * 3);
    const all = inventory(state);
    for (const part of hull.parts.filter((p) => p.store))
      scene.ok({ type: 'setStorage', ship: hull.id, module: part.id, allow: ['steel', 'wire', 'polymer', 'wafer', 'carbon'] });
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    const drill = scene.part(hull, 'drill');
    let piles = 0,
      paused = 0;
    scene.until(() => {
      piles = Math.max(piles, state.piles.length);
      if (drill.timer) paused++;
      return !hull.route.length;
    }, 9000);
    expect(paused).toBe(0);
    expect(scene.stock(hull, 'iron')).toBe(0);
    expect(piles).toBeLessThan(PILES_KEPT);
    // A splinter may have broken off and drifted away.
    const left = state.rocks.reduce((n, r) => n + oreIn(r)[g('iron')], 0);
    expect(left).toBeLessThan(ore * 0.1);
    expect(state.piles.reduce((n, p) => n + p.n, 0)).toBe(ore - left);
    expect(inventory(state)).toEqual(all);
    // It is all still there for whoever wants it.
    for (const part of hull.parts.filter((p) => p.store))
      scene.ok({ type: 'setStorage', ship: hull.id, module: part.id, allow: null });
    scene.until(() => scene.stock(hull, 'iron') >= 60, 1200);
    expect(inventory(state)).toEqual(all);
  });

  it('keeps the list of loose piles short on the whole map, and loses nothing', () => {
    const scene = new Scene();
    const { state } = scene;
    const all = inventory(state);
    let given = 0;
    for (let i = 0; i < 1500; i++) {
      // Far apart, so that nothing but the limit itself keeps the number down.
      const at = { x: (((i * 37) % 97) * 14 - 670) * CELL, y: (((i * 61) % 89) * 14 - 610) * CELL };
      drop(state, i % 6, 5, at, at);
      state.ledger.start[i % 6] += 5;
      given += 5;
    }
    expect(state.piles.length).toBe(PILES.most);
    expect(total(inventory(state))).toBe(total(all) + given);
    scene.run(5);
  });

  it('takes wrecks apart for what is in them', () => {
    const scene = new Scene();
    const hull = scene.hull();
    Object.assign(hull, { x: 0, y: 400 * CELL, heading: 0 });
    scene.strip(hull);
    const { state } = scene;
    const stock = bag({ steel: 20, control: 6, motor: 3 });
    const shape = Array.from({ length: 12 }, (_, i) => ({ x: i % 4, y: Math.floor(i / 4) }));
    const pose = { id: 0, x: 30 * CELL, y: 400 * CELL, heading: 0, vx: 0, vy: 0, spin: 0, moved: 0 };
    const wreck = makeWreck(state.nextBody++, spread(shape, stock).cells, pose, { x: 2 * CELL, y: CELL });
    state.rocks.push(wreck);
    pour(state.ledger.start, stock);
    scene.run(2);
    expect(scene.view().rocks[wreck.id]).toMatchObject({ kind: 'wreck', stock: { steel: 20, control: 6, motor: 3 } });
    scene.ok({ type: 'mine', ship: hull.id, rock: wreck.id, queue: false });
    scene.until(() => !state.rocks.length && !state.piles.length, 4000);
    scene.until(() => scene.stock(hull, 'steel') === 20 && scene.stock(hull, 'control') === 6, 400);
    scene.until(() => scene.stock(hull, 'motor') === 3, 400);
  });

  it('breaks a rock in two when the middle goes, and loses nothing', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 6, 0.5);
    // Cut a slit through the middle by hand, all but a bridge on the side where the ship comes from, and let the drill do the rest.
    const middle = Math.floor(rock.rows.length / 2);
    const gone = bag();
    rock.rows = rock.rows.map((row, y) => {
      if (y !== middle) return row;
      const start = row.search(/[^.]/) + 2;
      for (const cell of row.slice(start)) if (cell >= 'a') gone[cell.charCodeAt(0) - 97] += 5;
      return row.slice(0, start) + '.'.repeat(row.length - start);
    });
    gone.forEach((n, good) => (scene.state.ledger.start[good] -= n));
    rock.revision++;
    scene.check();
    const known = new Set([rock.id]);
    hull.heading = 0;
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    scene.until(() => scene.state.rocks.length > 1 || !scene.state.rocks.length, 9000);
    expect(scene.state.rocks.length).toBeGreaterThan(1);
    for (const r of scene.state.rocks) known.add(r.id);
    expect(known.size).toBeGreaterThan(1);
  });

  it('needs somebody at the drill', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 5, 0.4);
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    const drill = scene.part(hull, 'drill');
    scene.until(() => scene.module(hull, drill).staff!.have === 2, 900);
    // Everybody is needed elsewhere: more posts than bots, and the drill comes last.
    scene.ok({ type: 'setPriority', ship: hull.id, module: drill.id, priority: 'low' });
    const { bots } = scene.state.corps[0];
    // They are back in their bunks, or they would sit down again in the same tick.
    for (const { id } of bots.filter((b) => b.job?.task === 'operate' && 'part' in b.job.to && b.job.to.part === drill.id)) {
      const operator = bots.find((b) => b.id === id)!;
      operator.job = null;
      stand(scene.state, operator, hull, cellNumbers(scene.part(hull, 'quarters'))[0]);
    }
    scene.run(1);
    expect(scene.module(hull, drill).status.blockers.some((b) => b.code === 'noOperator')).toBe(true);
    // It goes on with the first one that comes back, slower.
    scene.until(() => !scene.module(hull, drill).status.blockers.some((b) => b.code === 'noOperator'), 200);
  });
  it('works with a second drill as well', () => {
    const scene = new Scene();
    const { hull, rock } = rockAhead(scene, 7, 0.5);
    scene.give(hull, { steel: 30, wire: 10 });
    const answer = scene.refit(hull, (d) => [
      ...d.filter((m) => m.type !== 'beam'),
      { id: null, ...at('corridor', 1, -2) },
      { id: null, ...at('drill', 2, -3) },
    ]);
    expect(answer).toMatchObject({ ok: true, made: { ghosts: [] } });
    scene.ok({ type: 'mine', ship: hull.id, rock: rock.id, queue: false });
    scene.until(() => hull.parts.filter((p) => p.type === 'drill' && p.dig).length === 2, 1200);
  });
});
