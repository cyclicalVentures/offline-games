import { expect, it } from 'vitest';
import { CELL, type StartingSite, type Stock, type View } from '../../src/games/belt-foundry/shared';
import { toStock } from '../../src/games/belt-foundry/core/bag';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { cut, oreIn, rockCell } from '../../src/games/belt-foundry/core/rocks';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { nameFields } from '../../src/games/belt-foundry/core/starting-map';
import type { State } from '../../src/games/belt-foundry/core/state';
import { reportOf } from '../../src/games/belt-foundry/core/tally';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { applyPatch, diff } from '../../src/games/belt-foundry/net/patch';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Joiner, chunks, decode, encode, readHost } from '../../src/games/belt-foundry/net/wire';

const players = ['Pip', 'Moss'].map((name) => ({ name, human: true }));
const start = (mode: State['mode']) => newMatch({ mode, seed: 7, players, match: 'opening' });

async function reopen(state: State) {
  const store = new MemoryStore();
  const game = new Authority(
    state,
    players.map(() => ({ last: 0, receipts: [] })),
    {
      match: state.match,
      title: '',
      mode: 'solo',
      names: [],
      updated: 0,
      tick: state.tick,
      phase: 'playing',
      devices: [],
    },
    store,
  );
  await game.flush(true);
  return (await Authority.restore(store, state.match)).state;
}

function receive(before: View, after: View) {
  const joiner = new Joiner();
  const frames = chunks(
    encode({ t: 'view', epoch: 1, rev: 2, saved: after.tick, patch: diff(before, after)! }),
  );
  let whole;
  for (const frame of frames) whole = joiner.add(frame);
  const packet = decode(whole!);
  const message = 'value' in packet && readHost(packet.value);
  if (!message || message.t !== 'view') throw Error('No result packet');
  return applyPatch(before, message.patch) as View;
}

it.each(['warp', 'colony'] as const)(
  'keeps the exact %s start through mining, loss, a save, results and guest replay',
  async (mode) => {
    const state = start(mode);
    const opening = structuredClone(state.startingMap!);
    expect(opening.zones).toEqual(state.world.zones);
    expect(opening.stations).toEqual(state.world.stations);
    expect(opening.stations.filter((s) => s.colony)).toHaveLength(mode === 'colony' ? 1 : 0);
    expect(opening.quasar).toEqual(state.world.quasar);
    expect(opening.players).toEqual(
      players.map(({ name }, seat) => {
        const { x, y, heading } = state.hulls.find((h) => h.owner === seat)!;
        return { x, y, heading, name, seat };
      }),
    );
    expect(opening.sites.some((s) => s.kind === 'wreck')).toBe(true);
    expect(opening.sites).toHaveLength(state.rocks.length);
    for (const [i, rock] of state.rocks.entries()) {
      const { id, x, y, heading, pivot, rows, kind } = rock;
      expect(opening.sites[i]).toMatchObject({
        id,
        x,
        y,
        heading,
        pivot,
        kind,
        cells: rows,
        stock: toStock(oreIn(rock)),
      });
    }
    expect(reportOf(state)).toBeUndefined();
    const before = viewFor(state, 1);
    expect(before.report).toBeUndefined();
    expect(JSON.stringify(before)).not.toContain('startingMap');

    const rock = state.rocks[0];
    const chip = () => {
      const y = rock.rows.findIndex((r) => /[a-z]/.test(r));
      const row = y < 0 ? rock.rows.findIndex((r) => /#/.test(r)) : y;
      return cut(state, rock, rockCell(rock.rows[row].search(y < 0 ? /#/ : /[a-z]/), row), state.hulls[0]);
    };
    expect(chip()?.n).toBeGreaterThan(0);
    expect(rock.rows).not.toEqual(opening.sites[0].cells);
    while (state.rocks.includes(rock)) chip();
    expect(state.rocks.some((r) => r.id === rock.id)).toBe(false);
    state.rocks[0].x += CELL;
    state.hulls[0].x += CELL;
    state.corps[0].name = 'Changed';
    state.world.stations[0].safe += CELL;
    state.world.zones[0].radius += CELL;
    const back = await reopen(state);
    expect(back.startingMap).toEqual(opening);
    expect(Object.isFrozen(back.startingMap!.sites[0].stock)).toBe(true);
    expect(Object.isFrozen(back.startingMap!.sites[0].cells)).toBe(true);
    expect(viewFor(back, 0).report).toBeUndefined();

    back.result = { tick: back.tick, winners: [0], reason: mode === 'colony' ? 'cash' : 'project' };
    const host = viewFor(back, 0);
    const guest = receive(before, viewFor(back, 1));
    expect(host.report!.startingMap).toEqual(opening);
    expect(guest.report!.startingMap).toEqual(host.report!.startingMap);
    expect(viewFor(await reopen(back), 0).report!.startingMap).toEqual(opening);
    if (mode === 'colony') {
      expect(perform(back, 0, { type: 'extend' }).ok).toBe(true);
      expect(receive(guest, viewFor(back, 1)).report).toBeUndefined();
      expect(back.startingMap).toEqual(opening);
    }
  },
);

it('an older checkpoint stays playable without inventing a map or field names', async () => {
  const state = start('warp');
  delete state.startingMap;
  const back = await reopen(state);
  expect(viewFor(back, 0).map.regions).toBeUndefined();
  back.result = { tick: 0, winners: [], reason: 'draw' };
  expect(viewFor(back, 0).report!.startingMap).toBeUndefined();
});

it.each(['warp', 'colony'] as const)('shows public %s names through fog without revealing survey or live intel', async (mode) => {
  const state = start(mode);
  const map = state.startingMap!;
  expect(map.regions.length).toBeGreaterThan(0);
  for (const corp of state.corps) {
    corp.fog = corp.fog.map((s) => '0'.repeat(s.length));
    corp.finds = [];
    corp.contacts = [];
  }
  // Compare complete live projections, including shipment, rock and contact lists.
  const before = players.map((_, seat) => viewFor({ ...state, startingMap: undefined }, seat));
  const host = viewFor(state, 0);
  const guest = receive(before[1], viewFor(state, 1));
  for (const [seat, view] of [host, guest].entries()) {
    const { regions, ...rest } = view.map;
    expect(regions).toEqual(map.regions);
    for (const place of regions!) expect(Object.keys(place).sort()).toEqual(['name', 'x', 'y']);
    expect({ ...view, map: rest }).toEqual(before[seat]);
    expect(view.map.fog.seen.every((row) => !row.includes('1'))).toBe(true);
    expect(view.rocks).toEqual({});
    expect(Object.values(view.ships).every((s) => s.own)).toBe(true);
    expect(view.report).toBeUndefined();
  }
  state.rocks = [];
  const back = await reopen(state);
  for (const seat of [0, 1]) expect(viewFor(back, seat).map.regions).toEqual(map.regions);
});

it('uses local specialization, not raw volume, and skips unremarkable fields and isolated finds', () => {
  const centres = [-500, 0, 500].map((x) => ({ x: x * CELL, y: 0 }));
  function field(i: number, stock: Stock) {
    return [1, 2, 3].map(
      (id): StartingSite => ({
        ...centres[i],
        id,
        kind: 'asteroid',
        heading: 0,
        radius: CELL,
        pivot: { x: 0, y: 0 },
        cells: [],
        stock,
      }),
    );
  }
  const ordinary = { iron: 90, silica: 10 };
  const survey = (a: Stock, b: Stock, c: Stock) =>
    nameFields(centres, [...field(0, a), ...field(1, b), ...field(2, c)], 750 * CELL);
  expect(survey(ordinary, ordinary, ordinary)).toEqual([]);
  const names = survey({ iron: 60, silica: 40 }, { iron: 60, silica: 40 }, { iron: 900 });
  expect(names.map((r) => r.name)).toEqual(['Vitreous Drift', 'Mirror Sound']);
  expect(
    nameFields(centres, [...field(0, ordinary), field(1, { ice: 500 })[0]], 750 * CELL).some(
      (r) => r.name === 'Pale Silence',
    ),
  ).toBe(false);
});
