import { describe, expect, it, vi } from 'vitest';
import { CELL, TURN, botAt, type BotView, type EventView, type View } from '../../src/games/belt-foundry/shared';
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre } from '../../src/games/belt-foundry/core/hull';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { Scene, at, g, UNARMED } from './scene';

vi.setConfig({ testTimeout: 30_000 });

/** Everything a screen needs to draw what goes on, without guessing. */
const events = (view: View, what?: EventView['what']) => Object.values(view.events).filter((e) => !what || e.what === what);
const held = (b: BotView) => (b.carrying === 'energy' ? 'energy' : (b.carrying?.good ?? null));

describe('what a bot does with its hands', () => {
  it('is always told with exact ticks, and always fits what it carries', () => {
    const scene = new Scene({ empty: false, seed: 7 });
    const { state } = scene;
    const rock = Object.keys(scene.view().rocks).map(Number)[0];
    scene.ok({ type: 'mine', ship: scene.hull().id, rock, queue: false });
    const seen = { pickUp: 0, putDown: 0, repair: 0, operate: 0 };
    let before = scene.view();
    for (let i = 0; i < 1500; i++) {
      step(state);
      const view = viewFor(state, 0);
      for (const [id, b] of Object.entries(view.bots)) {
        const old = before.bots[Number(id)];
        const { act } = b;
        // Hands only ever fill at the end of a pickup and only empty at the end of a putdown or into a repair.
        if (old && held(old) !== held(b)) {
          expect(act).not.toBeNull();
          if (held(b)) expect(act).toMatchObject({ do: 'pickUp', good: held(b), end: view.tick });
          else expect(act!.do === 'putDown' ? act!.end : act!.start).toBe(view.tick);
        }
        if (!act) continue;
        const going = act.start <= view.tick && (act.end === null || view.tick < act.end);
        if (act.start === view.tick) seen[act.do]++;
        if (!going) continue;
        expect(b.step).toBe('working');
        if (act.do === 'pickUp') expect(b.carrying).toBeNull();
        if (act.do === 'putDown') expect(held(b)).toBe(act.good);
        // It stands still while it works with its hands.
        const spot = botAt(b.place, view.tick);
        if (spot) expect(spot.moving).toBe(false);
      }
      before = view;
    }
    expect(seen.pickUp).toBeGreaterThan(20);
    expect(seen.putDown).toBeGreaterThan(20);
    expect(seen.operate).toBeGreaterThanOrEqual(3);
  });

  it('can be told from any one view, however late it comes', () => {
    const scene = new Scene({ empty: false, seed: 7 });
    const { state } = scene;
    // A phone that only gets a view now and then still learns of the last thing each bot did.
    let late = 0;
    for (let i = 0; i < 600; i++) {
      step(state);
      if (i % 9) continue;
      const view = viewFor(state, 0);
      for (const b of Object.values(view.bots)) if (b.act?.end != null && b.act.end < view.tick) late++;
    }
    expect(late).toBeGreaterThan(20);
  });

  it('tells apart fetching material for a repair and repairing', () => {
    const scene = new Scene();
    const { state } = scene;
    const hull = scene.hull();
    const part = scene.part(hull, 'smallStorage');
    scene.give(hull, { steel: 20 });
    hurt(state, hull, part, 90, partCentre(hull, part));
    const acts: string[] = [];
    let strength = part.hp,
      // What was seen a tick ago. A bot that is done may start on the next thing in the same tick.
      before: { end: number | null }[] = [];
    scene.until(() => {
      const work = Object.values(scene.view().bots).flatMap((b) => (b.act?.do === 'repair' ? [b.act] : []));
      for (const b of Object.values(scene.view().bots))
        if (b.task === 'repair' && b.act?.start === state.tick) {
          acts.push(b.act.do + ' ' + b.act.good);
          if (b.act.do !== 'repair') continue;
          expect(b.act.at).toEqual({ ship: hull.id, module: part.id });
          // It starts with bare hands where all the material is still there.
          expect(b.act.n > 0).toBe(b.act.good !== null);
          expect(b.carrying).toBeNull();
        }
      // The strength comes when somebody is done, never before.
      if (part.hp > strength) expect(before.some((w) => w.end === state.tick)).toBe(true);
      strength = part.hp;
      before = work;
      return events(scene.view(), 'repaired').length;
    }, 3000);
    expect(acts).toContain('pickUp steel');
    expect(acts).toContain('repair steel');
    expect(events(scene.view(), 'repaired')[0]).toMatchObject({ ship: hull.id, module: part.id, type: 'smallStorage', tick: state.tick });
    expect(scene.module(hull, part).health).toBe(100);
  });
});

describe('why a module comes or goes', () => {
  it('is told for building, moving and taking apart', () => {
    const scene = new Scene();
    const hull = scene.hull();
    scene.give(hull, { steel: 60 });
    const plate = scene.part(hull, 'wedge');
    scene.refit(hull, (d) => [...d.filter((m) => m.id !== plate.id), { ...at('plating', -2, 3), id: null }]);
    let view = scene.view();
    expect(events(view, 'removed')).toEqual([expect.objectContaining({ module: plate.id, type: 'wedge', x: plate.x, y: plate.y, tick: view.tick })]);
    const [built] = events(view, 'built');
    expect(scene.own(hull).modules[built.module]).toMatchObject({ type: 'plating', x: built.x, y: built.y });
    const fresh = hull.parts.find((p) => p.id === built.module)!;
    const was = { x: fresh.x, y: fresh.y, rot: fresh.rot };
    expect(scene.refit(hull, (d) => d.map((m) => (m.id === fresh.id ? { ...m, x: m.x + 1 } : m)))).toMatchObject({ ok: true });
    view = scene.view();
    expect(events(view, 'moved')).toEqual([expect.objectContaining({ module: fresh.id, was, x: was.x + 1 })]);
    // They are news for three seconds and never come back.
    scene.run(31);
    expect(scene.view().events).toEqual({});
  });

  it('is told for damage, to everybody who can see it and to nobody else', () => {
    const scene = new Scene({ players: 3 });
    const { state } = scene;
    const ship = (seat: number, x: number, y: number) => {
      const hull = scene.ship(UNARMED.modules, { seat });
      return Object.assign(hull, { x: x * CELL, y: y * CELL, heading: seat ? TURN / 2 : 0 });
    };
    const a = ship(0, 0, 330),
      b = ship(1, 40, 330);
    scene.run(4);
    const drill = scene.part(b, 'drill');
    hurt(state, b, drill, 999, partCentre(b, drill));
    for (const seat of [0, 1])
      expect(events(scene.view(seat), 'destroyed')).toEqual([expect.objectContaining({ ship: b.id, module: drill.id, type: 'drill', tick: state.tick })]);
    expect(scene.view(2).events).toEqual({});
    // A ship that loses its last command module and its crew becomes a wreck.
    for (const type of ['quarters', 'command'] as const) hurt(state, b, scene.part(b, type), 999, partCentre(b, b.parts[0]));
    scene.until(() => !state.hulls.includes(b), 30);
    const [gone] = events(scene.view(0), 'brokeOff').filter((e) => e.rock !== undefined);
    expect(gone.ship).toBe(b.id);
    expect(gone.n).toBeGreaterThan(3);
    expect(state.rocks.find((r) => r.id === gone.rock)?.kind).toBe('wreck');
    expect(a.parts.length).toBe(UNARMED.modules.length);
  });

  it('changes nothing about the match itself, and is the same after saving', () => {
    const run = (every: number, strip: boolean) => {
      const scene = new Scene({ players: 2, empty: false, seed: 11 });
      let { state } = scene;
      for (let i = 0; i < 700; i++) {
        if (every && i % every === 0) state = JSON.parse(JSON.stringify(state)) as State;
        // As if it had been saved by a build that knew nothing of this.
        if (strip && i % 50 === 0) {
          delete state.events;
          for (const corp of state.corps) for (const bot of corp.bots) delete bot.act;
        }
        step(state);
      }
      const whole = hashOf(state);
      delete state.events;
      for (const corp of state.corps) for (const bot of corp.bots) delete bot.act;
      return { whole, rest: hashOf(state), steel: cargoOf(state.hulls[0])[g('steel')] };
    };
    const plain = run(0, false);
    expect(run(13, false)).toEqual(plain);
    expect(run(0, true).rest).toBe(plain.rest);
  });
});
