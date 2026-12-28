import { describe, expect, it } from 'vitest';
import { problems, tallyProblems } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { newColonyMind } from '../../src/games/belt-foundry/core/rivals/colony/mind';
import { colonySurvey } from '../../src/games/belt-foundry/core/rivals/colony/survey';
import { fleetOf, newMind, survey, type Mind } from '../../src/games/belt-foundry/core/rivals/survey';

function start(mode: 'warp' | 'colony') {
  const state = newMatch({ match: 'fleet', players: [{ name: 'Rival', human: false }], seed: 11, mode, minutes: 30 });
  const view = viewFor(state, 0);
  const fleet = fleetOf(view, newMind())!;
  const miner = fleet.id;
  const boat = fleet.courier!.id;
  return { state, view, miner, boat };
}

describe('issued fleet assignments', () => {
  it.each(['warp', 'colony'] as const)('keeps the miner in charge and the Courier out of combat in %s', mode => {
    const { view, miner, boat } = start(mode);
    const mind = newColonyMind();
    mind.ship = boat;
    const s = mode === 'warp' ? survey(view, mind)! : colonySurvey(view, mind)!;
    expect(s.id).toBe(miner);
    expect(s.guard).toBeNull();
    expect(s.courier?.id).toBe(boat);
    expect(s.courier?.ship.crew.bots).toBe(4);
    expect(s.ship.crew.bots).toBe(10);
    expect(s.ship.cargo.stock).toMatchObject({ steel: 68, wire: 14, polymer: 10, wafer: 8 });
    expect(s.courier?.ship.cargo.stock).toEqual({ steel: 12, wire: 6 });
    expect(view.me.cash).toBe(100000);
  });

  it('uses the private marker, preserving other escorts and a lone survivor', () => {
    const { view, miner, boat } = start('warp');
    const mind = newMind();
    const { ship } = fleetOf(view, mind)!.courier!;
    const escort = boat + 100;
    view.ships[escort] = { ...ship, courier: undefined };
    expect(fleetOf(view, mind)?.guard?.id).toBe(escort);
    delete view.ships[escort];
    delete view.ships[miner];
    expect(fleetOf(view, mind)).toMatchObject({ id: boat, guard: null, courier: null });
    view.ships[escort] = { ...ship, courier: undefined };
    delete ship.courier;
    mind.ship = escort;
    expect(fleetOf(view, mind)).toMatchObject({ id: escort, guard: { id: boat }, courier: null });
  });

  it('does not transfer steel to an unarmed Courier as Warden ammunition', () => {
    const { state, miner, boat } = start('warp');
    let peak = 0;
    for (let i = 0; i < 900; i++) {
      step(state);
      if (state.tick % 20) continue;
      const ship = viewFor(state, 0).ships[boat];
      if (!ship?.own) throw Error('lost Courier');
      peak = Math.max(peak, ship.cargo.stock.steel ?? 0);
    }
    expect(peak).toBeLessThanOrEqual(12);
    expect((state.corps[0].mind as Mind).ship).toBe(miner);
    expect([...problems(state), ...tallyProblems(state)]).toEqual([]);
  });
});
