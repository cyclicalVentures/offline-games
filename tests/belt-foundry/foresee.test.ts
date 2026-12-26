import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STARTER, type Placed } from '../../src/games/belt-foundry/shared';
import { foresee, type Look } from '../../src/games/belt-foundry/core/rivals/foresee';
import { GROWTH, SECOND_GUN, shipAfter } from '../../src/games/belt-foundry/core/rivals/growth';

const look = (modules: readonly Placed[], x = 0, health = 100): Look => ({
  x,
  y: 0,
  heading: 0,
  pivot: { x: 0, y: 0 },
  modules: Object.fromEntries(modules.map((m, i) => [i + 1, { ...m, health, running: false }])),
});
const shield = GROWTH.findIndex((s) => s.name === 'a shield') + 1;
const armed = shipAfter([...GROWTH.slice(0, shield), SECOND_GUN]);
const far = 40_000;

describe('the forecast of a fight', () => {
  it('sees that a ship with two cannons and a shield beats the first ship, from both sides', () => {
    const [strong, weak] = [look(armed), look(STARTER.modules, far)];
    const good = foresee([strong], [weak]);
    expect(good.score).toBeGreaterThan(0.5);
    expect(foresee([look(STARTER.modules)], [look(armed, far)]).score).toBeCloseTo(-good.score, 5);
    // The same ship twice is even.
    expect(Math.abs(foresee([strong], [look(armed, far)]).score)).toBeLessThan(0.25);
  });

  it('aims at something that shoots, and at the cabin when nothing does', () => {
    const type = (ship: Look, guess = foresee([look(armed)], [ship])) => ship.modules[guess.aim!.module].type;
    expect(['cannon', 'beam']).toContain(type(look(armed, far)));
    expect(type(look(STARTER.modules.filter((m) => m.type !== 'beam'), far))).toBe('command');
  });

  it('thinks better of two ships than of one, and worse of a damaged one', () => {
    const foe = look(armed, far);
    const alone = foresee([look(STARTER.modules)], [foe]).score;
    expect(foresee([look(STARTER.modules), look(armed, 2_000)], [foe]).score).toBeGreaterThan(alone + 0.3);
    expect(foresee([look(armed, 0, 45)], [foe]).score).toBeLessThan(-0.3);
  });

  it('says the same about the same ships, however they are written down', () => {
    const [a, b] = [look(armed), look(shipAfter(GROWTH.slice(0, shield)), far)];
    const once = foresee([a], [b]);
    expect(foresee([JSON.parse(JSON.stringify(a))], [JSON.parse(JSON.stringify(b))])).toEqual(once);
  });
});

describe('what rivals are made of', () => {
  it('has one door to the match, and everything behind it knows only what is shared with every player', () => {
    const folder = new URL('../../src/games/belt-foundry/core/rivals/', import.meta.url);
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.ts') && f !== 'index.ts')) {
      const text = readFileSync(new URL(file, folder), 'utf8');
      const from = [...text.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      expect(from.filter((f) => !f.startsWith('./') && f !== '../../shared'), file).toEqual([]);
      expect(text, file).not.toMatch(/Math\.random|Date\.|performance|globalThis|Math\.(sin|cos|tan|atan|hypot|pow|exp|log)/);
    }
  });
});
