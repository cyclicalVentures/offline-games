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
    act: { do: 'pickUp', good: 'steel', at: { ship: 1, module: 6 }, start: 0, end: 4, n: 5 },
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
    expect(pose({})).toMatchObject({ act: 'lift', load: null, reach: 0.5 });
    expect(pose({}, 4)?.act).toBe('wait');
    expect(pose({ act: null })?.act).toBe('wait');
    const symbols = new Set<string>();
    for (const good of [...GOODS, 'energy'] as const) {
      const carrying = good === 'energy' ? good : { good, n: 2 };
      // NIU and lattice share the inset diamond. Compare the complete silhouettes.
      symbols.add([...badge(good).matchAll(/ d="([^"]+)"/g)].map(match => match[1]).join(' '));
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
      claim: 'place',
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
          act: { ...w.act!, at: w.to!, do: task === 'repair' || task === 'operate' ? task : 'putDown' },
          carrying: task === 'repair' || task === 'operate' ? null : task === 'energy' ? 'energy' : load,
        })?.act,
      ).toBe(act);
    expect(pose({ task: 'repair', place: { ship: 1, path: [[3, 0]], start: 0 } })?.act).toBe('lift');
    expect(pose({ task: 'repair', from: null, act: { ...w.act!, at: w.to!, do: 'repair' } })?.act).toBe(
      'mend',
    );
    expect(pose({ task: 'operate', to: null, act: { ...w.act!, at: 'depot', do: 'operate' } })?.act).toBe(
      'watch',
    );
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
    expect(crewPose(v, { owner: 2, place: walking, loaded: false }, 1)).toMatchObject({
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

import { drive, damageLevel } from '../src/games/belt-foundry/ui/motion';
import { MODULE_TYPES } from '../src/games/belt-foundry/shared';
import { readFileSync } from 'node:fs';

describe('room mechanisms', () => {
  const m: OwnModuleView = {
    type: 'drill',
    health: 100,
    on: true,
    x: 0,
    y: 0,
    rot: 0,
    priority: 'medium',
    status: { state: 'running', blockers: [] },
  };
  const progress = { done: 0.3, at: 30, pace: 0.04 };
  it('turns a wheel only on the host running signal and usable power', () => {
    const wheel: OwnModuleView = { ...m, type: 'reactionWheel', energy: { capacity: 225, stored: 50, incoming: 0 } };
    expect(drive(wheel, 5).active).toBe(true);
    expect(drive({ ...wheel, on: false }, 5).active).toBe(false);
    expect(drive({ ...wheel, status: { state: 'ready', blockers: [] } }, 5).active).toBe(false);
    expect(drive({ ...wheel, energy: { capacity: 225, stored: 0, incoming: 1 } }, 5).active).toBe(false);
    const publicWheel = { type: 'reactionWheel', x: 0, y: 0, rot: 0, health: 100, running: false } as const;
    expect(drive(publicWheel, 5).active).toBe(false);
    expect(drive({ ...publicWheel, running: true }, 5).active).toBe(true);
  });
  it('covers the catalogue and every material in the player reading guide', () => {
    const matrix = readFileSync('docs/belt-foundry/overhead-animation.md', 'utf8');
    for (const item of [...MODULE_TYPES, ...GOODS, 'energy']) expect(matrix).toContain('| ' + item + ' |');
  });
  it('holds the drill and all three fabrication tools when the host stops the cycle', () => {
    const drill = { rock: 17, x: 2, y: 2, cut: progress };
    expect(drive(m, 35).active).toBe(false);
    expect(drive({ ...m, drill }, 35)).toMatchObject({ active: true, phase: 0.5 });
    for (const type of ['fab1', 'fab2', 'fab3'] as const) {
      const fab: NonNullable<OwnModuleView['fab']> = {
        good: 'steel',
        set: 'steel',
        tier: 1,
        changing: null,
        batch: progress,
        limit: null,
        have: 0,
        rate: 0,
        bestRate: 60,
      };
      expect(drive({ ...m, type, fab }, 35)).toMatchObject({ active: true, phase: 0.5 });
      expect(drive({ ...m, type, fab: { ...fab, batch: { ...progress, pace: 0 } } }, 50)).toMatchObject({
        active: false,
        phase: 0.3,
      });
    }
    expect(
      drive({ ...m, type: 'reactor', energy: { stored: 100, capacity: 100, incoming: 0 } }, 40).active,
    ).toBe(false);
  });
  it('shows interrupted supply, arrival and disconnection independently of work', () => {
    const room: OwnModuleView = {
      ...m,
      energy: { capacity: 300, stored: 0, incoming: 1 },
      status: {
        state: 'blocked',
        blockers: [{ code: 'noEnergy', need: 1, stored: 0, supply: 'coming' }, { code: 'unreachable' }],
      },
    };
    expect(drive(room, 100)).toMatchObject({
      powered: false,
      receiving: true,
      active: false,
    });
    expect(signsOf(room).map((s) => s.mark)).toEqual(['energy', 'path']);
  });
  it('changes wear exactly at the projected thresholds', () => {
    expect([100, 99, 75, 74, 50, 49, 30, 29, 25, 24, 1].map(damageLevel)).toEqual([
      0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5,
    ]);
  });
});

import { flashes, litEnd, muzzle, traceShot } from '../src/games/belt-foundry/ui/effects';
import { signsOf } from '../src/games/belt-foundry/ui/signs';
import { type Cover, type ShotView } from '../src/games/belt-foundry/shared';

describe('world effects share host geometry and actual impact identity', () => {
  const pose = { x: 0, y: 0, heading: 0 };
  const from = { x: -1000, y: 1500 },
    to = { x: 5000, y: 1500 },
    pivot = { x: 0, y: 0 };
  const cover: Cover = { ...pose, cells: ['###', '.#.', '###'], pivot, radius: 5000 };
  const shot: ShotView = {
    from,
    to,
    weapon: 'beam',
    gun: { ship: 1, module: 3 },
    result: 'hit',
    fired: 10,
    lands: 10,
    ship: 7,
    module: 19,
  };
  it('stops at the nearest filled cell even when several bodies overlap the ray', () => {
    expect(litEnd([{ ...cover, x: 2000 }, cover], from, to)).toEqual({ x: expect.closeTo(1000, 6), y: 1500 });
    expect(traceShot(shot, 11, [cover])?.end).toEqual({ x: expect.closeTo(1000, 6), y: 1500 });
    expect(traceShot(shot, 11, [{ ...cover, cells: ['###', '...', '###'] }])?.end).toEqual(to);
    expect(muzzle(pose, pivot, { type: 'drill', rot: 1, x: 0, y: 0 })).toEqual({
      x: expect.closeTo(1000, 6),
      y: expect.closeTo(2000, 6),
    });
  });
  it('clips to intervening solid decks and leaves the firing deck and empty spaces clear', () => {
    const body = { ...pose, pivot, radius: 5000 };
    const solid = (x: number, y: number) => x === 2 && y === 1;
    const mask = { id: 9, body, solid };
    expect(traceShot(shot, 10, [], [mask])?.end.x).toBeCloseTo(2000, 6);
    expect(traceShot(shot, 10, [], [{ ...mask, id: 1 }])?.end).toEqual(to);
    expect(traceShot(shot, 10, [], [{ ...mask, solid: () => false }])?.end).toEqual(to);
    expect(traceShot(shot, 10, [cover], [mask])?.end.x).toBeCloseTo(1000, 6);
  });
  it('uses only the travelled segment in flight and expires impact cues by match time', () => {
    const shell = { ...shot, weapon: 'cannon' as const, result: 'flying' as const, lands: 20 };
    const frame = traceShot(shell, 12, [cover])!;
    expect(frame.end).toEqual({ x: 200, y: 1500 });
    expect(frame.start.x).toBeGreaterThan(shell.from.x);
    expect(frame.contact).toBeNull();
    expect(traceShot(shot, 9, [])).toBeUndefined();
    expect(traceShot(shot, 15, [])).toBeUndefined();
  });
  it('highlights the actual front room and shield only, with recoil on the firing gun', () => {
    const shell = { ...shot, weapon: 'cannon' as const };
    const cues = flashes({ 1: { ...shell, shield: 22 } }, 11);
    expect(flashes({ 1: { ...shell, shield: 19 } }, 11).hit.get(19)).toMatchObject({
      ship: 7,
      strength: 0.8,
      shield: 0.8,
    });
    expect([...cues.hot.keys()]).toEqual([3]);
    expect([...cues.hit.keys()]).toEqual([19, 22]);
    expect(cues.hit.get(19)).toMatchObject({ ship: 7, shield: 0, strength: 0.8 });
    expect(cues.hit.get(22)).toMatchObject({ ship: 7, shield: 0.8, strength: 0 });
    for (const result of ['flying', 'missed', 'intercepted', 'blocked', 'shielded'] as const)
      expect(flashes({ 1: { ...shell, result } }, 10).hit.size).toBe(0);
    expect(flashes({ 1: shell }, 16).hit.size).toBe(0);
  });
  it('lets a beam glow at both ends for as long as it shines, and a moment longer', () => {
    const long = { ...shot, weapon: 'beam' as const, fired: 10, lands: 60 };
    for (const tick of [10, 25, 44, 60, 61]) {
      const { hot, hit } = flashes({ 1: long }, tick);
      expect(hot.get(3), String(tick)).toBeGreaterThan(0.3);
      expect(hit.get(19)!.strength, String(tick)).toBeGreaterThan(0.2);
    }
    for (const tick of [9, 65]) expect(flashes({ 1: long }, tick)).toEqual({ hot: new Map(), hit: new Map() });
  });
});

import { BayChanges } from '../src/games/belt-foundry/ui/cutaway';
it('marks actual changed bays even for a deposit split across distant spaces and clears on reconnect', () => {
  const marks = new BayChanges();
  const v = structuredClone(sample);
  const ship = v.ships[1] as OwnShipView;
  const [key, m] = Object.entries(ship.modules).find(([, room]) => !!room.storage)!;
  const stacks = m.storage!.stacks;
  stacks[0] = ['steel', 20];
  stacks[1] = ['steel', 18];
  stacks[5] = null;
  marks.sample(v);
  expect(marks.get(+key)?.some(Boolean)).toBe(false);
  const next = structuredClone(v);
  next.tick += 2;
  const after = (next.ships[1] as OwnShipView).modules[+key].storage!.stacks;
  after[1] = ['steel', 20];
  after[5] = ['steel', 3];
  marks.sample(next);
  expect(marks.get(+key)?.[0]).toBeUndefined();
  for (const slot of [1, 5]) expect(marks.get(+key)?.[slot]).toEqual({ received: true, tick: next.tick });
  marks.sample({ ...v, tick: next.tick + 12 });
  expect(marks.get(+key)?.some(Boolean)).toBe(false);
});
