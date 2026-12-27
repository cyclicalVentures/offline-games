import { UNARMED } from './belt-foundry/unarmed';
import { it, expect, onTestFinished, vi } from 'vitest';
import { sample } from './belt-foundry-fixture';
import { initial } from '../src/games/belt-foundry/ui/editor';
import { Plan, renew, validate, suggested, installed, rotated } from '../src/games/belt-foundry/ui/plan';
import { roomAt } from '../src/games/belt-foundry/ui/belt';
import {
  toWorld,
  centreOf,
  inspect,
  TURN,
  MODULES,
  PROJECT,
  PRACTICE_STARTER,
  type OwnShipView,
} from '../src/games/belt-foundry/shared';
import { Lesson, firstRecipe } from '../src/games/belt-foundry/ui/lesson';

const s = sample.ships[1] as OwnShipView;
it('offers valid starting designs for ships and stations', () => {
  const ship = initial('ship', s),
    station = initial('station', s);
  expect(validate(ship, 'ship').problem).toBe('');
  expect(validate(station, 'station').problem).toBe('');
  expect(validate(station, 'ship').problem).toMatch(/thruster/);
  expect(inspect(station).operational).toBe(true);
  const next = suggested('fab1', installed(s));
  expect(inspect([...installed(s), next]).operational).toBe(true);
});
it('selects the same room at every rotated hull pose', () => {
  for (const heading of [0, TURN / 4, 23127, 50000]) {
    const pose = { x: 1500, y: -12700, heading };
    for (const [key, m] of Object.entries(s.modules)) {
      expect(roomAt(s, pose, toWorld(pose, s.pivot, centreOf(m)))).toBe(+key);
    }
  }
});
it('does not charge for a rotated room or count its contents as a new cost', () => {
  const base = installed(s),
    p = new Plan(sample, 1, 'refit', base);
  p.edit(base.map((m) => (m.type === 'quarters' ? rotated(m) : m)));
  expect(p.cost(sample)).toEqual({});
  expect(p.change.move).toHaveLength(1);
  const changed = structuredClone(s);
  delete changed.modules[1];
  expect(p.stale(changed)).toBe(true);
});
it('rejects unbounded rotation and keeps the installed hull when local storage is corrupt', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ pieces: [{ type: 'drill', x: 0, y: 0, rot: 10001 }], original: [] }),
  });
  try {
    const p = new Plan(sample, 1, 'refit', installed(s));
    expect(p.saved).toContain('Cannot');
    expect(p.pieces).toEqual(installed(s));
  } finally {
    vi.unstubAllGlobals();
  }
});
it('advances practice on deliveries, a selected recipe and real production, never elapsed time', () => {
  const v = structuredClone(sample),
    s = v.ships[1] as OwnShipView,
    l = new Lesson(v, s);
  v.piles = {};
  for (let i = 0; i < 11; i++) l.next();
  expect(l.phase).toBe('drill');
  expect(inspect([...renew(PRACTICE_STARTER.modules), l.suggested!]).operational).toBe(true);
  l.update(v, s);
  expect(l.phase).toBe('mining');
  v.tick += 1234;
  l.update(v, s);
  expect(l.phase).toBe('mining');
  v.piles = sample.piles;
  l.update(v, s);
  expect(l.phase).toBe('collect');
  s.cargo.stock.iron = 4;
  l.update(v, s);
  expect(l.phase).toBe('fab');
  expect(inspect([...renew(UNARMED.modules), l.suggested!]).operational).toBe(true);
  const fab = { good: null, set: null, tier: 1 as const, changing: null, limit: 20, batch: null, have: 0, rate: 0, bestRate: 0 };
  s.modules[44] = { ...s.modules[1], ...l.suggested!, fab };
  l.update(v, s);
  expect(l.phase).toBe('recipe');
  s.modules[44].fab!.good = 'steel';
  l.update(v, s);
  expect(l.phase).toBe('output');
  s.modules[44].output = { steel: 6 };
  l.update(v, s);
  expect(l.phase).toBe('done');
  expect(l.html(v, s, false)).not.toMatch(/market/i);
  // Nothing to shoot at in a practice game from an earlier version.
  v.contacts = {};
  for (const [id, t] of Object.entries(v.ships)) if (!t.own) delete v.ships[+id];
  expect(l.html(v, s, false)).not.toContain('Try the beam');
});

it('says first that it is about a warp drive, how one wins and how to get there', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  onTestFinished(() => void vi.unstubAllGlobals());
  const v = structuredClone(sample),
    s = v.ships[1] as OwnShipView,
    l = new Lesson(v, s);
  const pages: string[] = [];
  const points: (string | undefined)[] = [];
  while (l.phase === 'intro') {
    pages.push(l.html(v, s, false).replace(/<[^>]*>/g, ' '));
    points.push(l.points);
    // Closed and opened again on any of these pages, it goes on there.
    l.next();
    const again = new Lesson(v, s);
    expect([again.phase, again.index]).toEqual([l.phase, l.index]);
  }
  expect(pages).toHaveLength(3);
  const [first, race, way] = pages;
  expect(first).toMatch(/warp drive/i);
  expect(first).toMatch(/first .* wins/);
  expect(first.replace(/\s+/g, ' ')).toMatch(/energy and 2 bots at their posts.*all three running at the same time/i);
  for (const t of PROJECT) expect(first.toLowerCase()).toContain(MODULES[t].name.toLowerCase());
  expect(first).toContain('one ship');
  // The button it talks about is the one that is marked.
  expect(points).toEqual([undefined, 'race', undefined]);
  expect(race).toMatch(/0\/3/);
  expect(race).toMatch(/all three at once on one ship win/i);
  expect(way).toMatch(/ore.*fabricators.*bots build/i);
  expect(pages.join()).not.toMatch(/market/i);
  // From here on it is as it was.
  expect([l.phase, l.index]).toEqual(['tour', 0]);
  expect(l.html(v, s, false)).toContain(MODULES.command.name);
});

it('teaches a recipe only if the ingredients are there', () => {
  expect(firstRecipe({ iron: 6 })).toBeUndefined();
  expect(firstRecipe({ iron: 6, carbon: 2 })).toBe('steel');
  // However much there is already, the game does not stop at any number by itself.
  expect(firstRecipe({ steel: 400, iron: 6, carbon: 2, copper: 4 })).toBe('steel');
  expect(firstRecipe({ steel: 20, copper: 4 })).toBe('wire');
});
