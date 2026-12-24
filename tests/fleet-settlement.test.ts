import { expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { crewAt } from '../src/games/naval/fleet/model';
const table = () => {
  const g = new FleetGame();
  g.start(
    [
      { slot: 0, name: 'X' },
      { slot: 1, name: 'Y' },
    ],
    { seed: 120, length: 'short' },
  );
  g.state.round = 3;
  return g;
};
it('pays for a submarine only after its ruby is brought home', () => {
  const g = table();
  g.state.vessels.push({ id: 1, slot: 0, kind: 'landing', site: 9, damage: null, rubies: 0 });
  const o = g.idle(0);
  o.builds = ['sub'];
  g.ships[0].titanium = 90;
  expect(g.ships[0].rubies).toBe(0);
  expect(g.preview(0, o).legal).toBe(false);
  g.state.vessels.at(-1)!.rubies = 1;
  g.state.vessels.at(-1)!.site = 1;
  o.vessels[1].path = [0];
  expect(g.preview(0, o).legal).toBe(true);
  expect(g.reveal([o, g.idle(1)])).toBe(true);
  expect(g.state.vessels.at(-1)).toMatchObject({ kind: 'sub', site: 0 });
  expect(g.ships[0].rubies).toBe(0);
});
it('allows a refit at a place taken by the landing craft later in the same round', () => {
  const g = table(),
    o = g.idle(0);
  o.path = [3];
  expect(g.preview(0, o).canRefit).toBe(false);
  o.vessels[0] = { ...o.vessels[0], path: [3], capture: true };
  expect(g.preview(0, o).canRefit).toBe(true);
  o.upgrade = 'industry';
  expect(g.preview(0, o).legal).toBe(true);
  g.reveal([o, g.idle(1)]);
  expect(g.ships[0].levels.industry).toBe(1);
  expect(g.ships[0].vault).toBe(0);
});
it.each([
  { crew: -2, sailFrom: 1, estimate: 3, finish: 1 },
  { crew: 1, sailFrom: 2, estimate: 4, finish: null },
])('counts the actual defending bots after a crew order of $crew', ({ crew, sailFrom, estimate, finish }) => {
  const g = table();
  g.ships[0].site = 1;
  g.ships[1].site = sailFrom;
  const defender = { ...g.idle(0), crew };
  const raid = { ...g.idle(1), path: sailFrom === 1 ? [] : [1], crane: 'capture' as const };
  expect(g.preview(1, raid).captureTurn).toBe(estimate);
  expect(g.reveal([defender, raid])).toBe(true);
  const capture = g.reports[0].events.find(e => e.kind === 'capture' && e.site === 1);
  expect(capture?.turn ?? null).toBe(finish);
  expect(g.state.places[1].owner).toBe(finish === null ? 0 : 1);
});
it('lets only the flagship light the lamp and refuses entry through a rival home port', () => {
  const g = table();
  g.state.vessels[0].site = 8;
  const o = g.idle(0);
  o.vessels[0] = { ...o.vessels[0], path: [20], capture: true };
  expect(g.preview(0, o).legal).toBe(false);
  g.ships[0].site = 12;
  expect(g.preview(0, { ...g.idle(0), path: [10, 11] }).legal).toBe(false);
});
it('lands a fourth bot only with Bigger outposts and always leaves one aboard the flagship', () => {
  const g = table(),
    sh = g.ships[0];
  sh.site = 1;
  const o = { ...g.idle(0), crew: 2 };
  expect(g.preview(0, o).legal).toBe(false);
  sh.levels.industry = 2;
  expect(g.preview(0, { ...o, crew: 4 }).legal).toBe(false);
  g.reveal([o, g.idle(1)]);
  expect(crewAt(g.state, 'place', 1)).toHaveLength(4);
});
it('coalesces a captain’s simultaneous captures and an unstaffed island stays idle', () => {
  const g = table();
  const sh = g.ships[0];
  sh.site = 5;
  g.state.vessels[0].site = 5;
  for (const id of [6, 7]) g.state.places[id].owner = 0;
  const o = g.idle(0);
  o.crane = 'capture';
  o.vessels[0].capture = true;
  g.reveal([o, g.idle(1)]);
  expect(g.reports[0].events.filter((e) => e.kind === 'capture')).toHaveLength(1);
  expect(sh.vault).toBe(0);
  expect(g.state.places[7].pile).toBe(0);
});
