import { describe, expect, it } from 'vitest';
import { CELL, MODULES, MODULE_TYPES, TURN, progressAt, type ModuleDef, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { bag, pour } from '../../src/games/belt-foundry/core/bag';
import { runDrill } from '../../src/games/belt-foundry/core/industry';
import { drop, makeAsteroid, makeWreck, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { PILES_KEPT } from '../../src/games/belt-foundry/core/rules';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { staffed } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, Rock, State } from '../../src/games/belt-foundry/core/state';
import { drillPace } from '../../src/games/belt-foundry/ui/stats';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, g } from './scene';

const DRILLS = MODULE_TYPES.filter((t) => (MODULES[t] as ModuleDef).drill);
const defOf = (t: ModuleType) => MODULES[t] as ModuleDef & Required<Pick<ModuleDef, 'drill' | 'posts' | 'energy'>>;

/** A drill with as many bots at it as wanted, and nothing else goes on. */
class Bench {
  readonly scene = new Scene();
  readonly state: State = this.scene.state;
  readonly hull: Hull;
  readonly drill: Part;
  used = 0;
  constructor(
    readonly type: ModuleType,
    hands: number,
    more: Placed[] = [],
  ) {
    const { h } = defOf(type);
    this.hull = this.scene.ship([at(type, 0, 0), ...Array.from({ length: h }, (_, y) => at('corridor', -1, y)), at('command', -3, 0), ...more]);
    Object.assign(this.hull, { x: 0, y: 400 * CELL, heading: 0 });
    this.drill = this.scene.part(this.hull, type);
    this.man(hands);
  }
  man(hands: number) {
    this.state.corps[0].bots.forEach((bot, post) => {
      bot.job =
        post < hands
          ? { task: 'operate', good: null, n: 0, from: null, to: { hull: this.hull.id, part: this.drill.id }, step: 'working', post }
          : null;
    });
  }
  /** Rows of letters, `#` for bare rock and `a` for ore, with the near edge some cells in front of the drill. */
  rock(rows: string[], gap = 2, up = 0): Rock {
    const { w, h } = defOf(this.type);
    const wide = rows[0].length;
    const rock: Rock = {
      ...{ id: this.state.nextBody++, kind: 'asteroid', heading: 0, vx: 0, vy: 0, spin: 0, moved: 0, odd: {}, revision: 1, rows },
      pivot: { x: (wide * CELL) / 2, y: (rows.length * CELL) / 2 },
      x: this.hull.x - this.hull.pivot.x + (w + gap + wide / 2) * CELL,
      y: this.hull.y - this.hull.pivot.y + (h / 2 + up) * CELL,
    };
    this.state.rocks.push(rock);
    pour(this.state.ledger.start, oreIn(rock));
    return rock;
  }
  run(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      this.state.tick++;
      const before = this.drill.energy;
      runDrill(this.state, this.hull, this.drill);
      this.used += before - this.drill.energy;
      this.drill.energy = before;
    }
  }
}
const cells = (state: State) => state.rocks.reduce((n, r) => n + r.rows.join('').replace(/\./g, '').length, 0);
const ore = (state: State) => state.rocks.reduce((n, r) => n + oreIn(r)[0], 0);
/** A disc of ore with bare rock all around it. */
function shell(core: number, thick: number) {
  const r = core + thick;
  return Array.from({ length: 2 * r + 1 }, (_, y) =>
    Array.from({ length: 2 * r + 1 }, (_, x) => {
      const far = Math.hypot(x - r, y - r);
      return far <= core ? 'a' : far <= r + 0.3 ? '#' : '.';
    }).join(''),
  );
}

it('credits only the drilling ship for ore loosened, including fragments, before any bot collects it', () => {
  const bench = new Bench('drill', 1);
  bench.rock(['aaaa'], 1);
  const before = ore(bench.state);
  bench.run(160);
  expect(ore(bench.state)).toBe(0);
  expect(bench.scene.own(bench.hull).flow).toMatchObject({ mined: { iron: before }, made: {}, used: {} });
  expect(bench.scene.own(bench.scene.hull()).flow!.mined).toEqual({});
  expect(bench.scene.stock(bench.hull, 'iron')).toBe(0);
});

describe.each(DRILLS)('the bots at a %s', (type) => {
  const { drill, energy, posts } = defOf(type);
  const crew = posts.length;

  it.each(Array.from({ length: crew }, (_, i) => i + 1))('cut and draw energy for as many as they are: %i', (hands) => {
    for (const [letter, slow] of [
      ['#', drill.rock],
      ['a', drill.ore],
    ] as const) {
      const bench = new Bench(type, hands);
      bench.rock(Array(9).fill(letter.repeat(40)), 1);
      bench.run(4);
      const [all, used] = [cells(bench.state), bench.used];
      bench.run(300);
      expect(all - cells(bench.state)).toBeGreaterThanOrEqual(Math.floor((300 * hands) / crew / slow) - 1);
      expect(all - cells(bench.state)).toBeLessThanOrEqual(Math.ceil((300 * hands) / crew / slow));
      expect(bench.used - used).toBeGreaterThanOrEqual((energy.use * 30 * hands) / crew - 1);
      expect(bench.used - used).toBeLessThanOrEqual((energy.use * 30 * hands) / crew + 1);
    }
  });

  it('lose no work when some of them come and go', () => {
    const bench = new Bench(type, crew);
    bench.rock(Array(5).fill('#'.repeat(30)), 1);
    bench.run(4);
    const all = cells(bench.state);
    let { done } = bench.drill.dig!;
    const start = done;
    let work = 0;
    for (let i = 0; i < 200; i++) {
      const hands = (i * 7) % (crew + 1);
      bench.man(hands);
      bench.run(1);
      work += hands;
    }
    ({ done } = bench.drill.dig!);
    expect((all - cells(bench.state)) * drill.rock * crew + done).toBe(work + start);
  });

  it('draw nothing when there is nothing to cut, nobody there, too much lies about, or it is off', () => {
    const nobody = new Bench(type, 0);
    nobody.rock(shell(3, 1));
    nobody.run(100);
    expect(nobody.drill.dig).not.toBeNull();
    expect(nobody.used).toBe(0);
    expect(cells(nobody.state)).toBe(shell(3, 1).join('').replace(/\./g, '').length);

    const bare = new Bench(type, crew);
    bare.run(100);
    expect(bare.used).toBe(0);

    const off = new Bench(type, crew);
    off.rock(shell(3, 1));
    off.drill.on = false;
    off.run(100);
    expect(off.used).toBe(0);

    const broken = new Bench(type, crew);
    broken.rock(shell(3, 1));
    broken.drill.hp = 1;
    broken.run(100);
    expect(broken.used).toBe(0);

    const full = new Bench(type, crew, [at('storage', -3, 2)]);
    full.rock(shell(3, 1));
    for (let i = 0; i <= PILES_KEPT; i++) drop(full.state, g('iron'), 5, full.hull, { x: full.hull.x, y: full.hull.y + (4 + i / 9) * CELL });
    full.run(20);
    const { used } = full;
    full.run(200);
    expect(full.used).toBe(used);
  });

  it('are shown with what they get done', () => {
    const bench = new Bench(type, 1);
    bench.rock(shell(3, 2));
    bench.run(8);
    const view = () => bench.scene.module(bench.hull, bench.drill);
    expect(view().staff).toMatchObject({ have: 1, need: crew });
    expect(view().status.blockers).toEqual([]);
    const { cut } = view().drill!;
    expect(cut.pace).toBeCloseTo(1 / (drill.rock * crew), 9);
    expect(progressAt(cut, bench.state.tick)).toBeCloseTo(bench.drill.dig!.done / (drill.rock * crew), 2);
    bench.man(0);
    bench.run(1);
    expect(view().status.blockers.map((b) => b.code)).toEqual(['noOperator']);
  });
});

it('says how fast a drill goes', () => {
  expect([1, 2].map((n) => drillPace(n, 2))).toEqual(['1 of 2 bots · half speed', '2 of 2 bots · full speed']);
  expect([1, 2, 3, 4].map((n) => drillPace(n, 4))).toEqual([
    '1 of 4 bots · quarter speed',
    '2 of 4 bots · half speed',
    '3 of 4 bots · three quarter speed',
    '4 of 4 bots · full speed',
  ]);
});

describe('a ship with too few bots', () => {
  /** What a crew of that size does at a rock. */
  function mining(bots: number, seconds = 60) {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.hull();
    scene.strip(hull);
    Object.assign(hull, { x: 0, y: 400 * CELL, heading: 0 });
    state.corps[0].bots.length = bots;
    const rock = makeAsteroid({ rock: streamSeed(5, 'rock') }, 'rock', state.nextBody++, 24 * CELL, 400 * CELL, 9, 0.5, { iron: 1 });
    state.rocks.push(rock);
    pour(state.ledger.start, oreIn(rock));
    const drill = scene.part(hull, 'drill');
    for (let i = 0; i < 300 && !staffed(state, drill); i++) step(state);
    const seen = { drill: 0, command: 0, reactor: 0, carrying: 0, ticks: 0 };
    for (let i = 0; i < seconds * 10; i++) {
      step(state);
      seen.ticks++;
      seen.drill += staffed(state, drill);
      seen.command += staffed(state, scene.part(hull, 'command'));
      seen.reactor += staffed(state, scene.part(hull, 'reactor'));
      seen.carrying += state.corps[0].bots.filter((b) => b.job?.task === 'collect').length;
    }
    return { hull, scene, ...seen };
  }
  it('keeps its command module and its reactor going, and fetches ore before a second bot goes to the drill', () => {
    const few = mining(4);
    expect(few.command / few.ticks).toBeGreaterThan(0.97);
    expect(few.reactor / few.ticks).toBeGreaterThan(0.97);
    expect(few.drill / few.ticks).toBeLessThan(1.3);
    expect(few.scene.stock(few.hull, 'iron')).toBeGreaterThan(20);
    const many = mining(10);
    expect(many.drill / many.ticks).toBeGreaterThan(1.9);
    expect(many.carrying / many.ticks).toBeGreaterThan(1);
    expect(many.scene.stock(many.hull, 'iron')).toBeGreaterThan(few.scene.stock(few.hull, 'iron'));
  });
  it('goes on with one bot at a drill that was saved with one', () => {
    const { scene, hull } = mining(10, 5);
    const drill = scene.part(hull, 'drill');
    const { bots } = scene.state.corps[0];
    const second = bots.find((b) => b.job?.task === 'operate' && b.job.post === 1)!;
    second.job = null;
    const old = structuredClone(scene.state);
    const before = cells(old);
    const again = Object.assign(new Scene(), { state: old });
    again.run(100);
    expect(cells(old)).toBeLessThan(before);
    expect(staffed(old, again.part(again.hull(), 'drill'))).toBe(2);
    expect(drill.id).toBe(again.part(again.hull(), 'drill').id);
  });
});

describe.each(DRILLS)('what lies in front of a %s', (type) => {
  const crew = defOf(type).posts.length;
  /** Cuts until the first ore comes loose. Every cell before that was the first thing on the way to it. */
  function untilOre(bench: Bench) {
    const all = ore(bench.state);
    for (let i = 0; i < 4000 && ore(bench.state) === all; i++) bench.run(1);
    return all - ore(bench.state);
  }
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('has to go before the ore under a closed shell, from side %i', (side) => {
    const bench = new Bench(type, crew);
    const rock = bench.rock(shell(3, 3));
    rock.heading = Math.round((side * TURN) / 8);
    const bareCells = () => rock.rows.join('').replace(/[^#]/g, '').length;
    const bare = bareCells();
    // Ore is not reached before there is a hole through all of the shell.
    expect(untilOre(bench)).toBeGreaterThan(0);
    expect(bare - bareCells()).toBeGreaterThanOrEqual(3);
  });
  it('has to go even if open ore lies right behind it', () => {
    const bench = new Bench(type, crew);
    // The one behind is all ore, and counts as nearer than it is.
    const front = bench.rock(Array(7).fill('##'), 3);
    const behind = bench.rock(Array(3).fill('aaa'), 5.4);
    untilOre(bench);
    expect(behind.rows.join('')).toMatch(/\./);
    expect(front.rows.join('').replace(/[^#]/g, '').length).toBeLessThan(14);
    // Straight ahead nothing is left of the one in front.
    const mid = (front.rows.length - 1) / 2;
    expect(front.rows.slice(mid - 1, mid + 2).some((r) => !r.includes('#')) || !bench.state.rocks.includes(front)).toBe(true);
  });
  it('has to go if it is a wreck', () => {
    const bench = new Bench(type, crew);
    bench.rock(Array(5).fill('aaa'), 6);
    const shape = Array.from({ length: 18 }, (_, i) => ({ x: i % 2, y: Math.floor(i / 2), stock: bag(i === 9 ? { wire: 3 } : {}) }));
    const { w, h } = defOf(type);
    const pose = { id: 0, x: bench.hull.x - bench.hull.pivot.x + (w + 3) * CELL, y: bench.hull.y - bench.hull.pivot.y + (h / 2) * CELL, heading: 0, vx: 0, vy: 0, spin: 0, moved: 0 };
    const wreck = makeWreck(bench.state.nextBody++, shape, pose, { x: CELL, y: 4.5 * CELL });
    bench.state.rocks.push(wreck);
    const before = cells(bench.state);
    expect(untilOre(bench)).toBeGreaterThan(0);
    expect(before - cells(bench.state)).toBeGreaterThan(2);
  });
  it('is always open to the outside where it cuts', () => {
    const bench = new Bench(type, crew);
    bench.rock(shell(4, 1), 2, 1);
    bench.rock(shell(2, 2), 13, -3);
    for (let i = 0; i < 300; i++) {
      bench.run(1);
      const { dig } = bench.drill;
      if (!dig) continue;
      const rock = bench.state.rocks.find((r) => r.id === dig.rock)!;
      const letter = rock.rows[Math.floor(dig.cell / 64)][dig.cell % 64];
      expect(letter).not.toBe('.');
      // Something of it is open to the outside.
      const open = [1, -1, 64, -64].some((d) => (rock.rows[Math.floor((dig.cell + d) / 64)]?.[(dig.cell + d) % 64] ?? '.') === '.');
      expect(open).toBe(true);
    }
  });
});
