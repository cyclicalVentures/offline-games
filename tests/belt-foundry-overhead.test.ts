import { describe, expect, it } from 'vitest';
import { GOODS } from '../src/games/belt-foundry/shared';
import { surfaceCells } from '../src/games/belt-foundry/ui/rocks';
import { boundaries, index } from '../src/games/belt-foundry/ui/perimeter';

describe('orthographic terrain', () => {
  it('keeps mined channels and interior wells open through successive cuts', () => {
    const field = (...cells: string[]) => surfaceCells({ kind: 'asteroid', live: true, cells });
    const a = field('###', '#.#', '###'),
      b = field('#.#', '#.#', '###'),
      c = field('#.#', '#.#', '#.#');
    expect(
      boundaries(a)
        .map((x) => x.length)
        .sort(),
    ).toEqual([12, 4]);
    expect(boundaries(b).map((x) => x.length)).toEqual([16]);
    expect(boundaries(c).map((x) => x.length)).toEqual([8, 8]);
    expect(boundaries(field('.#', '#.'))).toHaveLength(2);
    expect(c.has(index(1, 2))).toBe(false);
  });
  it('uses only visible actual minerals or wreck salvage, never the last known list', () => {
    const cells = ['#.' + GOODS.map((_, i) => String.fromCharCode(97 + i)).join('')];
    for (const kind of ['wreck', 'asteroid'] as const) {
      const seen = surfaceCells({ kind, cells, live: true });
      expect([...seen.values()].map((a) => a.good)).toEqual([null, ...GOODS]);
      const hidden = surfaceCells({ kind, cells, live: false });
      expect([...hidden.values()].every((a) => a.good === null)).toBe(true);
      expect(hidden.has(index(1, 0))).toBe(false);
    }
  });
});
