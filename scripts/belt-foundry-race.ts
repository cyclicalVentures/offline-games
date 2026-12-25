/** Accelerated acceptance. Real sessions and unmodified starting economy,
 * manual clock and in-memory delivery. No authority state injection. */
import assert from 'node:assert/strict';
import { openTable } from '../src/games/belt-foundry/net/fixture';
import { PROJECT, TICK_RATE } from '../src/games/belt-foundry/shared';
const table = openTable();
const seed = Number(process.argv[2] ?? 7);
const rivals = Number(process.argv[3] ?? 2);
await table.start({ seed, rivals });
const { host, guest } = table;
const players = [host, guest];
assert.equal(Object.values(host.view!.corps).filter((c) => c.human).length, 2);
assert.equal(Object.keys(host.view!.corps).length, rivals + 2);
const orders = players.map((p) => {
  const ship = Object.entries(p.view!.ships).find(([, s]) => s.own);
  const rock = Object.entries(p.view!.rocks).find(([, d]) => d.live && d.stock?.iron);
  assert(ship && rock, 'Expected an owned starter and a visible iron source');
  return p.send({ type: 'mine', ship: Number(ship[0]), rock: Number(rock[0]), queue: false });
});
await table.advance(8);
assert((await Promise.all(orders)).every((r) => r.ok));
console.log('Two separate human seats ordered iron mining. Normal AI, seed', seed, 'rivals', rivals);
for (let minute = 1; minute <= 120 && !host.view!.result; minute++) {
  await table.advance(60 * TICK_RATE);
  if (minute % 5 === 0)
    console.log(
      minute,
      'minutes',
      Object.values(host.view!.corps)
        .map((c) => PROJECT.map((k) => c.project[k].installed).join('/'))
        .join('  '),
    );
}
await table.advance(10);
const result: import('../src/games/belt-foundry/shared').ResultView | null = host.view!.result;
assert(result, 'No project finish within 120 game minutes');
assert.equal(result.reason, 'project');
assert.deepEqual(guest.view!.result, result);
for (const session of players)
  result.winners.forEach((seat: number) => {
    const corp: import('../src/games/belt-foundry/shared').CorpView = session.view!.corps[seat];
    assert(!corp.human && PROJECT.every((k) => corp.project[k].running));
  });
console.log(
  'Both seats agree on',
  result,
  result.winners.map((s) => host.view!.corps[s].name),
);
await guest.close();
await host.close();
