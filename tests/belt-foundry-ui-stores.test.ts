import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CREDIT, GOODS, GOOD_INFO, type Good, type View } from '../src/games/belt-foundry/shared';
import { Stores, brief, resourcesButton } from '../src/games/belt-foundry/ui/stores';

const saved = new Map<string, string>();
beforeEach(() => {
  saved.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

const view = (owned: Partial<Record<Good, number>>, cash = 600, cashHeld = 0) =>
  ({ mode: 'warp', practice: false, me: { owned, cash: cash * CREDIT, cashHeld: cashHeld * CREDIT } }) as unknown as View;

describe('the list of what a player owns', () => {
  it('only shows goods in this match', () => {
    const v = view({ food: 5, steel: 1 });
    expect(new Stores().rows(v, 0)).toEqual(['steel']);
    expect(new Stores().rows({ ...v, mode: 'colony' }, 0)).toEqual(['food', 'steel']);
  });
  it('has the most first and leaves out what there is none of', () => {
    const list = new Stores();
    expect(list.rows(view({ wire: 5, steel: 40, wafer: 0, polymer: 12 }), 0)).toEqual(['steel', 'polymer', 'wire']);
  });
  it('keeps the order of the catalogue for equal amounts, however they were counted', () => {
    const one = new Stores().rows(view({ steel: 7, wire: 7, polymer: 7 }), 0);
    const two = new Stores().rows(view({ polymer: 7, wire: 7, steel: 7 }), 0);
    expect(one).toEqual(two);
  });
  it('changes the order only every three seconds, but every count at once', () => {
    const list = new Stores();
    list.html(view({ steel: 40, wire: 39 }), 0);
    const later = view({ steel: 40, wire: 41 });
    expect(list.rows(later, 1000)).toEqual(['steel', 'wire']);
    expect(list.html(later, 1000)).toContain('<b>41</b>');
    expect(list.rows(later, 3000)).toEqual(['wire', 'steel']);
  });
  it('adds something new at the end and drops what is used up, without moving the rest', () => {
    const list = new Stores();
    list.rows(view({ steel: 40, wire: 20, polymer: 10 }), 0);
    expect(list.rows(view({ steel: 40, polymer: 10, wafer: 90 }), 500)).toEqual(['steel', 'polymer', 'wafer']);
  });
  it('does not move while a finger is on it', () => {
    const list = new Stores();
    list.rows(view({ steel: 40, wire: 20 }), 0);
    const now = view({ steel: 1, wire: 20 });
    expect(list.rows(now, 9000, true)).toEqual(['steel', 'wire']);
    expect(list.rows(now, 9100)).toEqual(['wire', 'steel']);
  });
  it('shows free money on Resources independently of the remembered stock fold', () => {
    const list = new Stores();
    const v = view({ steel: 3 }, 600, 150);
    expect(resourcesButton(v)).toContain('450 credits free');
    list.toggle();
    const folded = list.html(v, 0);
    expect(resourcesButton(v)).toContain('450</b>');
    expect(folded).not.toContain('resource:steel');
    expect(folded).toContain('aria-expanded="false"');
    expect(new Stores().open).toBe(false);
  });
  it('says in the header what it counts, outside the part that scrolls', () => {
    const html = new Stores().html(view({ steel: 3 }), 0);
    const [header, rows] = html.split('</button>');
    expect(header).toContain('<small>Ships + depot</small>');
    expect(rows).toContain('Steel');
    expect(rows).not.toContain('<small>');
  });
  it('names every good with a word of its own, never with letters to guess', () => {
    const names = GOODS.map(brief);
    expect(new Set(names).size).toBe(GOODS.length);
    for (const [i, g] of GOODS.entries()) {
      expect(names[i].length).toBeLessThanOrEqual(9);
      expect(names[i]).not.toBe(GOOD_INFO[g].ticker);
      expect(names[i]).toMatch(/^[A-Z][a-z]+( [a-z]+)?$/);
    }
  });
});
