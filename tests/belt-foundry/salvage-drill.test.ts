import { describe, expect, it } from 'vitest';
import { CELL } from '../../src/games/belt-foundry/shared';
import { movementView, runMovement } from '../../src/games/belt-foundry/core/automation-movement';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { muzzle } from '../../src/games/belt-foundry/core/hull';
import { makeWreck, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { withSalvage59 } from '../../src/games/belt-foundry/core/salvage';
import { discover } from '../../src/games/belt-foundry/core/sight';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, goesBack } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Scene, g } from './scene';

function field(mode: 'warp' | 'colony') {
  const scene = new Scene({ mode, players: 2 });
  const s = scene.state, h = scene.hull(), part = scene.part(h, 'drill');
  const { x, y } = s.world.zones[0];
  Object.assign(h, { x, y, heading: 0, collect: true });
  const from = muzzle(h, part);
  function add(dx: number, dy: number, what: 'iron' | 'wire' | 'none' = 'iron') {
    const stock = what === 'none' ? {} : { [what]: 3 };
    const cells = Array.from({ length: 6 }, (_, i) =>
      ({ x: i % 3, y: Math.floor(i / 3), stock: bag(stock) }));
    const rock = makeWreck(s.nextBody++, cells, { ...h, x: from.x + dx * CELL, y: from.y + dy * CELL },
      { x: 1.5 * CELL, y: CELL });
    s.rocks.push(rock);
    pour(s.ledger.start, oreIn(rock));
    discover(s, s.corps[0], rock, true);
    return rock;
  }
  return { scene, s, h, part, add };
}

describe.each(['warp', 'colony'] as const)('%s salvage without a Mine tap', mode => {
  it('cuts through actual staffing, power and collection and resumes in the middle of a cut', () => {
    const { scene, h, s, add, part } = field(mode);
    const far = add(40, 0), spent = add(4, -4, 'none'), rock = add(9, 2, 'wire');
    const before = scene.stock(h, 'wire');
    scene.until(() => part.dig?.done, 140);
    expect(part.dig?.rock).toBe(rock.id);
    const resumed = JSON.parse(JSON.stringify(s));
    const ticks = scene.until(() => scene.stock(h, 'wire') > before, 300);
    for (let t = 0; t < ticks; ++t) step(resumed);
    expect(hashOf(s)).toBe(hashOf(resumed));
    expect(h.route).toEqual([]);
    expect([far.revision, spent.revision]).toEqual([1, 1]);
    expect(scene.stock(h, 'wire') - before).toBeLessThanOrEqual(18);
    scene.check();
  });
  it('selects salvage before a competing face, then honors the explicit target and leaves pickup off', () => {
    const { scene, s, h, add, part } = field(mode);
    const front = add(6, -3), scrap = add(10, 4, 'wire');
    front.kind = 'asteroid';
    scene.ok({ type: 'setCollect', ship: h.id, on: false });
    scene.run(4);
    expect(part.dig?.rock).toBe(scrap.id);
    scene.ok({ type: 'mine', rock: front.id, ship: h.id, queue: false });
    scene.run(5);
    expect(part.dig?.rock).toBe(front.id);
    scene.until(() => s.piles.some(p => p.good === g('iron')), 300);
    expect(h.collect).toBe(false);
    expect(s.corps[0].bots.some(b => b.job?.task === 'collect')).toBe(false);
    expect(scrap.revision).toBe(1);
  });
  it('allows a mining assignment only for visible, stocked, unboardable wrecks in its region', () => {
    const { s, h, add } = field(mode);
    const rock = add(10, 0);
    const f = s.corps[0].finds.find(f => f.rock === rock.id)!;
    const job = { id: 1, plan: { kind: 'mine', region: 0, ore: 'iron' } } as const;
    const decide = () => movementView(s, h, job).status;
    expect(withSalvage59(decide)).toBe('noOre');
    f.live = false;
    expect(decide()).toBe('noOre');
    f.live = true;
    rock.ship = { owner: 1, name: 'Claim', dx: 0, dy: 0, parts: [], plans: [] };
    expect(decide()).toBe('noOre');
    delete rock.ship;
    runMovement(s, h, job);
    expect(h.route[0]).toMatchObject({ kind: 'mine', target: rock.id });
  });
  it('keeps the prior targeting decision during 29.59 journal replay', async () => {
    const { s, add, part } = field(mode);
    const first = add(6, -3);
    first.kind = 'asteroid';
    add(10, 4, 'wire');
    const store = new MemoryStore(), match = s.match;
    const host = new Authority(s, s.corps.map(() => ({ last: 0, receipts: [] })),
      { match, phase: 'playing', tick: 0, title: '', mode: 'solo', names: ['Pilot'], updated: 0, devices: [] }, store);
    await host.flush(true);
    withSalvage59(() => { for (let i = 0; i < 10; i++) host.tick(); });
    expect(part.dig?.rock).toBe(first.id);
    await host.flush();
    const row = (await store.load(match))!;
    row.checkpoint!.rules = '29.59';
    await store.commit(match, { checkpoint: row.checkpoint! });
    expect(goesBack(row)).toBe(0);
    const back = await Authority.restore(store, match);
    expect(hashOf(back.state)).toBe(hashOf(s));
  });
});
