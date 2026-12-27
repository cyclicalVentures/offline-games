import { expect, it, vi } from 'vitest';
import { CELL, botAt, toWorld, type View } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { doorstep } from '../../src/games/belt-foundry/core/hull';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import type { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { SHIP, hallAt, shoot } from './two-halves';

vi.setConfig({ testTimeout: 30_000 });

type Table = ReturnType<typeof openTable>;
const matchOf = (table: Table) => (table.host as unknown as { authority: Authority }).authority.state;

/** A ship of each phone, both without their middle corridor. */
async function halves() {
  const table = openTable();
  const ids = [0, 0];
  await table.start({ rivals: 0, seed: 7 }, (state: State) => {
    for (const seat of [0, 1]) {
      const hull = assemble(state, seat, 'Extra', SHIP, {});
      for (const part of hull.parts) pour(state.ledger.start, part.made);
      Object.assign(hull, { x: (seat * 60 - 30) * CELL, y: 330 * CELL, heading: 0, collect: false });
      ids[seat] = hull.id;
      shoot(state, hull, hallAt(hull, 0)!);
    }
    pour(state.ledger.start, bag({}));
  });
  return { table, ids };
}
/** Own bots that are outside, as the phone shows them. */
const outside = (view: View) => Object.entries(view.bots).filter(([, b]) => b.place !== 'depot' && 'from' in b.place);
const lately = ({ tick, bots, ships }: View) => ({ tick, bots, ships: Object.keys(ships) });

it('shows each phone its own bots on the way from airlock to airlock, without a jump, and a break stops them in the air', async () => {
  const { table, ids } = await halves();
  const trips = [0, 0];
  const was = [new Map<string, string>(), new Map<string, string>()];
  for (let i = 0; i < 700; i++) {
    await table.advance(1);
    for (const [seat, who] of (['host', 'guest'] as const).entries()) {
      const view = table[who].view!;
      const hull = matchOf(table).hulls.find((h) => h.id === ids[seat])!;
      const doors = hull.parts.filter((p) => p.type === 'airlock').map((p) => doorstep(hull, p));
      for (const [id, bot] of Object.entries(view.bots)) {
        if (bot.home.ship !== ids[seat]) continue;
        const out = bot.place !== 'depot' && 'from' in bot.place;
        // It leaves right in front of one of the two doors of its own ship.
        if (out && was[seat].get(id) === 'in') {
          const { from } = bot.place as { from: { x: number; y: number } };
          expect(Math.min(...doors.map((d) => Math.hypot(d.x - from.x, d.y - from.y)))).toBeLessThan(2 * CELL);
          trips[seat]++;
        }
        was[seat].set(id, out ? 'out' : 'in');
      }
    }
  }
  expect(Math.min(...trips)).toBeGreaterThan(1);
  // The radar of the far half has its operator on both phones.
  for (const [seat, who] of (['host', 'guest'] as const).entries()) {
    const ship = table[who].view!.ships[ids[seat]];
    const radar = Object.values(ship.modules).find((m) => m.type === 'radar') as { status: { blockers: { code: string }[] } };
    expect(radar.status.blockers.map((b) => b.code)).not.toContain('unreachable');
  }

  // A guest switches apps with a bot outside. Nothing moves until both phones are back.
  for (let i = 0; i < 900 && !outside(table.guest.view!).length; i++) await table.advance(1);
  expect(outside(table.guest.view!).length).toBeGreaterThan(0);
  table.road.hide('guest');
  await table.advance(20);
  const still = JSON.stringify(matchOf(table));
  await table.advance(50);
  expect(JSON.stringify(matchOf(table))).toBe(still);
  table.road.mend();
  for (let i = 0; i < 100 && table.host.pause; i++) await table.advance(1);
  table.host.askPause();
  await table.advance(8);
  const real = JSON.parse(JSON.stringify(viewFor(matchOf(table), 1))) as View;
  expect(lately(table.guest.view!)).toEqual(lately(real));
  expect(problems(matchOf(table))).toEqual([]);
  // Every bot is drawn somewhere: on a ship, or outside near one.
  const { bots, ships, tick } = table.guest.view!;
  for (const { place } of Object.values(bots)) {
    const spot = botAt(place, tick);
    if (!spot || spot.ship !== null) continue;
    const near = Object.values(ships).filter((s) => s.own).map((s) => toWorld(s, s.pivot, { x: 0, y: 0 }));
    expect(Math.min(...near.map((q) => Math.hypot(q.x - spot.x, q.y - spot.y)))).toBeLessThan(40 * CELL);
  }
});
