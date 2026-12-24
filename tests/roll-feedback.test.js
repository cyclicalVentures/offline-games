import { expect, it } from 'vitest';
import { rollEvent } from '../src/library/roll-feedback.js';

const example = (dice, resources = [], timestamp = 1) => ({
  lastDiceRoll: dice,
  log: [
    { timestamp, playerId: 'c', text: 'rolled a ' + (dice[0] + dice[1]) },
    { timestamp, playerId: 'b', text: 'got resources' },
  ],
  players: [
    { id: 'b', name: 'Rowan', color: '#95afbf' },
    { id: 'c', name: 'Rowan', color: '#bb1234' },
  ],
  hexes: [
    { id: 11, numberToken: 8, hasRobber: false },
    { id: 18, numberToken: 8, hasRobber: false },
    { id: 37, numberToken: 8, hasRobber: true },
  ],
  lastDistribution: { resources },
});
const payout = { playerId: 'b', resource: 'wool', amount: 2, hexId: 11 };

it('routes each public payout by tile and seat even with identical names', () => {
  const state = example(
    [6, 2],
    [payout, { ...payout, playerId: 'c', resource: 'ore', hexId: 18, amount: 1 }],
  );
  const event = rollEvent(state);
  expect(event.total).toBe(8);
  expect(event.dice).toEqual([6, 2]);
  expect(event.roller.id).toBe('c');
  expect(event.awards.map((a) => [a.index, a.player.id, a.kind, a.amount])).toEqual([
    [0, 'b', 'wool', 2],
    [1, 'c', 'ore', 1],
  ]);
});
it('uses the same event ID after resync but distinguishes two identical rolls', () => {
  const state = example([3, 5], [payout]);
  expect(rollEvent(state).key).toBe(rollEvent(structuredClone(state)).key);
  expect(rollEvent(state).key).not.toBe(rollEvent(example([3, 5], [payout], 2)).key);
});
it('keeps a seven, an empty roll and blocked or invalid payouts free of animations for resources', () => {
  expect(rollEvent(example([3, 4], [payout])).awards).toEqual([]);
  expect(rollEvent(example([4, 4])).awards).toEqual([]);
  expect(
    rollEvent(
      example(
        [3, 5],
        [
          { ...payout, amount: 0 },
          { ...payout, hexId: 37 },
          { ...payout, playerId: 'absent' },
        ],
      ),
    ).awards,
  ).toEqual([]);
  expect(rollEvent({ ...example([1, 1]), lastDiceRoll: null })).toBeUndefined();
  expect(rollEvent(example([7, 1]))).toBeUndefined();
});
