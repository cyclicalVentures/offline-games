import { describe, expect, it, vi } from 'vitest';
import { CELL, type View } from '../../src/games/belt-foundry/shared';
import { sightOf } from '../../src/games/belt-foundry/core/sight';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { zonesOf } from '../../src/games/belt-foundry/ui/coverage';
import { Scene } from './scene';

vi.setConfig({ testTimeout: 90_000 });

const cells = (state: State, hull: Hull) => sightOf(state, hull) / CELL;
/** What the line on the player's own map says. */
const drawn = (view: View, id: number) => {
  const ship = view.ships[id];
  return zonesOf(Object.values(ship.modules), { x: 0, y: 0 }).find((z) => z.kind === 'sight' && !z.down)!.radius;
};
const put = (state: State, hull: Hull, x: number, y: number) => Object.assign(hull, { x: Math.round(x), y: Math.round(y), vx: 0, vy: 0, spin: 0, route: [], moved: state.tick });

describe('how far a ship sees', () => {
  it('follows its command module: at work 150, without a bot or energy 80, switched off, broken or gone 45', () => {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.hull();
    scene.run(100);
    const command = scene.part(hull, 'command');
    const both = () => [cells(state, hull), drawn(scene.view(), hull.id)];
    expect(both()).toEqual([150, 150]);
    // Out of energy. As soon as a bot brings some it is back.
    scene.drain(command);
    expect(both()).toEqual([80, 80]);
    scene.until(() => cells(state, hull) === 150, 600);
    // Nobody at the post.
    const crew = state.corps[0].bots;
    state.corps[0].bots = [];
    scene.state.tick++;
    expect(both()).toEqual([80, 80]);
    state.corps[0].bots = crew;
    scene.state.tick++;
    expect(both()).toEqual([150, 150]);
    // Whoever switches it off switches all of it off.
    scene.ok({ type: 'setActive', ship: hull.id, module: command.id, on: false });
    expect(both()).toEqual([45, 45]);
    scene.ok({ type: 'setActive', ship: hull.id, module: command.id, on: true });
    scene.until(() => cells(state, hull) === 150, 600);
    const { hp } = command;
    command.hp = 20;
    expect(both()).toEqual([45, 45]);
    command.hp = hp;
    hull.parts = hull.parts.filter((p) => p !== command);
    expect(cells(state, { ...hull, parts: hull.parts })).toBe(45);
  });

  it('goes by the best of its modules and adds nothing up', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.give(hull, { control: 4 });
    expect(scene.refit(hull, (design) => [...design, { id: null, type: 'radar', x: -5, y: -3, rot: 0 }])).toMatchObject({ ok: true });
    scene.until(() => cells(scene.state, hull) === 260, 1200);
    expect(drawn(scene.view(), hull.id)).toBe(260);
    const radar = scene.part(hull, 'radar');
    scene.ok({ type: 'setActive', ship: hull.id, module: radar.id, on: false });
    expect(cells(scene.state, hull)).toBe(150);
  });

  it('shows a ship just inside and not just outside, the same to rivals, and never what it carries or was told', () => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    state.corps[1].human = false;
    state.corps[1].mind = null;
    const [mine, theirs] = [scene.hull(0), scene.hull(1)];
    scene.run(100);
    // The rival has built something by now, so its ship is the larger one.
    const size = (which: 'min' | 'max') => Math[which](scene.view(0).ships[mine.id].radius, scene.view(1).ships[theirs.id].radius);
    const far = (cells: number) => {
      const radius = size(cells > 150 ? 'max' : 'min');
      put(state, mine, 0, 400 * CELL);
      put(state, theirs, cells * CELL + radius, 400 * CELL);
      scene.run(2);
      return [scene.view(0).ships[theirs.id], scene.view(1).ships[mine.id]];
    };
    expect(far(151)).toEqual([undefined, undefined]);
    for (const seen of far(149)) {
      expect(seen).toMatchObject({ own: false });
      expect(Object.keys(seen)).not.toEqual(expect.arrayContaining(['cargo']));
      for (const secret of ['cargo', 'route', 'crew', 'ghosts', 'shortfall', 'collect', 'stance', 'foundation'])
        expect(Object.keys(seen), secret).not.toContain(secret);
      for (const m of Object.values(seen.modules)) expect(Object.keys(m).filter((k) => !['type', 'x', 'y', 'rot', 'health', 'running', 'burn', 'aim'].includes(k))).toEqual([]);
    }
  });

  it('is the same for a guest and the host, also after the match is saved and opened again', async () => {
    const table = openTable();
    await table.start({ seed: 20001, rivals: 0 });
    const state = () => (table.host as unknown as { authority: Authority }).authority.state;
    state().rocks = [];
    state().arrivals = [];
    const own = (seat: number) => state().hulls.find((h) => h.owner === seat)!;
    const meet = async (far: number) => {
      const r = viewFor(state(), 1).ships[own(1).id].radius;
      put(state(), own(0), 0, 300 * CELL);
      put(state(), own(1), far * CELL + r, 300 * CELL);
      await table.advance(5);
      return [!!table.host.view!.ships[own(1).id], !!table.guest.view!.ships[own(0).id]];
    };
    await table.advance(100);
    expect(await meet(152)).toEqual([false, false]);
    expect(await meet(148)).toEqual([true, true]);
    // Nobody at the command modules: 80 cells, and they lose sight of each other a hundred cells apart.
    expect(await meet(100)).toEqual([true, true]);
    const crews = state().corps.map((c) => c.bots);
    for (const corp of state().corps) corp.bots = [];
    expect(await meet(100)).toEqual([false, false]);
    expect([0, 1].map((seat) => cells(state(), own(seat)))).toEqual([80, 80]);
    expect(drawn(table.guest.view!, own(1).id)).toBe(80);
    expect(await meet(78)).toEqual([true, true]);
    await table.host.close();
    await table.reopenHost();
    expect([0, 1].map((seat) => cells(state(), own(seat)))).toEqual([80, 80]);
    state().corps.forEach((c, seat) => (c.bots = crews[seat]));
    state().tick++;
    expect([0, 1].map((seat) => cells(state(), own(seat)))).toEqual([150, 150]);
  });
});
