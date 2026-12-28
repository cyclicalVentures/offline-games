import { describe, expect, it } from 'vitest';
import { BOT_RANGE, CELL, MODULES, PROJECT, STARTER, type Placed, type Stock } from '../../src/games/belt-foundry/shared';
import { hashOf, problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { insideOf } from '../../src/games/belt-foundry/core/industry';
import { hurt } from '../../src/games/belt-foundry/core/damage';
import { defOf, partCentre, planOf } from '../../src/games/belt-foundry/core/hull';
import { doorOf } from './wrecks';
import { cut } from '../../src/games/belt-foundry/core/rocks';
import { GROWTH } from '../../src/games/belt-foundry/core/rivals/growth';
import { MAX_SHIPS, UNATTENDED } from '../../src/games/belt-foundry/core/rules';
import { operating } from '../../src/games/belt-foundry/core/staff';
import type { Hull, Part, Rock, State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { bag, pour, toStock } from '../../src/games/belt-foundry/core/bag';
import { Scene, UNARMED, at, g } from './scene';
import { FIRST_UNARMED } from './unarmed';

const CARGO: Stock = { steel: 60, wire: 25, wafer: 8 };
/** Rooms are shot, and what floats about is swept away, so that only what is in the wreck counts. */
function shoot(state: State, hull: Hull, ...types: string[]) {
  for (const type of types) for (const part of hull.parts.filter((p) => p.type === type)) hurt(state, hull, part, 9999, partCentre(hull, part));
}
function sweep(state: State) {
  for (const pile of state.piles) state.ledger.consumed[pile.good] += pile.n;
  state.piles = [];
}
/** A ship of seat 1 that lost its helm and its quarters beside one of seat 0, far from everything else. */
function lost({ players = 2, also = [] as string[], dy = 25, design = UNARMED } = {}) {
  const scene = new Scene({ players });
  const { state } = scene;
  const near = scene.hull(0);
  Object.assign(near, { x: 0, y: 330 * CELL, stance: 'hold', collect: false });
  const prey = scene.ship(design.modules, { seat: 1, cargo: CARGO });
  Object.assign(prey, { x: near.x, y: near.y + dy * CELL });
  scene.run(10);
  const rooms = prey.parts.filter((p) => !['command', 'quarters', ...also].includes(p.type)).map((p) => p.id);
  shoot(state, prey, 'command', 'quarters', ...also);
  scene.until(() => !state.hulls.includes(prey), 20);
  sweep(state);
  const wreck = state.rocks.at(-1)!;
  scene.run(10);
  return { scene, state, near, wreck, rooms };
}
const inside = (parts: readonly Part[]) => toStock(parts.reduce((sum, p) => insideOf(p, sum), bag()));
const cargoIn = (rock: Rock) => inside(rock.ship!.parts);
const claim = (s: ReturnType<typeof lost>, seat = 0, ship = s.near) => s.scene.do({ type: 'claim', ship: ship.id, rock: s.wreck.id }, seat);
const taken = (s: ReturnType<typeof lost>, seat = 0) => s.state.hulls.find((h) => h.owner === seat && h.claimed !== undefined);

describe('a wreck', () => {
  it('keeps its rooms and its cargo when an airlock is left, and shows them to whoever sees it', () => {
    const { scene, wreck, rooms, near } = lost();
    expect(wreck.kind).toBe('wreck');
    expect(wreck.ship!.parts.map((p) => p.id)).toEqual(rooms);
    expect(cargoIn(wreck)).toEqual(CARGO);
    const seen = scene.view().rocks[wreck.id];
    expect(seen.ship).toMatchObject({ name: 'Extra', owner: 1, cargo: CARGO });
    expect(seen.ship!.rooms).toHaveLength(rooms.length);
    // Every room is drawn on solid cells of the wreck.
    for (const { x, y } of seen.ship!.rooms) expect(seen.cells[y][x]).not.toBe('.');
    expect(scene.own(near).near.wrecks).toEqual([wreck.id]);
  });

  it('is only scrap without a working airlock, and its cargo floats free', () => {
    const s = lost({ also: ['airlock'] });
    expect(s.wreck.ship).toBeUndefined();
    expect(claim(s)).toMatchObject({ ok: false, code: 'noLock' });
    expect(s.scene.view().rocks[s.wreck.id].ship).toBeUndefined();
  });

  it('is only scrap when it is from a match before this version', () => {
    const s = lost();
    const kept = s.wreck.ship!;
    delete s.wreck.ship;
    for (const part of kept.parts) insideOf(part, part.made).forEach((n, good) => (s.state.ledger.start[good] -= n));
    const before = JSON.stringify(s.wreck);
    expect(claim(s)).toMatchObject({ ok: false, code: 'noLock' });
    s.scene.run(50);
    expect(JSON.stringify(s.wreck)).toBe(before);
  });
});

describe('taking over a wreck', () => {
  it('sends a bot out of Command to a wreck airlock and brings its cargo home the same way', () => {
    const s = lost();
    const { scene, state, near } = s;
    shoot(state, near, 'airlock');
    scene.ok({ type: 'cancelRefit', ship: near.id });
    expect(claim(s)).toMatchObject({ ok: true });
    scene.until(() => taken(s), 500);
    const ship = taken(s)!;
    // Leave the wreck's original wire available instead of rebuilding its lost rooms.
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    const left = near.commandReady!;
    expect(left).toBeGreaterThan(0);
    scene.ok({ type: 'transfer', from: ship.id, to: near.id, goods: { wire: 5 } });
    scene.until(() => !state.corps[0].transfers.length, 800);
    expect(near.commandReady!).toBeGreaterThanOrEqual(left + 50);
    expect(scene.stock(near, 'wire')).toBe(25);
    expect(scene.stock(ship, 'wire')).toBe(20);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('takes one real bot, and gives a ship that does nothing yet', () => {
    const s = lost();
    const { scene, state, near } = s;
    const place = [s.wreck.x, s.wreck.y];
    const bots = state.corps[0].bots.length;
    expect(claim(s)).toMatchObject({ ok: true });
    expect(scene.own(near).claim).toBe(s.wreck.id);
    const took = scene.until(() => taken(s), 400);
    expect(took).toBeGreaterThan(20);
    const ship = taken(s)!;
    expect(state.rocks).not.toContain(s.wreck);
    expect(ship.parts.map((p) => p.id).sort()).toEqual([...s.rooms].sort());
    // Only the scrap of the quarters is not part of it, so it is about where the wreck was.
    expect(Math.hypot(ship.x - place[0], ship.y - place[1])).toBeLessThan(6 * CELL);
    expect(inside(ship.parts)).toEqual(CARGO);
    expect(state.corps[0].bots).toHaveLength(bots);
    expect(near.claim).toBeUndefined();
    expect(scene.do({ type: 'move', ship: ship.id, x: 0, y: 0, heading: null, queue: false })).toMatchObject({ ok: false, code: 'unfinished' });
    expect(state.corps[0].notices.some((n) => n.code === 'claimed' && n.ship === ship.id)).toBe(true);
    expect(tallyProblems(state)).toEqual([]);
    // The bot goes home again.
    scene.until(() => state.corps[0].bots.every((b) => b.at.on === 'hull' && b.at.hull === near.id), 600);
  });

  it('gives it to the bot that is there first, and tells the other company', () => {
    const s = lost({ players: 3 });
    const { scene, state } = s;
    const other = scene.hull(2);
    Object.assign(other, { x: s.wreck.x, y: s.wreck.y + 40 * CELL, stance: 'hold', collect: false });
    scene.run(10);
    expect(claim(s, 2, other)).toMatchObject({ ok: true });
    scene.run(5);
    expect(claim(s)).toMatchObject({ ok: true });
    scene.until(() => state.hulls.some((h) => h.claimed !== undefined), 600);
    scene.run(200);
    expect(state.hulls.filter((h) => h.claimed !== undefined || h.name === 'Extra')).toHaveLength(1);
    const winner = state.hulls.find((h) => h.claimed !== undefined)!.owner;
    const loser = winner ? 0 : 2;
    expect(state.corps[loser].notices.some((n) => n.code === 'claimFailed')).toBe(true);
    expect([s.near.claim, other.claim]).toEqual([undefined, undefined]);
    expect(state.corps.flatMap((c) => c.bots).filter((b) => b.job?.task === 'claim')).toEqual([]);
  });

  it('is open to the company that lost it', () => {
    const s = lost();
    const own = s.scene.hull(1);
    Object.assign(own, { x: s.wreck.x + 45 * CELL, y: s.wreck.y, stance: 'hold', collect: false });
    s.scene.run(10);
    expect(claim(s, 1, own)).toMatchObject({ ok: true });
    s.scene.until(() => taken(s, 1), 600);
  });

  it('sends the ship there first when it is too far away, and then the bot', () => {
    const s = lost();
    const { scene, state, near } = s;
    near.y -= 1.5 * BOT_RANGE;
    scene.run(10);
    expect(scene.own(near).near.wrecks).toBeUndefined();
    expect(claim(s)).toMatchObject({ ok: true });
    expect(near.route).toMatchObject([{ kind: 'move', target: s.wreck.id }]);
    // Nobody jumps out before the ship is there.
    scene.until(() => state.corps[0].bots.some((b) => b.job?.task === 'claim'), 1500);
    expect(scene.own(near).near.wrecks).toEqual([s.wreck.id]);
    scene.until(() => taken(s), 400);
    // Not into the wreck, but close enough for all that is still to be built.
    const ship = taken(s)!;
    expect(Math.hypot(ship.x - near.x, ship.y - near.y)).toBeGreaterThan(planOf(near).radius + planOf(ship).radius);
    expect(scene.own(ship).near.ships).toContain(near.id);
    expect(near.parts.every((p) => p.hp === defOf(p).integrity)).toBe(true);
    expect(state.corps[0].notices.some((n) => n.code === 'claimFailed' || n.code === 'blocked')).toBe(false);
  });

  it('is left alone by drills, until they are sent to it', () => {
    const s = lost();
    const { scene, state, near } = s;
    expect(near.parts.some((p) => p.type === 'drill')).toBe(true);
    // Right in front of the drill.
    Object.assign(near, { x: s.wreck.x - 24 * CELL, y: s.wreck.y, heading: 0 });
    const whole = s.wreck.rows.join();
    scene.run(400);
    expect(s.wreck.rows.join()).toBe(whole);
    expect(near.parts.every((p) => !p.dig)).toBe(true);
    scene.ok({ type: 'mine', ship: near.id, rock: s.wreck.id, queue: false });
    scene.until(() => s.wreck.rows.join() !== whole, 2500);
    // Sent away, they stop at once.
    scene.ok({ type: 'stop', ship: near.id });
    scene.run(10);
    if (state.rocks.includes(s.wreck) && s.wreck.ship) expect(near.parts.every((p) => !p.dig)).toBe(true);
  });

  it('is called off when the ship is sent somewhere else, and refused to one that cannot fly there', () => {
    const s = lost();
    const { scene, state, near } = s;
    near.y -= 1.5 * BOT_RANGE;
    scene.run(10);
    claim(s);
    scene.run(20);
    scene.ok({ type: 'move', ship: near.id, x: near.x, y: near.y - 60 * CELL, heading: null, queue: false });
    scene.run(20);
    expect(near.claim).toBeUndefined();
    expect(state.corps[0].notices.some((n) => n.code === 'claimFailed')).toBe(false);
    for (const p of near.parts) if (defOf(p).thrust) p.on = false;
    expect(claim(s)).toMatchObject({ ok: false, code: 'noThrust' });
    expect(near.claim).toBeUndefined();
  });

  it('stops a ship that flies past', () => {
    const s = lost();
    const { scene, near } = s;
    scene.ok({ type: 'move', ship: near.id, x: near.x + 200 * CELL, y: near.y, heading: null, queue: false });
    scene.until(() => near.vx > 4 * CELL, 200);
    expect(claim(s)).toMatchObject({ ok: true });
    scene.until(() => taken(s), 1500);
  });

  it('is refused out of sight and with too many ships, and can be called off', () => {
    const s = lost();
    const { scene, state, near } = s;
    expect(claim(s)).toMatchObject({ ok: true });
    scene.run(3);
    scene.ok({ type: 'claim', ship: near.id, rock: null });
    scene.run(300);
    expect(state.rocks).toContain(s.wreck);
    expect(scene.do({ type: 'claim', ship: near.id, rock: 99999 })).toMatchObject({ ok: false, code: 'noTarget' });
    for (let i = 1; i < MAX_SHIPS; i++) scene.ship([at('corridor', 0, 0), at('command', 1, 0)], { dx: -200 - 20 * i, dy: 0 });
    expect(claim(s)).toMatchObject({ ok: false, code: 'tooManyShips' });
  });

  it('never touches a ship whose bots are still aboard', () => {
    const scene = new Scene({ players: 2 });
    const { state } = scene;
    const near = scene.hull(0),
      prey = scene.hull(1);
    Object.assign(near, { x: 0, y: 330 * CELL, stance: 'hold' });
    Object.assign(prey, { x: 0, y: 355 * CELL, stance: 'hold', collect: false });
    scene.run(5);
    shoot(state, prey, 'command');
    scene.run(200);
    expect(state.hulls).toContain(prey);
    expect(state.rocks).toEqual([]);
    expect(scene.do({ type: 'claim', ship: near.id, rock: prey.id })).toMatchObject({ ok: false, code: 'noTarget' });
    // With the materials aboard they build the helm again.
    scene.give(prey, { steel: 40, control: 10, wire: 30, wafer: 10, polymer: 10 });
    scene.until(() => prey.parts.some((p) => p.type === 'command' && p.hp > 0 && p.energy > 0), 3000);
  });
});

describe('a rival', () => {
  /** An armed wreck at some distance from the ship of a rival, which has goods aboard. */
  function near(cargo: Stock, design: readonly Placed[] = STARTER.modules) {
    const scene = new Scene({ players: 3 });
    const { state } = scene;
    state.corps[1].human = false;
    const own = scene.hull(1);
    Object.assign(own, { x: 0, y: 330 * CELL });
    // Everybody else is far away.
    Object.assign(scene.hull(0), { x: 0, y: -330 * CELL });
    scene.strip(own);
    scene.give(own, cargo);
    pour(state.corps[1].tally!.fresh, bag(cargo));
    const prey = scene.ship(design, { seat: 2 });
    Object.assign(prey, { x: own.x + 60 * CELL, y: own.y });
    shoot(state, prey, 'command', 'quarters');
    scene.until(() => !state.hulls.includes(prey), 20);
    sweep(state);
    return { scene, state, own, wreck: state.rocks.at(-1)! };
  }
  const parts: Stock = Object.fromEntries(Object.entries({ ...MODULES.command.bom }).map(([g, n]) => [g, n! + ((MODULES.quarters.bom as Stock)[g as 'steel'] ?? 0)]));
  for (const [g, n] of Object.entries(MODULES.quarters.bom)) parts[g as 'steel'] ??= n;

  it('takes over an armed wreck when it has the parts for it, and has a second ship', () => {
    // It also goes on building its own ship meanwhile.
    const { scene, state, own, wreck } = near(Object.fromEntries(Object.entries(parts).map(([g, n]) => [g, 3 * n!])));
    scene.until(() => own.claim === wreck.id, 200);
    scene.until(() => state.hulls.some((h) => h.owner === 1 && h.claimed !== undefined), 1500);
    const ship = state.hulls.find((h) => h.owner === 1 && h !== own)!;
    scene.until(() => !ship.foundation, 3000);
    // It goes along with the first one.
    Object.assign(own, { x: own.x - 150 * CELL, vx: 0, vy: 0, route: [] });
    scene.until(() => ship.route.length > 0, 600);
    expect(problems(state)).toEqual([]);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('leaves it alone without the parts, or when it is of no use', () => {
    for (const { scene, state, own } of [near({ steel: 5 }), near(parts, STARTER.modules.filter((m) => m.type !== 'beam'))]) {
      scene.run(600);
      expect(own.claim).toBeUndefined();
      expect(state.hulls.filter((h) => h.owner === 1)).toEqual([own]);
    }
  });
});

describe('a wreck that was taken over', () => {
  it('has its lost rooms planned, and flies once bots have built a helm, a reactor and quarters from real parts', () => {
    const s = lost({ also: ['reactor'] });
    const { scene, state, near } = s;
    scene.strip(near);
    claim(s);
    scene.until(() => taken(s), 400);
    const ship = taken(s)!;
    const plans = () => ship.ghosts.map((g) => g.type).sort();
    expect(plans()).toEqual(['command', 'quarters', 'reactor']);
    const move = () => scene.do({ type: 'move', ship: ship.id, x: ship.x + 30 * CELL, y: ship.y, heading: null, queue: false });
    // What lies in the wreck is enough for the helm. A reactor takes coolant and quarters need motors and controls.
    scene.until(() => !plans().includes('command'), 3000);
    scene.run(900);
    expect(plans()).toEqual(['quarters', 'reactor']);
    expect(ship.foundation).toBe(true);
    expect(move()).toMatchObject({ ok: false, code: 'unfinished' });
    expect(state.corps[0].bots.some((b) => b.home === ship.id)).toBe(false);
    scene.give(near, { coolant: 6, polymer: 6, steel: 8, motor: 4, control: 6 });
    scene.until(() => !ship.foundation, 6000);
    expect(ship.claimed).toBeUndefined();
    // New quarters bring new bots, the same as on any ship, and those have to sit down at the helm with energy.
    scene.until(() => move().ok, 3000);
    scene.until(() => !ship.route.length, 1500);
    expect(tallyProblems(state)).toEqual([]);
  });

  it('can be planned another way, or be left without what it had lost', () => {
    const s = lost();
    claim(s);
    s.scene.until(() => taken(s), 400);
    const ship = taken(s)!;
    expect(ship.ghosts).toHaveLength(2);
    s.scene.ok({ type: 'cancelRefit', ship: ship.id });
    expect(ship.ghosts).toEqual([]);
    s.scene.run(50);
    expect(s.state.hulls).toContain(ship);
    expect(ship.foundation).toBe(true);
    const rooms = ['command', 'quarters', 'reactor'].map((t) => UNARMED.modules.find((m) => m.type === t)!);
    expect(s.scene.add(ship, ...rooms.slice(0, 2))).toMatchObject({ ok: true });
    // As on any ship, a room is there at once when everything for it is aboard already.
    expect(ship.ghosts.map((g) => g.type)).toEqual(['quarters']);
  });

  it('does not win with all three warp rooms running before it has a helm', () => {
    const scene = new Scene();
    const { state } = scene;
    const all = [...UNARMED.modules, ...GROWTH.flatMap((s) => s.modules)];
    const ship = scene.ship(all.filter((m, i) => all.findIndex((o) => o.x === m.x && o.y === m.y) === i), { dy: 60 });
    const warp = ship.parts.filter((p) => (PROJECT as readonly string[]).includes(p.type));
    expect(warp).toHaveLength(3);
    Object.assign(ship, { foundation: true, claimed: 0 });
    shoot(state, ship, 'command');
    sweep(state);
    ship.ghosts = [];
    const feed = () => {
      for (const part of warp) {
        state.ledger.energyMade += 100 - part.energy;
        part.energy = 100;
      }
    };
    for (let i = 0; i < 600; i++) {
      feed();
      step(state);
    }
    expect(warp.every((p) => operating(state, p))).toBe(true);
    expect(state.result).toBeNull();
    // The same moment on a ship that is nobody's find.
    delete ship.claimed;
    step(state);
    expect(state.result).toMatchObject({ winners: [0] });
  });

  it('is a wreck again after two minutes without anybody near, for whoever comes next', () => {
    const s = lost();
    const { scene, state, near } = s;
    // The wreck must supply its own steel, regardless of which rooms are closest.
    scene.strip(near);
    claim(s);
    scene.until(() => taken(s), 400);
    const ship = taken(s)!;
    scene.until(() => state.corps[0].bots.every((b) => b.at.on === 'hull' && b.at.hull === near.id), 600);
    scene.run(UNATTENDED + 50);
    expect(state.hulls).toContain(ship);
    near.y -= 400 * CELL;
    scene.run(UNATTENDED + 20);
    expect(state.hulls).not.toContain(ship);
    // The helm was built from its own cargo meanwhile, and stays with it.
    const again = state.rocks.at(-1)!;
    const left = again.ship!.parts;
    expect(left.map((p) => p.id)).toEqual(expect.arrayContaining(s.rooms));
    expect(left.filter((p) => !s.rooms.includes(p.id)).map((p) => p.type)).toEqual(['command']);
    expect(again.ship!.plans.map((p) => p.type)).toEqual(['quarters']);
    // Bots had brought steel for the quarters. That floats beside it now, and nothing is missing.
    const steel = (bagOf: { steel?: number }) => bagOf.steel ?? 0;
    const loose = state.piles.reduce((n, p) => n + (p.good === g('steel') ? p.n : 0), 0);
    expect(steel(cargoIn(again))).toBeLessThan(48);
    expect(steel(cargoIn(again)) + loose).toBeGreaterThanOrEqual(48);
  });
});

describe('drills on a wreck', () => {
  it.each([FIRST_UNARMED, UNARMED])('open one room after the other, and end the way in with the airlock (#%#)', (design) => {
    const { scene, state, wreck } = lost({ design });
    const store = wreck.ship!.parts.find((p) => p.store?.some(Boolean))!;
    const { dx, dy } = wreck.ship!;
    cut(state, wreck, (store.y - dy) * 64 + store.x - dx, { x: 0, y: 0 });
    expect(wreck.ship!.parts).not.toContain(store);
    scene.check();
    expect(state.piles.reduce((n, p) => n + p.n, 0)).toBeGreaterThanOrEqual(90);
    const door = doorOf(wreck);
    cut(state, wreck, door, { x: 0, y: 0 });
    expect(state.rocks.every((r) => !r.ship)).toBe(true);
    scene.check();
  });

  it.each([FIRST_UNARMED, UNARMED])('take it all apart without losing or making a single unit (#%#)', (design) => {
    const { scene, state, wreck } = lost({ design });
    for (let i = 0; i < 400; i++) {
      const rock = state.rocks[i % Math.max(1, state.rocks.length)];
      if (!rock) break;
      const y = rock.rows.findIndex((r) => /[^.]/.test(r));
      const x = [...rock.rows[y]].findIndex((c) => c !== '.');
      cut(state, rock, y * 64 + x, { x: 0, y: 0 });
      for (const r of state.rocks)
        for (const part of r.ship?.parts ?? []) expect(r.rows[part.y - r.ship!.dy]?.[part.x - r.ship!.dx] ?? '.').not.toBe('.');
      scene.check();
    }
    expect(state.rocks).toEqual([]);
    expect(wreck.ship).toBeUndefined();
  });
});

it('goes on the same from a save at any moment of a claim', () => {
  const s = lost();
  claim(s);
  for (const wait of [0, 7, 30, 60, 100]) {
    s.scene.run(wait);
    const copy = JSON.parse(JSON.stringify(s.state)) as State;
    expect(hashOf(copy)).toBe(hashOf(s.state));
    const twin = JSON.parse(JSON.stringify(s.state)) as State;
    for (let i = 0; i < 150; i++) {
      step(copy);
      step(twin);
    }
    expect(hashOf(copy)).toBe(hashOf(twin));
    expect(copy.hulls.filter((h) => h.owner === 0).length + copy.rocks.length).toBe(2);
  }
});
