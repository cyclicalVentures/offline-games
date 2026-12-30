import { describe, expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { Haul, transfers } from '../../src/games/belt-foundry/ui/controls';
import { park } from './colony/people-ships';

describe.each(['warp', 'colony'] as const)('%s transfer feedback', mode => {
  function fleet() {
    const state = newMatch({ match: 'route', seed: 7, mode, players: ['Ada', 'Bo'].map(name => ({ name, human: true })) });
    const [miner, courier] = state.hulls.filter(h => h.owner === 1);
    const view = () => viewFor(state, 1);
    return { state, miner, courier, view, id: miner.id };
  }

  it('holds the submitted guest route through the receipt gap, then shows only that load and releases on cancel', () => {
    const { state, id, courier, view } = fleet();
    const h = new Haul();
    h.peer = courier.id;
    const before = view();
    h.sync(id, h.options(before, id));
    expect(h.n).toBe(68);
    h.edit(5);
    const acknowledge = h.receipt(id);
    const result = perform(state, 1, h.command(id, before));
    if (!result.ok || result.made?.type !== 'transfer') throw Error(JSON.stringify(result));
    const transfer = result.made.transfer;
    h.good = 'wire';
    acknowledge(transfer, state.tick);
    expect(h.active(before, id)).toBeUndefined();
    h.good = 'steel';
    expect(h.active(before, id)?.html).toContain('Waiting for bots');
    h.receive = true;
    expect(h.active(view(), id)).toBeUndefined();
    h.receive = false;
    expect(h.maximum(view(), id)).toBe(63);
    expect(h.active(view(), id)?.html).toContain('0/5 Steel delivered');
    expect(h.active(view(), id)?.html).toContain('cancelTransfer:' + transfer);
    expect(viewFor(state, 0).me.transfers).toEqual({});
    expect(perform(state, 1, { type: 'cancelTransfer', transfer }).ok).toBe(true);
    step(state);
    expect(h.active(view(), id)).toBeUndefined();
    expect(h.maximum(view(), id)).toBe(68);
  });

  it('keeps the third depot unloading action scoped to its station while a bot carries the last steel', () => {
    const { state, miner, id, view } = fleet();
    park(state, miner, 2);
    const h = new Haul();
    h.station = 2;
    h.sync(id, h.options(view(), id));
    h.edit(1);
    const order = h.command(id, view());
    expect(order).toMatchObject({ type: 'unload', station: 2 });
    expect(perform(state, 1, order).ok).toBe(true);
    h.station = 0;
    expect(h.active(view(), id)).toBeUndefined();
    h.station = 2;
    for (let i = 0; i < 180 && !Object.values(view().me.transfers).some(t => t.carried.steel); i++) step(state);
    // There is still free steel. The footer accepts another order and
    // the transfer list shows the active carrier and its cancel action.
    expect(h.maximum(view(), id)).toBe(67);
    const live = transfers(view());
    expect(live).toContain('Depot 3');
    expect(live).toContain('1/30 depot bots');
    expect(live).toContain('cancelTransfer:1');
    expect(view().me.transfers[1]).toMatchObject({ station: 2, carried: { steel: 1 }, left: {} });
    for (let i = 0; i < 300 && view().me.transfers[1]; i++) step(state);
    expect(h.active(view(), id)).toBeUndefined();
    h.receive = true;
    expect(h.maximum(view(), id)).toBe(1);
  });
});
