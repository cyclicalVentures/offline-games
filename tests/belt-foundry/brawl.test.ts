import { expect, it } from 'vitest';
import { CELL, TURN, cosine, sine, wrapHeading } from '../../src/games/belt-foundry/shared';
import { hashOf, problems } from '../../src/games/belt-foundry/core/audit';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { streamSeed } from '../../src/games/belt-foundry/core/random';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { step } from '../../src/games/belt-foundry/core/step';
import { play, type Entry } from './again';
import { anyCommand } from './monkey';
import { Scene, at, UNARMED } from './scene';

/** Six armed ships within range of each other, far from every protected zone. */
function brawl() {
  const scene = new Scene({ seed: 21, players: 3 });
  const front = UNARMED.modules.filter((m) => m.type !== 'drill');
  const middle = { x: 0, y: 300 * CELL };
  for (let i = 0; i < 6; i++) {
    const angle = (i * TURN) / 6;
    const hull = scene.ship(
      [
        ...front,
        at('corridor', 2, 0),
        at('corridor', 2, -1),
        at(i % 3 ? 'cannon' : 'beam', 3, 0),
        at(i % 2 ? 'shield' : 'interceptor', 3, -1),
      ],
      { seat: i % 3, cargo: { steel: 60, control: 8, wire: 20 } },
    );
    hull.x = Math.round(middle.x + cosine(angle) * 24 * CELL);
    hull.y = Math.round(middle.y + sine(angle) * 24 * CELL);
    hull.heading = wrapHeading(angle + TURN / 2);
    hull.stance = 'attack';
  }
  scene.check();
  return scene.state;
}

it('gives the same fight for the same orders, however often it is saved', () => {
  const streams = { monkey: streamSeed(8, 'monkey') };
  const log: Entry[] = [];
  const state = brawl();
  let lost = 0;
  const seen = new Set<string>();
  while (state.tick < 1500) {
    if (state.tick % 10 === 0) {
      const seat = (state.tick / 10) % 3;
      const command = anyCommand(viewFor(state, seat), streams);
      // Everyone flying off would end it early.
      if (!['visitDepot', 'mine', 'move', 'buildShip'].includes(command.type)) {
        log.push({ tick: state.tick, seat, command });
        perform(state, seat, command);
      }
    }
    const before = new Set(state.hulls.flatMap((h) => h.parts.map((p) => p.id)));
    step(state);
    for (const hull of state.hulls) for (const part of hull.parts) before.delete(part.id);
    lost += before.size;
    for (const shot of state.shots) seen.add(shot.weapon + ' ' + shot.result);
    if (!(state.tick % 25)) expect(problems(state)).toEqual([]);
  }
  expect([...seen]).toEqual(
    expect.arrayContaining(['beam hit', 'beam shielded', 'cannon hit', 'cannon intercepted']),
  );
  expect(lost).toBeGreaterThan(10);
  const hash = hashOf(state);
  expect(hashOf(play(brawl(), log, 1500))).toBe(hash);
  expect(hashOf(play(brawl(), log, 1500, 47))).toBe(hash);
}, 60_000);
