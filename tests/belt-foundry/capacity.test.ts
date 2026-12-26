import { describe, expect, it } from 'vitest';
import { MODULES, RECIPES, STARTER, inspect, operatorsFrom, type MadeGood, type ModuleType, type Placed } from '../../src/games/belt-foundry/shared';
import { crewOf, staffed } from '../../src/games/belt-foundry/core/staff';
import { botsLine, botsShort, capacityOf, capacityPanel, carriers, meters, powerLine, powerShort } from '../../src/games/belt-foundry/ui/capacity';
import { Scene, at } from './scene';

/** A corridor with rooms on both sides: as many fabricators and quarters as asked for, enough storage and power. */
function factory(fabs: number, quarters: number, type: 'fab1' | 'fab2' = 'fab1'): Placed[] {
  const { w } = MODULES[type];
  const rooms = [at('command', 0, -2), at('reactor', 2, -2), at('storage', 0, 1), at('quarters', 3, 1), at('airlock', -1, 0, 2), at('thruster', -2, -2, 2)];
  for (let i = 0; i < fabs; i++) rooms.push(at(type, (i % 2 ? 6 : 4) + (i >> 1) * w, i % 2 ? 1 : -2, i % 2 ? 2 : 0));
  let x = 6 + Math.ceil(fabs / 2) * w;
  rooms.push(at('storage', x, -2), at('storage', x, 1));
  for (let i = 1; i < quarters; i++) rooms.push(at('quarters', (x += i % 2 ? 3 : 0), i % 2 ? -2 : 1));
  rooms.push(at('reactor', (x += 3), -2));
  return [...rooms, ...Array.from({ length: x + 2 }, (_, i) => at('corridor', i, 0))];
}
/** Runs it with everything it wants and measures from when all is under way. */
function measure(design: Placed[], good: MadeGood) {
  const scene = new Scene();
  const fabs = design.filter((p) => p.type.startsWith('fab')).length;
  const { inputs, seconds } = RECIPES[good];
  const batches = Math.ceil(fabs * (37 / seconds + 2));
  const cargo = Object.fromEntries(Object.entries(inputs).map(([g, n]) => [g, n! * batches]));
  const hull = scene.ship(design, { cargo });
  for (const part of hull.parts) if (part.fab) scene.ok({ type: 'setRecipe', ship: hull.id, module: part.id, good, limit: null });
  scene.run(150);
  const before = scene.state.ledger.energyUsed;
  let posts = 0,
    carrying = 0;
  for (let i = 0; i < 220; i++) {
    scene.run(1);
    posts = Math.max(posts, hull.parts.reduce((sum, p) => sum + staffed(scene.state, p), 0));
    carrying += crewOf(scene.state, hull).filter((b) => b.job && b.job.task !== 'operate').length / 220;
  }
  // The first ship of the match flies nowhere and only runs its command module.
  const used = (scene.state.ledger.energyUsed - before) / 22 - MODULES.command.energy!.use;
  return { posts, used, carrying };
}

describe('bots and power of a design', () => {
  it('match the catalogue for the first ship', () => {
    const c = capacityOf(STARTER.modules);
    expect(c).toMatchObject({
      bots: 10,
      hands: 7,
      posts: { work: 3, most: 3 },
      output: 90,
      draw: { work: 18, push: 58, most: 58 },
      stored: { reactors: 1500, rooms: 1200 },
      shields: [],
    });
    expect([botsShort(c), powerShort(c)]).toEqual([false, false]);
    expect(botsLine(c)).toBe('10 bots at most, 7 can stand at posts · 3 posts at work');
    expect(powerLine(c)).toBe('Makes 90/s · uses up to 18/s at work, 58/s at full push');
  });

  it('count guns at their real rate of fire, and leave shields out of a total nobody can know', () => {
    const with_ = (...types: ModuleType[]) => capacityOf([...STARTER.modules, ...types.map((type) => ({ type }))]);
    expect(with_('cannon').draw.most).toBeCloseTo(58 + 5 / 2);
    expect(with_('heavyBeam').draw.most).toBeCloseTo(58 + 110 / 3);
    const shielded = with_('shield', 'heavyShield', 'shield');
    expect(shielded.draw).toEqual(capacityOf(STARTER.modules).draw);
    expect(shielded.shields).toEqual([5, 6]);
    expect(shielded.posts).toEqual({ work: 3, most: 6 });
    expect(powerLine(shielded)).toMatch(/and more when shields take damage$/);
    expect(meters(shielded, 1)).toContain('18–58+ of 90/s');
    expect(shielded.stored.rooms).toBe(1200 + 800 + 2400 + 800);
  });

  it('keep some bots free to carry things, as the ship itself does', () => {
    expect([0, 1, 2, 5, 10, 20, 30].map(operatorsFrom)).toEqual([0, 0, 0, 3, 7, 13, 20]);
  });

  it.each([
    [2, 2, 'fab1', 'wire'],
    [4, 3, 'fab1', 'wire'],
    [2, 2, 'fab2', 'truss'],
    [4, 3, 'fab2', 'control'],
  ] as const)('are what a real ship does: %i fabricators, %i quarters, %s, %s', (fabs, quarters, type, good) => {
    const design = factory(fabs, quarters, type);
    expect(inspect(design).issues).toEqual([]);
    const c = capacityOf(design);
    expect([botsShort(c), powerShort(c)]).toEqual([false, false]);
    const { posts, used, carrying } = measure(design, good);
    // Exact, or an upper limit: between two batches a fabricator looks around for a moment.
    expect(posts).toBe(c.posts.work);
    expect(used).toBeLessThanOrEqual(c.draw.work + 1);
    expect(used).toBeGreaterThan(c.draw.work * 0.85);
    // Only an estimate.
    const guess = carriers(design, new Map(design.flatMap((p, i) => (p.type === type ? [[i, good] as const] : []))));
    expect(guess / carrying).toBeGreaterThan(0.8);
    expect(guess / carrying).toBeLessThan(1.25);
  });

  it('say so when there are more posts than bots to stand at them', () => {
    const design = factory(8, 1);
    expect(inspect(design).issues).toEqual([]);
    const c = capacityOf(design);
    expect(c.posts.work).toBe(11);
    expect(c.bots).toBe(10);
    expect(botsShort(c)).toBe(true);
    expect(measure(design, 'wire').posts).toBe(c.hands);
    const text = capacityPanel(design);
    expect(text).toContain('Not every room can work at once.');
    expect(text).toMatch(/busy carrying while everything works \(estimate\)\. Rooms will often wait/);
  });

  it('say so when power does not last', () => {
    const c = capacityOf([...STARTER.modules, ...Array.from({ length: 7 }, () => ({ type: 'fab1' as const }))]);
    expect(c.draw.work).toBe(18 + 7 * 12);
    expect(powerShort(c)).toBe(true);
    expect(meters(c, 1)).toMatch(/class="line short">.*102–142 of 90\/s/s);
  });

  it('name rooms that bots cannot get to apart from the count', () => {
    const design = [...STARTER.modules, at('radar', 40, 0)];
    expect(capacityPanel(STARTER.modules)).not.toContain('cannot get to');
    expect(capacityPanel(design)).toContain('Bots cannot get to Radar.');
    expect(capacityOf(design).posts.work).toBe(4);
  });

  it('tell what a batch takes when the recipe is known', () => {
    expect(capacityPanel(STARTER.modules)).not.toContain('Each batch');
    expect(capacityPanel([...STARTER.modules, at('fab2', 20, 20)], new Map([[STARTER.modules.length, 'steel']]))).toContain('Steel in Fabricator II: 108 energy over 6 s');
  });
});
