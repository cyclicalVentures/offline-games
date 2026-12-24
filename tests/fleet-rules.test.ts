import { describe, expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { bill, FLEET, repairTime, systemWorth, thrust, weight } from '../src/games/naval/fleet/upgrades';
import {
  crewAt,
  HULLS,
  LENGTHS,
  ownVessels,
  PATHS,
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

function make(n = 2, over: Options = {}) {
  const g = new FleetGame();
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
  const v = { id, slot, kind, site, damage: null, rubies: 0 };
  g.state.vessels.push(v);
  return v;
}
describe('Fleet rulebook', () => {
  it.each(['short', 'standard', 'long'] as Length[])(
    'continues a %s game past the former limit until the vault target is reached',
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
      const formerLimit = {short:16, standard:20, long:24}[length];
      g.ships[0].rubies = LENGTHS[length].target - 1;
      for (let i = 1; i <= formerLimit + 2; i++) {
        expect(g.state.round).toBe(i);
        expect(play(g).endOfVoyage).toBe(false);
        expect(g.done).toBe(false);
        expect(g.winners()).toEqual([]);
      }
      g.ships[0].rubies = 1;
      expect(play(g).endOfVoyage).toBe(true);
      expect(g.done).toBe(true);
      expect(g.winners()).toEqual([0]);
    },
  );
  it('2. protects rival flags and stops every weapon during the ceasefire', () => {
    const g = make();
    g.ships[0].site = 11;
    g.state.vessels[0].site = 11;
    expect(g.preview(0, { ...g.idle(0), fire: { slot: 1, system: 'guns' } }).legal).toBe(false);
    expect(g.preview(0, { ...g.idle(0), crane: 'capture' }).legal).toBe(false);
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
  it('5,17. reproduces the printed Gunboat opening including both captures and the bot waiting home', () => {
    const g = make(2, { hulls: ['gunboat', 'trader'] });
    expect(g.state.vessels.map((v) => v.kind)).toEqual(['landing', 'landing']);
    expect(g.ships[0]).toMatchObject({ titanium: 60, energy: 50, rubies: 0 });
    const o = g.suggest(0);
    expect(o).toMatchObject({
      path: [2],
      crane: 'capture',
      builds: ['bot'],
      vessels: [{ path: [3], capture: true }],
    });
    expect(g.preview(0, g.idle(0)).income).toEqual({titanium:16, energy:16, rubies:0});
    expect(g.preview(0, o)).toMatchObject({ cost: 42, turn: 3, income:{titanium:24, energy:24, rubies:0} });
    play(g, [o]);
    expect(g.state.places[2].owner).toBe(0);
    expect(g.state.places[3].owner).toBe(0);
    expect(g.ships[0]).toMatchObject({ titanium: 54, energy: 32 });
    expect(crewAt(g.state, 'place', 0)).toHaveLength(1);
    expect(crewAt(g.state, 'flagship', 0)).toHaveLength(3);
    expect(crewAt(g.state, 'vessel', 0)).toHaveLength(1);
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
    expect(sh.energy).toBe(224);
    expect(g.ships[1]).toMatchObject({ titanium: 98, energy: 76 });
  });
  it('7,9,10,15. resolves the printed shootout, returns fire, pays salvage after production, and offers Fix now', () => {
    const g = make();
    fight(g, 20);
    g.state.places[20].pile = 4;
    g.ships[1].rubies = 2;
    g.ships[0].levels.gunnery = 2;
    g.ships[1].levels.marines = 1;
    const r = play(g, [{ crane: 'lamp', fire: { slot: 1, system: 'crane' } }, { crane: 'lamp' }]);
    expect(g.state.keeper).toBe(0);
    expect(g.ships.map(sh=>sh.rubies)).toEqual([4,2]);
    expect(r.events.filter(e=>e.kind === 'take')).toHaveLength(0);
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
    expect(g.ships[0].titanium).toBe(before - 30 - 10 + 20 + 10);
    expect(next.events[0].kind).toBe('fix');
    expect(g.ships[1].damage.crane).toBeUndefined();
  });
  it('7. a simultaneous return volley answers both attackers once and cannot hit a home port', () => {
    const g = make(3);
    fight(g);
    const r = play(g, [{}, { fire: { slot: 0, system: 'engine' } }, { fire: { slot: 0, system: 'crane' } }]);
    expect(r.events.filter((e) => e.kind === 'return')).toHaveLength(2);
    expect(g.ships[0].titanium).toBe(200 - 10 + 20 + 20);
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
  it('7,9. hitting an already disabled system earns no points, salvage or return fire', () => {
    const g = make();
    fight(g);
    g.ships[1].rubies = 2;
    g.ships[1].damage.crane = { worth: 30, due: 8 };
    const log = play(g, [{ fire: { slot: 1, system: 'crane' } }]);
    expect(g.ships[0].hits).toBe(0);
    expect(g.ships[1].rubies).toBe(2);
    expect(log.events.some((e) => e.kind === 'return' || e.kind === 'salvage')).toBe(false);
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
    sh.vault = 1;
    sh.levels.industry = 3;
    play(g, [{ builds: ['bot', 'patrol'], upgrade: 'gunnery' }]);
    expect(sh.levels.gunnery).toBe(1);
    expect(crewAt(g.state, 'place', 0)).toHaveLength(1);
    expect(ownVessels(g.state, 0)[1]).toMatchObject({ kind: 'patrol', site: 0 });
    play(g, [{ builds: ['landing', 'landing'], upgrade: 'gunnery' }]);
    play(g, [{ builds: ['landing', 'patrol'], upgrade: 'gunnery' }]);
    expect(sh.vault).toBe(0);
    expect(sh.levels.gunnery).toBe(3);
    expect(ownVessels(g.state, 0)).toHaveLength(6);
    expect(g.preview(0, { ...g.idle(0), builds: ['landing'] }).legal).toBe(false);
    expect(g.preview(0, { ...g.idle(0), upgrade: 'gunnery' }).legal).toBe(false);
    sh.site = 9;
    expect(g.preview(0, { ...g.idle(0), upgrade: 'armor' }).legal).toBe(false);
  });
  it('keeps a dark lamp through the ceasefire and leaves the incumbent in charge on a tie', () => {
    const g = make(3);
    for (const sh of g.ships) sh.site = 30;
    expect(g.preview(0,{...g.idle(0),crane:'lamp'}).error).toContain("lamp can't be lit");
    for(let i=0;i<3;i++) play(g);
    play(g,[{crane:'lamp'},{crane:'lamp'}]);
    expect(g.state.keeper).toBeNull();
    expect(g.state.places[30].pile).toBe(0);
    play(g,[{crane:'lamp', mine:true}]);
    expect(g.state.keeper).toBe(0);
    expect(g.ships[0].rubies).toBe(1);
    g.ships[0].site = 9;
    play(g,[{},{crane:'lamp'},{crane:'lamp'}]);
    expect(g.state.keeper).toBe(0);
    expect(g.state.places[30].pile).toBe(1);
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
      expect(g.turn, 'First mates stalled in campaign').toBeLessThan(300);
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
    expect(g.reports.filter(r=>r.endOfVoyage)).toHaveLength(3);
    expect(g.reports.length).toBe(g.turn);
    expect(built).toBeGreaterThan(9);
    for (const kind of ['upgrade', 'dock', 'load', 'win', 'mine']) expect(exercised.has(kind)).toBe(true);
    expect(g.winners()).toEqual(mirror.winners());
    expect(PATHS.length).toBe(7);
    expect(FLEET).not.toHaveProperty('rov');
  });
});
