import { describe, expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { step } from '../../src/games/belt-foundry/core/step';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { handlingOf, TICK_RATE, type GameMode, type OwnShipView, type View } from '../../src/games/belt-foundry/shared';
import { FleetAttention } from '../../src/games/belt-foundry/ui/fleet-attention';
import { warpReadiness } from '../../src/games/belt-foundry/ui/controls';
import { arrivalCheck, scoreGap } from '../../src/games/belt-foundry/ui/expedition/guide';
import { along, EXPRESS, serve, shipAt, waiting } from './colony/people-ships';
import { colonyMatch, pass } from './colony/fixture';

function setup(mode: GameMode) {
  const state = newMatch({ mode, seed: 7, match: 'choices', players: [{ name: 'A', human: true }, { name: 'B', human: true }] });
  const h = shipAt(state, 0, along(['command', 'quarters', 'automationCore', 'reactor', 'largeStorage']));
  const ship = h.id;
  expect(perform(state, 0, { type: 'automate', ship,
    plan: { kind: 'mine', region: 0, ore: 'iron', to: null } }).ok).toBe(true);
  const read = (seat = 0) => viewFor(state, seat);
  return { ship, h, state, read };
}

function settle(alerts: FleetAttention, view: View) {
  alerts.update(view);
  alerts.update({ ...view, tick: view.tick + 5 * TICK_RATE });
}

describe.each(['warp', 'colony'] as const)('%s ship exceptions', mode => {
  it('shows a persistent problem once for its owner and clears a stale tap on pause', () => {
    const { ship, state, read } = setup(mode);
    const a = new FleetAttention();
    for (let i = 0; i < 100; i++) { step(state); a.update(read()); }
    const v = read(), before = hashOf(state);
    expect(a.count).toBe(1);
    expect(a.hint(ship)).toContain('Needs a working drill');
    expect(a.rows(ship, 'Wind & Sea')).toContain('Wind &amp; Sea');
    expect(a.target(ship, 'job-1-noDrill')).toEqual({ job: 1 });
    expect(hashOf(state)).toBe(before);
    const guest = new FleetAttention();
    settle(guest, read(1));
    expect(guest.count).toBe(0);
    expect(perform(state, 0, { type: 'automationJob', ship, job: 1, action: 'pause' }).ok).toBe(true);
    a.update(read());
    expect(a.target(ship, 'job-1-noDrill')).toBeUndefined();
    expect(a.count).toBe(0);
    expect(v.tick).toBe(100);
  });

  it('distinguishes the next batch from all outstanding demand without a duplicate job row', () => {
    const { ship, read } = setup(mode);
    const a = new FleetAttention(), v = read(), s = v.ships[ship] as OwnShipView;
    s.automation!.jobs[0] = { id: 1, plan: { kind: 'industry', good: 'steel', target: 'make', qty: 60 },
      status: 'inputs', modules: [], progress: 0, paused: false, active: false, remainingMissing: { iron: 60 } };
    s.production = [{ job: 1, id: 2, status: 'inputs', paused: false, made: 0, qty: 60, kind: 'make', good: 'steel',
      aboard: 0, batches: {}, machines: [], missing: { iron: 60 }, nextMissing: { iron: 6 } }];
    settle(a, v);
    expect(a.hint(ship)).toContain('Next batch needs 6 Iron ore');
    expect(a.rows(ship, 'Yard').match(/data-do=/g)).toHaveLength(1);
  });

  it('honours simulated time, keeps routine waits quiet and groups one power outage', () => {
    const { ship, read } = setup(mode);
    const a = new FleetAttention(), v = read(), s = v.ships[ship] as OwnShipView;
    const job = s.automation!.jobs[0];
    job.status = 'noDrill';
    for (let i = 0; i < 80; i++) a.update(v);
    expect(a.count).toBe(0);
    for (const status of ['working', 'moving', 'queued', 'manualRoute', 'minCargo', 'stocked', 'cargoFull', 'sourceLow', 'done'] as const) {
      job.status = status;
      settle(a, v);
      expect(a.count).toBe(0);
    }
    job.status = 'corePower';
    s.automation!.jobs.push({ ...job, id: 2 });
    settle(a, v);
    expect(a.rows(ship, 'Test').match(/data-do=/g)).toHaveLength(1);
    expect(a.hint(ship)).toContain('Automation Core');
    a.update({ ...v, result: { tick: 0, reason: 'draw', winners: [] } });
    expect(a.count).toBe(0);
  });
});

it('links a project fault to the installed room, keeps ship totals separate and never exposes a rival', () => {
  const { state } = setup('warp');
  const a = shipAt(state, 1, along(['command', 'reactor', 'quarters', 'warpGnc']));
  const b = shipAt(state, 2, along(['command', 'reactor', 'quarters', 'manifold', 'warpCore']));
  const room = a.parts.find(p => p.type === 'warpGnc')!;
  room.on = false;
  a.name = 'Scout';
  b.name = 'Builder';
  const html = warpReadiness(viewFor(state, 0));
  expect(html).toContain('checkWarp:' + a.id + ':' + room.id);
  expect(html).toContain('Switched off');
  expect(html).toContain('same ship');
  expect(html).not.toContain('3/3 online');
  expect(warpReadiness(viewFor(state, 1))).toBe('');
});

it('counts only cash in contention, including reserved bids, and shows a real tie', () => {
  const v = viewFor(colonyMatch({ seats: 3 }), 0);
  const scores = v.colony!.scores;
  scores[0] = scores[1] = 40000;
  scores[2] = 50000;
  v.me.cashHeld = 15000;
  expect(scoreGap(v)).toBe('100 cr behind first');
  v.corps[2].conceded = true;
  expect(scoreGap(v)).toBe('Tied for first');
  scores[0] += 1;
  expect(scoreGap(v)).toBe('Leading by 0.01 cr');
});

it('quotes only living people aboard, marks missed deadlines and never spends fares on inspection', () => {
  const state = colonyMatch();
  state.tick = 12 * 600;
  const hull = shipAt(state, 0, EXPRESS, { food: 10, water: 10 });
  serve(state, hull);
  waiting(state, 2);
  expect(perform(state, 0, { type: 'board', ship: hull.id, count: 2 }).ok).toBe(true);
  pass(state, 200);
  const v = viewFor(state, 0), before = hashOf(state);
  const c = v.colony!;
  c.clock.ends = v.tick + 1;
  c.town.quotes.fares = [[24000, 2]];
  // EXPRESS has no reverse jet. The guide must not guess the trip time.
  expect(arrivalCheck(v, hull.id)).toContain('Flight time unknown');
  const starter = Object.values(v.ships).find(h => h.own)!;
  (v.ships[hull.id] as OwnShipView).handling = handlingOf(Object.values(starter.modules), 0);
  const html = arrivalCheck(v, hull.id);
  expect(html).toContain('2 aboard');
  expect(html).toContain('at current fares');
  expect(html).toContain('May miss the deadline');
  expect(html).toContain('reviewFare:' + hull.id);
  c.town.quotes.fares = [];
  expect(arrivalCheck(v, hull.id)).toContain('No funded fares');
  expect(arrivalCheck({ ...v, tick: 0 }, hull.id)).toContain('Fares open in 10:00');
  expect(arrivalCheck(viewFor(state, 1), hull.id)).toBe('');
  expect(hashOf(state)).toBe(before);
});
