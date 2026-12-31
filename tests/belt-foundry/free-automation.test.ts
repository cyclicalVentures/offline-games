import { describe, expect, it } from 'vitest';
import {
  buildableIn, goodsIn, isBuildableIn, parseCommand, playBy, type Command, type FabGood, type GameMode, type OwnShipView,
} from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { bag, goBy, indexOf as g } from '../../src/games/belt-foundry/core/bag';
import { cargoOf, hullsOf } from '../../src/games/belt-foundry/core/hull';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { countGift } from '../../src/games/belt-foundry/core/tally';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Automation, automationAction } from '../../src/games/belt-foundry/ui/automation';
import { prioritySteps } from '../../src/games/belt-foundry/ui/automation-state';
import { instruments } from '../../src/games/belt-foundry/ui/presentation';
import { recipesIn } from '../../src/games/belt-foundry/ui/goods';
import { along, shipAt } from './colony/people-ships';
import { at, Scene } from './scene';

const match = (mode: GameMode, recipes?: number) =>
  newMatch({ mode, recipes, seed: 7, match: 'free', players: [{ name: 'One', human: true }] });
const own = (s: State, ship: number, seat = 0) => viewFor(s, seat).ships[ship] as OwnShipView;
const jobs = (s: State, ship: number) => own(s, ship).automation!.jobs;
const run = (s: State, n: number) => { for (let i = 0; i < n; i++) step(s); };
const clean = (s: State) => expect([...problems(s), ...tallyProblems(s)]).toEqual([]);
const send = (s: State, c: Command, seat = 0) => {
  expect(parseCommand(c)).toBeTruthy();
  return perform(s, seat, c);
};
const make = (ship: number, good: FabGood, qty = 8): Command =>
  ({ type: 'automate', ship, plan: { kind: 'industry', target: 'make', good, qty } });
const mine = (ship: number, ore: 'iron' | 'carbon'): Command =>
  ({ type: 'automate', ship, plan: { kind: 'mine', ore, region: 0, to: null } });

describe.each(['warp', 'colony'] as const)('free automation in %s', mode => {
  it('has no NIU or Automation Core anywhere in a new match', () => {
    const s = match(mode);
    const h = shipAt(s, 0, along(['command', 'quarters', 'reactor', 'largeStorage', 'fab3']),
      { steel: 20, wire: 20, wafer: 20, control: 20, stellium: 20 });
    goBy(s);
    expect(goodsIn(mode)).not.toContain('niu');
    expect(goodsIn(mode)).toContain('powerAssembly');
    expect(isBuildableIn(mode, 'automationCore')).toBe(false);
    expect(buildableIn(mode)).toContain('command');
    expect(recipesIn(mode).map(r => r.good)).not.toContain('niu');
    expect(instruments(viewFor(s, 0)).map(i => i.id)).toEqual([...goodsIn(mode)]);
    const module = h.parts.find(p => p.fab)!.id;
    expect(send(s, { type: 'setRecipe', ship: h.id, module, good: 'niu', limit: null })).toMatchObject({ ok: false, code: 'notInMode' });
    expect(send(s, make(h.id, 'niu', 1))).toMatchObject({ ok: false, code: 'notInMode' });
    run(s, 700);
    expect(s.accounts.reduce((n, a) => n + a.stock.reduce((m, b) => m + b[g.niu], 0), 0)).toBe(0);
    expect(s.books[g.niu].trades).toEqual([]);
    expect(s.freight.trips.flatMap(t => t.loads).some(l => l.good === g.niu)).toBe(false);
    clean(s);
  });

  it('refuses to add a core and keeps every other room', () => {
    const scene = new Scene({ mode });
    const h = scene.ship(undefined, { cargo: { steel: 20, wire: 8 } });
    expect(scene.add(h, at('automationCore', 3, 1))).toMatchObject({ ok: false, code: 'notInMode' });
  });

  it('runs more than two production jobs side by side on real crew, power and stock', () => {
    const s = match(mode);
    const h = shipAt(s, 0, along(['command', 'quarters', 'reactor', 'largeStorage', 'fab1', 'fab1', 'fab1']),
      { copper: 8, iron: 12, carbon: 4, ice: 8 });
    for (const good of ['wire', 'steel', 'coolant'] as const) expect(send(s, make(h.id, good, 6))).toMatchObject({ ok: true });
    let most = 0;
    for (let i = 0; i < 1500 && !jobs(s, h.id).every(j => j.status === 'done'); i++) {
      step(s);
      most = Math.max(most, own(s, h.id).automation!.used);
    }
    expect(most).toBe(3);
    expect(jobs(s, h.id).map(j => j.status)).toEqual(['done', 'done', 'done']);
    clean(s);
  }, 30_000);

  it.each([false, true])('needs a crew for the job, staffed %s', staffed => {
    const scene = new Scene({ mode }), s = scene.state;
    // Too far away to borrow the starter's bots.
    const rooms = along(['command', ...(staffed ? ['quarters' as const] : []), 'reactor', 'largeStorage', 'fab1']);
    const h = scene.ship(rooms, { dy: 900, cargo: { copper: 8 } });
    // The scene enters the cargo in the ledger. The company's own count needs it too.
    countGift(s.corps[0], bag({ copper: 8 }));
    const { fab } = scene.part(h, 'fab1');
    expect(send(s, make(h.id, 'wire'))).toMatchObject({ ok: true });
    let ran = false;
    for (let i = 0; i < 600; i++) {
      step(s);
      ran ||= !!fab!.left;
    }
    const [job] = jobs(s, h.id);
    // Neutral factories share the global ledger, so look at this ship and its company only.
    const made = { ran, aboard: cargoOf(h)[g.wire], tally: s.corps[0].tally!.made[g.wire], progress: job.progress };
    expect(made).toEqual(staffed ? { ran: true, aboard: 8, tally: 8, progress: 8 } : { ran: false, aboard: 0, tally: 0, progress: 0 });
    expect(cargoOf(h)[g.copper]).toBe(staffed ? 4 : 8);
    if (staffed) expect(job.status).toBe('done');
    else expect(['noCore', 'corePower', 'working', 'done']).not.toContain(job.status);
    clean(s);
  });

  it('mines with the starter, one flight at a time', () => {
    const s = match(mode), ship = s.hulls[0].id;
    expect(s.hulls[0].parts.some(p => p.type === 'automationCore')).toBe(false);
    expect(send(s, mine(ship, 'iron'))).toMatchObject({ ok: true });
    expect(send(s, mine(ship, 'carbon'))).toMatchObject({ ok: true });
    let drilled = false;
    for (let i = 0; i < 1500 && !drilled; i++) {
      step(s);
      const active = jobs(s, ship).filter(j => j.active);
      expect(active.length).toBeLessThanOrEqual(1);
      drilled = active.some(j => j.status === 'mining');
    }
    expect(drilled).toBe(true);
    expect(jobs(s, ship).filter(j => !j.active).map(j => j.status)).toEqual(['queued']);
    clean(s);
  }, 30_000);

  it('opens the panel unlocked, without a word about cores or slots', () => {
    const s = match(mode), ship = s.hulls[0].id;
    step(s);
    const v = viewFor(s, 0), mineShip = own(s, ship);
    expect(automationAction(mineShip)).toContain('data-locked="false"');
    const panel = new Automation(v, ship);
    const html = panel.html(v, mineShip, false);
    expect(html).not.toMatch(/Automation Core|slot|NIU|disabled>\s*<div class="auto-queue|auto-unlock/i);
    const command = panel.act(v, mineShip, 'auto', 'submit', '')!;
    expect(command).toMatchObject({ type: 'automate', ship });
    expect(send(s, command)).toMatchObject({ ok: true });
  });

  it('keeps finished batches out of the active list through a guest reconnect', async () => {
    const table = openTable();
    let ship = 0;
    await table.start({ mode, rivals: 0 }, state => {
      ship = shipAt(state, 1, along(['command', 'quarters', 'reactor', 'largeStorage', 'fab1']),
        { copper: 8, steel: 8 }, 1).id;
      const commands: Command[] = [
        { type: 'automate', ship, plan: { kind: 'industry', target: 'maintain', good: 'steel', qty: 2 } },
        make(ship, 'wire', 8),
        make(ship, 'coolant', 6),
        { type: 'produce', ship, good: 'polymer', qty: 12, kind: 'make' },
      ];
      for (const c of commands) expect(send(state, c, 1)).toMatchObject({ ok: true });
    });
    await table.advance(400);
    const checkList = () => {
      const v = table.guest.view!, s = v.ships[ship] as OwnShipView;
      expect(s.automation!.jobs.map(j => j.status)).toEqual(['stocked', 'done', 'inputs']);
      const manager = new Automation(v, ship, '2');
      const html = manager.html(v, s, false);
      expect(html).toContain('Jobs 3');
      expect(prioritySteps(s, 1, 'down')).toBe(2);
      expect(prioritySteps(s, 3, 'up')).toBe(2);
      expect(prioritySteps(s, 3, 'down')).toBe(0);
      expect(html).toContain('Stock target met');
      expect(html).toContain('Waiting for materials');
      expect(html).not.toMatch(/auto:job:2|Make Wire|auto:cancel:2|autoGoal-2/);
      expect(html.match(/data-do="autoWork:pause:/g)).toHaveLength(1);
      expect(manager.act(v, s, 'auto', 'cancel', '2')).toBeUndefined();
      expect(manager.act(v, s, 'autoWork', 'pause', '3')).toBeUndefined();
      expect(manager.act(v, s, 'autoWork', 'pause', '4')).toEqual({ type: 'productionOrder', ship, order: 4, action: 'pause' });
      expect(manager.act(v, s, 'auto', 'pause', '3')).toEqual({ type: 'automationJob', ship, job: 3, action: 'pause' });
      expect(s.automation!.jobs).toHaveLength(3);
    };
    checkList();
    await table.guest.close();
    await table.advance(3);
    await table.reopenGuest();
    await table.pair();
    await table.advance(5);
    checkList();
  }, 30_000);

  it('finishes a saved core match under core rules, journal included', async () => {
    const s = match(mode, 2);
    const equipped = shipAt(s, 0, along(['command', 'quarters', 'automationCore', 'reactor', 'fab1', 'largeStorage']), { copper: 20 });
    const plain = s.hulls[0].id;
    expect(send(s, make(equipped.id, 'wire'))).toMatchObject({ ok: true });
    expect(send(s, mine(plain, 'iron'))).toMatchObject({ ok: true });
    run(s, 60);
    const checkpoint = { state: JSON.stringify(s), tick: s.tick, after: 0, seats: [{ last: 0, receipts: [] }], rules: RULES };
    run(s, 90);
    const journal = [{ n: 1, tick: s.tick, action: null }];
    expect(goesBack({ checkpoint, journal })).toBe(0);
    const store = new MemoryStore();
    await store.commit(s.match, { checkpoint, journal,
      slot: { match: s.match, mode: 'solo', title: '', phase: 'playing', tick: s.tick, updated: 0, names: ['One'], devices: [] } });
    // Another, newer match was on screen before this one is opened.
    playBy();
    const { state } = await Authority.restore(store, s.match);
    expect(hashOf(state)).toEqual(hashOf(s));
    expect(own(state, plain).automation).toMatchObject({ slots: 0, jobs: [{ status: 'noCore', active: false }] });
    expect(own(state, equipped.id).automation).toMatchObject({ cores: 1, slots: 2 });
    expect(goodsIn(mode)).toContain('niu');
    clean(state);
  });
});

it('lets a guest automate a ship without a core and keeps the jobs private', async () => {
  const table = openTable();
  let s!: State;
  await table.start({ mode: 'warp', rivals: 0 }, state => { s = state; });
  const ship = hullsOf(s, 1)[0].id;
  const sent = table.guest.send(mine(ship, 'iron'));
  await table.advance(10);
  expect(await sent).toMatchObject({ ok: true });
  await table.advance(20);
  expect((table.guest.view!.ships[ship] as OwnShipView).automation).toMatchObject({ cores: 0, jobs: [{ active: true }] });
  expect((table.host.view!.ships[ship] as OwnShipView | undefined)?.automation).toBeUndefined();
});
