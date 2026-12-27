import { describe, expect, it, vi } from 'vitest';
import { CELL, PROJECT, RAW, type Command, type Placed, type RivalShipView, type Stock } from '../../src/games/belt-foundry/shared';
import { inventory } from '../../src/games/belt-foundry/core/audit';
import { pour } from '../../src/games/belt-foundry/core/bag';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { cargoOf, partCentre } from '../../src/games/belt-foundry/core/hull';
import { decide, newMind, type Mind } from '../../src/games/belt-foundry/core/rivals';
import { foresee } from '../../src/games/belt-foundry/core/rivals/foresee';
import { survey } from '../../src/games/belt-foundry/core/rivals/survey';
import { AMMO, outlook } from '../../src/games/belt-foundry/core/rivals/war';
import { raid, threat } from '../../src/games/belt-foundry/core/rivals/worth';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import * as first from '../../src/games/belt-foundry/core/rivals/first/growth';
import { shipWith } from '../../src/games/belt-foundry/core/rivals/design';
import { GROWTH, shipAfter } from '../../src/games/belt-foundry/core/rivals/growth';
import { makeAsteroid, oreIn } from '../../src/games/belt-foundry/core/rocks';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { BOLT } from '../../src/games/belt-foundry/core/rules';
import type { Hull } from '../../src/games/belt-foundry/core/state';
import { Scene, at, g } from './scene';
import { FIRST_UNARMED } from './unarmed';

vi.setConfig({ testTimeout: 30_000 });

/** The ship a rival has before it builds the project, with one gun or with armor and two guns. */
const ONE_GUN = shipAfter(GROWTH.slice(0, GROWTH.findIndex((s) => s.name === 'a shield') + 1));
const TWO_GUNS = shipWith(2);
/** Somebody else's ship of about the same size, built on the first ship of 0.21.0 without the light beam of the first ship. */
const theirs = (steps: number, ...more: Placed[]) => [...FIRST_UNARMED.modules, ...first.GROWTH.slice(0, steps).flatMap((s) => s.modules), ...more];
const ARMED = 13;
const total = (hull: Hull) => hull.parts.reduce((n, p) => n + p.hp, 0);

/**
 * A rival in seat 0 and somebody else in seat 1 at one rock in the open. Nothing
 * tells the rival what to do. It sees its own view and gives ordinary commands.
 */
function meeting(mine: Placed[], rival: Placed[], { steel = 300, other = 60, far = 24, open = false } = {}) {
  const scene = new Scene({ players: 2 });
  const { state } = scene;
  const streams = { rock: streamSeed(7, 'rock') };
  const place = (x: number, y: number, radius: number, ore: Stock) => {
    const rock = makeAsteroid(streams, 'rock', state.nextBody++, x * CELL, y * CELL, radius, 0.5, ore);
    state.rocks.push(rock);
    pour(state.ledger.start, oreIn(rock));
    return rock;
  };
  const rock = place(0, 330, 9, { iron: 3, copper: 2, silica: 2 });
  // Between the two there is some of everything, so nobody has to go and look for anything.
  const spare = place(-130, 330, 8, { iron: 3, carbon: 2, ice: 1, stellium: 1 });
  const first = [...state.hulls];
  const add = (seat: number, modules: Placed[], x: number, heading: number, cargo: Stock) => {
    const hull = scene.ship(modules, { seat, cargo });
    // Out in the open there is no rock between them.
    Object.assign(hull, { x: x * CELL, y: (open ? 270 : 330) * CELL, heading });
    return hull;
  };
  const a = add(0, mine, -far, 0, { steel, wire: 10 });
  const b = add(1, rival, far, 32768, { steel: other });
  // The ships they started with are not needed.
  for (const hull of first) {
    scene.strip(hull);
    for (const part of hull.parts) {
      pour(state.ledger.start, part.made, -1);
      scene.drain(part);
    }
    state.hulls = state.hulls.filter((h) => h !== hull);
    state.corps[hull.owner].bots = state.corps[hull.owner].bots.filter((x) => x.home !== hull.id);
  }
  // From here on seat 0 plays by itself, without a thought for the depot. It has had time to look at both rocks.
  scene.run(60);
  state.corps[0].human = false;
  state.corps[0].mind = { ...newMind(), shut: 1e9 };
  scene.run(2);
  if (!open) scene.ok({ type: 'mine', ship: b.id, rock: rock.id, queue: false }, 1);
  return { scene, state, a, b, rock, spare, mind: () => state.corps[0].mind as Mind };
}

describe('a rival that meets somebody', () => {
  it('leaves a peaceful miner alone on Relaxed while Expert can contest the same rock', () => {
    const calm = meeting(TWO_GUNS, theirs(8));
    calm.state.corps[0].difficulty = 'relaxed';
    calm.scene.run(900);
    expect(calm.mind().war).toBeNull();
    expect(calm.state.ledger.fired[g('steel')]).toBe(0);

    const expert = meeting(TWO_GUNS, theirs(8));
    expert.state.corps[0].difficulty = 'expert';
    expert.scene.until(() => expert.mind().war, 1500);
    expect(expert.mind().war).toMatchObject({ why: 'ore', target: expert.b.id });
    expert.scene.until(() => expert.state.ledger.fired[g('steel')], 900);
  });

  it('goes for whoever drills at its rock when the odds are good, with an ordinary attack order', () => {
    const { scene, state, a, b, mind } = meeting(TWO_GUNS, theirs(8));
    const all = inventory(state);
    const drills = b.parts.filter((p) => p.type === 'drill').map((p) => p.id);
    scene.until(() => mind()?.war, 1500);
    expect(mind().war).toMatchObject({ why: 'ore', ship: a.id, target: b.id });
    scene.until(() => a.route[0]?.kind === 'attack', 30);
    expect(drills).toContain(a.route[0].aim);
    scene.until(() => state.shots.some((s) => s.owner === 0 && s.result === 'hit'), 900);
    // Every shot of a cannon costs it steel of its own.
    scene.until(() => state.ledger.fired[g('steel')], 200);
    // It stops when nobody drills there any more, and does not start again at once.
    scene.until(() => !mind().war, 1800);
    expect(b.parts.filter((p) => p.type === 'drill' && p.hp >= 60)).toEqual([]);
    expect(mind().peace).toBeGreaterThan(state.tick + 1000);
    expect(b.parts.length).toBeGreaterThan(20);
    const now = inventory(state);
    // Its machines may have run a batch meanwhile.
    const { fired, consumed, produced } = state.ledger;
    expect(now.map((n, i) => n + fired[i] + consumed[i] - produced[i])).toEqual(all);
  });

  it('leaves them alone when the odds are bad, even at ore that is hardly anywhere', () => {
    // It has so little steel that it cannot put on armor for a good minute. After that the odds are good.
    const { scene, state, a, b, mind } = meeting(ONE_GUN, theirs(ARMED, ...first.SECOND_GUN.modules, at('cannon', -7, 4, 2)), { steel: AMMO, other: 200 });
    for (let i = 0; i < 6; i++) {
      scene.run(100);
      const { ships } = viewFor(state, 0);
      expect(foresee([ships[a.id]], [ships[b.id]]).score).toBeLessThan(0);
    }
    expect(state.nextShot).toBe(1);
    expect(mind().war).toBeNull();
    expect(['mine', 'scout']).toContain(mind().errand.kind);
  });

  it('does not start anything with a hurt ship or without steel for its guns', () => {
    const { scene, state, mind } = meeting(TWO_GUNS, theirs(8), { steel: 0 });
    scene.run(600);
    expect(state.nextShot).toBe(1);
    expect(mind().war).toBeNull();
  });

  /** Somebody much stronger shoots at it until it runs. */
  function chased() {
    const all = meeting(ONE_GUN, theirs(ARMED, ...first.SECOND_GUN.modules, at('cannon', 2, 5), at('cannon', -7, 4, 2)), { other: 200, open: true });
    const { scene, state, a, b, mind } = all;
    const target = a.parts.find((p) => p.type === 'cannon')!;
    scene.ok({ type: 'attack', ship: b.id, target: a.id, module: target.id } as Command, 1);
    scene.until(() => mind().errand.kind === 'home', 2400);
    const home = state.world.zones[0];
    return { ...all, apart: () => Math.hypot(a.x - b.x, a.y - b.y) / CELL, isHome: () => Math.hypot(a.x - home.x, a.y - home.y) < home.radius };
  }

  it('runs home from somebody stronger who shoots and follows it, and is safe there', () => {
    const { scene, state, a, b, rock, mind, isHome } = chased();
    scene.until(() => {
      // They keep it in sight all the way.
      if (state.tick % 50 === 0) Object.assign(b, { x: a.x + 100 * CELL, y: a.y, vx: 0, vy: 0, route: [] });
      return isHome();
    }, 2400);
    const arrived = total(a);
    scene.run(400);
    expect(total(a)).toBeGreaterThanOrEqual(arrived);
    expect(mind().skip[rock.id]).toBeGreaterThan(state.tick);
    expect(mind().war).toBeNull();
  });

  it('turns back to work when they do not follow, stays away from them, and repairs with real goods', () => {
    const { scene, state, a, b, rock, mind, apart, isHome } = chased();
    // They are told to stay. With their order to attack they would come after it.
    scene.ok({ type: 'stop', ship: b.id }, 1);
    const material = () => a.parts.reduce((n, p) => n + p.made.reduce((x, y) => x + y, 0), 0);
    let hurt = total(a),
      made = material();
    const low = () => ((hurt = Math.min(hurt, total(a))), (made = Math.min(made, material())));
    scene.until(() => (low(), mind().errand.kind !== 'home'), 2400);
    expect(isHome()).toBe(false);
    expect(mind().errand.target).not.toBe(rock.id);
    let near = Infinity;
    scene.until(() => {
      low();
      near = Math.min(near, apart());
      return total(a) > hurt + 30 && material() > made;
    }, 4800);
    // The first scratches cost nothing, holes do. All that time it kept out of the range of any gun.
    expect(near).toBeGreaterThan(110);
    expect(mind().skip[rock.id]).toBeGreaterThan(state.tick);
    expect(mind().war).toBeNull();
  });

  it('stays at its ore when a bolt of the quasar strikes it, for nobody shoots at it', () => {
    const { scene, state, a, mind } = meeting(ONE_GUN, theirs(7));
    mind().peace = 1e9;
    scene.until(() => mind().errand.kind === 'mine', 1200);
    scene.run(20);
    const { target, since } = mind().errand;
    // What `runQuasar` does to the module it meets.
    hurt(state, a, a.parts.find((p) => p.type === 'largeStorage')!, BOLT.damage, { x: a.x, y: a.y });
    scene.run(60);
    expect(mind().fled).toBeLessThanOrEqual(0);
    expect(mind().errand).toEqual({ kind: 'mine', target, since });
  });

  it('leaves the reach of the quasar when its reactor is nearly gone, has it mended outside, and comes back', () => {
    const { scene, state, a, rock, spare, mind } = meeting(ONE_GUN, theirs(7));
    mind().peace = 1e9;
    // Where no bolt comes there is another rock, and it would rather work there. This is about the one it has to come back to.
    mind().skip[spare.id] = 1e9;
    scene.until(() => mind().errand.kind === 'mine' && mind().errand.target === rock.id, 1200);
    // The rock lies at the edge of its reach. Every bolt is taken away as soon as it is fired, so only one room is hurt.
    const quasar = { x: 0, y: 180 * CELL, radius: 0, reach: 170 * CELL };
    state.world.quasar = quasar;
    const quiet = (done: () => boolean) => () => ((state.bolts = []), done());
    const reactor = a.parts.find((p) => p.type === 'reactor')!;
    const whole = reactor.hp;
    hurt(state, a, reactor, whole * 0.65, { x: a.x, y: a.y });
    scene.until(quiet(() => mind().errand.kind === 'aside'), 60);
    scene.until(quiet(() => Math.hypot(a.x - quasar.x, a.y - quasar.y) > quasar.reach + 20 * CELL), 1200);
    expect(mind().fled).toBeLessThanOrEqual(0);
    scene.until(quiet(() => mind().errand.kind === 'mine' && mind().errand.target === rock.id), 1500);
    expect(reactor.hp).toBeGreaterThan(whole * 0.4);
  });

  it('goes on with the new ship it gets when the crew of a bigger one is gone', () => {
    const { scene, state, a, mind } = meeting(ONE_GUN, theirs(7));
    mind().peace = 1e9;
    scene.until(() => mind().ship === a.id, 60);
    for (const part of a.parts.filter((p) => p.type === 'quarters')) hurt(state, a, part, 1e4, { x: a.x, y: a.y });
    scene.until(() => state.hulls.some((h) => h.owner === 0 && h.id !== a.id), 1200);
    const fresh = state.hulls.find((h) => h.owner === 0 && h.id !== a.id)!;
    expect(a.parts.length).toBeGreaterThan(fresh.parts.length + 6);
    scene.until(() => mind().ship === fresh.id && fresh.route.length > 0, 600);
    expect(mind().errand.kind).not.toBe('home');
  });

  it('strikes at the project of whoever is far ahead, and picks up what falls out', () => {
    const { scene, state, b, mind } = meeting(TWO_GUNS, theirs(14), { other: 0, open: true });
    const project = b.parts.find((p) => p.type === 'warpGnc')!;
    const lead = () => scene.view(0).corps[1].project.warpGnc.installed;
    const had = lead();
    scene.until(() => mind()?.war?.why === 'lead', 1500);
    // Bots fetch parts of it while the guns still fire.
    const fell = () => state.corps[0].bots.some((x) => x.job?.task === 'collect' && x.n > 0 && x.good! >= RAW.length);
    let fetched = false;
    scene.until(() => ((fetched ||= fell()), !b.parts.includes(project) || lead() < had * 0.7), 3000);
    scene.until(() => fetched || fell(), 3000);
  });

  it('robs a weaker ship that is out in the open of two storage rooms, and leaves it the rest', () => {
    const { scene, state, a, b, mind } = meeting(TWO_GUNS, theirs(9), { open: true });
    const rooms = () => b.parts.filter((p) => p.type === 'storage').length;
    const had = rooms();
    expect(had).toBeGreaterThan(2);
    scene.give(b, { steel: 100, wire: 100, control: 40 });
    scene.until(() => mind().war, 600);
    expect(mind().war).toMatchObject({ why: 'raid', ship: a.id, target: b.id });
    scene.until(() => !mind().war, 1800);
    expect(had - rooms()).toBe(2);
    expect(b.parts.some((p) => p.type === 'command')).toBe(true);
    // It does not come back for more at once, and its bots fetch what fell out.
    expect(mind().peace).toBeGreaterThan(state.tick + 3000);
    scene.until(() => state.corps[0].bots.some((x) => x.job?.task === 'collect' && x.n > 0 && x.good! >= RAW.length), 1200);
  });

  it('finds a second raid worth less than the first, until there is something aboard again', () => {
    const { state, a, b, mind } = meeting(TWO_GUNS, theirs(9), { open: true });
    const worth = (left: number | null, ago = 0) => {
      const view = viewFor(state, 0);
      const s = survey(view, { ...structuredClone(mind()), hauls: left === null ? {} : { 1: { tick: state.tick - ago, left } } })!;
      const them = view.ships[b.id] as RivalShipView;
      return raid(s, b.id, them, s.ship, outlook(s, them, s.ship), true);
    };
    expect(mind().ship === a.id || !mind().ship).toBe(true);
    const first = worth(null);
    const again = worth(20);
    expect(first.net).toBeGreaterThan(0);
    expect(again.loot).toBeLessThan(first.loot / 2);
    // Between two companies whatever the other one loses still helps, but far less than at first.
    expect(again.net).toBeLessThan(first.net / 3);
    // Two drills have brought in enough after ten minutes, and nobody is safe for ever.
    expect(worth(20, 1200).loot).toBeGreaterThan(again.loot);
    expect(worth(20, 6000).net).toBeGreaterThan(first.net * 0.9);
  });
  it('counts ore that somebody else loses by how near the end they are, and by how many are in the race', () => {
    const { state, mind } = meeting(TWO_GUNS, theirs(9), { open: true });
    // What one ore that company 1 loses is worth to company 0, in ore of its own.
    const worth = (...parts: number[]) => {
      const view = structuredClone(viewFor(state, 0));
      parts.forEach((n, seat) => {
        view.corps[seat] ??= structuredClone(view.corps[1]);
        PROJECT.forEach((type, i) => Object.assign(view.corps[seat].project[type], { installed: 100 * Math.max(0, Math.min(1, n - i)), needed: 100 }));
      });
      return threat(survey(view, structuredClone(mind()))!, 1, 1);
    };
    // Between two it is as good as ore of its own, and between four equal ones a third of that.
    expect(worth(1, 1)).toBeCloseTo(1, 1);
    expect(worth(1, 1, 1, 1)).toBeCloseTo(1 / 3, 1);
    // To rob the last one hardly helps, and to stop somebody near the end is worth more than any ore of its own.
    expect(worth(2, 0, 2, 2)).toBeLessThan(0.2);
    expect(worth(1, PROJECT.length - 0.5, 1, 1)).toBeGreaterThan(3);
    expect(worth(1, 3, 1, 1)).toBeGreaterThan(worth(1, 2, 1, 1));
  });

  it('waits outside for somebody who is well ahead and sits at home, wherever the edge of that is, but not for ever', () => {
    for (const cells of [110, 70]) {
      const { scene, state, a, b, mind } = meeting(TWO_GUNS, theirs(15), { open: true });
      const zone = state.world.zones[1];
      zone.radius = cells * CELL;
      Object.assign(b, { x: zone.x, y: zone.y, route: [] });
      // Close by, so that the test does not take long.
      Object.assign(a, { x: zone.x * 0.6, y: zone.y * 0.6 });
      scene.until(() => mind().errand.kind === 'watch', 1200);
      scene.until(() => !a.route.length, 1200);
      const far = Math.hypot(a.x - zone.x, a.y - zone.y);
      expect(far).toBeGreaterThan(zone.radius);
      expect(far).toBeLessThan(zone.radius + 60 * CELL);
      expect(state.nextShot).toBe(1);
      scene.until(() => mind().errand.kind !== 'watch', 2400);
      expect(mind().peace).toBeGreaterThan(state.tick);
    }
  });

  it('decides on nothing but its own view', () => {
    const { scene, state, a, mind } = meeting(TWO_GUNS, theirs(8));
    let before = '';
    scene.until(() => {
      if (mind()?.war) return true;
      before = JSON.stringify(mind());
      return false;
    }, 1500);
    // The same moment once more, with what it knew right before.
    a.route = [];
    const view = JSON.parse(JSON.stringify(scene.view(0)));
    const thought = () => JSON.parse(before) as Mind;
    const first = decide(view, thought());
    expect(first.some((c) => c.type === 'attack')).toBe(true);
    // Money, goods and energy of the other side are none of its business.
    state.accounts[1].cash = 5;
    for (const part of state.hulls[1].parts) if (part.store) part.store = part.store.map(() => null);
    expect(decide(JSON.parse(JSON.stringify(scene.view(0))), thought())).toEqual(first);
  });
});

describe('a rival whose engines are cut off from its bots', () => {
  /** Its ship after a lost fight: no way to the engines, no energy in them, none at the front, not one plate of steel, and nobody near. */
  function wrecked(goods: Stock) {
    const { scene, state, a, b, mind } = meeting(TWO_GUNS, theirs(8), { steel: 0, open: true, far: 200 });
    const gone = a.parts.filter((p) => (p.type === 'corridor' && p.x < -2 && (p.y === -5 || (p.x === -4 && [-4, -1, 0].includes(p.y)))) || p.type === 'radar' || (p.type === 'quarters' && p.y < -5) || (p.type === 'thruster' && p.x > 0));
    for (const part of gone) hurt(state, a, part, 9999, partCentre(a, part));
    for (const pile of state.piles) state.ledger.start[pile.good] -= pile.n;
    state.piles = [];
    scene.strip(a);
    scene.give(a, goods);
    for (const part of a.parts) if (part.type === 'thruster') scene.drain(part);
    Object.assign(a, { vx: 0, vy: 0, spin: 0 });
    return { scene, state, a, b, mind, armor: () => a.parts.filter((p) => p.type === 'plating').length };
  }
  it('takes armor off for the missing corridors, and flies again', () => {
    const { scene, a, mind, armor } = wrecked({ copper: 40 });
    const had = armor(),
      from = { x: a.x, y: a.y };
    scene.run(200);
    expect(armor()).toBe(had);
    expect(cargoOf(a)[g('steel')]).toBe(0);
    scene.until(() => Math.hypot(a.x - from.x, a.y - from.y) > 20 * CELL, 2400);
    expect(armor()).toBeLessThan(had);
    expect(armor()).toBeGreaterThan(had - 4);
    expect(mind().stuck).toBe(0);
  });
  it('leaves its armor on while there is steel aboard', () => {
    const { scene, a, armor } = wrecked({ steel: 60 });
    const had = armor(),
      from = { x: a.x, y: a.y };
    scene.until(() => Math.hypot(a.x - from.x, a.y - from.y) > 20 * CELL, 2400);
    expect(armor()).toBe(had);
  });
});
