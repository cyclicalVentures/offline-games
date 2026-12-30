import { describe, expect, it } from 'vitest';
import { CELL, MODULES } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { muzzle } from '../../src/games/belt-foundry/core/hull';
import { runDrill } from '../../src/games/belt-foundry/core/industry';
import { withNearest62 } from '../../src/games/belt-foundry/core/ore-path';
import { oreIn, rockCell } from '../../src/games/belt-foundry/core/rocks';
import { discover } from '../../src/games/belt-foundry/core/sight';
import type { Rock } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Authority, goesBack, RULES } from '../../src/games/belt-foundry/net/authority';
import { MemoryStore } from '../../src/games/belt-foundry/net/store';
import { Scene, at } from './scene';

function field(mode: 'warp' | 'colony', type?: 'drill' | 'bigDrill') {
  const scene = new Scene({ mode, players: 2 }), s = scene.state;
  const h = type ? scene.ship([at(type, 0, 0),
    ...Array.from({ length: MODULES[type].h }, (_, y) => at('corridor', -1, y)), at('command', -3, 0), at('thruster', -5, 0, 2)]) : scene.hull();
  const part = scene.part(h, type ?? 'drill');
  const { x, y } = s.world.zones[0];
  Object.assign(h, { x, y, heading: 0 });
  const from = muzzle(h, part);
  function add(gap: number, up: number, rows: string[]) {
    const pivot = { x: rows[0].length * CELL / 2, y: rows.length * CELL / 2 };
    const r: Rock = { id: s.nextBody++, kind: 'asteroid', rows, odd: {}, revision: 1,
      heading: 0, vx: 0, vy: 0, spin: 0, moved: 0, pivot,
      x: from.x + gap * CELL + pivot.x, y: from.y + up * CELL };
    s.rocks.push(r);
    pour(s.ledger.start, oreIn(r));
    discover(s, s.corps[0], r, true);
    return r;
  }
  if (type) {
    const hands = MODULES[type].posts!.length;
    s.corps[0].bots.forEach((bot, post) => {
      bot.job = post >= hands ? null : { task: 'operate', step: 'working', post, from: null,
        to: { hull: h.id, part: part.id }, good: null, n: 0 };
    });
    s.tick = (4 - part.id % 4) % 4;
  }
  function work(ticks: number) {
    for (let t = 0; t < ticks; ++t) {
      const before = part.energy;
      runDrill(s, h, part);
      part.energy = before;
      s.tick++;
    }
  }
  function choice() {
    const plain = add(1.5, 3, ['###', '###', '###']);
    const deep = add(2, -2.8, ['######', '####a#', '######']);
    const short = add(9, 2, ['###', '#b#', '###']);
    return { plain, deep, short };
  }
  return { s, h, part, scene, add, work, choice };
}

describe.each(['drill', 'bigDrill'] as const)('%s ore paths', type => {
  const { rock, ore } = MODULES[type].drill!;
  it('opens the one-layer path ahead of the deeper vein and unrelated face, at the existing rate', () => {
    const { part, work, choice } = field('warp', type);
    const { plain, deep, short } = choice();
    work(1);
    expect(part.dig).toMatchObject({ rock: short.id, cell: rockCell(0, 1) });
    work(rock - 1);
    expect(part.dig).toMatchObject({ rock: short.id, cell: rockCell(1, 1) });
    work(ore - 1);
    expect(short.rows[1]).toBe('.b#');
    work(1);
    expect(short.rows[1]).toBe('..#');
    expect([plain.revision, deep.revision]).toEqual([1, 1]);
    expect(part.dig?.rock).toBe(deep.id);
  });
  it('finishes a cut even when an exposed vein appears, then cleans up bare rock', () => {
    const { work, part, add } = field('colony', type);
    const one = add(7, 0, ['###', 'a##', '###']);
    work(ore - 2);
    const progress = part.dig!.done;
    const other = add(4, 2.5, ['###', 'b##', '###']);
    work(1);
    expect(part.dig!.rock).toBe(one.id);
    expect(part.dig!.done).toBeGreaterThan(progress);
    work(1);
    expect(part.dig?.rock).toBe(other.id);
    work(ore);
    expect(oreIn(one)[0] + oreIn(other)[1]).toBe(0);
    expect(part.dig?.rock).toBe(other.id);
    const before = other.revision;
    work(rock);
    expect(other.revision).toBeGreaterThan(before);
  });
  it('charges intervening cells on a separate body and only cuts the first one', () => {
    const { work, part, add } = field('warp', type);
    const wall = add(2, 0, Array(5).fill('##'));
    const vein = add(6, 0, ['###', 'a##', '###']);
    const better = add(5, 8, ['b##']);
    work(1);
    expect(part.dig?.rock).toBe(better.id);
    work(ore - 1);
    expect(part.dig?.rock).toBe(wall.id);
    expect(vein.revision).toBe(1);
    work(2 * rock);
    expect(part.dig?.rock).toBe(vein.id);
    expect(wall.rows[2]).toBe('..');
  });
  it('prices a crossing ore cell at the ore rate when comparing two paths to the ordered body', () => {
    const { scene, h, work, part, add } = field('colony', type);
    const loaded = add(3.25, 0, ['a']);
    const bare = add(5, 2.6, ['##']);
    const ordered = add(11, 2.5, ['a##', '###', '###', '###', '###', 'b##']);
    scene.ok({ type: 'mine', ship: h.id, rock: ordered.id, queue: false });
    // Both goals are on the same face. Crossing two bare cells takes less
    // time than crossing one extra ore cell, even on Drill I.
    work(1);
    expect(part.dig?.rock).toBe(bare.id);
    expect(loaded.revision).toBe(1);
  });
  it('skips an occluded vein, a rear vein and a distant vein without cutting a boardable wreck', () => {
    const { work, part, add } = field('warp', type);
    const cover = add(3, 0, ['##', 'aa', '##']);
    cover.kind = 'wreck';
    cover.ship = { owner: 1, name: 'Claim', dx: 0, dy: 0, parts: [], plans: [] };
    const behind = add(6, 0, ['###', 'a##', '###']);
    add(-8, 2, ['aaa']);
    add(24, 1, ['aaa']);
    const open = add(8, 7, ['###', '#a#', '###']);
    work(1);
    expect(part.dig?.rock).toBe(open.id);
    expect([cover.revision, behind.revision]).toEqual([1, 1]);
  });
  it('stops before a boardable wreck that drifts across the final stroke', () => {
    const { work, part, add } = field('warp', type);
    const vein = add(7, 0, ['###', 'a##', '###']);
    work(ore - 1);
    expect(part.dig?.rock).toBe(vein.id);
    const cover = add(3, 0, ['##', 'aa', '##']);
    cover.kind = 'wreck';
    cover.ship = { owner: 1, name: 'Claim', dx: 0, dy: 0, parts: [], plans: [] };
    work(6);
    expect([cover.revision, vein.revision]).toEqual([1, 1]);
    expect(part.dig).toBeNull();
  });
  it('breaks ties by body ID even if the list order changes', () => {
    const { work, part, s, add } = field('warp', type);
    const first = add(6, 3, ['a##']);
    add(6, -3, ['a##']);
    s.rocks.reverse();
    work(1);
    expect(part.dig?.rock).toBe(first.id);
  });
});

describe.each(['warp', 'colony'] as const)('%s ore-first mining', mode => {
  it('resumes the live cut with pickup off, releases ore once, and follows a new Mine order', () => {
    const { s, h, part, scene, choice } = field(mode);
    const { plain, deep, short } = choice();
    scene.ok({ type: 'setCollect', ship: h.id, on: false });
    scene.until(() => part.dig?.done, 140);
    expect(part.dig?.rock).toBe(short.id);
    const back = JSON.parse(JSON.stringify(s));
    const ticks = scene.until(() => s.piles.length > 0, 200);
    for (let i = 0; i < ticks; ++i) step(back);
    expect(hashOf(back)).toBe(hashOf(s));
    expect(s.piles.map(p => [p.good, p.n])).toEqual([[1, 5]]);
    expect([plain.revision, deep.revision, short.revision]).toEqual([1, 1, 3]);
    expect(h.collect).toBe(false);
    expect(part.dig?.rock).toBe(deep.id);
    scene.ok({ type: 'mine', rock: plain.id, ship: h.id, queue: false });
    scene.run(4);
    expect(part.dig?.rock).toBe(plain.id);
    expect(s.corps[0].bots.some(b => b.job?.task === 'collect')).toBe(false);
    scene.check();
  });
  it('replays a 30.61 nearest-rock journal and saves the resumed match under the new schema', async () => {
    const { s, part, choice } = field(mode);
    const { plain } = choice();
    const { match } = s;
    const store = new MemoryStore();
    const host = new Authority(s, s.corps.map(() => ({ last: 0, receipts: [] })),
      { match, phase: 'playing', tick: 0, title: '', mode: 'host', names: ['A', 'B'], updated: 0, devices: [] }, store);
    await host.flush(true);
    withNearest62(() => { for (let i = 0; i < 10; ++i) host.tick(); });
    expect(part.dig?.rock).toBe(plain.id);
    await host.flush();
    const row = (await store.load(match))!, checkpoint = row.checkpoint!;
    checkpoint.rules = '30.61';
    checkpoint.state = JSON.stringify({ ...JSON.parse(checkpoint.state), schema: 30 });
    await store.commit(match, { checkpoint });
    expect(goesBack(row)).toBe(0);
    const restored = await Authority.restore(store, match);
    expect(hashOf(restored.state)).toBe(hashOf(s));
    await restored.flush(true);
    expect((await store.load(match))!.checkpoint!.rules).toBe(RULES);
  });
});
