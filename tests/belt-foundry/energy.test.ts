import { describe, expect, it } from 'vitest';
import { GOODS, MODULES, PACKET, RECIPES, TICK_RATE, type FabGood, type ModuleDef, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { problems } from '../../src/games/belt-foundry/core/audit';
import { BATCHES } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { energyRoom, hullOf, partCentre, planOf } from '../../src/games/belt-foundry/core/hull';
import { runIndustry } from '../../src/games/belt-foundry/core/industry';
import type { Part, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { batchEnergy, needsLine, statRows } from '../../src/games/belt-foundry/ui/stats';
import { Scene, UNARMED, at, g } from './scene';

const FABS = ['fab1', 'fab2', 'fab3'] as const;
const defOf = (t: ModuleType) => MODULES[t] as ModuleDef & Required<Pick<ModuleDef, 'energy' | 'posts'>>;
const fill = (state: State, part: Part, goods: (n: number, g: number) => number) => {
  for (let k = 0; k < GOODS.length; k++) {
    const n = goods(k, k);
    part.input![k] += n;
    state.ledger.start[k] += n;
  }
};
/** One fabricator with everything a batch needs. Only machines run, so every unit of energy is its own. */
function bench(type: ModuleType, good: FabGood | null, bots = defOf(type).posts.length) {
  const scene = new Scene({ mode: good === 'water' ? 'colony' : 'warp' });
  const { h } = defOf(type);
  const hull = scene.ship([at(type, 0, 0), ...Array.from({ length: h }, (_, y) => at('corridor', -1, y)), at('command', -3, 0)]);
  const part = scene.part(hull, type);
  scene.ok({ type: 'setRecipe', ship: hull.id, module: part.id, good, limit: null });
  const recipe = good && BATCHES[g(good)]!;
  if (recipe) fill(scene.state, part, (k) => recipe.inputs[k]);
  scene.state.corps[0].bots.forEach((bot, post) => {
    bot.job = post < bots ? { task: 'operate', good: null, n: 0, from: null, to: { hull: hull.id, part: part.id }, step: 'working', post } : null;
  });
  const run = (ticks: number, stop: () => boolean = () => false) => {
    let used = 0;
    for (let i = 0; i < ticks && !stop(); i++) {
      scene.state.tick++;
      const before = part.energy;
      runIndustry(scene.state);
      used += before - part.energy;
      // As if a bot had brought it.
      if (part.energy < 200) {
        scene.state.ledger.energyMade += 200;
        part.energy += 200;
      }
    }
    return used;
  };
  return { scene, hull, part, run };
}

describe('the energy of a fabricator', () => {
  it.each(FABS.flatMap((type) => (Object.keys(RECIPES) as FabGood[]).filter((good) => RECIPES[good].tier <= defOf(type).fab!.tier).map((good) => [type, good] as const)))(
    'uses the rated energy and time over two continuous batches: %s, %s',
    (type, good) => {
      const { scene, hull, part, run } = bench(type, good);
      const { state } = scene;
      const { tier, output, seconds } = RECIPES[good];
      const duration = seconds / 2 ** (defOf(type).fab!.tier - tier);
      const start = state.tick;
      const ingredients = BATCHES[g(good)]!.inputs;
      fill(state, part, (k) => ingredients[k]);
      const first = run(1000, () => part.output![g(good)] > 0);
      expect(part.output![g(good)]).toBe(output);
      expect(state.tick - start).toBe(Math.ceil(duration * TICK_RATE));
      const second = run(1000, () => part.output![g(good)] > output);
      expect(state.tick - start).toBe(2 * duration * TICK_RATE);
      expect(part.output![g(good)]).toBe(2 * output);
      expect(state.ledger.consumed).toEqual(ingredients.map(n => 2 * n));
      expect(scene.module(hull, part).fab!.bestRate).toBeCloseTo(60 * output / duration);
      const says = Number(batchEnergy(type, good).replace(/[^\d.]/g, ''));
      expect(says).toBe(defOf(type).energy.use * duration);
      if (type === 'fab3' && good === 'polymer') expect([first, second]).toEqual([144, 136]);
      else expect(Math.abs(first - says)).toBeLessThanOrEqual(1);
      expect(Math.abs(first + second - 2 * says)).toBeLessThanOrEqual(1);
      expect(needsLine(type)).toContain(`${defOf(type).energy.use}/s`);
      expect(statRows(type).find(([name]) => name === 'Power')![1]).toContain(`${defOf(type).energy.use} energy/s while it works`);
    },
  );
  const none = (what: string, set: (b: ReturnType<typeof bench>) => void, good: FabGood | null = 'steel', bots?: number) =>
    it.each(FABS)(`is not drawn while it has no batch to work on, ${what}: %s`, (type) => {
      const b = bench(type, good, bots);
      set(b);
      expect(b.run(300)).toBe(0);
    });
  none('because nobody has picked what it makes', () => {}, null);
  none('because ingredients are missing', ({ scene, part }) => fill(scene.state, part, (k) => -part.input![k]));
  none('because nobody is there', () => {}, 'steel', 0);
  none('because one post is empty', ({ scene, part }) => {
    scene.state.corps[0].bots[0].job = null;
    if (defOf(part.type).posts.length === 1) scene.state.corps[0].bots.forEach((b) => (b.job = null));
  });
  none('because it is switched off', ({ part }) => (part.on = false));
  none('because it is damaged', ({ part }) => (part.hp = 1));
  none('because its output is full', ({ scene, part }) => {
    part.output![0] += 12;
    scene.state.ledger.start[0] += 12;
    // Those are of the good it makes.
    part.output![g('steel')] += 12;
    scene.state.ledger.start[g('steel')] += 12;
  });
});

describe('packets', () => {
  it('fill reactors and battery rooms without a rest', () => {
    for (const type of ['reactor', 'bigReactor', 'batteryRoom'] as const) {
      const { reactor, battery } = MODULES[type] as ModuleDef;
      const rest = (reactor ?? battery)!.store % PACKET;
      // What is left over at the top is no harm, but the lights in a battery room show whole packets.
      if (battery) expect(rest).toBe(0);
      expect(rest).toBeLessThan(PACKET);
    }
  });
  it('are not asked for by rooms that are full, whatever keeps those from working', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.strip(hull);
    scene.run(300);
    for (const part of planOf(hull).powered) expect(energyRoom(part) - part.energy, part.type).toBeLessThan(PACKET + 40);
    const busy = () => scene.state.corps[0].bots.filter((b) => b.job?.task === 'energy').length;
    // Only the command module draws anything, 3 a second, so hardly anybody is ever on the way.
    let trips = 0;
    for (let i = 0; i < 600; i++) {
      scene.run(1);
      trips += busy();
    }
    expect(trips / 600).toBeLessThan(0.3);
  });
  it('are never made or lost by batteries: ten minutes with one reactor', () => {
    const rooms: Placed[] = [...UNARMED.modules, ...[-3, -4, -5].map((y) => at('corridor', -5, y)), at('batteryRoom', -4, -4), at('batteryRoom', -7, -4)];
    const scene = new Scene();
    const hull = scene.ship(rooms);
    const { state } = scene;
    const own = state.hulls.filter((h) => h !== hull).flatMap((h) => planOf(h).reactors).length;
    const { energyMade } = state.ledger;
    for (let i = 0; i < 6000; i++) {
      step(state);
      if (i % 50 === 0) expect(problems(state)).toEqual([]);
    }
    expect(state.ledger.energyMade - energyMade).toBeLessThanOrEqual(90 * 600 * (1 + own));
    expect(planOf(hull).batteries.reduce((n, p) => n + p.energy, 0)).toBeGreaterThan(5000);
  });
  it('add up in every tick while rooms go, bots go with them and trips are broken off', () => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    const hull = scene.hull();
    const all = () => state.hulls.flatMap((h) => h.parts).reduce((n, p) => n + p.energy, 0) + state.corps.flatMap((c) => c.bots).reduce((n, b) => n + b.packet, 0);
    const books = () => state.ledger.energyMade - state.ledger.energyUsed - state.ledger.energyLost;
    let carried = 0;
    for (let i = 0; i < 1500; i++) {
      // Everything runs dry again and again, so bots always carry packets.
      if (i % 40 === 0) for (const part of planOf(hull).powered) scene.drain(part);
      const loaded = state.corps[0].bots.find((b) => b.packet && b.job?.step === 'toTarget');
      if (loaded) carried++;
      if (i % 90 === 45 && loaded) {
        // The room it goes to is shot away, or switched off, or filled by somebody else.
        const to = loaded.job!.to as { hull: number; part: number };
        const part = hullOf(state, to.hull)?.parts.find((p) => p.id === to.part);
        if (part && i % 270 === 45 && part.type === 'thruster') hurt(state, hull, part, 1e6, partCentre(hull, part));
        else if (part && i % 270 === 135) part.on = !part.on;
        else if (part) {
          state.ledger.energyMade += energyRoom(part) - part.energy;
          part.energy = energyRoom(part);
        }
      }
      if (i === 1100) {
        const home = hull.parts.find((p) => p.type === 'quarters')!;
        hurt(state, hull, home, 1e6, partCentre(hull, home));
      }
      step(state);
      expect(all()).toBe(books());
    }
    expect(carried).toBeGreaterThan(200);
  });
});

describe('a match from before the smaller packets', () => {
  /** Rooms as full as they could be, and a bot with a packet of a hundred on its way to one of them. */
  function old() {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.hull();
    const drill = scene.part(hull, 'drill');
    scene.until(() => state.corps[0].bots.some((b) => b.packet) || (scene.drain(drill), false), 400);
    const bot = state.corps[0].bots.find((b) => b.packet)!;
    const put = (part: Part, energy: number) => {
      state.ledger.energyMade += energy - part.energy;
      part.energy = energy;
    };
    state.ledger.energyMade += 100 - bot.packet;
    bot.packet = 100;
    // Nobody else is on the way with one.
    for (const other of state.corps[0].bots)
      if (other !== bot && other.job?.task === 'energy') {
        state.ledger.energyLost += other.packet;
        Object.assign(other, { job: null, packet: 0 });
      }
    return { scene, state, hull, bot, put, drill };
  }
  it('delivers what a bot carries, to the last unit', () => {
    const { scene, state, hull, bot, put } = old();
    const to = bot.job!.to as { hull: number; part: number };
    const part = hull.parts.find((p) => p.id === to.part)!;
    // It fitted in when it set out.
    put(part, { drill: 200, command: 200, thruster: 200 }[part.type as string] ?? 100);
    const { energyLost } = state.ledger;
    const before = part.energy;
    let most = before;
    scene.until(() => ((most = Math.max(most, part.energy)), !bot.packet), 400);
    expect(most).toBeGreaterThanOrEqual(before + 90);
    expect(state.ledger.energyLost).toBe(energyLost);
  });
  it('lets rooms keep what no longer fits, and uses it up', () => {
    const { scene, state, hull, bot, put } = old();
    const command = scene.part(hull, 'command'),
      drill = scene.part(hull, 'drill');
    state.ledger.energyLost += bot.packet;
    Object.assign(bot, { job: null, packet: 0 });
    put(command, 300);
    put(drill, 300);
    const { energyLost } = state.ledger;
    scene.run(100);
    // Three a second, and nobody brings any before there is room for a whole packet.
    expect(command.energy).toBeGreaterThanOrEqual(270);
    expect(command.energy).toBeLessThan(276);
    expect(drill.energy).toBe(300);
    expect(state.ledger.energyLost).toBe(energyLost);
    scene.run(500);
    expect(command.energy).toBeLessThanOrEqual(energyRoom(command));
    expect(command.energy).toBeGreaterThan(100);
  });
});
