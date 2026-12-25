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

import { crewPose, handlingSlot } from '../src/games/belt-foundry/ui/crew-art';
import {
  type BotView,
  type Task,
  type OwnModuleView,
  type OwnShipView,
  type View,
} from '../src/games/belt-foundry/shared';
import { badge } from '../src/games/belt-foundry/ui/atlas';
import { sample } from './belt-foundry-fixture';

describe('hands follow the host projection', () => {
  const room: OwnModuleView = {
    type: 'reactor',
    health: 76,
    rot: 0,
    x: 0,
    y: 0,
    on: true,
    priority: 'medium',
    status: { state: 'running', blockers: [] },
  };
  const v: Pick<View, 'ships' | 'piles'> = {
    piles: {},
    ships: {
      1: {
        ...(Object.values(sample.ships)[0] as OwnShipView),
        modules: { 5: room, 6: { ...room, type: 'storage', x: 3 } },
      },
    },
  };
  const w: BotView = {
    task: 'transfer',
    good: 'steel',
    carrying: null,
    from: { ship: 1, module: 6 },
    to: { ship: 1, module: 5 },
    step: 'working',
    home: { ship: 1, module: 9 },
    place: { ship: 1, start: 0, path: [[1, 1]] },
  };
  const pose = (part: Partial<BotView>, tick = 2) => crewPose(v, { ...w, ...part }, tick);
  const load = { good: 'steel' as const, n: 5 };
  it('distinguishes expected goods, all physical loads, and aborted work', () => {
    expect(pose({})).toMatchObject({ act: 'lift', load: null });
    const symbols = new Set<string>();
    for (const good of [...GOODS, 'energy'] as const) {
      const carrying = good === 'energy' ? good : { good, n: 2 };
      symbols.add(badge(good).split('d="').at(-1)!);
      expect(pose({ carrying, step: 'toTarget' })).toMatchObject({ act: 'haul', load: carrying });
      expect(pose({ carrying, task: null, step: 'home' })).toMatchObject({ act: 'haul', load: carrying });
    }
    expect(symbols.size).toBe(GOODS.length + 1);
    expect(pose({ step: 'home', task: null })).toMatchObject({ act: 'wait', load: null });
    expect(pose({ place: 'depot' })).toBeNull();
  });
  it('separates an empty pickup, working post, installation and repair including repair supplies', () => {
    const actions: Record<Task, string> = {
      collect: 'place',
      transfer: 'place',
      build: 'install',
      energy: 'place',
      supply: 'place',
      store: 'place',
      sort: 'place',
      repair: 'mend',
      operate: 'operate',
    };
    for (const [task, act] of Object.entries(actions))
      expect(
        pose({
          task: task as Task,
          carrying: task === 'repair' || task === 'operate' ? null : task === 'energy' ? 'energy' : load,
        })?.act,
      ).toBe(act);
    expect(pose({ task: 'repair', place: { ship: 1, path: [[3, 0]], start: 0 } })?.act).toBe('lift');
    expect(pose({ task: 'repair', from: null })?.act).toBe('mend');
    expect(pose({ task: 'operate', to: null })?.act).toBe('watch');
    expect(pose({ task: null, step: 'resting' })?.act).toBe('dock');
    const walking: BotView['place'] = {
      ship: 1,
      start: 0,
      path: [
        [0, 0],
        [0, 1],
      ],
    };
    expect(pose({ task: null, step: 'home', place: walking })).toMatchObject({
      act: 'return',
      face: Math.PI / 2,
    });
    expect(pose({ step: 'toSource', place: walking })?.act).toBe('seek');
    expect(crewPose(v, { owner: 2, place: walking }, 1)).toMatchObject({
      act: 'travel',
      load: null,
      rival: true,
    });
  });
  it('faces the free bay beside a full one and takes from the last least-filled stack', () => {
    const storage: NonNullable<OwnModuleView['storage']> = {
      size: 20,
      stacks: [['steel', 20], ['steel', 15], ['steel', 15], null],
      allow: null,
      incoming: {},
      held: {},
    };
    expect(handlingSlot(storage, 'steel', false)).toBe(1);
    expect(handlingSlot(storage, 'steel', true)).toBe(2);
    expect(handlingSlot(storage, 'wire', false)).toBe(3);
    expect(handlingSlot(storage, 'wire', true)).toBe(-1);
  });
});
