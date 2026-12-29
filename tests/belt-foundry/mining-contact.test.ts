import { describe, expect, it } from 'vitest';
import { CELL, type OwnShipView } from '../../src/games/belt-foundry/shared';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { makeAsteroid } from '../../src/games/belt-foundry/core/rocks';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { miningContact } from '../../src/games/belt-foundry/ui/mining-contact';

describe.each(['warp', 'colony'] as const)('%s active mining marker', mode => {
  it('replaces only the current approach while the drill has that target, and preserves a real Move', () => {
    const s = newMatch({ match: 'mine', seed: 7, mode, players: [{ name: 'Pilot', human: true }] });
    const h = s.hulls.find(ship => ship.owner === 0 && !ship.courier)!;
    Object.assign(h, { x: 0, y: 300 * CELL, heading: 0 });
    const rock = makeAsteroid({ rock: streamSeed(7, 'rock') }, 'rock', s.nextBody++, 26 * CELL, h.y, 5, .7, { copper: 1 });
    s.rocks = [rock];
    for (const c of s.corps) c.finds = [];
    for (let i = 0; i < 10; i++) step(s);
    const ship = () => viewFor(s, 0).ships[h.id] as OwnShipView;
    expect(perform(s, 0, { type: 'mine', ship: h.id, rock: rock.id, queue: false }).ok).toBe(true);
    expect(miningContact(ship())).toBeUndefined();
    const move = { type: 'move' as const, ship: h.id, x: -5000, y: h.y, heading: 0, queue: true };
    expect(perform(s, 0, move).ok).toBe(true);
    const drill = h.parts.find(p => p.type === 'drill')!;
    for (let i = 0; i < 600 && (!drill.dig || !drill.dig.done); i++) step(s);
    const active = ship();
    expect(miningContact(active)).toEqual({ rock: rock.id, cutting: true });
    expect(active.route.map(w => w.kind)).toEqual(['mine', 'move']);
    const projected = active.modules[drill.id].drill!;
    projected.cut.pace = 0;
    expect(miningContact(active)).toEqual({ rock: rock.id, cutting: false });
    projected.rock++;
    expect(miningContact(active)).toBeUndefined();
    expect(perform(s, 0, { ...move, queue: false }).ok).toBe(true);
    expect(ship().route.map(w => w.kind)).toEqual(['move']);
    expect(miningContact(ship())).toBeUndefined();
  });
});
