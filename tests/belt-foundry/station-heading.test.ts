import { describe, expect, it } from 'vitest';
import { CELL, TURN, cosine, payloadHash, sine, turnBetween, type GameMode } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { withDocking53 } from '../../src/games/belt-foundry/core/flight';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { REST } from '../../src/games/belt-foundry/core/rules';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';

// A stock Courier fits at this exact point facing the way it came in.
// A braking flip puts the opposite end about one cell into the station.
function trip(mode: GameMode, gap = 4.5, run = 95, angle = 40, courier = true) {
  const s = newMatch({ match: 'dock', mode, seed: 7, players: [{ name: 'Pilot', human: true }] });
  s.rocks = [];
  s.arrivals = [];
  for (const corp of s.corps) corp.finds = [];
  const hull = s.hulls.find(h => h.owner === 0 && !!h.courier === courier)!;
  const station = s.world.stations[0];
  Object.assign(station, { x: 0, y: 300 * CELL });
  const heading = Math.round(angle * TURN / 360);
  const x = station.x - station.radius - gap * CELL, y = station.y;
  Object.assign(hull, { x: x - run * CELL * cosine(heading), y: y - run * CELL * sine(heading),
    heading, vx: 0, vy: 0, spin: 0 });
  const command = { type: 'move' as const, ship: hull.id, x, y, heading: null, queue: false };
  return { s, hull, command, heading };
}

function fly(mode: GameMode) {
  const { s, hull, command, heading } = trip(mode);
  expect(perform(s, 0, command).ok).toBe(true);
  while (hull.route.length && s.tick < 900) step(s);
  const ticks = s.tick;
  for (let i = 0; i < 30; i++) step(s);
  return { ticks, result: s.corps[0].notices.find(n => n.ship === hull.id && ['arrived', 'blocked'].includes(n.code))?.code,
    error: Math.hypot(hull.x - command.x, hull.y - command.y), angle: Math.abs(turnBetween(hull.heading, heading)),
    speed: Math.hypot(hull.vx, hull.vy), spin: hull.spin };
}

describe.each(['warp', 'colony'] as const)('%s station approach', mode => {
  it('keeps the requested point and stops clear of the wall instead of flipping into it', () => {
    const old = withDocking53(() => fly(mode));
    const now = fly(mode);
    expect(old.result).toBe('blocked');
    expect(now.result).toBe('arrived');
    expect(now.ticks).toBeLessThan(old.ticks);
    expect(now.error).toBeLessThan(REST.near);
    expect(now.angle).toBeLessThan(REST.turned);
    expect([now.speed, now.spin]).toEqual([0, 0]);
  });

  it('allows a grazing bow to turn slightly for more clearance at the exact destination', () => {
    const { s, hull, command } = trip(mode, 4.5, 95, 15);
    expect(perform(s, 0, command).ok).toBe(true);
    // At launch the pilot must first reach the command module.
    while (hull.route[0]?.free && s.tick < 40) step(s);
    expect(hull.route[0]).toMatchObject({ x: command.x, y: command.y, heading: Math.round(TURN / 6) });
    while (hull.route.length && s.tick < 500) step(s);
    expect(s.corps[0].notices.some(n => n.ship === hull.id && n.code === 'arrived')).toBe(true);
    expect(Math.hypot(hull.x - command.x, hull.y - command.y)).toBeLessThan(REST.near);
  });

  it('keeps explicit drags, short slides, open space, tight two-sided approaches and queued turns unchanged', () => {
    function play(which: string) {
      const { s, hull, command } = trip(mode, which === 'clear' ? 12 : which === 'neither' ? 1 : 4.5,
        which === 'short' ? 12 : 95, which === 'slight' ? 70 : 40, which !== 'slight');
      expect(perform(s, 0, { ...command, heading: which === 'drag' ? TURN / 2 : null }).ok).toBe(true);
      if (which === 'queue') expect(perform(s, 0, { ...command, x: command.x - 100 * CELL, queue: true }).ok).toBe(true);
      for (let i = 0; i < 40; i++) step(s);
      return JSON.stringify(hull);
    }
    for (const which of ['drag', 'short', 'clear', 'neither', 'queue', 'slight'])
      expect(play(which), which).toBe(withDocking53(() => play(which)));
  });
});

it('restores the original 28.53 maneuver and receipt, then writes the new rules on a full checkpoint', async () => {
  const { s, command } = trip('colony');
  const store = new MemoryStore();
  const host = new Authority(s, [{ last: 0, receipts: [] }], { match: s.match, title: '', names: [], mode: 'host',
    phase: 'playing', updated: 0, tick: 0, devices: [] }, store);
  const req = { match: s.match, seat: 0, seq: 1, id: 'dock', hash: payloadHash(command), command };
  await host.flush(true);
  const reply = host.submit(0, req);
  withDocking53(() => { while (s.tick < 50) host.tick(); });
  await host.flush();
  const receipt = await reply;
  expect(receipt.ok).toBe(true);
  const row = (await store.load(s.match))!;
  row.checkpoint!.rules = '28.53';
  expect(row.journal.length).toBeGreaterThan(0);
  expect(goesBack(row)).toBe(0);
  await store.commit(s.match, { checkpoint: row.checkpoint! });
  const back = await Authority.restore(store, s.match);
  expect(hashOf(back.state)).toBe(hashOf(s));
  expect(await back.submit(0, req)).toEqual(receipt);
  await back.flush(true);
  expect((await store.load(s.match))!.checkpoint!.rules).toBe(RULES);
});
