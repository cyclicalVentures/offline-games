import { it, expect } from 'vitest';
import { Contact, ready, Haul, spaceFor } from '../src/games/belt-foundry/ui/controls';
import { status, roomInfo } from '../src/games/belt-foundry/ui/inspection';
import { message, newAttack, noticeText } from '../src/games/belt-foundry/ui/match';
import {
  type OwnModuleView,
  type OwnShipView,
  type RivalShipView,
  parseCommand,
} from '../src/games/belt-foundry/shared';
import { sample } from './belt-foundry-fixture';

function combat() {
  const v = structuredClone(sample),
    s = v.ships[1] as OwnShipView;
  s.modules[61] = { ...s.modules[1], type: 'cannon' };
  const rival: RivalShipView = {
    owner: 1,
    own: false,
    name: 'Rival',
    sighting: 2,
    at: 0,
    x: 196000,
    y: 0,
    heading: 0,
    pivot: s.pivot,
    radius: 4500,
    derelict: false,
    modules: { 12: { type: 'command', rot: 0, x: 2, y: 1, health: 100, running: true } },
  };
  v.ships[3] = rival;
  const c = new Contact(3, 2, 1);
  return { v, s, c, rival };
}
it('keeps a target tied to its sighting and one source ship, with no response to a stale target', () => {
  const { v, c, s, rival } = combat();
  expect(c.review(v, 1).order).toBeUndefined();
  c.module = 12;
  expect(c.review(v, 1).problem).toContain('protected');
  s.x = 178000;
  expect(c.review(v, 1).order).toEqual({ type: 'attack', ship: 1, target: 3, module: 12 });
  expect(c.review(v, 2).order).toBeUndefined();
  v.corps[1].truce = 20;
  expect(c.review(v, 1).order).toBeUndefined();
  v.corps[1].truce = null;
  delete rival.modules[12];
  expect(c.review(v, 1).order).toBeUndefined();
  rival.sighting++;
  expect(c.visible(v, 1)).toBe(false);
});
it('keeps stations and derelicts selectable without flight controls', () => {
  const { s } = combat();
  expect(ready(s)).toBe(true);
  s.derelict = true;
  expect(ready(s)).toBe(false);
  s.derelict = false;
  s.modules = { 1: s.modules[1] };
  expect(ready(s)).toBe(false);
});
it('shows actual cannon stock, operator, reservations and simultaneous independent blockers', () => {
  const { v, s } = combat();
  const m: OwnModuleView = s.modules[61];
  m.staff = { have: 1, need: 1, coming: 0 };
  m.energy = { stored: 40, capacity: 50, incoming: 0 };
  m.input = { stock: {}, want: { steel: 2 }, incoming: {} };
  for (const [supply, phrase] of [
    ['none', 'none on this ship'],
    ['coming', 'bot is bringing'],
    ['waiting', 'free bot'],
    ['noRoute', 'no way to bring it here'],
  ] as const) {
    m.status = {
      state: 'blocked',
      blockers: [{ code: 'noMaterial', have: 0, need: 1, good: 'steel', supply }],
    };
    const html = roomInfo(v, 1, 61, m);
    expect(html).toContain('1/1 staffed');
    expect(html).toContain('0 steel loaded');
    expect(html).toContain(phrase);
  }
  m.input.stock.steel = 1;
  m.energy.stored = 0;
  m.status.blockers = [
    { code: 'noEnergy', stored: 0, need: 1, supply: 'coming' },
    { code: 'noOperator', bot: 'waiting', have: 0, need: 1 },
  ];
  expect(status(m)).toContain('No energy');
  expect(status(m)).not.toContain('No steel');
  expect(status(m)).toContain('Staff 0/1');
  m.status.blockers = [{ code: 'outputFull', room: false, good: 'wire' }];
  expect(status(m)).toContain('No storage room');
});
it('sends physical transfers in both directions, never an automatic balancing rule', () => {
  const h = new Haul();
  h.peer = 4;
  h.good = 'steel';
  h.n = 5;
  expect(parseCommand(h.command(1, sample))).toEqual({ type: 'transfer', from: 1, to: 4, goods: { steel: 5 } });
  h.receive = true;
  h.peer = 'depot';
  expect(parseCommand(h.command(1, sample))).toEqual({ type: 'pickup', station: 0, ship: 1, good: 'steel', qty: 5 });
});
it('computes transferable units from permitted stacks including space already promised to bots', () => {
  const { v, s } = combat();
  const [storage, ...rest] = Object.values(s.modules).flatMap((m) => m.storage ? [m.storage] : []);
  for (const other of rest) other.allow = [];
  storage.size = 20;
  storage.stacks = [['steel', 16], ['wire', 20], null];
  storage.incoming = { steel: 2, wire: 1 };
  storage.allow = ['steel', 'wire'];
  expect(spaceFor(s, 'steel')).toBe(2);
  expect(spaceFor(s, 'wire')).toBe(19);
  expect(spaceFor(s, 'iron')).toBe(0);
  const h = new Haul();
  v.me.depot.stations[0].stock = { steel: 12 };
  h.receive = true;
  expect(h.maximum(v, 1)).toBe(2);
  storage.allow = [];
  expect(h.maximum(v, 1)).toBe(0);
});
it('reports fills separately from the unfilled portion and exact cancellation reason', () => {
  const text = message({
    id: 'x',
    seq: 1,
    tick: 0,
    ok: true,
    made: { type: 'order', order: null, filled: 5, cash: 3200, cut: 3, open: 0, why: 'budget' },
  });
  expect(text).toContain('Filled 5 · 32 cr');
  expect(text).toContain('3 unfilled. Your budget ran out.');
});

it('names both sides of a new attack from the private event only, without replaying stale toasts', () => {
  const { v, s } = combat();
  const previous = structuredClone(v);
  s.name = 'Courier';
  v.feed[512] = { tick: v.tick, code: 'attacked', ship: 1, seat: 1, urgent: true };
  const attack = newAttack(previous, v)!;
  expect(noticeText(attack, v)).toBe('Courier attacked by ' + v.corps[1].name);
  expect(newAttack(v, structuredClone(v))).toBeUndefined();
  v.tick += 300;
  expect(newAttack(previous, v)).toBeUndefined();
  delete v.ships[1];
  expect(noticeText(attack, v)).toBe('Your ship attacked by ' + v.corps[1].name);
});
