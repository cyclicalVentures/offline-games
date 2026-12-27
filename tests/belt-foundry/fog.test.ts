import { describe, expect, it, vi } from 'vitest';
import { CELL, type RockView, type View } from '../../src/games/belt-foundry/shared';
import { posesFor, viewFor } from '../../src/games/belt-foundry/core/seat';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { sightOf } from '../../src/games/belt-foundry/core/sight';
import type { Rock, State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { decode } from '../../src/games/belt-foundry/net/wire';
import { Scene } from './scene';

vi.setConfig({ testTimeout: 30_000 });

const units = (rock: Rock) => oreIn(rock).reduce((a, b) => a + b, 0);
const solid = (rows: readonly string[]) => rows.reduce((n, row) => n + row.replace(/\./g, '').length, 0);
const oreCells = (rows: readonly string[]) => rows.reduce((n, row) => n + row.replace(/[.#]/g, '').length, 0);

/** Nothing in it says how much ore is left or which cells hold it. */
function tellsNothing(view: RockView) {
  expect(view.live).toBe(false);
  expect(view.stock).toBeNull();
  expect(view.cells.join('')).toMatch(/^[.#]+$/);
  expect(view.ores.length).toBeGreaterThan(0);
}

/**
 * Seat 1 looks at the rocks around seat 0's start, then its ship is far away
 * while seat 0 mines. `watcher` is moved by hand, everything else is played.
 */
function mining(state: State) {
  const miner = state.hulls.find((h) => h.owner === 0)!;
  const watcher = state.hulls.find((h) => h.owner === 1)!;
  const [rock] = state.rocks
    .filter((r) => r.kind === 'asteroid')
    .sort((a, b) => Math.hypot(a.x - miner.x, a.y - miner.y) - Math.hypot(b.x - miner.x, b.y - miner.y));
  const away = { x: watcher.x, y: watcher.y };
  const near = { x: miner.x + 30 * CELL, y: miner.y + 60 * CELL };
  // A free place inside the zone, with the rock in range of its sight.
  for (let i = 0; i < 40; i++) {
    const angle = (i * Math.PI) / 20;
    const spot = {
      x: Math.round(rock.x + Math.cos(angle) * 38 * CELL),
      y: Math.round(rock.y + Math.sin(angle) * 38 * CELL),
    };
    const free = [...state.rocks, miner].every((b) => Math.hypot(b.x - spot.x, b.y - spot.y) > 26 * CELL);
    if (free) {
      Object.assign(near, spot);
      break;
    }
  }
  const go = (to: { x: number; y: number }) => {
    Object.assign(watcher, to, { vx: 0, vy: 0, spin: 0, route: [], moved: state.tick });
  };
  return { miner, watcher, rock, leave: () => go(away), arrive: () => go(near) };
}

describe('a rock out of sight', () => {
  it('shows no amounts and no ore cells while another seat mines it, and the truth on return', () => {
    const scene = new Scene({ players: 2, empty: false });
    const { miner, watcher, rock, leave, arrive } = mining(scene.state);
    const seen = () => scene.view(1).rocks[rock.id];
    arrive();
    scene.run(4);
    // In sight: exact cells and amounts.
    expect(Math.hypot(rock.x - watcher.x, rock.y - watcher.y)).toBeLessThan(sightOf(scene.state, watcher));
    expect(seen()).toMatchObject({ live: true, cells: rock.rows });
    expect(oreCells(seen().cells)).toBeGreaterThan(20);
    expect(Object.values(seen().stock!).reduce((a, b) => a + b, 0)).toBe(units(rock));
    const first = { units: units(rock), solid: solid(rock.rows), sighting: seen().sighting };

    leave();
    scene.run(4);
    const last = seen();
    tellsNothing(last);
    expect(solid(last.cells)).toBe(first.solid);

    scene.ok({ type: 'mine', ship: miner.id, rock: rock.id, queue: false }, 0);
    // One minute. In two, nothing would be left of a rock this size.
    for (let i = 0; i < 12; i++) {
      scene.run(50);
      // Not one byte about it changes, whatever happens there.
      expect(seen()).toEqual(last);
      expect(posesFor(scene.state, 1, 0).poses.map(([id]) => id)).not.toContain(rock.id);
      expect(Object.values(scene.view(1).piles)).toEqual([]);
    }
    expect(units(rock)).toBeLessThan(first.units - 60);
    expect(solid(rock.rows)).toBeLessThan(first.solid);

    arrive();
    scene.run(4);
    const back = seen();
    expect(back).toMatchObject({ live: true, sighting: first.sighting + 1, cells: rock.rows });
    expect(oreCells(back.cells)).toBeGreaterThan(0);
    expect(solid(back.cells)).toBe(solid(rock.rows));
    expect(solid(back.cells)).toBeLessThan(solid(last.cells));
    expect(Object.values(back.stock!).reduce((a, b) => a + b, 0)).toBe(units(rock));
  });

  it('stays on the map when it is gone, until somebody looks', () => {
    const scene = new Scene({ players: 2, empty: false });
    const { rock, leave, arrive } = mining(scene.state);
    arrive();
    scene.run(4);
    leave();
    scene.run(4);
    const last = scene.view(1).rocks[rock.id];
    oreIn(rock).forEach((n, good) => (scene.state.ledger.start[good] -= n));
    scene.state.rocks = scene.state.rocks.filter((r) => r !== rock);
    scene.run(50);
    expect(scene.view(1).rocks[rock.id]).toEqual(last);
    arrive();
    scene.run(4);
    expect(scene.view(1).rocks[rock.id]).toBeUndefined();
  });

  it('sends the other phone nothing about it, also not after a reconnect or a reload', async () => {
    const table = openTable();
    const wire: string[] = [];
    table.road.watch = (from, message) => {
      if (from === 'host') wire.push(JSON.stringify(decode(message)));
      return true;
    };
    let play!: ReturnType<typeof mining>;
    await table.start({ rivals: 0 }, (state) => {
      play = mining(state);
      play.arrive();
    });
    const { state } = (table.host as unknown as { authority: Authority }).authority;
    // The save made at the start is another copy, so look everything up in the running match.
    const { miner, watcher, rock, arrive } = mining(state);
    const seen = () => (table.guest.view as View).rocks[rock.id];
    await table.advance(5);
    expect(seen().live).toBe(true);
    const before = units(rock);
    // Its own start is where the ship of seat 1 goes back to.
    const zone = state.world.zones[1];
    Object.assign(watcher, { x: zone.x, y: zone.y });
    await table.advance(5);
    const last = seen();
    tellsNothing(last);

    void table.host.send({ type: 'mine', ship: miner.id, rock: rock.id, queue: false });
    wire.length = 0;
    await table.advance(500);
    // The changes that went over the air do not even mention the rock. Freighters, which everybody sees, have numbers of their own.
    const news = wire.filter((t) => t.includes('"rocks"')).map((t) => JSON.stringify(JSON.parse(t), (key, value) => (key === 'freighters' ? undefined : value)));
    for (const text of news) expect(text).not.toMatch(new RegExp(`"${rock.id}":`));
    expect(seen()).toEqual(last);

    // A complete view after a cut, and another after the guest's page reloaded.
    table.road.cut();
    await table.advance(30);
    table.road.mend();
    await table.advance(45);
    expect(seen()).toEqual(last);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(45);
    expect(seen()).toEqual(last);
    await table.advance(400);
    expect(units(rock)).toBeLessThan(before - 40);
    expect(seen()).toEqual(last);

    arrive();
    await table.advance(5);
    // Drilling goes on, and the view is a moment behind it.
    for (let i = 0; i < 6 && seen().cells.join() !== rock.rows.join(); i++) await table.advance(1);
    expect(seen()).toMatchObject({ live: true, cells: rock.rows });
    expect(Object.values(seen().stock!).reduce((a, b) => a + b, 0)).toBe(units(rock));
    expect(table.guest.view!.rocks[rock.id]).toEqual(JSON.parse(JSON.stringify(viewFor(state, 1).rocks[rock.id])));
    expect(problems(state)).toEqual([]);
  });
});
