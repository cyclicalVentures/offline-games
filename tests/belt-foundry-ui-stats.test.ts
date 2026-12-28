import { describe, expect, it } from 'vitest';
import { CELL, MADE, MODULES, MODULE_TYPES, RECIPES, TICK_RATE, TURN, type ModuleDef, type ModuleType, type Placed } from '../src/games/belt-foundry/shared';
import { manned } from '../src/games/belt-foundry/core/staff';
import { batchEnergy, crew, dps, effect, holds, needsLine, operators, power, statRows } from '../src/games/belt-foundry/ui/stats';
import { facts } from '../src/games/belt-foundry/ui/editor';
import { Lesson } from '../src/games/belt-foundry/ui/lesson';
import { Scene, at, UNARMED } from './belt-foundry/scene';

const def = (t: ModuleType) => MODULES[t] as ModuleDef;
const row = (t: ModuleType, name: string) => statRows(t).find(([n]) => n === name)?.[1];

describe('what a card says about a room', () => {
  it.each(['thruster', 'mediumThruster', 'largeThruster'] as const)('shows only the rated push of the %s', (t) => {
    expect(effect(t)).toBe(MODULES[t].thrust!.main.toLocaleString('en-US') + ' push');
    expect(facts(t)).toContain('away from the nozzle');
    expect(facts(t)).not.toMatch(/sideways|to the side|reverse|% of its full push/i);
  });

  it('only points out a braking nozzle in practice when one is installed facing forward', () => {
    const scene = new Scene();
    const v = scene.view(), s = scene.own(scene.hull());
    const lesson = new Lesson(v, s);
    lesson.phase = 'tour';
    lesson.index = 1;
    const thrusters = Object.values(s.modules).filter((m) => MODULES[m.type].thrust);
    for (const m of thrusters) m.rot = 2;
    expect(lesson.html(v, s, false)).not.toContain('brakes');
    thrusters[0].rot = 0;
    expect(lesson.html(v, s, false)).toContain('front thruster brakes');
  });

  it('names damage for each shot and for each second, light and heavy', () => {
    expect(effect('cannon')).toBe('40 damage/shot (20 DPS)');
    expect(effect('heavyCannon')).toBe('180 damage/shot (45 DPS)');
    expect(effect('beam')).toBe('16 damage/s without gaps');
    expect(effect('heavyBeam')).toBe('40 damage/s without gaps');
  });
  it('does not call a defence a weapon', () => {
    expect(effect('interceptor')).toBe('Stops a cannon shot every 2.5 s');
    expect(effect('shield')).toBe('Soaks up 133 damage when full');
    expect(effect('heavyShield')).toBe('Soaks up 400 damage when full');
    for (const t of ['interceptor', 'shield', 'heavyShield'] as const) expect(facts(t)).not.toContain('DPS');
    for (const t of ['cannon', 'heavyCannon', 'beam', 'heavyBeam'] as const) expect(facts(t)).toContain('DPS is damage a second');
  });
  it('tells power by what really uses it', () => {
    const lines: Partial<Record<ModuleType, [string, string]>> = {
      command: ['3 energy/s all the time', '1 operator, all the time'],
      radar: ['6 energy/s all the time', '1 operator, all the time'],
      reactor: ['Makes 90 energy/s and uses none', '1 operator, all the time'],
      bigReactor: ['Makes 240 energy/s and uses none', '1 operator, all the time'],
      thruster: ['20 energy/s at full push', 'Needs no operator'],
      mediumThruster: ['100 energy/s at full push', 'Needs no operator'],
      largeThruster: ['280 energy/s at full push', 'Needs no operator'],
      drill: ['Up to 15 energy/s while it works', '1 to 2 operators, only while it works. Each one adds as much speed as the first'],
      bigDrill: ['Up to 45 energy/s while it works', '1 to 4 operators, only while it works. Each one adds as much speed as the first'],
      fab1: ['12 energy/s while it works', '1 operator, only while it works'],
      fab2: ['18 energy/s while it works', '2 operators, only while it works'],
      fab3: ['80 energy/s while it works', '2 operators, only while it works'],
      oldFab3: ['25 energy/s while it works', '2 operators, only while it works'],
      cannon: ['5 energy a shot', '1 operator, only in a fight'],
      heavyCannon: ['15 energy a shot', '2 operators, only in a fight'],
      beam: ['16.7 energy/s while it fires', '1 operator, only in a fight'],
      heavyBeam: ['36.7 energy/s while it fires', '2 operators, only in a fight'],
      interceptor: ['5 energy a shot', '1 operator, only in a fight'],
      shield: ['4.5 energy for each damage it takes', '1 operator, only in a fight'],
      heavyShield: ['4.5 energy for each damage it takes', '1 operator, only in a fight'],
      warpCore: ['10 energy/s all the time', '2 operators, all the time'],
      manifold: ['10 energy/s all the time', '2 operators, all the time'],
      warpGnc: ['10 energy/s all the time', '2 operators, all the time'],
      oxygen: ['20 energy/s while it works', 'Needs no operator'],
      bigOxygen: ['80 energy/s while it works', 'Needs no operator'],
      greenhouse: ['16 energy/s while it works', 'Needs no operator'],
      denseStorage: ['6 energy for each ride of the lift', 'Needs no operator'],
    };
    for (const t of MODULE_TYPES) expect([t, power(t), crew(t)]).toEqual([t, ...(lines[t] ?? ['Needs no power', 'Needs no operator'])]);
  });
  it('agrees with the catalogue for every room, and says so where nothing is needed', () => {
    for (const t of MODULE_TYPES) {
      const d = def(t);
      expect(operators(t)).toBe(d.posts?.length ?? 0);
      expect(holds(t)).toBe(d.energy?.store ?? d.reactor?.store ?? d.battery?.store ?? 0);
      if (d.weapon) expect(dps(t)).toBe(d.weapon.damage / d.weapon.reload);
      if (!d.energy && !d.reactor && !d.posts) expect(needsLine(t)).toBe('<span>No power, no operator</span>');
      expect(row(t, 'Size')).toBe(`${d.w} × ${d.h} cells · ${d.mass} mass`);
      expect(facts(t)).not.toMatch(/undefined|NaN/);
    }
    expect(effect('quarters')).toBe('Home for 10 bots');
    expect(effect('storage')).toBe('12 stacks');
    // The water of a colony match is no part, and changes nothing about what a fabricator says of itself.
    expect(effect('fab1')).toBe(`Makes ${MADE.filter((g) => RECIPES[g].tier === 1).length} kinds of parts`);
    expect(['cabin', 'cafeteria', 'bathroom', 'recHall', 'oxygen', 'bigOxygen', 'greenhouse'].map((t) => effect(t as ModuleType))).toEqual([
      'Beds for 2 people',
      '5 people eat at once',
      'One person at a time',
      '4 people play at once',
      'Air for 2 people',
      'Air for 16 people',
      'Grows 4 food a minute',
    ]);
    expect(row('cannon', 'Ammunition')).toBe('1 steel a shot · holds 20');
    expect(row('beam', 'Ammunition')).toBe('None, only energy');
    expect(batchEnergy('fab1', 'steel')).toBe('72');
    expect(batchEnergy('fab2', 'steel')).toBe('54');
    expect(batchEnergy('fab3', 'steel')).toBe('120');
  });
});

describe('the same numbers in a running match', () => {
  const front = UNARMED.modules.filter((m) => m.type !== 'drill');
  const guns = ['cannon', 'heavyCannon'] as const;
  it.each(guns)('come out of a %s that has all it needs', (type) => {
    const s = new Scene({ players: 2 });
    for (const hull of s.state.hulls) hull.stance = 'hold';
    const mine: Placed[] = [...front, at('corridor', 2, 0), at('corridor', 2, -1), at(type, 3, 0)];
    const a = s.ship(mine, { cargo: { steel: 40 } });
    Object.assign(a, { x: 0, y: 300 * CELL, heading: 0, stance: 'hold' });
    const wall = Array.from({ length: 6 }, (_, y) => at('plating', 3, y - 3));
    const b = s.ship([...front, ...wall], { seat: 1 });
    const gun = s.part(a, type);
    const w = def(type).weapon!;
    // Inside the pursuit distance band so the ship never turns its gun away to back off.
    Object.assign(b, { x: Math.round(0.65 * w.range), y: 300 * CELL, heading: TURN / 2, stance: 'hold' });
    s.run(80);
    s.ok({ type: 'attack', ship: a.id, target: b.id, module: s.part(b, 'plating').id });
    s.until(() => manned(s.state, gun), 600);
    const fired: number[] = [];
    let last = 0;
    s.until(() => {
      // Nothing may run out: the card promises what it does with everything at hand.
      s.state.ledger.energyMade += def(type).energy!.store - gun.energy;
      gun.energy = def(type).energy!.store;
      for (const hurt of b.parts) hurt.hp = def(hurt.type).integrity;
      for (const shot of s.state.shots)
        if (shot.owner === 0 && shot.id > last) {
          last = shot.id;
          fired.push(shot.fired);
          expect(shot.damage).toBe(w.damage);
        }
      return fired.length >= 5;
    }, 900);
    const gaps = fired.slice(1).map((t, i) => t - fired[i]);
    expect(gaps).toEqual(gaps.map(() => w.reload * TICK_RATE));
    expect((w.damage * TICK_RATE) / gaps[0]).toBeCloseTo(dps(type), 9);
  });
  it.each(['beam', 'heavyBeam'] as const)('come out of a %s that has all it needs', (type) => {
    const s = new Scene({ players: 2 });
    for (const hull of s.state.hulls) hull.stance = 'hold';
    const a = s.ship([...front, at('corridor', 2, 0), at('corridor', 2, -1), at(type, 3, 0)]);
    Object.assign(a, { x: 0, y: 300 * CELL, heading: 0, stance: 'hold' });
    // Without bots, so that nobody repairs it meanwhile.
    const b = s.ship([...front.filter((m) => m.type !== 'quarters'), ...Array.from({ length: 6 }, (_, y) => at('plating', 3, y - 3))], { seat: 1 });
    Object.assign(b, { x: 26 * CELL, y: 300 * CELL, heading: TURN / 2, stance: 'hold' });
    s.run(80);
    s.ok({ type: 'attack', ship: a.id, target: b.id, module: s.part(b, 'plating').id });
    const gun = s.part(a, type);
    const { store } = def(type).energy!;
    const lit = () => s.state.shots.some((x) => x.weapon === type && x.lands === s.state.tick);
    s.until(lit, 900);
    let harm = 0;
    const seconds = 12;
    for (let i = 0; i < seconds * TICK_RATE; i++) {
      // Nothing may run out: the card promises what it does with everything at hand.
      s.state.ledger.energyMade += store - gun.energy;
      gun.energy = store;
      for (const hurt of b.parts) hurt.hp = def(hurt.type).integrity;
      const before = b.parts.reduce((n, p) => n + p.hp, 0);
      s.run(1);
      expect(lit()).toBe(true);
      harm += before - b.parts.reduce((n, p) => n + p.hp, 0);
    }
    expect(harm / seconds).toBeCloseTo(dps(type), 0);
  });
  it('batches draw what the page says', () => {
    expect(RECIPES.steel.seconds * def('fab1').energy!.use).toBe(72);
  });
});
