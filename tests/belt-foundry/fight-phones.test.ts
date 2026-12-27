import { expect, it, vi } from 'vitest';
import { CELL, TURN, toRadians, type Placed, type ShotView, type View } from '../../src/games/belt-foundry/shared';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { manned } from '../../src/games/belt-foundry/core/staff';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { attackWarning } from '../../src/games/belt-foundry/ui/attack';
import { at, UNARMED } from './scene';

vi.setConfig({ testTimeout: 30_000 });

type Table = ReturnType<typeof openTable>;
const matchOf = (table: Table) => (table.host as unknown as { authority: Authority }).authority.state;
const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const GUNS: Placed[] = [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), at('cannon', 3, 0)];

/** The host's ship fires at the guest's, and a ship of a third company sits in between. */
async function fight() {
  const table = openTable();
  const ships = { a: 0, b: 0, c: 0 };
  await table.start({ rivals: 1, seed: 7 }, (state: State) => {
    const place = (seat: number, modules: readonly Placed[], x: number, heading: number): Hull => {
      const hull = assemble(state, seat, 'Extra', modules, { steel: 40 });
      for (const part of hull.parts) {
        pour(state.ledger.start, part.made);
        if (part.type === 'thruster') part.on = false;
      }
      pour(state.ledger.start, bag({ steel: 40 }));
      return Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' as const });
    };
    ships.a = place(0, GUNS, 0, 0).id;
    ships.b = place(1, PLAIN, 40, TURN / 2).id;
    // The third company is a rival, which would switch its thrusters on again and leave.
    ships.c = place(2, PLAIN.filter((m) => m.type !== 'thruster'), 20, TURN / 2).id;
  });
  await table.advance(60);
  const aim = Number(Object.keys(table.host.view!.ships[ships.b].modules)[0]);
  const answer = table.host.send({ type: 'attack', ship: ships.a, target: ships.b, module: aim });
  await table.advance(2);
  expect(await answer).toMatchObject({ ok: true });
  return { table, ships };
}
const landed = (view: View | null) => Object.entries(view!.shots).filter(([, s]) => s.result !== 'flying');

it('shows both phones the same hits on the same modules, while shells fly and bots repair', async () => {
  const { table, ships } = await fight();
  const seen = { host: new Map<string, ShotView>(), guest: new Map<string, ShotView>() };
  const signs = { host: new Set<string>(), guest: new Set<string>() };
  const health = new Map<number, number>();
  for (let i = 0; i < 600; i++) {
    await table.advance(1);
    for (const who of ['host', 'guest'] as const) {
      const view = table[who].view!;
      for (const [id, shot] of landed(view)) {
        const { ship, module, to, lands, result, fired } = shot;
        const known = seen[who].get(id);
        // What a shot did never changes afterwards.
        if (known) expect(shot).toEqual(known);
        seen[who].set(id, shot);
        if (known || result !== 'hit' || who !== 'guest') continue;
        expect({ ship, lands: lands > fired, to }).toEqual({ ship: ships.c, lands: true, to: seen.host.get(id)!.to });
        health.set(module!, view.ships[ships.c].modules[module!]?.health ?? 0);
      }
      for (const [id, e] of Object.entries(view.events)) if (e.ship === ships.c) signs[who].add(id + JSON.stringify(e));
    }
  }
  await table.advance(5);
  expect(seen.host.size).toBeGreaterThan(3);
  // The guest may still wait for the very last one.
  for (const [id, shot] of seen.guest) expect({ ...shot, gun: undefined }).toEqual({ ...seen.host.get(id), gun: undefined });
  expect(seen.host.size - seen.guest.size).toBeLessThan(2);
  expect([...signs.guest]).toEqual([...signs.host]);
  expect(Math.min(...health.values())).toBeLessThan(100);
  // Nothing reached the ship it was aimed at.
  expect(Object.values(table.guest.view!.ships[ships.b].modules).every((m) => m.health === 100)).toBe(true);
});

it('freezes on a break, and tells a phone that comes back exactly what it missed', async () => {
  const { table, ships } = await fight();
  const flying = () => matchOf(table).shots.some((s) => s.result === 'flying');
  for (let i = 0; i < 400 && !flying(); i++) await table.advance(1);
  expect(flying()).toBe(true);
  // The road breaks with a shell in the air. The match stops for both.
  table.road.cut();
  await table.advance(20);
  const still = JSON.stringify(matchOf(table));
  await table.advance(50);
  expect(JSON.stringify(matchOf(table))).toBe(still);
  expect(table.host.pause).toMatchObject({ reason: 'disconnected' });
  table.road.mend();
  for (let i = 0; i < 100 && table.host.pause; i++) await table.advance(1);
  table.host.askPause();
  await table.advance(5);
  const real = () => JSON.parse(JSON.stringify(viewFor(matchOf(table), 1))) as View;
  const parts = ({ tick, shots, events, bots, others }: View) => ({ tick, shots, events, bots, others });
  expect(parts(table.guest.view!)).toEqual(parts(real()));
  const frozen = JSON.stringify(parts(table.guest.view!));
  await table.advance(100);
  expect(JSON.stringify(parts(table.guest.view!))).toBe(frozen);

  // A page that was closed and opened again gets the same picture as well.
  await table.guest.close();
  await table.advance(3);
  await table.reopenGuest();
  await table.pair();
  await table.advance(5);
  table.host.resume();
  table.guest.resume();
  for (let i = 0; i < 100 && !Object.values(real().shots).some((s) => s.ship === ships.c); i++) await table.advance(1);
  table.host.askPause();
  await table.advance(5);
  expect(parts(table.guest.view!)).toEqual(parts(real()));
  expect(Object.values(table.guest.view!.shots).some((s) => s.ship === ships.c && s.result === 'hit')).toBe(true);
  // The shell hit the other hull, but was aimed at the guest. The latest shot
  // reaches the rejoined phone even without the initial notification.
  expect(attackWarning({ ...table.guest.view!, feed: {} }, new Map())).toContain('dangerMap:' + ships.b);
  expect(attackWarning(table.host.view!, new Map())).toBe('');
});

it('stops shots at the front edge of a shield only, the same on both phones and after a break', async () => {
  const table = openTable();
  const ids = { front: 0, side: 0, b: 0 };
  // The shield of the guest's ship looks along a boom, with a corridor at the end of it four cells away.
  const boom = [2, 3, 4, 5, 6, 7, 8].map((x) => at('corridor', x, 1));
  await table.start({ rivals: 0, seed: 7 }, (state: State) => {
    const place = (seat: number, modules: readonly Placed[], x: number, y: number, degrees: number) => {
      const hull = assemble(state, seat, 'Extra', modules, { steel: 40 });
      for (const part of hull.parts) {
        pour(state.ledger.start, part.made);
        if (part.type === 'thruster') part.on = false;
      }
      pour(state.ledger.start, bag({ steel: 40 }));
      return Object.assign(hull, {
        x: Math.round(x * CELL),
        y: Math.round((330 + y) * CELL),
        heading: Math.round((((degrees + 360) % 360) * TURN) / 360),
        stance: 'hold' as const,
      });
    };
    const b = place(1, [...PLAIN, at('corridor', 2, 0), ...boom, at('shield', 4, 0), at('corridor', 8, 0)], 0, 0, 0);
    // One gun looks at the front, the other over the shoulder of the shield: 130 degrees to the side of where it faces.
    const from = (degrees: number) => {
      const a = toRadians((degrees * TURN) / 360);
      return place(0, GUNS, 8 + 30 * Math.cos(a), 30 * Math.sin(a), degrees + 180);
    };
    Object.assign(ids, { b: b.id, front: from(0).id, side: from(-130).id });
  });
  await table.advance(60);
  const target = Object.entries(table.guest.view!.ships[ids.b].modules);
  const [shield] = target.find(([, m]) => m.type === 'shield')!;
  const [aim] = target.find(([, m]) => m.x === 8 && m.y === 0)!;
  const attack = async (ship: number) => {
    const answer = table.host.send({ type: 'attack', ship, target: ids.b, module: Number(aim) });
    await table.advance(2);
    expect(await answer).toMatchObject({ ok: true });
  };
  const seen = { host: new Map<string, ShotView>(), guest: new Map<string, ShotView>() };
  const watch = async (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      await table.advance(1);
      for (const who of ['host', 'guest'] as const) for (const [id, shot] of landed(table[who].view)) if (shot.ship === ids.b) seen[who].set(id, shot);
    }
  };
  const guarded = () => matchOf(table).hulls.find((h) => h.id === ids.b)!;
  const part = () => guarded().parts.find((p) => p.id === Number(shield))!;
  const energy = () => part().energy;
  // Somebody only goes to the shield when there is trouble.
  for (let i = 0; i < 600 && !manned(matchOf(table), part()); i++) {
    guarded().provoked = { hull: ids.front, tick: matchOf(table).tick };
    await table.advance(1);
  }
  expect(manned(matchOf(table), part())).toBe(true);
  await attack(ids.front);
  // For as long as ten bots can keep it charged. How long that is depends on the size of a packet, this is about where it stops them.
  await watch(100);
  expect([...seen.guest.values()].map((s) => [s.result, s.shield])).toEqual([...seen.guest.values()].map(() => ['shielded', Number(shield)]));
  expect(seen.guest.size).toBeGreaterThan(1);
  expect([...seen.guest.keys()]).toEqual([...seen.host.keys()]);
  // Now only the other one fires, after the guest was away for a moment.
  const answer = table.host.send({ type: 'stop', ship: ids.front });
  await table.advance(30);
  await answer;
  table.road.cut();
  await table.advance(20);
  table.road.mend();
  for (let i = 0; i < 100 && table.host.pause; i++) await table.advance(1);
  await watch(1);
  seen.host.clear();
  seen.guest.clear();
  const before = energy();
  await attack(ids.side);
  for (let i = 0; i < 20 && !seen.guest.size; i++) await watch(10);
  expect(seen.guest.size).toBeGreaterThan(0);
  for (const who of ['host', 'guest'] as const) for (const shot of seen[who].values()) expect(shot).toMatchObject({ result: 'hit', module: Number(aim) });
  for (const shot of seen.guest.values()) expect(shot.shield).toBeUndefined();
  expect(energy()).toBeGreaterThanOrEqual(before);
});
