import { describe, expect, it } from 'vitest';
import { CELL, COMMAND_CYCLE, GOODS, STARTER, TICK_RATE, isShut, parseCommand, type Command, type GameMode, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { stationBy } from '../../src/games/belt-foundry/core/claims';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, defOf, partCentre, planOf, sound } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { cellUnder, goTo } from '../../src/games/belt-foundry/core/moves';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { portsOf, withPorts44 } from '../../src/games/belt-foundry/core/ports';
import { piloted } from '../../src/games/belt-foundry/core/staff';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { Hull, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { Scene, at } from './scene';
import { Authority, RULES, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { AirlockHelp } from '../../src/games/belt-foundry/ui/airlock';
import { colonyMatch, pass } from './colony/fixture';
import { EXPRESS, park, serve, shipAt, waiting } from './colony/people-ships';

const send = (s: State, command: Command) => expect(perform(s, 0, parseCommand(command)!)).toMatchObject({ ok: true });
const check = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const own = (s: State, h: Hull) => viewFor(s, 0).ships[h.id] as OwnShipView;
const dock = (mode: GameMode, legacy = false) => {
  const s = newMatch({ mode, match: 'hatch', seed: 7, minutes: 50, players: [{ name: 'Player', human: true }] });
  if (legacy) {
    s.project.prices = mode === 'warp' ? 6 : 7;
    s.project.recipes = 1;
  }
  const h = s.hulls[0];
  park(s, h, 0);
  send(s, { type: 'setCollect', ship: h.id, on: false });
  pass(s, 20);
  return { s, h };
};
function breakLock(s: State, h: Hull) {
  const [lock] = planOf(h).airlocks;
  hurt(s, h, lock, 1000, partCentre(h, lock));
  send(s, { type: 'cancelRefit', ship: h.id });
}
async function restore(s: State, rules = RULES, ticks = 0) {
  const { match, tick } = s;
  const store = new MemoryStore();
  await store.commit(match, {
    slot: { match, tick, mode: 'solo', phase: 'playing', title: '', names: ['Player'], devices: [], updated: 0 },
    checkpoint: { rules, tick, state: JSON.stringify(rules === '21.44' ? { ...s, schema: 21 } : s), after: 0, seats: [{ last: 0, receipts: [] }] },
    journal: ticks ? [{ n: 1, action: null, tick: tick + ticks }] : [],
  });
  expect(goesBack((await store.load(match))!)).toBe(0);
  return Authority.restore(store, match);
}

describe.each(['warp', 'colony'] as const)('%s Command hatch', mode => {
  it('carries real starting goods in both directions and resumes the same queue halfway through a cycle', async () => {
    const { s, h } = dock(mode);
    const ship = h.id, corp = s.corps[0], goods = { steel: 8, wire: 4, wafer: 2 };
    const before = cargoOf(h);
    expect(portsOf(h, s).map(p => p.part.type)).toEqual(['airlock']);
    breakLock(s, h);
    expect(stationBy(s, h)).toBe(0);
    expect(isShut(own(s, h))).toBe(false);
    expect(portsOf(h, s, 'passenger')).toHaveLength(0);
    send(s, { type: 'unload', station: 0, loads: [{ ship, goods }] });
    const crossings: number[] = [];
    let resumed: Authority | undefined;
    let back = false;
    for (let i = 0; i < 1600; i++) {
      const was = corp.bots.map(b => b.at);
      const port = portsOf(h, s)[0];
      step(s);
      resumed?.tick();
      corp.bots.forEach((bot, j) => {
        const a = was[j], b = bot.at;
        if ((a.on === 'hull') === (b.on === 'hull')) return;
        expect(port.part.type).toBe('command');
        if (a.on === 'hull' && b.on === 'space') {
          expect(cellUnder(a)).toBe(port.cell);
          expect(Math.hypot(b.from.x - port.at.x, b.from.y - port.at.y)).toBeLessThan(1);
        } else if (a.on === 'space' && b.on === 'hull') {
          expect(cellUnder(b)).toBe(port.cell);
          expect(Math.hypot(a.x - port.at.x, a.y - port.at.y)).toBeLessThanOrEqual(CELL / 2);
        } else throw Error('Skipped space');
        expect(h.commandReady).toBe(s.tick + 5 * TICK_RATE);
        expect(s.tick - (crossings.at(-1) ?? -Infinity)).toBeGreaterThanOrEqual(50);
        crossings.push(s.tick);
      });
      if (crossings.length && s.tick === crossings[0] + 19) {
        expect(corp.transfers.length).toBeGreaterThan(0);
        expect(own(s, h).emergency).toMatchObject({ ready: crossings[0] + COMMAND_CYCLE });
        expect(new AirlockHelp().panel(viewFor(s, 0), ship)).toContain('Next crossing in 4s');
        resumed = await restore(s);
        expect(hashOf(resumed.state)).toBe(hashOf(s));
      }
      if (corp.transfers.length || corp.bots.some(b => b.at.on !== 'hull')) continue;
      if (back) break;
      for (const [g, n] of Object.entries(goods))
        expect(s.accounts[0].stock[0][GOODS.indexOf(g as keyof typeof goods)]).toBe(n);
      check(s);
      expect(resumed).toBeDefined();
      expect(hashOf(resumed!.state)).toBe(hashOf(s));
      const cmd = { type: 'transfer', from: 'depot', to: ship, goods } as const;
      send(s, cmd);
      send(resumed!.state, cmd);
      back = true;
    }
    expect(back).toBe(true);
    expect(corp.transfers).toHaveLength(0);
    expect(crossings.length).toBeGreaterThanOrEqual(8);
    expect(crossings[1] - crossings[0]).toBe(50);
    expect(cargoOf(h)).toEqual(before);
    expect(hashOf(resumed!.state)).toBe(hashOf(s));
    check(s);
  });

  it('replays the last .19 ticks with the old doors then admits new bot jobs', async () => {
    const { s, h } = dock(mode, true);
    breakLock(s, h);
    send(s, { type: 'setCollect', ship: h.id, on: true });
    const host = await restore(s, '21.44', 110);
    withPorts44(() => pass(s, 110));
    expect(hashOf(host.state)).toBe(hashOf(s));
    expect(s.piles.length).toBeGreaterThan(0);
    expect(h.commandReady).toBeUndefined();
    for (let t = 0; t < 700 && host.state.piles.length; t++) host.tick();
    expect(host.state.hulls[0].commandReady).toBeGreaterThan(130);
    expect(host.state.piles).toHaveLength(0);
    check(host.state);
  });
});

it('keeps people out of Command even when the normal door is lost after a boarding call', () => {
  const s = colonyMatch();
  const h = shipAt(s, 0, EXPRESS, { water: 10, food: 10 });
  const ship = h.id;
  serve(s, h);
  const [one, two] = waiting(s, 2);
  pass(s, 5);
  send(s, { type: 'board', ship, count: 1 });
  pass(s, 150);
  expect(one.at.on).toBe('hull');
  send(s, { type: 'board', ship, count: 1 });
  pass(s, 7);
  expect(two.at.on).toBe('space');
  breakLock(s, h);
  expect(own(s, h).emergency).toBeDefined();
  expect(stationBy(s, h)).toBe(0);
  expect(stationBy(s, h, 'passenger')).toBeNull();
  pass(s, 100);
  expect(two.at.on).toBe('exchange');
  expect(perform(s, 0, { type: 'board', ship, count: 1 }).ok).toBe(false);
  park(s, h, s.colony!.station);
  expect(perform(s, 0, { type: 'disembark', ship, people: null, least: null }).ok).toBe(false);
  expect(one.at.on).toBe('hull');
  expect(s.colony!.people.tallies[0]).toMatchObject({ boarded: 1, delivered: 0 });
  check(s);
});

it('uses fast normal traffic first, brings the missing repair steel from the depot, and switches back immediately', () => {
  const { s, h } = dock('warp');
  const ship = h.id, [lock] = planOf(h).airlocks, [command] = planOf(h).commands;
  const steel = cargoOf(h)[GOODS.indexOf('steel')];
  send(s, { type: 'unload', station: 0, loads: [{ ship, goods: { steel } }] });
  const bots = s.corps[0].bots;
  const exits: number[] = [];
  for (let t = 0; t < 1800 && (s.corps[0].transfers.length || bots.some(b => b.at.on !== 'hull')); ++t) {
    const was = bots.map(b => b.at.on);
    step(s);
    bots.forEach((b, i) => {
      if (was[i] === 'hull' && b.at.on === 'space') exits.push(s.tick);
    });
  }
  expect(exits.length).toBeGreaterThan(10);
  expect(exits[1] - exits[0]).toBeLessThan(50);
  expect(h.commandReady).toBeUndefined();
  expect(s.accounts[0].stock[0][GOODS.indexOf('steel')]).toBe(steel);
  hurt(s, h, lock, 85, partCentre(h, lock));
  expect(sound(lock)).toBe(false);
  let carried = false;
  for (let i = 0; i < 600 && lock.hp < defOf(lock).integrity; i++) {
    step(s);
    carried ||= bots.some(b => b.job?.task === 'repair' && !!b.n && b.at.on === 'space');
    if (sound(lock)) expect(portsOf(h, s).map(p => p.part.id)).toEqual([lock.id]);
  }
  expect(carried).toBe(true);
  expect(lock.hp).toBe(defOf(lock).integrity);
  expect(s.accounts[0].stock[0][GOODS.indexOf('steel')]).toBe(steel - 3);
  expect(own(s, h).emergency).toBeUndefined();
  expect(command.energy).toBeGreaterThan(0);
  check(s);
});

it('tracks a moving, turning Command while a bot returns with loose cargo', () => {
  const { s, h } = dock('warp');
  breakLock(s, h);
  const ship = h.id;
  send(s, { type: 'jettison', ship, goods: { wire: 5 } });
  send(s, { type: 'setCollect', ship, on: true });
  for (let i = 0; i < 120 && !h.commandReady; ++i) step(s);
  expect(h.commandReady).toBeDefined();
  const initial = portsOf(h, s)[0].at;
  send(s, { type: 'move', ship, x: h.x, y: h.y + 18 * CELL, heading: 16384, queue: false });
  let landed = false;
  for (let t = 0; t < 750 && !landed; ++t) {
    const old = s.corps[0].bots.map(b => b.at);
    step(s);
    s.corps[0].bots.forEach((bot, i) => {
      const from = old[i];
      if (from.on !== 'space' || bot.at.on !== 'hull' || bot.good !== GOODS.indexOf('wire')) return;
      const port = portsOf(h, s)[0];
      expect(Math.hypot(port.at.x - from.x, port.at.y - from.y)).toBeLessThanOrEqual(CELL / 2);
      expect(Math.hypot(port.at.x - initial.x, port.at.y - initial.y)).toBeGreaterThan(CELL / 2);
      expect(piloted(s, h)).toBe(true);
      landed = true;
    });
  }
  expect(landed).toBe(true);
  check(s);
});

it('rejects an enclosed pocket, an isolated Command and one below working health', () => {
  for (const problem of ['pocket', 'cut', 'broken'] as const) {
    const scene = new Scene();
    const roof = [at('plating', -2, -3), at('plating', -2, -4), at('plating', 1, -3), at('plating', -1, -4), at('plating', 0, -4)];
    const h = scene.ship([...STARTER.modules, ...(problem === 'pocket' ? roof : [])]);
    const s = scene.state;
    breakLock(s, h);
    if (problem === 'cut') {
      for (const p of h.parts.filter(p => p.type === 'corridor' && [0, -1].includes(p.y) && [-1, 0, 1].includes(p.x)))
        if (h.parts.includes(p)) hurt(s, h, p, 1000, partCentre(h, p));
    }
    const command = planOf(h).commands[0];
    expect(command).toBeDefined();
    if (problem === 'broken') hurt(s, h, command, 170, partCentre(h, command));
    expect(portsOf(h, s), problem).toEqual([]);
    expect(isShut(scene.own(h)), problem).toBe(true);
    const bot = s.corps[0].bots.find(b => b.home === h.id)!;
    expect(goTo(s, bot, { station: 0 })).toBe('stuck');
    expect(h.commandReady).toBeUndefined();
    if (problem === 'pocket') {
      const cover = scene.part(h, 'plating');
      hurt(s, h, cover, 1000, partCentre(h, cover));
      expect(portsOf(h, s).map(p => p.part.type)).toEqual(['command']);
      expect(isShut(scene.own(h))).toBe(false);
    }
    scene.check();
  }
});

it('sees outside blockers and checks the new world position after turning', () => {
  const scene = new Scene();
  const h = scene.hull(), s = scene.state;
  breakLock(s, h);
  const first = portsOf(h, s)[0];
  const cover = scene.ship([at('plating', 0, 0)]);
  Object.assign(cover, first.at);
  const other = portsOf(h, s)[0];
  expect(other.cell).not.toBe(first.cell);
  Object.assign(scene.ship([at('plating', 0, 0)]), other.at);
  expect(portsOf(h, s)).toEqual([]);
  h.heading = (h.heading + 32768) % 65536;
  expect(portsOf(h, s)).toHaveLength(1);
  scene.check();
});

it('projects the busy hatch only to its owner and accepts a real guest order', async () => {
  const table = openTable();
  let id = 0, live!: State;
  await table.start({ mode: 'colony', rivals: 0, seed: 7 }, s => {
    live = s;
    const h = s.hulls.find(x => x.owner === 1)!;
    id = h.id;
    park(s, h, 0);
    park(s, s.hulls[0], 0);
    s.hulls[0].y += 25 * CELL;
    const [lock] = planOf(h).airlocks;
    hurt(s, h, lock, 1000, partCentre(h, lock));
    expect(perform(s, 1, { type: 'cancelRefit', ship: id }).ok).toBe(true);
    expect(perform(s, 1, { type: 'setCollect', ship: id, on: false }).ok).toBe(true);
  });
  const receipt = table.guest.send({ type: 'transfer', from: id, to: 'depot', goods: { wire: 8 } });
  await table.advance(15);
  expect(await receipt).toMatchObject({ ok: true });
  const busy = () => (table.guest.view!.ships[id] as OwnShipView).emergency?.ready ?? 0;
  for (let i = 0; i < 100 && !busy(); ++i) await table.advance(1);
  expect(busy()).toBeGreaterThan(table.guest.view!.tick);
  const help = new AirlockHelp();
  expect(help.panel(table.guest.view!, id)).toContain('Passengers need a normal airlock');
  expect(help.reminder(table.guest.view!, id, true)).toContain('Command');
  expect(help.reminder(table.guest.view!, id, true)).toBeUndefined();
  expect(table.host.view!.ships[id]).toMatchObject({ own: false });
  expect(table.host.view!.ships[id]).not.toHaveProperty('emergency');
  expect(help.panel(table.host.view!, id)).toBe('');
  table.host.askPause();
  await table.advance(10);
  const stopped = [live.tick, busy()];
  await table.advance(60);
  expect([live.tick, busy()]).toEqual(stopped);
  table.host.resume();
  table.guest.resume();
  await table.advance(420);
  expect(live.accounts[1].stock[0][GOODS.indexOf('wire')]).toBe(8);
  check(live);
}, 30000);
