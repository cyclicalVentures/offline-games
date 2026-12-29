import { describe, expect, it } from 'vitest';
import { CELL, COURIER, PROSPECTOR } from '../../src/games/belt-foundry/shared';
import { hashOf, inventory } from '../../src/games/belt-foundry/core/audit';
import { step } from '../../src/games/belt-foundry/core/step';
import { withTransfers49 } from '../../src/games/belt-foundry/core/transfer-history';
import { at, g, Scene } from './scene';

// A 2x1 thruster occupies BOTH planned corridors. The ship must stay in one
// piece while the thruster moves outboard, so neither cell can install alone.
const hull = COURIER.modules.map(p => p.type === 'command' ? at('command', 3, -2) :
  p.type === 'largeStorage' ? at('largeStorage', -2, 1, 1) : p)
  .concat(at('largeStorage', 0, 1, 1), at('largeStorage', 2, 1, 1));

function extend(scene: Scene, ship: ReturnType<Scene['hull']>) {
  const parts = scene.design(ship);
  const engine = parts.find(p => p.type === 'thruster' && p.x === 2)!;
  engine.x = 4;
  for (const x of [2, 3]) parts.push({ id: null, ...at('corridor', x, 0) });
  scene.ok({ type: 'refit', ship: ship.id, modules: parts });
  return ship.parts.find(p => p.id === engine.id)!;
}

// Colony station production/consumption continues during these trials.
// Keep that independent ledger out of our isolated construction delta.
function steelBalance(scene: Scene) {
  const { ledger } = scene.state, i = g('steel');
  return inventory(scene.state)[i] - ledger.arrived[i] - ledger.produced[i] +
    ledger.consumed[i] + ledger.exported[i] + ledger.fired[i];
}

function yard(mode: 'warp' | 'colony', local = 0, stock = 4 - local, blocked = false) {
  const scene = new Scene({ mode });
  scene.strip(scene.hull());
  const donor = scene.ship(PROSPECTOR.modules, { dy: 80, cargo: { steel: stock } });
  // The rear hold cannot be serviced until the two corridors open.
  const ship = scene.ship(hull, { dy: 98, cargo: blocked ? { copper: 940, steel: local } : { steel: local } });
  if (!blocked) scene.give(ship, { copper: local ? 940 : 960 });
  for (const h of [ship, donor]) scene.ok({ type: 'setCollect', ship: h.id, on: false });
  const steel = steelBalance(scene);
  const thruster = extend(scene, ship);
  const stockCheck = () => {
    scene.check();
    expect(steelBalance(scene)).toBe(steel);
  };
  return { scene, donor, ship, thruster, stockCheck };
}

describe.each(['warp', 'colony'] as const)('%s simultaneous move and connectors', mode => {
  it('stages both physical loads from a neighbour with the hold full, including after a mid-air resume', () => {
    const { scene, ship, donor, thruster, stockCheck } = yard(mode);
    expect(ship.ghosts).toHaveLength(2);
    expect(Object.values(scene.own(ship).ghosts).map(g => g.waits)).toEqual(['materials', 'materials']);
    const loaded = () => scene.state.corps[0].bots.filter(b => b.at.on === 'space' && b.n && b.job?.task === 'build');
    scene.until(() => loaded().length === 2, 300);
    expect(loaded().map(b => b.n)).toEqual([2, 2]);
    expect(thruster.x).toBe(2);
    const restored = JSON.parse(JSON.stringify(scene.state));
    const n = scene.until(() => !ship.ghosts.length, 300);
    for (let i = 0; i < n; i++) step(restored);
    expect(hashOf(restored)).toEqual(hashOf(scene.state));
    expect(thruster.x).toBe(4);
    expect(scene.stock(donor, 'steel')).toBe(0);
    expect(scene.stock(ship, 'copper')).toBe(960);
    expect(scene.state.corps[0].transfers).toEqual([]);
    stockCheck();
  });

  it('spends only the exact local share and waits for the other part to arrive', () => {
    const { scene, ship, donor, thruster, stockCheck } = yard(mode, 3);
    scene.until(() => scene.stock(donor, 'steel') === 0);
    // The last unit is physically aboard the incoming bot.
    expect(ship.ghosts).toHaveLength(2);
    expect(scene.stock(ship, 'steel')).toBe(3);
    stockCheck();
    scene.until(() => !ship.ghosts.length, 450);
    expect(scene.stock(ship, 'steel')).toBe(0);
    expect(thruster.x).toBe(4);
    stockCheck();
    const all = yard(mode, 4);
    expect(all.ship.ghosts).toHaveLength(0);
    expect(all.thruster.x).toBe(4);
    all.stockCheck();
  });

  it('cannot spend stock in the rear hold behind the closed route', () => {
    const { scene, ship, donor, thruster, stockCheck } = yard(mode, 3, 1, true);
    scene.run(150);
    expect(ship.ghosts).toHaveLength(2);
    expect(scene.stock(ship, 'steel')).toBe(3);
    expect(scene.stock(donor, 'steel')).toBe(0);
    expect(ship.ghosts.reduce((sum, ghost) => sum + ghost.made[g('steel')], 0)).toBe(1);
    expect(thruster.x).toBe(2);
    stockCheck();
    scene.give(donor, { steel: 3 });
    scene.until(() => !ship.ghosts.length, 400);
    expect(scene.stock(ship, 'steel')).toBe(3);
    expect(thruster.x).toBe(4);
    scene.check();
  });

  it('keeps the original journal blocked until live play resumes and honors sharing, motion and range', () => {
    const { scene, ship, donor, thruster, stockCheck } = yard(mode);
    withTransfers49(() => {
      expect(Object.values(scene.own(ship).ghosts).map(g => g.waits)).toEqual(['space', 'space']);
      scene.run(160);
    });
    expect(ship.ghosts).toHaveLength(2);
    donor.x += 120 * CELL;
    scene.run(25);
    donor.x -= 120 * CELL;
    scene.ok({ type: 'setSharing', ship: donor.id, on: false });
    scene.run(25);
    scene.ok({ type: 'setSharing', ship: donor.id, on: true });
    donor.vx = 3 * CELL;
    scene.run(5);
    expect(scene.stock(donor, 'steel')).toBe(4);
    expect(thruster.x).toBe(2);
    donor.vx = 0;
    scene.until(() => !ship.ghosts.length, 400);
    stockCheck();
  });

  it('cancels safely with a bot in flight', () => {
    const { scene, ship, thruster, stockCheck } = yard(mode);
    scene.until(() => scene.state.corps[0].bots.some(b => b.at.on === 'space' && b.n && b.job?.task === 'build'));
    scene.ok({ type: 'cancelRefit', ship: ship.id });
    scene.run(240);
    expect(ship.ghosts).toHaveLength(0);
    expect(thruster.x).toBe(2);
    stockCheck();
  });

  it('yields an unfundable pair to a finishable room and never double assigns its steel', () => {
    const { scene, ship, donor, thruster } = yard(mode, 0, 2);
    const other = scene.ship(COURIER.modules, { dx: 20, dy: 80 });
    const extra = steelBalance(scene);
    expect(scene.add(other, at('corridor', -2, -3))).toMatchObject({ ok: true });
    scene.until(() => !other.ghosts.length, 350);
    expect(thruster.x).toBe(2);
    expect(ship.ghosts.every(g => g.made.every(n => !n))).toBe(true);
    expect(scene.stock(donor, 'steel')).toBe(0);
    scene.give(donor, { steel: 4 });
    scene.until(() => !ship.ghosts.length, 350);
    expect(steelBalance(scene)).toBe(extra + 4);
  });
});
