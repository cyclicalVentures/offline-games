import { describe, expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { LENGTHS, ownVessels, type Order, type Length } from '../src/games/naval/fleet/model';
import { decodeOrder, encodeOrder } from '../src/games/naval/fleet/orders';
import { scoreBar } from '../src/games/naval/fleet/ui/briefing';
import { frame } from '../src/games/naval/fleet/visibility';
const table = (n = 2, length: Length = 'standard') => {
  const g = new FleetGame();
  g.start(
    Array.from({ length: n }, (_, slot) => ({ slot, name: 'Captain ' + slot })),
    { length, seed: 9 },
  );
  return g;
};
function play(g: FleetGame, changes: Partial<Order>[] = []) {
  const os = g.ships.map((sh, i) => ({ ...g.idle(sh.slot), ...changes[i] }));
  for (const [slot, o] of os.entries()) expect(decodeOrder(g, slot, encodeOrder(g, slot, o))).toEqual(o);
  expect(g.reveal(os)).toBe(true);
  return g.reports.at(-1)!;
}
describe('Bringing rubies home', () => {
  it('takes the existing island pile, produces once for its new owner, then loads the flagship first', () => {
    const g = table();
    g.state.round = 4;
    const island = g.state.places[7];
    island.owner = 1;
    island.pile = 4;
    g.ships[0].site = 7;
    g.state.vessels[0].site = 7;
    const report = play(g, [{ crane: 'capture', mine: true }]);
    expect(report.production!.piles[7]).toBe(6);
    expect(g.ships[0]).toMatchObject({ rubies: 6, vault: 0, account: { taken: 4, mined: 2 } });
    expect(g.ships[1].account.lost).toBe(4);
    expect(g.state.vessels[0].rubies).toBe(0);
    expect(island.pile).toBe(0);
    g.ships[0].site = 5;
    play(g);
    expect(g.state.vessels[0].rubies).toBe(2);
    expect(g.state.places[8].pile).toBe(0);
  });
  it('orders a crew bot to dive for just one round, without building a vessel', () => {
    const g = table();
    expect(g.preview(0, {...g.idle(0), mine: true}).legal).toBe(false);
    g.ships[0].site = 9;
    play(g);
    expect(g.ships[0].rubies).toBe(0);
    play(g, [{mine:true}]);
    expect(g.ships[0].rubies).toBe(1);
    expect(g.state.bots.filter(b=>b.job==='rov')).toHaveLength(1);
    play(g);
    expect(g.ships[0].rubies).toBe(1);
    expect(g.state.bots.some(b=>b.job==='rov')).toBe(false);
    expect(g.ships[0].vault).toBe(0);
  });
  it.each(['short', 'standard', 'long'] as const)(
    'checks the %s target after docking and paying for a build',
    (length) => {
      const g = table(2, length),
        sh = g.ships[0],
        { target } = LENGTHS[length];
      sh.vault = target - 1;
      sh.rubies = 1;
      sh.titanium = 200;
      const o = { ...g.idle(0), builds: ['sub'] as Order['builds'] };
      expect(g.preview(0, o).warnings).toContain('Spending this ruby drops you below ' + target + '.');
      play(g, [o]);
      expect(g.done).toBe(false);
      expect(sh.vault).toBe(target - 1);
      sh.rubies = 1;
      play(g);
      expect(g.winners()).toEqual([0]);
      expect(g.state.round).toBe(2);
      const tied = table(2, length);
      tied.ships.forEach((s) => (s.rubies = target));
      play(tied);
      expect(tied.winners()).toEqual([0, 1]);
      const ports = table(2, length);
      ports.state.places[2].owner = 1;
      ports.ships.forEach((s) => (s.rubies = target));
      play(ports);
      expect(ports.winners()).toEqual([1]);
    },
  );
  it.each([0, 1, 2])('fires two free shore shots before the crane acts through %i plates', (plates) => {
    const g = table(),
      raider = g.ships[1];
    g.state.round = 4;
    raider.site = 1;
    raider.energy = 100;
    raider.levels.armor = plates;
    raider.rubies = 1;
    g.ships[0].vault = 3;
    const o = { ...g.idle(1), path: [0], crane: 'raid' as const };
    expect(g.preview(1, o).warnings).toContain('Their shore guns will fire on your crane.');
    expect(g.routes(1)).toContainEqual([0]);
    expect(g.routes(1)).not.toContainEqual([0, 2]);
    g.state.vessels[1].site = 1;
    expect(g.routes(1, g.state.vessels[1].id)).not.toContainEqual([0]);
    const r = play(g, [{}, o]);
    expect(r.events.filter((e) => e.kind === 'shore')).toHaveLength(2);
    expect(r.events.filter((e) => e.kind === 'return')).toHaveLength(0);
    expect(r.events.filter((e) => e.kind === 'salvage').map((e) => e.amount)).toEqual(
      plates === 2 ? [] : [10],
    );
    expect(raider.rubies).toBe(plates === 2 ? 3 : 1);
    expect(g.ships[0].vault).toBe(plates === 2 ? 1 : 3);
  });
  it('splits simultaneous raids evenly, leaves the odd ruby and protects only ships in their own port', () => {
    const g = table(3);
    g.state.round = 4;
    g.ships[0].vault = 3;
    for (const sh of g.ships.slice(1)) {
      sh.site = 0;
      sh.levels.armor = 2;
    }
    const r = play(g, [
      { fire: { slot: 1, system: 'engine' } },
      { crane: 'raid', fire: { slot: 0, system: 'guns' } },
      { crane: 'raid' },
    ]);
    expect(g.ships.map((sh) => sh.rubies)).toEqual([0, 1, 1]);
    expect(g.ships[0].vault).toBe(1);
    expect(g.ships[1].damage.engine).toBeDefined();
    expect(g.ships[0].damage.guns).toBeUndefined();
    expect(r.events.filter((e) => e.kind === 'raid').map((e) => e.amount)).toEqual([1, 1]);
  });
  it('leaves cargo aboard a damaged flagship even when two systems are hit', () => {
    const g = table(3);
    g.state.round = 4;
    for (const sh of g.ships) {
      sh.site = 5;
      sh.levels.armor = 0;
    }
    g.ships[1].rubies = 1;
    g.ships[1].vault = 3;
    g.ships[1].titanium = 0;
    play(g, [{ fire: { slot: 1, system: 'engine' } }, {}, { fire: { slot: 1, system: 'crane' } }]);
    expect(g.ships.map((sh) => sh.rubies)).toEqual([0, 1, 0]);
    expect(g.ships[1].damage.engine).toBeDefined();
    expect(g.ships[1].damage.crane).toBeDefined();
    expect(g.ships[1].account.lost).toBe(0);
    expect(g.ships[1].vault).toBe(3);
  });
  it('awards the whole hold once to the first shooter clockwise when two shots sink a vessel', () => {
    const g = table(3);
    g.state.round = 4;
    const target = g.state.vessels[1];
    target.rubies = 4;
    target.site = g.ships[0].site = g.ships[2].site = 5;
    const fire = { vessel: target.id };
    const r = play(g, [{fire}, {}, {fire}]);
    expect(g.ships.map(sh => sh.rubies)).toEqual([0, 0, 4]);
    expect(r.events.filter(e => e.kind === 'take')).toHaveLength(1);
    expect(target.rubies).toBe(0);
  });
  it.each([null, 0, 1])('fires in defense of an owned place before an attack, owner %s', (owner) => {
    const g = table();
    g.state.round = 4;
    g.state.places[5].owner = owner;
    for (const sh of g.ships) {
      sh.site = 5;
      sh.levels.armor = 0;
    }
    const r = play(g, [{fire:{slot:1,system:'guns'}}, {fire:{slot:0,system:'guns'}}]);
    expect(r.events.filter(e=>e.kind === 'shot').map(e=>e.slot)).toEqual(owner === null ? [0,1] : [owner]);
    for (const sh of g.ships) expect(!!sh.damage.guns).toBe(sh.slot !== owner);
  });
  it('hides a loaded sub and its winning run in planning, handoff and replay until seen', () => {
    const g = table();
    const sh = g.ships[1];
    sh.vault = LENGTHS.standard.target - 2;
    const v = g.state.vessels[1];
    v.kind = 'sub';
    v.site = 7;
    v.rubies = 2;
    expect(scoreBar(g, false, 1)).toContain('fl-winning-run');
    for (const seat of [0, null]) expect(scoreBar(g, false, seat, frame(g.state))).not.toContain('fl-afloat');
    g.ships[0].site = 5;
    g.ships[0].levels.sonar = 1;
    expect(scoreBar(g, false, 0, frame(g.state))).toContain('fl-winning-run');
  });
  it('plots a loaded landing craft home by default and keeps stand-in orders at rest', () => {
    const g = table(),
      v = ownVessels(g.state, 0)[0];
    v.site = 4;
    v.rubies = 2;
    expect(g.draft(0).vessels[0].path).toEqual([0]);
    expect(g.idle(0).vessels[0].path).toEqual([]);
  });
});

it('matches every shot to its result, including two shore shots and a return volley', async () => {
  const { replaySteps } = await import('../src/games/naval/fleet/ui/replay');
  const g = table();
  g.state.round = 4;
  g.ships[1].site = 0;
  const port = replaySteps(play(g),3).filter(step => step.events[0]?.kind === 'shore');
  expect(port.map(s=>s.events.map(e=>e.kind))).toEqual([['shore','armor'],['shore','hit']]);
  for (const sh of g.ships) {
    sh.levels.armor = 0;
    sh.site = 5;
    sh.rubies = 2;
  }
  const r = play(g,[{fire:{slot:1,system:'engine'}}]);
  const stages = replaySteps(r,3).filter(step=>step.events[0]?.weapon);
  expect(stages.map(s=>s.events.map(e=>e.kind))).toEqual([['shot','hit'],['return','hit']]);
  expect(g.ships.map(sh => sh.rubies)).toEqual([2,2]);
  const target = g.state.vessels[1];
  target.site = 5;
  target.rubies = 3;
  const sinking = play(g, [{fixSystems:['guns'],fire:{vessel:target.id}}]);
  const first = replaySteps(sinking,3).find(s=>s.events[0]?.weapon)!.events;
  expect(first.map(e=>e.kind)).toEqual(['shot','sink','take']);
  expect(first[0].shotId).toBe(first[2].shotId);
  first[2].viewers=1;
  expect(replaySteps(sinking,3).find(s=>s.events[0]?.weapon)?.events.length).toBe(2);
});
