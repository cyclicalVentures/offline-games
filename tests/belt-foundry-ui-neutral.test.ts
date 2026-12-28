/** Freighters, factory ships of nobody, goods on the way, and a fabricator that gets ready for another recipe. */
import { describe, expect, it } from 'vitest';
import { GOOD_INFO, TICK_RATE, type Good, type OwnModuleView, type View } from '../src/games/belt-foundry/shared';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { viewFor } from '../src/games/belt-foundry/core/seat';
import { countdown, factoryInfo, freighterInfo, onTheWay, placeOf, type Load, type Trip } from '../src/games/belt-foundry/ui/freight';
import { goodPage } from '../src/games/belt-foundry/ui/goods';
import { roomInfo } from '../src/games/belt-foundry/ui/inspection';
import type { Works } from '../src/games/belt-foundry/ui/neutral';
import { signsOf } from '../src/games/belt-foundry/ui/signs';

import { MAP } from '../src/games/belt-foundry/core/rules';

// Preserve the original opposing routes for saved games. Three-way paths are covered in three-depots.test.ts.
const v = viewFor(newMatch({ match: 'm', seed: 5, practice: false, players: Array.from({ length: 4 }, (_, i) => ({ name: 'P' + i, human: true })) }, { ...MAP, stations: { ...MAP.stations!, three: false } }), 0);
v.tick = 1000;
const [a, b] = v.map.stations;
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const far = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

describe('a freighter', () => {
  const there: Trip = { from: 0, to: 1, left: 1000, due: 2000 },
    back: Trip = { from: 1, to: 0, left: 1000, due: 2000 };
  it('flies from station to station around the middle, forwards, and passes another one on the other side', () => {
    const [begin, end] = [1000, 2000].map((tick) => placeOf(there, v.map, tick));
    for (const [place, station] of [[begin, a], [end, b]] as const) {
      expect(far(place, station), 'beside it').toBeGreaterThan(station.radius);
      expect(far(place, station)).toBeLessThan(station.radius + 12000);
    }
    // It stays there when it is late, and while it is loading.
    expect(placeOf(there, v.map, 2100)).toEqual(end);
    expect(placeOf(there, v.map, 900)).toEqual(begin);
    let last = placeOf(there, v.map, 1000);
    for (let tick = 1010; tick <= 2000; tick += 10) {
      const now = placeOf(there, v.map, tick);
      const turn = Math.atan2(now.y - last.y, now.x - last.x) - last.angle;
      expect(Math.cos(turn), 'nose first').toBeGreaterThan(0.97);
      expect(Math.hypot(now.x, now.y)).toBeGreaterThan(v.map.quasar!.radius);
      last = now;
    }
    expect(far(placeOf(there, v.map, 1500), placeOf(back, v.map, 1500))).toBeGreaterThan(far(a, b) / 2);
  });
  it('says where it goes, how long that takes, and that nobody can attack it', () => {
    const said = freighterInfo(v, there);
    expect(text(said)).toContain('Depot 1 to Depot 2 1:40');
    expect(text(said)).toContain('Nobody can attack it.');
    expect(said).not.toContain('data-do=');
    expect(text(said)).not.toContain('loading');
    expect(text(freighterInfo(v, { ...there, left: 1200 }))).toContain('It is still loading. It leaves in 0:20.');
  });
});

describe('goods on the way', () => {
  const load = (good: Good, qty: number, to: number, due: number): Load => ({ good, qty, to, due });
  const mine: View = structuredClone(v);
  Object.assign(mine.me, { freight: { 7: load('steel', 20, 1, 1000 + 84 * TICK_RATE), 8: load('motor', 4, 0, 1001), 9: load('wire', 12, 0, 990) } });
  it('says what, how many, where to and how long, the next one first, then that it is ready', () => {
    expect(text(onTheWay(mine))).toBe('On the way 12 wire Ready at Depot 1 4 motor to Depot 1 0:01 20 steel to Depot 2 1:24');
    expect(text(onTheWay(mine, 1))).toBe('On the way 20 steel to Depot 2 1:24');
    expect(onTheWay(v)).toBe('');
  });
  it('the page of a good says it too, apart from what is there', () => {
    const page = text(goodPage(mine, 'steel', 1));
    expect(page).toContain('On the way to Depot 2 20');
    expect(text(goodPage(mine, 'ice', 1))).not.toContain('On the way');
    // It is ready, so it lies in the depot and is counted there.
    const there = structuredClone(mine);
    there.me.freight![7].ready = true;
    expect(text(goodPage(there, 'steel', 1))).not.toContain('On the way');
  });
  it('a freighter tells what of it is yours', () => {
    expect(text(freighterInfo(mine, { from: 0, to: 1, left: 900, due: 1000 + 84 * TICK_RATE }))).toContain('Yours on board 20 steel');
    expect(text(freighterInfo(mine, { from: 0, to: 1, left: 900, due: 1500 }))).not.toContain('Yours');
  });
  it('counts down in whole seconds and is at zero only once it is over', () => {
    expect([601, 600, 591, 10, 1, 0, -5].map((left) => countdown(1000 + left, 1000))).toEqual(['1:01', '1:00', '1:00', '0:01', '0:01', '0:00', '0:00']);
  });
});

it('a factory ship says who it is, where it trades and what it makes, and offers no attack', () => {
  const works: Works = { name: 'Halden Works', x: b.x + 50000, y: b.y, heading: 0, radius: 9000, makes: ['steel', 'truss'] };
  const seen = structuredClone(v);
  Object.assign(seen.market.iron, { bids: [[725, 9], [700, 4]] });
  for (const g of ['carbon', 'polymer'] as const) seen.market[g].bids = [];
  const said = factoryInfo(seen, works);
  expect(text(said)).toContain('buys and sells at Depot 2');
  for (const g of works.makes) {
    expect(said).toContain(`data-do="resource:${g}"`);
    expect(text(said)).toContain(GOOD_INFO[g].name);
  }
  // What it needs, without the steel that it makes itself, and what somebody pays for it.
  expect(text(said)).toMatch(/Needs Iron ore 7\.25 cr Carbon Polymer The price is what buyers pay/);
  expect(said.match(/resource:steel/g)).toHaveLength(1);
  expect(text(said)).toContain('Nobody can attack it.');
  expect(said).not.toMatch(/attack:|data-do="attack/);
});

describe('another recipe', () => {
  const fab = (until?: number): OwnModuleView =>
    ({
      type: 'fab1', x: 0, y: 0, rot: 0, health: 100, on: true, priority: 'medium',
      status: { state: 'ready', blockers: [] },
      fab: { good: 'steel', set: 'steel', tier: 1, limit: null, have: 0, batch: null, rate: 0, bestRate: 60, changing: until ? { until } : null },
    }) as OwnModuleView;
  const ship = +Object.keys(v.ships)[0];
  it('shows on the map how long the fabricator gets ready, and nothing afterwards', () => {
    expect(signsOf(fab(1000 + 24 * TICK_RATE), 1000)).toEqual([expect.objectContaining({ mark: 'change', note: '0:24', always: true })]);
    expect(signsOf(fab(1000), 1000)).toEqual([]);
    expect(signsOf(fab(), 1000)).toEqual([]);
  });
  it('says it in the panel instead of "Ready"', () => {
    const said = text(roomInfo(v, ship, 1, fab(1000 + 24 * TICK_RATE)));
    expect(said).toMatch(/^Getting ready for steel 0:24 It makes nothing until then\./);
    expect(text(roomInfo(v, ship, 1, fab()))).toMatch(/^Ready /);
  });
});
