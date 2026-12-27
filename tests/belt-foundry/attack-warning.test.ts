import { describe, expect, it } from 'vitest';
import { TICK_RATE, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { attackWarning } from '../../src/games/belt-foundry/ui/attack';
import { newAttack } from '../../src/games/belt-foundry/ui/match';
import { visibleName } from '../../src/games/belt-foundry/ui/identity';
import { duel } from './alert-duel';

describe.each(['warp', 'colony'] as const)('%s private warnings', (mode) => {
  it.each([0, 1])('follows incoming fire for seat %i, including private notices on reconnect', (seat) => {
    const { state, view, fire, sink, target, gunner } = duel(mode, seat);
    const names = new Map([[target.id, target.name]]);
    const before = view();
    expect(attackWarning(before, names)).toBe('');
    const hit = fire();
    expect(newAttack(before, hit)?.code).toBe('attacked');
    const first = attackWarning(hit, names);
    expect(first).toContain('Under attack');
    const rival = hit.corps[gunner.owner].name;
    expect(first).toContain(rival + ' → ');
    expect(first).toContain('Romik &amp; Co');
    expect(first).toContain('Go to ship');
    const other = viewFor(state, gunner.owner);
    expect(attackWarning(other, names)).toBe('');
    expect(other.ships[target.id]).not.toHaveProperty('attackedAt');
    expect(attackWarning({ ...other, feed: hit.feed }, names)).toBe('');
    const next = fire();
    const me = next.ships[target.id] as OwnShipView;
    expect(me.attackedAt).toBeGreaterThan(hit.tick);
    expect(Object.values(next.feed).filter(n => n.code === 'attacked')).toHaveLength(1);
    expect(attackWarning(next, names)).toBe(first);
    // Without a current private attribution the same warning must stay anonymous.
    expect(attackWarning({ ...next, feed: {}, tick: hit.tick + 20 * TICK_RATE }, names)).toBe(first.replace(rival + ' → ', ''));
    expect(attackWarning({ ...next, tick: me.attackedAt! + 20 * TICK_RATE }, names)).toBe('');
    const copy = structuredClone(hit);
    delete (copy.ships[target.id] as OwnShipView).attackedAt;
    expect(attackWarning(copy, names)).toBe(first);
    const lost = sink();
    expect(lost.ships[target.id]).toBeUndefined();
    expect(attackWarning(lost, names)).toContain('Ship lost');
    expect(attackWarning(lost, names)).toContain('Show map');
    expect(attackWarning(lost, names)).not.toContain('Go to ship');
  });
  it('identifies only current projections, including duplicate ship names and AI companies', () => {
    const { view, gunner, target } = duel(mode, 0);
    target.name = gunner.name = 'Prospector';
    const v = view();
    expect(visibleName(v, target.id)).toBe('You · Prospector');
    expect(visibleName(v, gunner.id)).toBe('Guest · Prospector');
    Object.assign(v.corps[1], { name: 'Solar Forge', human: false });
    expect(visibleName(v, gunner.id)).toBe('Solar Forge · Prospector');
    delete v.ships[gunner.id];
    expect(visibleName(v, gunner.id)).toBeUndefined();
  });
});
