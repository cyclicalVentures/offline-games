/**
 * What a full table costs the host phone late in a match: every tick, every
 * view it makes and every byte it sends.
 *
 *   npx tsx tests/belt-foundry/table-bench.ts --humans 4 --rivals 4 [--minutes 40] [--seconds 60] [--colony [--beds 20]]
 *
 * All companies are played by rivals until then, so that everybody has a grown
 * ship. After that the first ones count as people. The grown match is kept in
 * the folder BELT_GROWN, to compare two versions of the code on the same one.
 * With --beds each of the people also has a passenger ship with so many aboard.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { posesFor, viewFor } from '../../src/games/belt-foundry/core/seat';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { diff, rested, share, type Patch } from '../../src/games/belt-foundry/net/patch';
import { encode, encodePoses } from '../../src/games/belt-foundry/net/wire';
import { perform } from '../../src/games/belt-foundry/core/orders';
import { CELL, type View } from '../../src/games/belt-foundry/shared';
import { liner, serve, shipAt, waiting } from './colony/people-ships';

const option = (name: string, fallback: number) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : Number(process.argv[i + 1]);
};
const humans = option('humans', 4),
  rivals = option('rivals', 4),
  minutes = option('minutes', 40),
  seconds = option('seconds', 60),
  beds = option('beds', 0);
const seats = humans + rivals;
const mode = process.argv.includes('--colony') ? 'colony' : 'warp';

function grown(): State {
  const folder = process.env.BELT_GROWN ?? '/tmp/belt-grown';
  const file = `${folder}/${mode === 'colony' ? `colony-${beds ? `${humans}x${beds}-` : ''}` : ''}${seats}-${minutes}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as State;
  const state = newMatch({
    match: 'bench',
    seed: 5,
    mode,
    // Its clock must not end before the measurement does.
    minutes: 50,
    players: Array.from({ length: Math.max(2, seats) }, (_, i) => ({ name: 'C' + i, human: false })),
  });
  // Nobody finishes, so everybody goes on growing.
  for (const good of Object.values(state.project.bom))
    for (const key of Object.keys(good) as (keyof typeof good)[]) good[key]! *= 20;
  while (state.tick < minutes * 600 && !state.result) step(state);
  if (state.result) throw Error('The match was over at tick ' + state.tick);
  for (let seat = 0; beds && seat < humans; seat++) {
    const ship = shipAt(state, seat % 2, liner(beds / 2), { water: 40, food: 40 }, seat);
    ship.y += (seat >> 1) * 45 * CELL;
    serve(state, ship);
    waiting(state, beds, seat % 2);
    perform(state, seat, { type: 'board', ship: ship.id, count: beds });
  }
  for (let i = 0; beds && i < 400; i++) step(state);
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify(state));
  return state;
}

const state = grown();
state.corps.forEach((c, i) => (c.human = i < humans));
const at = (list: number[], share: number) => list[Math.min(list.length - 1, Math.floor(list.length * share))];
const spread = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  return `${at(sorted, 0.5).toFixed(2)} / ${at(sorted, 0.95).toFixed(2)} / ${at(sorted, 0.99).toFixed(2)}`;
};
const total: number[] = [],
  rules: number[] = [],
  looks: number[] = [],
  packing: number[] = [];
const seen: (View | null)[] = Array.from({ length: humans }, () => null);
const bytes = { first: 0, views: 0, poses: 0, most: 0 };
const time = <T>(work: () => T): [T, number] => {
  const start = performance.now();
  const result = work();
  return [result, performance.now() - start];
};
function tick(measure: boolean) {
  let look = 0,
    pack = 0;
  const [, played] = time(() => step(state));
  const show = state.tick % 2 === 0;
  for (let seat = 0; seat < humans; seat++) {
    const [poses, a] = time(() => posesFor(state, seat, 1));
    look += a;
    if (seat) {
      const [frame, b] = time(() => encodePoses(poses));
      pack += b;
      if (measure) bytes.poses += frame.length;
    }
    if (!show) continue;
    const before = seen[seat];
    const [view, c] = time(() => rested(before, viewFor(state, seat)));
    look += c;
    const [message, d] = time(() => {
      if (!seat) return void (seen[0] = share(before, view));
      const patch: Patch | null = before ? diff(before, view) : [0, view];
      seen[seat] = view;
      return patch && encode({ t: 'view', epoch: 1, rev: 1, saved: 0, patch });
    });
    pack += d;
    if (!message) continue;
    if (!before) bytes.first = Math.max(bytes.first, message.length);
    else if (measure) {
      bytes.views += message.length;
      bytes.most = Math.max(bytes.most, message.length);
    }
  }
  if (!measure) return;
  total.push(played + look + pack);
  rules.push(played);
  looks.push(look);
  packing.push(pack);
}
for (let i = 0; i < 100; i++) tick(false);
for (let i = 0; i < seconds * 10; i++) tick(true);
const guests = Math.max(1, humans - 1);
const mean = (list: number[]) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(2);
console.log(
  [
    `${mode}: ${humans} players + ${rivals} rivals`,
    `${state.hulls.reduce((n, h) => n + h.parts.length, 0)} modules, ${state.corps.reduce((n, c) => n + c.bots.length, 0)} bots, ${state.rocks.length} rocks${state.colony ? `, ${state.colony.people.list.length} passengers` : ''}`,
    `whole tick ${spread(total)} ms, mean ${mean(total)}`,
    `rules ${spread(rules)}`,
    `views ${spread(looks)}`,
    `packing ${spread(packing)}`,
    humans > 1
      ? `per guest ${((bytes.views + bytes.poses) / guests / seconds / 1024).toFixed(1)} KB/s (views ${(bytes.views / guests / seconds / 1024).toFixed(1)}, positions ${(bytes.poses / guests / seconds / 1024).toFixed(1)}), largest ${(bytes.most / 1024).toFixed(1)} KB, complete view ${(bytes.first / 1024).toFixed(1)} KB`
      : 'nothing to send',
  ].join(' | '),
);
