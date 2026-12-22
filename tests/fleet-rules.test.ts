import { describe, expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { deal } from '../src/games/naval/fleet/cards';
import { bill, FLEET, repairTime, systemWorth, thrust, weight } from '../src/games/naval/fleet/upgrades';
import {
  crewAt,
  HULLS,
  LENGTHS,
  ownVessels,
  PATHS,
  PREVIEW_RULES,
  FLEET_RULES,
  type FleetRules,
  type Length,
  type Options,
  type Order,
  type VesselKind,
} from '../src/games/naval/fleet/model';
import { distances, neighbors } from '../src/games/naval/fleet/map';
import {
  FleetAdapter,
  decodeConfig,
  encodeConfig,
  decodeOrder,
  encodeOrder,
  inputBytes,
} from '../src/games/naval/fleet/orders';

function make(n = 2, over: Options = {}, rules: FleetRules = FLEET_RULES) {
  const g = new FleetGame(rules);
  g.start(
    Array.from({ length: n }, (_, slot) => ({ slot, name: 'Captain ' + slot })),
    { seed: 123, length: 'standard', hulls: Array.from({ length: n }, () => 'trader'), ...over },
  );
  return g;
}
function fight(g: FleetGame, site = 5) {
  g.state.round = 5;
  for (const sh of g.ships) {
    sh.site = site;
    sh.titanium = 200;
    sh.energy = 200;
  }
}
function play(g: FleetGame, changes: Partial<Order>[] = []) {
  const orders = g.ships.map((sh) => ({ ...g.idle(sh.slot), ...changes[sh.slot] }));
  expect(orders.map((o, i) => g.preview(i, o).error)).toEqual(orders.map(() => ''));
  expect(g.reveal(orders)).toBe(true);
  return g.reports.at(-1)!;
}
function vessel(g: FleetGame, slot: number, kind: VesselKind, site: number) {
  const id = slot * 6 + ownVessels(g.state, slot).length;
  const v = { id, slot, kind, site, damage: null };
  g.state.vessels.push(v);
  return v;
}
describe('Fleet rulebook', () => {
  it.each(['short', 'standard', 'long'] as Length[])(
    '1–3. %s config, ceasefire, deck and final value',
    (length) => {
      const b = encodeConfig({ seed: 0xf123ab47, length, campaign: true, hulls: ['tug', 'trader'] }, 2);
      expect(b).toHaveLength(7);
      expect(decodeConfig(b, 2)).toMatchObject({
        length,
        campaign: true,
        hulls: ['tug', 'trader'],
        seed: 0xf123ab47,
      });
      const g = make(2, { length });
      expect(g.card(1)?.points).toBe(10 * (LENGTHS[length].ceasefire + 1));
      for (let i = 1; i <= LENGTHS[length].rounds; i++) {
        expect(g.state.round).toBe(i);
        const c = g.card();
        if (i <= LENGTHS[length].ceasefire) expect(c).toBeNull();
        else expect(c?.points).toBe(i * (i === LENGTHS[length].rounds ? 5 : 10));
        play(g);
      }
      expect(g.done).toBe(true);
      const pack = deal(77, 24);
      expect(pack.at(-1)).toBe('last');
      for (const offset of [0, 12])
        expect(pack.slice(offset, offset + 12).sort()).toEqual(
          [
            'beacon',
            'beacon',
            'lens',
            'lens',
            'raid',
            'raid',
            'strike',
            'strike',
            'ambush',
            'refit',
            'strait',
            'region',
          ].sort(),
        );
    },
  );
  it('2. protects rival flags and stops every weapon during the ceasefire', () => {
    const g = make();
    g.ships[0].site = 11;
    g.state.vessels[0].site = 11;
    expect(g.preview(0, { ...g.idle(0), fire: { slot: 1, system: 'guns' } }).legal).toBe(false);
    expect(g.preview(0, { ...g.idle(0), crane: true }).legal).toBe(false);
    const o = g.idle(0);
    o.vessels[0].capture = true;
    expect(g.preview(0, o).legal).toBe(false);
    const pb = vessel(g, 0, 'patrol', 11);
    const orders = g.idle(0);
    orders.vessels[1].weapons = true;
    expect(g.preview(0, orders).legal).toBe(false);
    g.ships[0].levels.gunnery = 3;
    g.state.vessels[1].site = pb.site;
    play(g);
    expect(g.state.vessels[1].damage).toBe(null);
  });
  it('3–4. settles lighthouse cargo and awards each outside region, including during ceasefire', () => {
    const g = make();
    g.state.places
      .filter((p) => p.region === 'f0' || p.region === 'inner' || p.region === 'b0')
      .forEach((p) => (p.owner = 0));
    const r = play(g);
    expect(r.regionPoints[0]).toBe(20);
    expect(g.ships[0].regions).toBe(20);
    g.state.round = 14;
    g.ships[0].site = 20;
    g.ships[0].energy = 19;
    g.ships[1].site = 20;
    g.ships[1].energy = 20;
    const last = play(g, [{ crane: true }, { crane: true }]);
    expect(last.scored).toEqual([1]);
    expect(last.card?.points).toBe(70);
  });
  it('3,13. New lens spends the ruby at the lamp, before distributing the cache', () => {
    const g = make();
    g.state.round = 4;
    g.state.deck[0] = 'lens';
    g.state.cache = 2;
    for (const s of g.ships) s.site = 20;
    g.ships[0].rubies = 1;
    const report = play(g, [{ crane: true }, { crane: true }]);
    expect(report.scored).toEqual([0]);
    expect(g.ships.map((s) => s.rubies)).toEqual([1, 1]);
    expect(g.state.cache).toBe(0);
  });
  it('5,17. reproduces the printed Gunboat opening including both captures and the bot waiting home', () => {
    const g = make(2, { hulls: ['gunboat', 'trader'] });
    expect(g.state.vessels.map((v) => v.kind)).toEqual(['landing', 'landing']);
    expect(g.ships[0]).toMatchObject({ titanium: 100, energy: 60, rubies: 0 });
    const o = g.suggest(0);
    expect(o).toMatchObject({
      path: [2],
      crane: true,
      builds: ['bot'],
      vessels: [{ path: [3], capture: true }],
    });
    expect(g.preview(0, o)).toMatchObject({ cost: 42, turn: 2 });
    play(g, [o]);
    expect(g.state.places[2].owner).toBe(0);
    expect(g.state.places[3].owner).toBe(0);
    expect(g.ships[0]).toMatchObject({ titanium: 100, energy: 48 });
    expect(crewAt(g.state, 'place', 0)).toHaveLength(1);
    expect(crewAt(g.state, 'flagship', 0)).toHaveLength(4);
  });
  it('5–6,12. uses named upgrade weights, thrust, production and the crew timing table', () => {
    const g = make(2, { hulls: ['gunboat', 'trader'] });
    const sh = g.ships[0];
    sh.levels.gunnery = 3;
    sh.energy = 200;
    expect(weight(sh)).toBe(32);
    expect(thrust(sh)).toBe(60);
    expect(g.preview(0, { ...g.idle(0), path: [1, 2] }).legal).toBe(false);
    sh.levels.engineering = 1;
    expect(weight(sh)).toBe(34);
    expect(thrust(sh)).toBe(80);
    expect(g.preview(0, { ...g.idle(0), path: [1, 2] })).toMatchObject({
      legal: true,
      cost: 102,
      turn: 2,
      gunTurn: 1,
    });
    sh.levels.engineering = 2;
    expect(g.preview(0, { ...g.idle(0), crew: 2, path: [1] })).toMatchObject({
      legal: true,
      turn: 4,
      gunTurn: 3,
    });
    g.state.places[5].owner = 1;
    g.state.places[6].owner = 1;
    g.state.bots.push(
      { id: g.state.bots.length, name: 'A', at: 'place', idAt: 5 },
      { id: g.state.bots.length + 1, name: 'B', at: 'place', idAt: 6 },
    );
    play(g);
    expect(sh.energy).toBe(230);
    expect(g.ships[1]).toMatchObject({ titanium: 155, energy: 95 });
  });
  it('7,9,10,15. resolves the printed shootout, returns fire, pays salvage after production, and offers Fix now', () => {
    const g = make();
    fight(g, 20);
    g.state.deck[1] = 'beacon';
    g.ships[0].levels.gunnery = 2;
    g.ships[1].levels.marines = 1;
    const r = play(g, [{ crane: true, fire: { slot: 1, system: 'crane' } }, { crane: true }]);
    expect(r.scored).toEqual([0]);
    expect(g.ships[0].damage.guns).toEqual({ worth: 90, due: 7 });
    expect(g.ships[1].damage.crane).toEqual({ worth: 50, due: 6 });
    expect(r.events.filter((e) => e.kind === 'salvage').map((e) => [e.slot, e.amount])).toEqual([
      [0, 20],
      [1, 30],
    ]);
    expect(r.events.findIndex((e) => e.kind === 'salvage')).toBeGreaterThan(
      r.events.findIndex((e) => e.kind === 'income'),
    );
    expect(r.events.filter((e) => e.kind === 'return')).toHaveLength(1);
    const before = g.ships[0].titanium;
    const next = play(g, [{ fixSystems: ['guns'], fire: { slot: 1, system: 'guns' } }]);
    expect(g.ships[0].damage.guns).toBeUndefined();
    expect(g.ships[0].titanium).toBe(before - 30 - 10 + 30 + 10);
    expect(next.events[0].kind).toBe('fix');
    expect(g.ships[1].damage.crane).toBeUndefined();
  });
  it('7. a simultaneous return volley answers both attackers once and cannot hit a home port', () => {
    const g = make(3);
    fight(g);
    const r = play(g, [{}, { fire: { slot: 0, system: 'engine' } }, { fire: { slot: 0, system: 'crane' } }]);
    expect(r.events.filter((e) => e.kind === 'return')).toHaveLength(2);
    expect(g.ships[0].titanium).toBe(200 - 10 + 30 + 20);
    expect(g.ships.slice(1).every((sh) => sh.damage.guns)).toBe(true);
    const home = make();
    fight(home, 1);
    home.ships[0].site = 0;
    home.ships[0].levels.gunnery = 2;
    home.ships[1].levels.gunnery = 2;
    const log = play(home, [{ fire: { slot: 1, system: 'engine' } }, {}]);
    expect(log.events.some((e) => e.kind === 'return')).toBe(false);
  });
  it('7,9. armor spends clockwise, ignores down systems and stops salvage', () => {
    const g = make(3);
    fight(g);
    g.ships[0].levels.armor = 1;
    g.ships[0].damage.engine = { worth: 30, due: 8 };
    const r = play(g, [{}, { fire: { slot: 0, system: 'engine' } }, { fire: { slot: 0, system: 'guns' } }]);
    expect(g.ships[0].damage.guns).toBeUndefined();
    expect(r.events.filter((e) => e.kind === 'salvage' && e.slot !== 0)).toHaveLength(0);
    const tie = make(3);
    fight(tie);
    tie.ships[2].levels.armor = 1;
    const u = play(tie, [{ fire: { slot: 2, system: 'crane' } }, { fire: { slot: 2, system: 'engine' } }]);
    expect(u.events.find((e) => e.kind === 'armor')?.slot).toBe(0);
    expect(tie.ships[2].damage.engine).toBeTruthy();
  });
  it('7,9. shelling an already disabled system scores no hit or return fire, and older tables replay their original result', () => {
    for (const rules of [FLEET_RULES, PREVIEW_RULES] as const) {
      const g = make(2, {}, rules);
      fight(g);
      g.state.deck[1] = 'strike';
      g.ships[1].damage.crane = { worth: 30, due: 8 };
      const log = play(g, [{ fire: { slot: 1, system: 'crane' } }]);
      expect(g.ships[0].hits).toBe(rules === PREVIEW_RULES ? 1 : 0);
      expect(log.scored).toEqual(rules === PREVIEW_RULES ? [0] : []);
      expect(log.events.some((e) => e.kind === 'return')).toBe(rules === PREVIEW_RULES);
      expect(log.events.filter((e) => e.kind === 'salvage' && e.slot === 0)).toHaveLength(0);
    }
  });
  it('10. calculates repair bills, round timers, damage control and home repairs', () => {
    const g = make(),
      sh = g.ships[0];
    expect([30, 50, 60, 90, 121, 160].map(bill)).toEqual([10, 20, 20, 30, 50, 60]);
    expect([60, 61, 120, 121].map((w) => repairTime(sh, w))).toEqual([1, 2, 2, 3]);
    sh.levels.engineering = 3;
    expect([60, 120, 130].map((w) => repairTime(sh, w))).toEqual([1, 1, 2]);
    sh.levels.sonar = 1;
    expect(systemWorth(sh, 'sonar')).toBe(20);
    sh.damage.guns = { worth: 90, due: 3 };
    play(g);
    expect(sh.damage.guns).toBeUndefined();
  });
  it('11–12. builds away from the flagship, uses two slipways and fits one sequential upgrade at an owned place', () => {
    const g = make();
    const sh = g.ships[0];
    sh.site = 1;
    sh.titanium = 500;
    sh.rubies = 1;
    sh.levels.industry = 3;
    play(g, [{ builds: ['bot', 'patrol'], upgrade: 'gunnery' }]);
    expect(sh.levels.gunnery).toBe(1);
    expect(crewAt(g.state, 'place', 0)).toHaveLength(1);
    expect(ownVessels(g.state, 0)[1]).toMatchObject({ kind: 'patrol', site: 0 });
    play(g, [{ builds: ['landing', 'rov'], upgrade: 'gunnery' }]);
    play(g, [{ builds: ['landing', 'patrol'], upgrade: 'gunnery' }]);
    expect(sh.rubies).toBe(0);
    expect(sh.levels.gunnery).toBe(3);
    expect(ownVessels(g.state, 0)).toHaveLength(6);
    expect(g.preview(0, { ...g.idle(0), builds: ['landing'] }).legal).toBe(false);
    expect(g.preview(0, { ...g.idle(0), upgrade: 'gunnery' }).legal).toBe(false);
    sh.site = 9;
    expect(g.preview(0, { ...g.idle(0), upgrade: 'armor' }).legal).toBe(false);
  });
  it('13. unlocks exactly two lighthouse rubies and preserves an indivisible cache for another round', () => {
    const g = make(3);
    for (const sh of g.ships) sh.site = 30;
    for (let i = 0; i < 3; i++) play(g, [{ crane: true }, { crane: true }, { crane: true }]);
    expect(g.state.cache).toBe(2);
    play(g, [{ crane: true }, { crane: true }, { crane: true }]);
    expect(g.state.cache).toBe(2);
    play(g, [{ crane: true }]);
    expect(g.ships[0].rubies).toBe(2);
    expect(g.state.cache).toBe(0);
    play(g, [{ crane: true }]);
    expect(g.ships[0].rubies).toBe(2);
  });
  it.each([2, 3, 4])(
    '14. builds the alternating reef ring and identical opening distances for %i captains',
    (n) => {
      const g = make(n),
        s = g.state;
      expect(s.places.length).toBe(10 * n + 1);
      expect(s.edges.length).toBe(17 * n);
      expect(s.places.filter((p) => p.kind === 'reef')).toHaveLength(n);
      expect(new Set(s.places.map((p) => p.name)).size).toBe(s.places.length);
      for (let i = 0; i < n; i++) {
        const reef = 10 * i + 9;
        expect(neighbors(s, reef).sort((a, b) => a - b)).toEqual(
          [10 * i + 8, 10 * ((i + 1) % n) + 8].sort((a, b) => a - b),
        );
        expect(distances(s, s.ships[i].home, i)[10 * n]).toBe(4);
      }
      if (n === 4) expect(s.places[9]).toMatchObject({ x: 40, y: 40 });
    },
  );
  it('16–17. replays every sealed order and campaign transition to the identical checkpoint', () => {
    const g = make(3, { campaign: true, length: 'short', hulls: [...HULLS].slice(0, 3) }),
      mirror = new FleetGame(),
      a = new FleetAdapter(mirror);
    a.start(
      g.ships.map(({ slot, name }) => ({ slot, name })),
      encodeConfig({ seed: 123, length: 'short', campaign: true, hulls: g.ships.map((sh) => sh.hull) }, 3),
    );
    const exercised = new Set<string>();
    let built = 0;
    while (!g.done) {
      const os = g.ships.map((sh) => g.suggest(sh.slot)),
        bytes = os.map((o, i) => encodeOrder(g, i, o));
      bytes.forEach((b, i) => {
        expect(b.length).toBe(inputBytes(g));
        expect(a.validate(i, b)).toBe(0);
        expect(decodeOrder(g, i, b)).toEqual(os[i]);
      });
      expect(g.reveal(os)).toBe(true);
      a.simultaneous.reveal(bytes);
      expect(a.hash()).toBe(g.hash());
      expect(a.checkpoint()).toEqual(g.checkpoint());
      for (const e of g.reports.at(-1)!.events) {
        exercised.add(e.kind);
        if (e.kind === 'build') built++;
      }
    }
    expect(g.reports).toHaveLength(30);
    expect(built).toBeGreaterThan(9);
    for (const kind of ['upgrade', 'ruby', 'card', 'mine']) expect(exercised.has(kind)).toBe(true);
    expect(g.winners()).toEqual(mirror.winners());
    expect(PATHS.length).toBe(7);
    expect(FLEET.rov.titanium).toBe(30);
  });
});
