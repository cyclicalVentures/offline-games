import { describe, expect, it } from 'vitest';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { extend, runClock } from '../src/games/belt-foundry/core/colony/clock';
import { EXTRA_MINUTES, MATCH_MINUTES, ticks, type LifeView, type MatchMinutes, type PersonView } from '../src/games/belt-foundry/shared';
import { livingRoom, passengerHud, passengerSheet } from '../src/games/belt-foundry/ui/expedition/passengers';
import { incompatible, supplyPlan } from '../src/games/belt-foundry/ui/expedition/planning';
import { guide, timeLeft } from '../src/games/belt-foundry/ui/expedition/guide';
import { headline, outcome } from '../src/games/belt-foundry/ui/outcome';

const start = (minutes: MatchMinutes = 40) => newMatch({
  match: 'expedition', mode: 'colony', minutes, seed: 7,
  players: [{ name: 'Pilot', human: true }, { name: 'Engineer', human: true }],
});

describe('Colony cash deadline', () => {
  it.each(MATCH_MINUTES)('uses the %i minute host clock, including the last fraction of a second', (minutes) => {
    const state = start(minutes);
    const v = viewFor(state, 0);
    expect(timeLeft(v)).toEqual(minutes * 60);
    expect(guide(v).body).toContain('Most cash wins');
    expect(guide(v).body).not.toMatch(/warp/i);
    state.tick = v.colony!.clock.ends - 1;
    expect(timeLeft(viewFor(state, 0))).toBe(1);
  });

  it('keeps both winners, shows only cash for ranking and allows only the host to extend', () => {
    const state = start();
    state.tick = state.colony!.clock.ends;
    runClock(state, state.colony!);
    const host = viewFor(state, 0);
    expect(headline(host).title).toContain('Tie');
    const result = outcome(host, 'overall', true);
    expect(result).toContain('Extend +20 min');
    expect(result).not.toMatch(/warp|all together/i);
    expect(outcome(host, 'colony')).toContain('Delivered alive');
    expect(outcome(viewFor(state, 1), 'overall', true)).not.toContain('data-do="extend"');
    expect(outcome(host, 'overall', false)).not.toContain('data-do="extend"');
    extend(state, state.colony!);
    expect(timeLeft(viewFor(state, 0))).toBe(EXTRA_MINUTES * 60);
    state.tick += ticks(EXTRA_MINUTES * 60);
    runClock(state, state.colony!);
    expect(outcome(viewFor(state, 0), 'overall', true)).toContain('Extend +20 min');
  });
});

function deck() {
  const v = viewFor(start(), 0);
  const id = Number(Object.keys(v.ships).find((key) => v.ships[+key].own));
  const ship = v.ships[id];
  if (!ship.own) throw new Error('Missing starter ship');
  const life: LifeView = {
    taken: 1, berths: 2, people: 1, free: 1, health: 90, happiness: 72,
    air: { people: 2, reserve: 29, capacity: 30 }, food: 4, water: 0,
  };
  const person: PersonView = {
    ship: id, berth: { ship: id, module: 1, bed: 0 }, looks: 0, since: 0, until: null,
    place: { ship: id, path: [[0, 0]], start: 0 }, state: 'aboard', doing: 'queue',
    needs: [98, 72, 65, 50, 42], health: 90, happiness: 72, suit: ticks(8),
  };
  v.colony!.people = { 7: person };
  return { v, id, ship, life, person };
}

describe('Passenger controls', () => {
  it('keeps empty hulls clear and shows accessible supplies on a ship with a berth', () => {
    const { v, id, ship, life } = deck();
    expect(passengerHud(ship)).toBe('');
    expect(passengerSheet(v, id, ship)).toBeUndefined();
    ship.life = life;
    const hud = passengerHud(ship);
    expect(hud).toContain('Low · Water');
    expect(hud).toContain('Health 90%, happiness 72%');
    const detail = passengerSheet(v, id, ship, 7)!.body;
    expect(detail.match(/role="meter"/g)).toHaveLength(5);
    expect(detail).toContain('Suit air · 8s');
    ship.life.berths = 0;
    expect(passengerSheet(v, id, ship, 7)).toBeUndefined();
  });

  it('shows a room queue from the owner view only, with wait and partial barrel', () => {
    const { v, ship, id, life } = deck();
    ship.life = life;
    const room = { ...Object.values(ship.modules)[0], living: { users: [null], queue: [7, 99], wait: 6, opened: 0.5 } };
    const html = livingRoom(v, id, room);
    expect(html).toContain('2 waiting · ≈ 6s');
    expect(html).toContain('0.5');
    expect(html).toContain('person:7');
    expect(html).not.toContain('person:99');
  });

  it('warns about the wrong catalogue before loading and advises on cabins only', () => {
    const parts = [{ type: 'cabin' as const, x: 0, y: 0, rot: 0 as const }];
    expect(incompatible('warp', parts)).toContain('Cabin');
    expect(incompatible('colony', parts)).toBe('');
    expect(supplyPlan([])).toBe('');
    expect(supplyPlan(parts)).toContain('Short by 2');
  });
});
