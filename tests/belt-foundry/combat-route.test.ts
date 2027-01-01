import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  CELL, TURN, distance, parseCommand, payloadHash,
  type Command, type GameMode, type OwnShipView, type Placed,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { partCentre } from '../../src/games/belt-foundry/core/hull';
import { assemble, newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { MAX_ROUTE } from '../../src/games/belt-foundry/core/rules';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore, type Store } from '../../src/games/belt-foundry/net/store';
import { Scene, UNARMED, at } from './scene';

vi.setConfig({ testTimeout: 60_000 });

const PLAIN = UNARMED.modules.filter((m) => m.type !== 'drill');
const GUNS: Placed[] = [...PLAIN, at('corridor', 2, 0), at('corridor', 2, -1), at('cannon', 3, 0)];
const MODES = ['warp', 'colony'] as const;

/** A gunship and an unarmed ship of another player, `far` cells apart in open space. */
function duel(mode: GameMode = 'warp', far = 90) {
  const scene = new Scene({ players: 2, mode });
  const { state } = scene;
  const place = (seat: number, modules: readonly Placed[], x: number, heading: number) =>
    Object.assign(scene.ship(modules, { seat, cargo: { steel: 40 } }), { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' as const });
  const a = place(0, GUNS, 0, 0), b = place(1, PLAIN, far, TURN / 2);
  scene.run(60);
  const aim = scene.part(b, 'command').id;
  const ship = a.id;
  const move = (x: number, y: number, queue = false, heading: number | null = null): Command =>
    ({ type: 'move', ship, x: x * CELL, y: y * CELL, heading, queue });
  const attack: Command = { type: 'attack', ship, target: b.id, module: aim };
  const plan = () => { scene.ok(move(-40, 330)); scene.ok(move(-40, 370, true)); scene.ok({ type: 'visitDepot', ship, station: 0, queue: true }); };
  const view = () => scene.own(a);
  const stops = (route: readonly { kind: string; x: number; y: number }[]) => route.map(({ kind, x, y }) => [kind, x, y]);
  /** Nobody is meant to win by luck in these. */
  const unhurt = () => { for (const p of b.parts) p.hp = Math.max(p.hp, 100); };
  return { scene, state, a, b, aim, ship, move, attack, plan, view, stops, unhurt };
}
const far = (h: Hull, x: number, y: number) => distance(h.x, h.y, x * CELL, y * CELL) / CELL;

describe.each(MODES)('an attack in %s', (mode) => {
  it('pauses the plan, keeps the module and chases by itself', () => {
    const { scene, state, a, b, aim, attack, plan, view, stops } = duel(mode);
    plan();
    scene.run(20);
    const before = stops(view().route);
    expect(before).toHaveLength(3);
    scene.ok(attack);
    expect(view().route).toMatchObject([{ kind: 'attack', target: b.id, module: aim }]);
    expect(view().combat).toMatchObject({ attack: { ship: b.id, module: aim, helm: 'pursue', visible: true, armed: true }, paused: { jobs: [] } });
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    const gap = distance(a.x, a.y, b.x, b.y);
    scene.until(() => state.shots.some((s) => s.from.hull === a.id), 1500);
    expect(distance(a.x, a.y, b.x, b.y)).toBeLessThan(gap);
    expect(a.target).toEqual({ hull: b.id, part: aim });
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    // Nobody else learns of a target or a plan.
    const seen = scene.view(1).ships[a.id];
    expect(seen.own).toBe(false);
    for (const secret of ['combat', 'route', 'target']) expect(seen).not.toHaveProperty(secret);
  });

  it('gives the helm to Move and back to Pursue with the target and the plan as they were', () => {
    const { scene, state, a, b, aim, ship, move, attack, plan, view, stops, unhurt } = duel(mode, 40);
    plan();
    const before = stops(view().route);
    scene.ok(attack);
    scene.run(10);
    expect(scene.do({ type: 'pursue', ship })).toMatchObject({ ok: false, code: 'nothingToDo' });
    // Also with Queue on, the first pose takes over at once. The next one follows it.
    scene.ok(move(8, 345, true, 0));
    scene.ok(move(10, 335, true, 0));
    expect(view().combat!.attack).toMatchObject({ ship: b.id, module: aim, helm: 'manual' });
    expect(view().route.map((w) => w.kind)).toEqual(['move', 'move']);
    scene.ok({ type: 'undoWaypoint', ship });
    expect(view().route).toHaveLength(1);
    // It goes on firing at that module on the way and from there.
    const shots = new Set<number>();
    scene.until(() => {
      unhurt();
      for (const s of state.shots) if (s.from.hull === a.id && s.target.hull === b.id && s.target.part === aim) shots.add(s.fired);
      return !a.route.length && shots.size > 3;
    }, 2500);
    expect(far(a, 8, 345)).toBeLessThan(2);
    expect(view().combat!.attack!.helm).toBe('manual');
    // It holds there, however long that takes.
    for (let i = 0; i < 200; i++) { unhurt(); step(state); }
    expect(far(a, 8, 345)).toBeLessThan(3);
    expect(a.route).toEqual([]);
    expect(a.target).toEqual({ hull: b.id, part: aim });
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    scene.ok({ type: 'pursue', ship });
    expect(view().combat!.attack!.helm).toBe('pursue');
    expect(view().route).toMatchObject([{ kind: 'attack', target: b.id, module: aim }]);
    Object.assign(b, { x: 120 * CELL });
    for (let i = 0; i < 600; i++) { unhurt(); step(state); }
    expect(far(a, 120, 330)).toBeLessThan(60);
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    scene.check();
  });

  it('leaves the plan paused after End attack until Resume route', () => {
    const { scene, a, b, ship, attack, plan, view, stops } = duel(mode);
    plan();
    const before = stops(view().route);
    scene.ok(attack);
    scene.run(60);
    expect(scene.do({ type: 'resumeRoute', ship })).toMatchObject({ ok: false, code: 'attackOn' });
    expect(scene.do({ type: 'undoWaypoint', ship })).toMatchObject({ ok: false, code: 'emptyRoute' });
    scene.ok({ type: 'endAttack', ship });
    expect(view()).toMatchObject({ target: null, route: [] });
    expect(view().combat).toEqual({ paused: { jobs: [], route: expect.any(Array) } });
    for (const type of ['endAttack', 'pursue'] as const) expect(scene.do({ type, ship })).toMatchObject({ ok: false, code: 'nothingToDo' });
    scene.run(300);
    expect(a.target).toBeNull();
    expect(view()).toMatchObject({ route: [], still: true });
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    scene.ok({ type: 'resumeRoute', ship });
    expect(stops(view().route)).toEqual(before);
    expect(view().combat).toBeUndefined();
    expect(scene.do({ type: 'resumeRoute', ship })).toMatchObject({ ok: false, code: 'nothingToDo' });
    scene.until(() => a.route.length === 2, 2500);
    expect(far(a, -40, 330)).toBeLessThan(20);
    expect(b.parts.length).toBeGreaterThan(0);
  });

  it('says that the target was destroyed and starts nothing by itself', () => {
    const { scene, state, a, b, aim, ship, attack, plan, view, stops } = duel(mode, 40);
    plan();
    const before = stops(view().route);
    scene.ok(attack);
    scene.run(30);
    const part = b.parts.find((p) => p.id === aim)!;
    hurt(state, b, part, part.hp, partCentre(b, part));
    scene.run(1);
    expect(view().route).toEqual([]);
    expect(view().combat).toMatchObject({ ended: { why: 'destroyed', ship: b.id, module: aim, at: state.tick } });
    expect(view().combat!.attack).toBeUndefined();
    const told = () => Object.values(scene.view().feed).filter((n) => n.code === 'targetGone' && n.ship === ship);
    expect(told()).toHaveLength(1);
    scene.run(300);
    expect(told()).toHaveLength(1);
    expect(a.route).toEqual([]);
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    scene.ok({ type: 'resumeRoute', ship });
    expect(stops(view().route)).toEqual(before);
    expect(view().combat).toBeUndefined();
  });

  it('looks for a target that got out of sight, then calls it lost', () => {
    const { scene, state, a, b, aim, ship, move, attack, plan, view } = duel(mode, 40);
    plan();
    scene.ok(attack);
    scene.run(20);
    // With the helm in the player's hand the order waits for it to come back.
    scene.ok(move(-20, 330));
    const here = { x: a.x, y: a.y };
    Object.assign(a, { x: here.x - 700 * CELL });
    scene.run(6);
    expect(view().combat!.attack).toMatchObject({ helm: 'manual', visible: false });
    expect(a.target).toBeNull();
    Object.assign(a, here);
    scene.run(6);
    expect(view().combat!.attack).toMatchObject({ helm: 'manual', visible: true });
    expect(a.target).toEqual({ hull: b.id, part: aim });
    // It flies to where the target was last, and sees that nothing is there.
    Object.assign(a, { x: here.x - 250 * CELL });
    scene.run(4);
    scene.ok({ type: 'pursue', ship });
    Object.assign(b, { x: b.x + 700 * CELL });
    scene.run(20);
    expect(view().combat!.attack).toMatchObject({ helm: 'pursue', visible: false });
    const from = a.x;
    scene.until(() => !a.combat!.attack, 3000);
    expect(a.x).toBeGreaterThan(from);
    expect(view().combat).toMatchObject({ ended: { why: 'lost', ship: b.id, module: aim }, paused: { jobs: [] } });
    expect(view().combat!.paused!.route).toHaveLength(3);
    scene.run(100);
    expect(a.route).toEqual([]);
    expect(state.hulls).toContain(b);
  });

  it('takes a later stop into the plan, and any other flight order ends the attack without touching it', () => {
    const { scene, state, a, b, ship, move, attack, plan, view, stops } = duel(mode);
    plan();
    const before = stops(view().route);
    scene.ok(attack);
    const depot: Command = { type: 'visitDepot', ship, station: 1 % state.world.stations.length, queue: true };
    scene.ok(depot);
    expect(view().route).toHaveLength(1);
    const longer = stops(view().combat!.paused!.route);
    expect(longer.slice(0, 3)).toEqual(before);
    expect(longer).toHaveLength(4);
    while (a.combat!.paused!.route.length < MAX_ROUTE) scene.ok(depot);
    expect(scene.do(depot)).toMatchObject({ ok: false, code: 'routeFull' });
    expect(view().route).toHaveLength(1);
    scene.ok({ ...depot, queue: false } as Command);
    expect(view().route).toMatchObject([{ kind: 'depot' }]);
    expect(view().combat!.attack).toBeUndefined();
    expect(view().combat!.paused!.route).toHaveLength(MAX_ROUTE);
    // A new fight on the way there puts that stop in front. A pose from inside a fight is never part of the plan.
    scene.ok({ type: 'stop', ship });
    expect(view().combat).toBeUndefined();
    plan();
    scene.ok(attack);
    scene.ok(move(5, 340));
    scene.ok({ type: 'endAttack', ship });
    expect(view().route).toMatchObject([{ kind: 'move', x: 5 * CELL }]);
    scene.ok(attack);
    expect(stops(view().combat!.paused!.route)).toEqual(before);
    scene.ok({ type: 'endAttack', ship });
    scene.ok(move(-5, 325));
    scene.ok(attack);
    expect(stops(view().combat!.paused!.route)).toEqual([['move', -5 * CELL, 325 * CELL], ...before]);
    // Another module or ship in the same fight interrupts nothing new.
    scene.ok({ ...attack, module: b.parts[0].id } as Command);
    expect(view().combat!.paused!.route).toHaveLength(4);
    // Hold fire ends it as well.
    scene.ok({ type: 'setStance', ship, stance: 'hold' });
    expect(view()).toMatchObject({ route: [], target: null });
    expect(view().combat!.attack).toBeUndefined();
    expect(view().combat!.paused!.route).toHaveLength(4);
  });

  it('pauses automatic freight and starts it again only with Resume route', () => {
    const { scene, a, ship, move, attack, view } = duel(mode);
    scene.ok({ type: 'automate', ship, plan: { kind: 'freight', good: 'steel', from: { station: 0 }, to: { ship: scene.hull(0).id }, minStock: 0, minCargo: 1 } });
    a.stance = 'hold';
    scene.run(30);
    const [job] = a.automation!.jobs;
    expect(job.paused).toBeUndefined();
    scene.ok(attack);
    expect(job.paused).toBe(true);
    // The way of an automatic leg is no stop of the player.
    expect(view().combat!.paused).toEqual({ route: [], jobs: [job.id] });
    // Started by hand during the attack it waits for the end of that.
    scene.ok({ type: 'automationJob', ship, job: job.id, action: 'resume' });
    scene.ok(move(-10, 330));
    scene.run(200);
    expect(view().combat!.attack!.helm).toBe('manual');
    scene.ok(attack);
    scene.ok({ type: 'endAttack', ship });
    scene.run(100);
    expect(job.paused).toBe(true);
    expect(a.route).toEqual([]);
    expect(view().combat!.paused!.jobs).toEqual([job.id]);
    scene.ok({ type: 'resumeRoute', ship });
    expect(job.paused).toBeUndefined();
    expect(view().combat).toBeUndefined();
  });
});

it('refuses these orders for other seats, unknown ships and with anything else in them', () => {
  const { scene, a, b, ship, attack, plan } = duel();
  plan();
  scene.ok(attack);
  const state = JSON.stringify(scene.state);
  for (const type of ['pursue', 'endAttack', 'resumeRoute'] as const) {
    expect(scene.do({ type, ship }, 1)).toMatchObject({ ok: false, code: 'noShip' });
    expect(scene.do({ type, ship: 999_999 })).toMatchObject({ ok: false, code: 'noShip' });
    expect(parseCommand({ type, ship })).toEqual({ type, ship });
    for (const bad of [{ type }, { type, ship: -1 }, { type, ship: '1' }, { type, ship, target: b.id }, { type, ship, queue: true }])
      expect(parseCommand(bad)).toBeNull();
  }
  expect(scene.do({ type: 'undoWaypoint', ship })).toMatchObject({ ok: false, code: 'emptyRoute' });
  // An order that is refused changes nothing of the fight either.
  expect(scene.do({ type: 'move', ship, x: 9_000_000, y: 9_000_000, heading: null, queue: false })).toMatchObject({ ok: false, code: 'offMap' });
  expect(scene.do({ ...attack, module: 999_999 } as Command)).toMatchObject({ ok: false, code: 'noModule' });
  expect(scene.do({ type: 'mine', ship, rock: 1, queue: true })).toMatchObject({ ok: false });
  expect(JSON.stringify(scene.state)).toBe(state);
  // Nothing can be resumed on a ship that cannot fly.
  scene.ok({ type: 'endAttack', ship });
  for (const p of a.parts) if (p.type === 'thruster') p.on = false;
  expect(scene.do({ type: 'resumeRoute', ship })).toMatchObject({ ok: false, code: 'noThrust' });
  expect(scene.own(a).combat!.paused!.route).toHaveLength(3);
});

it('keeps the target when the only gun fails, and stops the chase', () => {
  const { scene, a, b, aim, ship, attack, view } = duel('warp', 60);
  scene.ok(attack);
  scene.run(10);
  const gun = scene.part(a, 'cannon');
  gun.on = false;
  scene.run(3);
  expect(view().combat!.attack).toMatchObject({ ship: b.id, module: aim, helm: 'manual', armed: false });
  expect(scene.do({ type: 'pursue', ship })).toMatchObject({ ok: false, code: 'noWeapon' });
  gun.on = true;
  scene.ok({ type: 'pursue', ship });
  expect(view().combat!.attack).toMatchObject({ helm: 'pursue', armed: true });
});

it('remembers what a flight to a wreck was for', () => {
  const { scene, state, a, b, ship, attack, view } = duel('warp', 60);
  // A third ship is lost some way behind, with an airlock left.
  const prey = scene.ship(PLAIN, { seat: 1 });
  Object.assign(prey, { x: -90 * CELL, y: 330 * CELL });
  scene.run(10);
  for (const p of prey.parts.filter((p) => p.type === 'command' || p.type === 'quarters')) hurt(state, prey, p, 9999, partCentre(prey, p));
  scene.until(() => !state.hulls.includes(prey), 20);
  const wreck = state.rocks.at(-1)!;
  scene.run(10);
  scene.ok({ type: 'claim', ship, rock: wreck.id });
  expect(view()).toMatchObject({ claim: wreck.id, route: [{ kind: 'move', target: wreck.id }] });
  scene.ok(attack);
  scene.run(30);
  expect(a.claim).toBeUndefined();
  scene.ok({ type: 'endAttack', ship });
  scene.run(30);
  scene.ok({ type: 'resumeRoute', ship });
  expect(view()).toMatchObject({ claim: wreck.id, route: [{ kind: 'move', target: wreck.id }] });
  scene.until(() => state.hulls.some((h) => h.owner === 0 && h.claimed !== undefined), 6000);
  expect(b.parts.length).toBeGreaterThan(0);
});

it('leaves rivals with the plain orders', () => {
  const { scene, a, b, move, attack, plan } = duel();
  scene.state.corps[0].human = false;
  plan();
  scene.ok(attack);
  expect(a.combat).toBeUndefined();
  scene.ok(move(0, 300));
  expect(a.route.map((w) => w.kind)).toEqual(['move']);
  scene.run(6);
  expect(a.target).toBeNull();
  expect(b.combat).toBeUndefined();
});

/** An authority with a fight in it, whose store can be opened again at any time. */
async function hosted(mode: GameMode) {
  const match = 'fight';
  const state = newMatch({ mode, seed: 7, match, players: [{ name: 'Ada', human: true }, { name: 'Ben', human: true }] });
  const place = (seat: number, modules: readonly Placed[], x: number, heading: number) => {
    const hull = assemble(state, seat, 'Extra', modules, { steel: 40 });
    for (const part of hull.parts) pour(state.ledger.start, part.made);
    pour(state.ledger.start, bag({ steel: 40 }));
    return Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' as const });
  };
  const a = place(0, GUNS, 0, 0), b = place(1, PLAIN, 60, TURN / 2);
  const store = new MemoryStore();
  const host = new Authority(state, [0, 1].map(() => ({ last: 0, receipts: [] })),
    { match, title: '', mode: 'solo', phase: 'playing', devices: [], names: ['Ada', 'Ben'], updated: 0, tick: 0 }, store);
  let seq = 0;
  const send = async (command: Command, to = host) => {
    const wait = to.submit(0, { match, seat: 0, seq: ++seq, id: 'c' + seq, hash: payloadHash(command), command });
    await to.flush();
    return wait;
  };
  const run = (n: number, to = host) => { for (let i = 0; i < n; i++) to.tick(); };
  return { match, state, a, b, store, host, send, run, ship: a.id, aim: b.parts.find((p) => p.type === 'command')!.id };
}

describe.each(MODES)('a saved fight in %s', (mode) => {
  it('goes on from the journal and from a full copy exactly as it was', async () => {
    const { match, state, b, store, host, send, run, ship, aim } = await hosted(mode);
    const move = (x: number, y: number, queue = false): Command => ({ type: 'move', ship, x: x * CELL, y: y * CELL, heading: 0, queue });
    const own = (s: State) => viewFor(s, 0).ships[ship] as OwnShipView;
    run(60);
    await host.flush(true);
    const orders: [Command, string][] = [
      [move(-30, 330), 'plan'], [move(-30, 380, true), 'plan'], [{ type: 'attack', ship, target: b.id, module: aim }, 'pursue'],
      [move(10, 345), 'manual'], [{ type: 'pursue', ship }, 'pursue'], [{ type: 'endAttack', ship }, 'paused'], [{ type: 'resumeRoute', ship }, 'plan'],
    ];
    for (const [order, expected] of orders) {
      expect(await send(order)).toMatchObject({ ok: true });
      // Marks in the journal are ten ticks apart.
      run(10);
      await host.flush();
      const { combat, route } = own(state);
      expect(combat?.attack?.helm ?? (combat?.paused ? 'paused' : 'plan')).toBe(expected);
      expect((combat?.paused?.route ?? route)).toHaveLength(expected === 'plan' && order.type === 'move' && !order.queue ? 1 : 2);
      // The journal behind the last copy, as after a crash.
      const row = (await store.load(match))!;
      expect(row.checkpoint!.rules).toBe(RULES);
      expect(goesBack(row)).toBe(0);
      const again = await Authority.restore(store, match);
      expect(hashOf(again.state)).toBe(hashOf(state));
      expect(own(again.state)).toEqual(own(state));
    }
    // A full copy in the middle of it, with the helm in the player's hand.
    await send({ type: 'attack', ship, target: b.id, module: aim });
    await send(move(10, 345));
    run(5);
    await host.flush(true);
    const again = await Authority.restore(store, match);
    for (let i = 0; i < 300; i++) { step(again.state); step(state); }
    expect(hashOf(again.state)).toBe(hashOf(state));
    expect(own(again.state).combat).toEqual(own(state).combat);
    expect(problems(again.state)).toEqual([]);
  });
});

type Row = NonNullable<Awaited<ReturnType<Store['load']>>>;
type Recorded = { row: Row; hash: string; ship: number; tick: number; target: number; aim: number };
/** Written by the signed code of 0.22.85: two stops, an attack that took their place, a Move that ended it, and another attack with a depot behind it. */
const recorded = (mode: GameMode) =>
  (JSON.parse(gunzipSync(readFileSync(new URL('saves/0.22.85.json.gz', import.meta.url))).toString()) as Record<GameMode, Recorded>)[mode];

describe.each(MODES)('a fight that 0.22.85 saved in %s', (mode) => {
  async function open(rules?: string) {
    const { row, ...rest } = recorded(mode);
    const store = new MemoryStore();
    if (rules) row.checkpoint!.rules = rules;
    await store.commit(row.slot.match, { slot: row.slot, checkpoint: row.checkpoint!, journal: row.journal });
    const authority = await Authority.restore(store, row.slot.match);
    return { ...rest, row, store, authority, hull: authority.state.hulls.find((h) => h.id === rest.ship)! };
  }

  it('replays under its own rules to the last tick, and only then gets the new state', async () => {
    const { row, hash, tick, ship, target, aim, authority, store, hull } = await open();
    expect(row.checkpoint!.rules).toBe('35.69');
    expect(goesBack(row)).toBe(0);
    expect(authority.state.tick).toBe(tick);
    const own = () => viewFor(authority.state, 0).ships[ship] as OwnShipView;
    expect(own().combat).toMatchObject({ attack: { ship: target, module: aim, helm: 'pursue' }, paused: { route: [{ kind: 'depot' }], jobs: [] } });
    expect(own().route.map((w) => w.kind)).toEqual(['attack']);
    // Apart from that, it is the match that 0.22.85 itself had.
    const plain = structuredClone(authority.state);
    const old = plain.hulls.find((h) => h.id === ship)!;
    old.route.push(...old.combat!.paused!.route);
    delete old.combat;
    // Saves had shape 35 then.
    expect(hashOf({ ...plain, schema: 35 })).toBe(hash);
    // It goes on under today's rules, and is saved so.
    for (let i = 0; i < 40; i++) authority.tick();
    await authority.flush(true);
    expect((await store.load(row.slot.match))!.checkpoint!.rules).toBe(RULES);
    const again = await Authority.restore(store, row.slot.match);
    expect(hashOf(again.state)).toBe(hashOf(authority.state));
    expect(perform(authority.state, 0, { type: 'endAttack', ship })).toMatchObject({ ok: true });
    expect(perform(authority.state, 0, { type: 'resumeRoute', ship })).toMatchObject({ ok: true });
    expect(hull.route.map((w) => w.kind)).toEqual(['depot']);
  });

  it('would become another match under the new rules', async () => {
    const { hash, authority } = await open(RULES);
    expect(hashOf(authority.state)).not.toBe(hash);
    expect(authority.state.hulls.find((h) => h.combat)!.combat!.paused!.route.length).toBeGreaterThan(1);
  });

  it('does not take one of the new orders from an old journal', async () => {
    const { row } = recorded(mode);
    const command: Command = { type: 'endAttack', ship: 1 };
    const last = row.journal.filter((e) => e.action).at(-1)!;
    Object.assign(last.action!.envelope, { command, hash: payloadHash(command) });
    const store = new MemoryStore();
    await store.commit(row.slot.match, { slot: row.slot, checkpoint: row.checkpoint!, journal: row.journal });
    await expect(Authority.restore(store, row.slot.match)).rejects.toThrow('does not add up');
  });

  it('drops an attack that an older game could not go on with, but not the plan', async () => {
    const { row } = recorded(mode);
    const state = JSON.parse(row.checkpoint!.state) as State;
    const hull = state.hulls.find((h) => h.id === recorded(mode).ship)!;
    hull.route = [];
    hull.combat = {
      attack: { target: recorded(mode).target, aim: recorded(mode).aim, manual: true },
      paused: { route: [{ kind: 'move', x: 0, y: 0, heading: 0, target: null }] },
    };
    const store = new MemoryStore();
    await store.commit(row.slot.match, { slot: row.slot, checkpoint: { ...row.checkpoint!, state: JSON.stringify(state) }, journal: [] });
    const { state: now } = await Authority.restore(store, row.slot.match);
    expect(now.hulls.find((h) => h.id === hull.id)!.combat).toEqual({ paused: hull.combat.paused });
  });
});

describe.each(MODES)('a guest in a fight in %s', (mode) => {
  it('gives these orders over the air and finds the fight again after either phone was away', async () => {
    const table = openTable();
    let ship = 0, target = 0;
    await table.start({ mode, rivals: 0, seed: 7 }, (state) => {
      const place = (seat: number, modules: readonly Placed[], x: number, heading: number) => {
        const hull = assemble(state, seat, 'Extra', modules, { steel: 40 });
        for (const part of hull.parts) pour(state.ledger.start, part.made);
        pour(state.ledger.start, bag({ steel: 40 }));
        return Object.assign(hull, { x: x * CELL, y: 330 * CELL, heading, stance: 'hold' as const }).id;
      };
      ship = place(1, GUNS, 0, 0);
      target = place(0, PLAIN, 60, TURN / 2);
    });
    await table.advance(60);
    const own = () => table.guest.view!.ships[ship] as OwnShipView;
    const send = async (command: Command) => {
      const answer = table.guest.send(command);
      await table.advance(20);
      expect(await answer).toMatchObject({ ok: true });
    };
    const module = Number(Object.keys(table.guest.view!.ships[target].modules)[0]);
    await send({ type: 'move', ship, x: -40 * CELL, y: 330 * CELL, heading: 0, queue: false });
    await send({ type: 'attack', ship, target, module });
    await send({ type: 'move', ship, x: 5 * CELL, y: 345 * CELL, heading: 0, queue: false });
    const fight = { attack: { ship: target, module, helm: 'manual' }, paused: { route: [{ kind: 'move', x: -40 * CELL }] } };
    expect(own().combat).toMatchObject(fight);
    // The other player sees the ship and none of this.
    expect(table.host.view!.ships[ship]).toMatchObject({ own: false });
    expect(table.host.view!.ships[ship]).not.toHaveProperty('combat');

    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(40);
    expect(own().combat).toMatchObject(fight);

    await table.host.close();
    await table.advance(3);
    await table.reopenHost();
    await table.pair();
    await table.advance(3);
    table.host.resume();
    table.guest.resume();
    await table.advance(60);
    expect(table.host.pause).toBeNull();
    expect(own().combat).toMatchObject(fight);
    await table.advance(20);
    await send({ type: 'endAttack', ship });
    expect(own().combat).toMatchObject({ paused: { route: [{ kind: 'move' }] } });
    expect(own().combat!.attack).toBeUndefined();
    await send({ type: 'resumeRoute', ship });
    expect(own().combat).toBeUndefined();
    expect(own().route).toMatchObject([{ kind: 'move', x: -40 * CELL }]);
  });
});

it('holds together under any order of these orders, and in every save between them', () => {
  let seed = 11;
  const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (const mode of MODES) {
    const { scene, b: foe, ship, move, attack } = duel(mode, 50);
    let state = scene.state;
    const used = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const queue = pick(2) === 0;
      // The other ship stays whole and near, so that there is always something to fight.
      const b = state.hulls.find((h) => h.id === foe.id)!, own = state.hulls.find((h) => h.id === ship)!;
      for (const p of b.parts) p.hp = Math.max(p.hp, 100);
      if (i % 25) Object.assign(b, { x: own.x + 45 * CELL, y: own.y });
      const list: Command[] = [
        move(pick(60) - 30, 310 + pick(40), queue), attack, { type: 'pursue', ship }, { type: 'endAttack', ship }, { type: 'resumeRoute', ship },
        { type: 'visitDepot', ship, station: 0, queue }, { type: 'undoWaypoint', ship }, { type: 'stop', ship },
        { type: 'setStance', ship, stance: (['hold', 'defend', 'attack'] as const)[pick(3)] },
        { ...attack, module: b.parts[pick(b.parts.length)]?.id ?? 0 } as Command,
      ];
      const command = list[pick(pick(4) ? 7 : list.length)];
      const answer = perform(state, 0, command);
      if (answer.ok) used.add(command.type);
      for (let k = pick(12); k > 0; k--) step(state);
      const hull = state.hulls.find((h) => h.id === ship);
      if (!hull) break;
      const { attack: order, paused } = hull.combat ?? {};
      // The chase and the order belong together, and nothing of a fight gets into a plan.
      expect(hull.route.some((w) => w.kind === 'attack'), command.type).toBe(!!order && !order.manual);
      expect(hull.route.length).toBeLessThanOrEqual(MAX_ROUTE);
      expect(paused?.route.length ?? 0).toBeLessThanOrEqual(MAX_ROUTE);
      expect(paused?.route.some((w) => w.maneuver || w.kind === 'attack') ?? false).toBe(false);
      if (hull.combat) expect(Object.keys(hull.combat)).not.toEqual([]);
      if (i % 40 === 0) {
        const copy = JSON.parse(JSON.stringify(state)) as State;
        for (let k = 0; k < 20; k++) { step(copy); step(state); }
        expect(hashOf(copy)).toBe(hashOf(state));
        state = copy;
      }
    }
    expect(problems(state)).toEqual([]);
    expect([...used].sort()).toEqual(['attack', 'endAttack', 'move', 'pursue', 'resumeRoute', 'setStance', 'stop', 'undoWaypoint', 'visitDepot']);
  }
});
