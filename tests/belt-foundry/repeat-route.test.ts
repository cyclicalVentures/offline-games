import { expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { freeAt, parseCommand, stockAboard, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { canRepeatRoute, repeatRoute } from '../../src/games/belt-foundry/ui/repeat-route';
import { along, shipAt } from './colony/people-ships';

for (const mode of ['warp', 'colony'] as const) {
  it(mode + ' reviews only a live completed receipt before explicitly queuing a separate freight helm', () => {
    const state = newMatch({ mode, seed: 7, match: 'repeat', recipes: 2, players: [{ name: 'One', human: true }] });
    const [source, target] = state.hulls;
    const receipt = { id: 19, from: { ship: source.id }, to: { ship: target.id }, goods: { steel: 3 } };
    expect(canRepeatRoute(viewFor(state, 0), receipt, 'steel')).toBe(false);
    const ship = shipAt(state, 0, along(['command', 'quarters', 'automationCore', 'reactor', 'largeStorage'])).id;
    for (let i = 0; i < 4; i++) step(state);
    const v = viewFor(state, 0);
    const own = v.ships[ship] as OwnShipView;
    const snapshot = JSON.stringify(state);
    expect(repeatRoute(v, 19, 'steel', source.id)).toBeUndefined();
    Object.assign(v.me, { completedTransfers: [receipt] });
    expect(repeatRoute(v, 18, 'steel', source.id)).toBeUndefined();
    expect(repeatRoute(v, 19, 'wire', source.id)).toBeUndefined();
    expect(canRepeatRoute(v, { ...receipt, to: { ship } }, 'steel')).toBe(false);
    expect(canRepeatRoute(v, { ...receipt, from: { station: 999 } }, 'steel')).toBe(false);
    const draft = repeatRoute(v, 19, 'steel', source.id)!;
    expect(draft.ship).toBe(ship);
    const html = draft.html(v, own, false);
    expect(html).toContain('Units kept at source');
    expect(html).toContain('Minimum shipment');
    expect(html).toContain('Destination fits');
    expect(draft.plan(v)).toMatchObject({ minCargo: 3, minStock: Math.max(0, (stockAboard(v, source.id).steel ?? 0) - 3) });
    draft.input('autoReserve', 5);
    draft.input('autoMin', 4);
    expect(JSON.stringify(state)).toBe(snapshot);
    const command = draft.act(v, own, 'auto', 'submit', '')!;
    expect(parseCommand(command)).toMatchObject({ type: 'automate', ship, plan: {
      kind: 'freight', good: 'steel', from: receipt.from, to: receipt.to, minCargo: 4, minStock: 5,
    } });
    expect(perform(state, 0, command)).toMatchObject({ ok: true });
    expect(freeAt(viewFor(state, 0), 0)).toEqual(freeAt(v, 0));
    expect(viewFor(state, 0).me.cash).toBe(v.me.cash);
    expect((viewFor(state, 0).ships[ship] as OwnShipView).automation?.jobs).toHaveLength(1);
  });
}
