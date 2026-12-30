import { describe, expect, it, vi } from 'vitest';
import { CELL, PROSPECTOR, TURN, inspect, type Command, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { drillLine, runCombat } from '../../src/games/belt-foundry/core/combat';
import { withMiningOnly61 } from '../../src/games/belt-foundry/core/drill-attack';
import { defOf, muzzle, partCentre } from '../../src/games/belt-foundry/core/hull';
import { assemble } from '../../src/games/belt-foundry/core/match';
import { oreIn } from '../../src/games/belt-foundry/core/rocks';
import { countPosts } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, Rock, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { flashes, traceShot } from '../../src/games/belt-foundry/ui/effects';
import { statRows } from '../../src/games/belt-foundry/ui/stats';
import { at, Scene } from './scene';

type Tool = 'drill' | 'bigDrill';
const miner = (tool: Tool) => PROSPECTOR.modules.filter(m => m.type !== 'beam')
  .map(m => m.type === 'drill' ? at(tool, 2, tool === 'drill' ? -1 : -2) : m);
const place = (hull: Hull, x: number, heading: number): Hull =>
  Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' as const });

// Use real crew assignment while the pilots take their seats. For exact rates,
// isolate the combat phase so that repairs and refills do not mask expenditure.
function pair(tool: Tool = 'drill', shield = false) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  const a = place(scene.ship(miner(tool)), 0, 0);
  const b = place(scene.ship([...miner('drill'), ...(shield ? [at('shield', 1, -2)] : [])], { seat: 1 }), 20, TURN / 2);
  scene.run(80);
  const bit = scene.part(a, tool), mark = scene.part(b, 'drill');
  const attack = { type: 'attack', ship: a.id, target: b.id, module: mark.id } satisfies Command;
  function post(h: Hull, p: Part, n: number) {
    const crew = state.corps[h.owner].bots.filter(bot => bot.home === h.id);
    for (const bot of crew) if (bot.job?.task === 'operate' && 'part' in bot.job.to && bot.job.to.part === p.id) bot.job = null;
    const free = crew.filter(bot => !bot.job && !bot.n && !bot.packet);
    expect(free.length).toBeGreaterThanOrEqual(n);
    for (let i = 0; i < n; i++) free[i].job = { task: 'operate', good: null, n: 0, from: null,
      to: { hull: h.id, part: p.id }, step: 'working', post: i };
    countPosts(state);
  }
  const ticks = (n: number) => {
    for (let i = 0; i < n; i++) {
      state.tick++;
      runCombat(state);
    }
  };
  return { scene, state, a, b, bit, mark, attack, post, ticks };
}

describe.each(['drill', 'bigDrill'] as const)('%s manual hull work', tool => {
  it('uses the displayed attack rate and the normal energy budget for every crew size', () => {
    expect(inspect(miner(tool)).issues).toEqual([]);
    const { scene, state, a, bit, mark, attack, post, ticks } = pair(tool);
    const [crew, dps, power] = tool === 'drill' ? [2, 6, 15] : [4, 7, 45];
    expect(statRows(tool)).toContainEqual(['Attack only', expect.stringContaining(dps * crew + ' HP/s with ' + crew + ' bots')]);
    expect(withMiningOnly61(() => scene.do(attack))).toMatchObject({ code: 'noWeapon' });
    scene.ok(attack);
    const goods = inventory(state);
    for (let hands = 0; hands <= crew; hands++) {
      post(a, bit, hands);
      const { hp } = mark, energy = bit.energy - bit.drain;
      ticks(10);
      expect(hp - mark.hp).toBe(dps * hands);
      expect(energy - (bit.energy - bit.drain)).toBeCloseTo(power * hands / crew);
    }
    expect(inventory(state)).toEqual(goods);
    expect(state.ledger.fired.every(n => !n)).toBe(true);
    scene.check();
  });

  it('cannot cut without charge or an operator, outside the forward arc, or past its reach', () => {
    const { scene, a, b, bit, mark, attack, post, ticks } = pair(tool);
    post(a, bit, 1);
    scene.ok(attack);
    const original = mark.hp;
    a.heading = TURN / 2;
    ticks(10);
    a.heading = 0;
    b.x = 40 * CELL;
    ticks(10);
    b.x = 20 * CELL;
    bit.on = false;
    ticks(10);
    bit.on = true;
    post(a, bit, 0);
    ticks(10);
    post(a, bit, 1);
    scene.drain(bit);
    ticks(10);
    expect(mark.hp).toBe(original);
    scene.check();
  });

  it('does not use an automatic target, including a grudge or a mixed hull firing its beam', () => {
    const { scene, a, b, bit, mark, post, ticks } = pair(tool);
    post(a, bit, 1);
    a.stance = 'attack';
    const hp = mark.hp;
    ticks(15);
    a.stance = 'defend';
    a.provoked = { hull: b.id, tick: scene.state.tick };
    a.target = { hull: b.id, part: mark.id };
    ticks(15);
    expect(mark.hp).toBe(hp);
    a.y += 50 * CELL;
    const mixed = place(scene.hull(), 0, 0);
    mixed.stance = 'attack';
    const drill = scene.part(mixed, 'drill');
    post(mixed, drill, 1);
    post(mixed, scene.part(mixed, 'beam'), 1);
    post(mixed, scene.part(mixed, 'command'), 1);
    const before = drill.energy;
    ticks(15);
    expect(scene.state.shots.some(s => s.weapon === 'beam')).toBe(true);
    expect(drill.energy).toBe(before);
    expect(scene.state.shots.some(s => s.weapon === 'drill' || s.weapon === 'bigDrill')).toBe(false);
  });
});

it('stops on Hold, Stop, truce or protection on either side and cannot select a friendly ship', () => {
  const { scene, state, a, b, bit, mark, attack, post, ticks } = pair();
  expect(scene.do({ ...attack, target: scene.hull().id })).toMatchObject({ code: 'ownShip' });
  expect(scene.do(attack, 1)).toMatchObject({ code: 'noShip' });
  post(a, bit, 2);
  scene.ok(attack);
  ticks(10);
  expect(mark.hp).toBe(188);
  scene.ok({ type: 'setStance', stance: 'hold', ship: a.id });
  ticks(10);
  scene.ok(attack);
  scene.ok({ type: 'stop', ship: a.id });
  ticks(10);
  scene.ok(attack);
  for (const h of [a, b]) {
    state.corps[h.owner].truce = state.tick + 11;
    ticks(10);
    state.corps[h.owner].truce = 0;
  }
  const depot = state.world.stations[0];
  for (const shift of [-1, -19]) {
    a.x = depot.x + depot.safe + shift * CELL;
    b.x = a.x + 20 * CELL;
    a.y = b.y = depot.y;
    ticks(10);
    a.x = depot.x - depot.safe + shift * CELL;
    b.x = a.x + 20 * CELL;
    ticks(10);
  }
  expect(mark.hp).toBe(188);
  a.x = depot.x;
  expect(scene.do(attack)).toMatchObject({ code: 'protected' });
});

it('keeps cover solid, cuts the first room of the ordered hull, and respects the shield and intervening rock', () => {
  const { scene, state, a, b, bit, mark, attack, post, ticks } = pair('drill', true);
  const shield = scene.part(b, 'shield');
  post(a, bit, 2);
  post(b, shield, 1);
  scene.ok(attack);
  const rock: Rock = { id: state.nextBody++, kind: 'asteroid', rows: ['a', '#', '#', '#', '#'], revision: 1, odd: {},
    x: 10 * CELL, y: a.y, heading: 0, pivot: { x: CELL / 2, y: 2.5 * CELL }, vx: 0, vy: 0, spin: 0, moved: 0 };
  state.rocks.push(rock);
  pour(state.ledger.start, oreIn(rock));
  scene.run(6);
  const charge = bit.energy;
  ticks(10);
  expect(bit.energy).toBe(charge);
  expect(bit.dig).toBeNull();
  expect(rock.revision).toBe(1);
  expect(scene.module(a, bit).status.blockers).toContainEqual({ code: 'rockInWay', rock: rock.id });
  rock.x += 70 * CELL;
  post(a, bit, 2);
  post(b, shield, 1);
  const shieldBefore = shield.energy;
  ticks(10);
  expect(state.shots.some(s => s.result === 'shielded')).toBe(true);
  expect(shield.energy).toBeLessThan(shieldBefore);
  expect(mark.hp).toBe(200);
  scene.drain(shield);
  b.x = 17 * CELL;
  const inner = scene.part(b, 'command');
  scene.ok({ ...attack, module: inner.id });
  ticks(10);
  expect(state.shots.some(s => s.target.part === inner.id && s.struck?.part === mark.id)).toBe(true);
  expect(inner.hp).toBe(defOf(inner).integrity);
  scene.check();
});

it('a friendly ship in the way blocks contact and energy use', () => {
  const { scene, state, a, b, bit, mark, attack, post, ticks } = pair();
  const friend = place(scene.ship([at('plating', 0, 0), at('plating', 0, 1), at('plating', 0, 2)]), 10, 0);
  post(a, bit, 2);
  scene.ok(attack);
  const energy = bit.energy;
  expect(drillLine(state, a, bit, b, mark.id)?.cover).toBe(friend);
  ticks(10);
  expect(bit.energy).toBe(energy);
  expect(mark.hp).toBe(200);
  expect(friend.parts.every(p => p.hp === defOf(p).integrity)).toBe(true);
  scene.check();
});

it('preserves all inventory on destruction and never repeats a hit on a missing room', () => {
  const { scene, state, a, b, bit, mark, attack, post, ticks } = pair('bigDrill');
  post(a, bit, 4);
  const before = inventory(state);
  scene.ok(attack);
  ticks(80);
  expect(b.parts).not.toContain(mark);
  expect(state.piles.length).toBeGreaterThan(0);
  const hp = b.parts.map(p => p.hp);
  ticks(20);
  expect(b.parts.map(p => p.hp)).toEqual(hp);
  expect(inventory(state)).toEqual(before);
  expect(tallyProblems(state)).toEqual([]);
  scene.check();
});

// Act on the actual HUD command and a tapped rival room. Only the screen,
// animation loop and radio are replaced in this two-seat fixture.
describe.each(['warp', 'colony'] as const)('%s paired game', mode => {
  it.each([0, 1])('seat %i approaches, hits and reopens during a manual order', async seat => {
    const table = openTable({ host: 'One', guest: 'Two' });
    const type = seat ? 'bigDrill' : 'drill';
    let state!: State, a!: Hull, b!: Hull;
    await table.start({ mode, rivals: 0, seed: 7 }, s => {
      state = s;
      a = place(assemble(s, seat, 'Test', miner(type)), 0, 0);
      for (const p of a.parts) pour(s.ledger.start, p.made);
      b = place(s.hulls.find(h => h.owner !== seat && !h.courier)!, 49, TURN / 2);
    });
    await table.advance(80);
    const session = seat ? table.guest : table.host;
    const shotAt = b.parts.find(p => p.type === 'drill')!;
    const drill = a.parts.find(p => p.type === type)!;
    const own = session.view!.ships[a.id] as OwnShipView;
    const bridge = Object.assign(Object.create(Bridge.prototype), {
      state: { ship: a.id }, view: session.view, session, signal: new AbortController().signal,
      floor: '', panel: '', pointers: { cancel() {} }, shelf: { act: () => false },
      scene: { inspect() {}, reachable: () => true, suspend() {}, back() {} },
      render() {}, refresh() {}, toast: vi.fn(),
    });
    expect(bridge.actions(own)).toContain('data-do="takeAim"');
    bridge.run('takeAim');
    expect(bridge.actions(own)).toContain('Tap a room to attack');
    bridge.strike({ kind: 'ship', id: b.id, module: shotAt.id });
    await table.advance(5);
    expect(a.route[0]).toMatchObject({ kind: 'attack', aim: shotAt.id });
    expect(drill.energy).toBe(defOf(drill).energy!.store);
    for (let i = 0; i < 240 && shotAt.hp === defOf(shotAt).integrity; i++) await table.advance(1);
    expect(shotAt.hp).toBeLessThan(defOf(shotAt).integrity);
    const tip = muzzle(a, drill), mark = partCentre(b, shotAt);
    expect(Math.hypot(mark.x - tip.x, mark.y - tip.y)).toBeLessThanOrEqual(defOf(drill).drill!.range);
    table.host.askPause();
    await table.advance(6);
    expect(table.guest.view!.shots).toEqual(table.host.view!.shots);
    const view = table.guest.view!;
    const hit = Object.values(view.shots).find(s => s.weapon === type && s.module === shotAt.id)!;
    expect(traceShot(hit, hit.lands, [])?.contact).toEqual(hit.to);
    expect(flashes(view.shots, hit.lands).hit.get(shotAt.id)?.strength).toBeGreaterThan(0);
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(5);
    expect(table.guest.view!.shots).toEqual(table.host.view!.shots);
    const copy = await Authority.restore(table.phones.host.device.store, 'table');
    while (copy.state.tick < state.tick) copy.tick();
    expect(hashOf(copy.state)).toBe(hashOf(state));
    const next = JSON.parse(JSON.stringify(state)) as State;
    for (let i = 0; i < 30; i++) { step(next); copy.tick(); }
    expect(hashOf(copy.state)).toBe(hashOf(next));
    expect([...problems(next), ...tallyProblems(next)]).toEqual([]);
  }, 30000);
});
