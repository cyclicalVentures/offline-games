import { describe, expect, it } from 'vitest';
import {
  CELL, distance, parseCommand, payloadHash, type Command, type GameMode, type OwnShipView,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { cargoOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { MAX_ROUTE } from '../../src/games/belt-foundry/core/rules';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { approachControl, mineControl } from '../../src/games/belt-foundry/ui/flight-controls';

type Place = boolean | 'first';
const start = (mode: GameMode) => newMatch({ mode, seed: 7, match: 'mine-control', players: [{ name: 'One', human: true }] });
const send = (s: State, command: Command) => {
  expect(parseCommand(command)).toEqual(command);
  expect(perform(s, 0, command)).toMatchObject({ ok: true });
};
const run = (s: State, n: number) => { for (let i = 0; i < n; i++) step(s); };
const until = (s: State, ticks: number, ready: () => boolean) => {
  for (let i = 0; i < ticks && !ready(); i++) step(s);
  expect(ready(), 'not by tick ' + s.tick).toBe(true);
};
const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const own = (s: State) => viewFor(s, 0).ships[s.hulls[0].id] as OwnShipView;
const route = (s: State) => own(s).route.map(w => w.kind + (w.target ?? ''));
const mine = (s: State, rock: number, queue: Place) => send(s, { type: 'mine', ship: s.hulls[0].id, rock, queue });
/** Solid cells of a rock that is still there. */
const solid = (s: State, rock: number) => s.rocks.find(r => r.id === rock)?.rows.join('').replaceAll('.', '').length ?? 0;
/** Rock 1 has iron and carbon, 2 carbon and stellium, 3 silicon and copper. It mines the first, with the second and a place in open space to come. */
const busy = (mode: GameMode) => {
  const s = start(mode), h = s.hulls[0];
  mine(s, 1, false);
  mine(s, 2, true);
  send(s, { type: 'move', ship: h.id, x: h.x + 90 * CELL, y: h.y, heading: null, queue: true });
  until(s, 600, () => cargoOf(h)[g.iron] + cargoOf(h)[g.carbon] > 4);
  expect(route(s)).toEqual(['mine1', 'mine2', 'move']);
  return s;
};

describe.each(['warp', 'colony'] as const)('the %s host', mode => {
  it.each<[string, Place, string[]]>([
    ['now', false, ['mine3']],
    ['first', 'first', ['mine3', 'mine1', 'mine2', 'move']],
    ['last', true, ['mine1', 'mine2', 'move', 'mine3']],
  ])('puts a rock into the route %s, and mines the one in front', (_, place, wanted) => {
    const s = busy(mode), h = s.hulls[0];
    const rest = h.route.map(({ kind, x, y, heading, target }) => ({ kind, x, y, heading, target }));
    const were = { 1: solid(s, 1), 3: solid(s, 3) }, held = [...cargoOf(h)];
    mine(s, 3, place);
    expect(route(s)).toEqual(wanted);
    // The others are where they were.
    if (place) expect(h.route.filter(w => w.target !== 3).map(({ kind, x, y, heading, target }) => ({ kind, x, y, heading, target }))).toEqual(rest);
    const front = place === true ? 1 : 3, other = front === 1 ? 3 : 1;
    const ores = front === 3 ? [g.silica, g.copper] : [g.iron, g.carbon];
    // On its way out the drill may still take what is in reach. Once it cuts the rock in front, it cuts no other.
    until(s, 900, () => solid(s, front) < were[front]);
    const left = solid(s, other);
    until(s, 900, () => solid(s, front) < were[front] - 3 && ores.some(o => cargoOf(h)[o] >= held[o] + 15));
    expect(solid(s, other)).toBe(left);
    if (place === true) expect(left).toBe(were[3]);
    expect(route(s)).toEqual(wanted);
    clean(s);
  }, 60_000);

  it('comes back to the rock it left, and then goes on along the same route', () => {
    const s = busy(mode);
    mine(s, 3, 'first');
    until(s, 900, () => solid(s, 3) < 86);
    // Nothing is left of the inserted rock, as if it had been mined away. Bots clear nothing up, so the hold stays open.
    const rock = s.rocks.find(r => r.id === 3)!;
    Object.assign(rock, { x: 900 * CELL, y: 0 });
    until(s, 300, () => route(s)[0] === 'mine1');
    expect(route(s)).toEqual(['mine1', 'mine2', 'move']);
    const before = solid(s, 1);
    until(s, 900, () => solid(s, 1) < before - 2);
    expect(route(s)).toEqual(['mine1', 'mine2', 'move']);
  }, 60_000);

  it('goes to the front of an opening order, and works the same without a route', () => {
    const s = start(mode);
    expect(route(s)).toEqual(['mine1']);
    mine(s, 2, 'first');
    expect(route(s)).toEqual(['mine2', 'mine1']);
    for (const place of ['first', true, false] as const) {
      send(s, { type: 'stop', ship: s.hulls[0].id });
      mine(s, 2, place);
      expect(route(s)).toEqual(['mine2']);
    }
  });

  it('takes over from Auto mine, which leaves no flight of its own behind and waits for Resume', () => {
    for (const place of ['first', true, false] as const) {
      const s = start(mode), h = s.hulls[0];
      send(s, { type: 'automate', ship: h.id, plan: { kind: 'mine', ore: 'carbon', region: null, to: null } });
      until(s, 100, () => h.automation!.jobs[0].active === true && h.route.length === 1);
      const [flight] = route(s);
      expect(flight).not.toBe('mine3');
      mine(s, 3, place);
      expect(route(s)).toEqual(['mine3']);
      run(s, 300);
      expect(own(s).automation!.jobs[0]).toMatchObject({ paused: true, active: false, status: 'manualRoute' });
      expect(route(s)).toEqual(['mine3']);
      clean(s);
    }
  }, 60_000);

  it('refuses one stop too many, and changes nothing then', () => {
    const s = start(mode), h = s.hulls[0];
    while (h.route.length < MAX_ROUTE) mine(s, 2, true);
    const before = hashOf(s);
    for (const queue of ['first', true] as const)
      expect(perform(s, 0, { type: 'mine', ship: h.id, rock: 3, queue })).toMatchObject({ ok: false, code: 'routeFull' });
    expect(hashOf(s)).toBe(before);
    mine(s, 3, false);
    expect(route(s)).toEqual(['mine3']);
  });

  it('puts stops into the plan behind an attack without touching it, and only Mine now breaks it off', async () => {
    const fight = () => {
      const s = newMatch({ mode, seed: 7, match: 'mine-control', players: [{ name: 'One', human: true }, { name: 'Two', human: true }] });
      const [h] = s.hulls, prey = s.hulls.find(p => p.owner === 1 && p.courier)!;
      const known = s.corps[0].finds.map(f => f.rock);
      const rocks = s.rocks.filter(r => known.includes(r.id));
      // Nobody can fight near a depot. The ship and its rocks go to the first open place together.
      const { stations, radius } = s.world;
      const open = Array.from({ length: 400 }, (_, i) => ({ x: ((i % 20) - 10) * 50 * CELL, y: (Math.floor(i / 20) - 10) * 50 * CELL }))
        .find(p => distance(0, 0, p.x, p.y) < radius - 150 * CELL && stations.every(t => distance(t.x, t.y, p.x, p.y) > t.safe + 130 * CELL))!;
      const dx = open.x - h.x, dy = open.y - h.y;
      for (const body of [h, ...rocks]) Object.assign(body, { x: body.x + dx, y: body.y + dy });
      Object.assign(prey, { x: h.x, y: h.y - 70 * CELL });
      run(s, 20);
      const [one, two, three] = rocks.map(r => r.id);
      mine(s, one, false);
      mine(s, two, true);
      run(s, 20);
      send(s, { type: 'attack', ship: h.id, target: prey.id, module: prey.parts.find(p => p.type === 'command')!.id });
      const names = () => own(s).combat?.paused?.route.map(w => w.kind + (w.target ?? ''));
      const chase = 'attack' + prey.id;
      expect(route(s)).toEqual([chase]);
      expect(names()).toEqual(['mine' + one, 'mine' + two]);
      return { s, h, prey, one, two, three, names, chase };
    };
    const { s, h, prey, one, two, three, names, chase } = fight();
    mine(s, three, 'first');
    send(s, { type: 'visitDepot', ship: h.id, station: 0, queue: true });
    const plan = ['mine' + three, 'mine' + one, 'mine' + two, 'depot'];
    expect(names()).toEqual(plan);
    run(s, 30);
    expect(route(s)).toEqual([chase]);
    expect(own(s).combat!.attack).toMatchObject({ ship: prey.id, helm: 'pursue' });
    // The same with the helm in the player's hand, and after a save.
    send(s, { type: 'move', ship: h.id, x: Math.round(h.x + 8 * CELL), y: Math.round(h.y), heading: null, queue: false });
    mine(s, two, 'first');
    expect(route(s)).toEqual(['move']);
    expect(own(s).combat!.attack).toMatchObject({ helm: 'manual' });
    expect(names()).toEqual(['mine' + two, ...plan]);
    const store = new MemoryStore();
    await store.commit(s.match, {
      checkpoint: { rules: RULES, state: JSON.stringify(s), after: 0, seats: [{ last: 0, receipts: [] }, { last: 0, receipts: [] }], tick: s.tick }, journal: [],
      slot: { match: s.match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['One', 'Two'], updated: 0, tick: s.tick } });
    const { state } = await Authority.restore(store, s.match);
    expect(own(state).combat).toEqual(own(s).combat);
    send(state, { type: 'endAttack', ship: h.id });
    send(state, { type: 'resumeRoute', ship: h.id });
    expect(route(state)).toEqual(['mine' + two, ...plan]);
    const before = solid(state, two);
    until(state, 1500, () => solid(state, two) < before - 2);
    expect(route(state)).toEqual(['mine' + two, ...plan]);
    clean(state);

    const again = fight();
    mine(again.s, again.three, false);
    expect(route(again.s)).toEqual(['mine' + again.three]);
    expect(own(again.s).combat!.attack).toBeUndefined();
    expect(again.names()).toEqual(['mine' + again.one, 'mine' + again.two]);
  }, 60_000);

  it('keeps the route through a save, also from 35.69, 35.72 or 35.73 that goes on under these rules', async () => {
    for (const rules of ['35.69', '35.72', '35.73', RULES]) {
      const s = start(mode);
      run(s, 50);
      const checkpoint = { rules, state: JSON.stringify(s), after: 0, seats: [{ last: 0, receipts: [] }], tick: s.tick };
      const insertFirst = rules === RULES || rules === '35.73';
      const places: Place[] = insertFirst ? [true, 'first'] : [true, true];
      const journal = places.map((queue, i) => {
        const command: Command = { type: 'mine', ship: s.hulls[0].id, rock: i + 2, queue }, seq = i + 1, id = 'c' + seq, { tick } = s;
        const receipt = { id, seq, tick, ...perform(s, 0, command) };
        expect(receipt.ok).toBe(true);
        run(s, 200);
        return { n: seq, tick, action: { envelope: { match: s.match, seat: 0, seq, id, hash: payloadHash(command), command }, receipt } };
      });
      const rows = [...journal, { n: 3, tick: s.tick, action: null }] as never;
      expect(goesBack({ checkpoint, journal: rows } as never)).toBe(0);
      const store = new MemoryStore();
      await store.commit(s.match, { checkpoint, journal: rows,
        slot: { match: s.match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['One'], updated: 0, tick: s.tick } });
      const { state } = await Authority.restore(store, s.match);
      expect(hashOf(state)).toBe(hashOf(s));
      expect(route(state)).toEqual(insertFirst ? ['mine3', 'mine1', 'mine2'] : ['mine1', 'mine2', 'mine3']);
    }
  }, 60_000);
});

it('takes a place in the route for mining only', () => {
  const order = { type: 'mine', ship: 1, rock: 1 };
  for (const queue of [true, false, 'first']) expect(parseCommand({ ...order, queue })).toEqual({ ...order, queue });
  for (const queue of ['last', '', 0, null, undefined]) expect(parseCommand({ ...order, queue })).toBeNull();
  expect(parseCommand({ type: 'move', ship: 1, x: 0, y: 0, heading: null, queue: 'first' })).toBeNull();
  expect(parseCommand({ type: 'visitDepot', ship: 1, station: 0, queue: 'first' })).toBeNull();
});

describe('the Mine control', () => {
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*data-do="([^"]+)"[^>]*aria-label="([^"]+)"([^>]*)>(.*?)<\/button>/gs)]
    .map(([, key, label, rest, inside]) => ({ key, label, off: /\bdisabled\b/.test(rest), text: /<span>(.*?)<\/span>/.exec(inside)?.[1] }));
  it('is one group with a large button and two icons, each with a name of its own', () => {
    const html = mineControl(own(start('warp')), false);
    expect(html.match(/role="group"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Mine this asteroid"');
    expect(buttons(html)).toEqual([
      { key: 'mine', label: 'Mine now', off: false, text: 'Mine' },
      { key: 'mine:first', label: 'Mine first, then the rest of the route', off: false, text: undefined },
      { key: 'mine:last', label: 'Mine after the rest of the route', off: false, text: undefined },
    ]);
    expect(mineControl(own(start('warp')), true)).toContain('aria-label="Mine this wreck"');
  });
  it('is off as a whole without a drill', () => {
    const s = start('warp');
    const courier = viewFor(s, 0).ships[s.hulls[1].id] as OwnShipView;
    expect(buttons(mineControl(courier, false)).map(b => b.off)).toEqual([true, true, true]);
  });
  it('lets Approach be appended the same way', () => {
    expect(buttons(approachControl(own(start('warp')), 0)).map(b => [b.key, b.label, b.off])).toEqual([
      ['approach', 'Approach', false], ['approach:last', 'Approach after the rest of the route', false]]);
  });
});
