import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { records, MAX_BYTES, MAX_PACKED, outcome, type Event } from '../src/games/belt-foundry/debug/format';
import { isMatchMinutes, type Command } from '../src/games/belt-foundry/shared';
import { newMatch, SCHEMA } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { step } from '../src/games/belt-foundry/core/step';
import { RULES } from '../src/games/belt-foundry/net/authority';

/** Reproduce human input only. AI decisions are observations, never a second
 * source of commands. Rewinds discard speculative entries past the host save. */
export function replayLog(text: string) {
  const it = records(text);
  const events: Event[] = [];
  let row = it.next(), tail: Event | undefined;
  while (!row.done) {
    tail = row.value;
    if (['start','saved','resume','order','limit'].includes(tail[2])) events.push(tail);
    if (events.length > 120_000) throw Error('Too many replay markers');
    row = it.next();
  }
  const h = row.value;
  if (h.rules !== RULES || h.schema !== SCHEMA) throw Error('Use the matching rules build');
  const state = newMatch({
    match: 'replay', mode: h.mode, practice: h.practice, seed: h.seed,
    minutes: isMatchMinutes(h.minutes) ? h.minutes : undefined,
    pirates: h.pirates,
    players: h.players.map((p, i) => ({ name: h.names?.[i] ?? 'Seat ' + i, human: p === 'human', difficulty: p === 'human' ? undefined : p })),
  });
  if (state.tick !== h.start || events[0][3] !== 0) throw Error('Partial log starts during a match');
  const orders: Event[] = [], gaps: number[][] = [];
  let saved: Event | undefined;
  for (const event of events) {
    const [tick, , tag, index] = event;
    if (tag === 'resume') {
      while (orders.length && Number(orders.at(-1)![5]) > Number(index)) orders.pop();
      if (!event[6] || event[5] !== tick) gaps.push([Number(event[5]), tick]);
      saved = undefined;
    } else if (tag === 'order') orders.push(event);
    else if (tag === 'saved') saved = event;
  }
  if (!saved) throw Error('No confirmed save boundary');
  const through = Number(saved[3]);
  if (through > 100_000 || orders.length > 20_000) throw Error('Replay exceeds local simulation budget');
  function advance(to: number) {
    if (to > through || to < state.tick) throw Error('Out of sequence');
    while (state.tick < to) {
      if (state.result) throw Error('Premature match end');
      step(state);
    }
  }
  const last = h.players.map(() => 0);
  let accepted = 0, rejected = 0, previous = 0;
  for (const [tick, , , seat, seq, n, command, answer, made] of orders) {
    if (Number(n) > Number(saved[5])) continue;
    if (Number(n) <= previous || h.players[Number(seat)] !== 'human' || seq !== ++last[Number(seat)])
      throw Error('Missing or duplicate order');
    previous = Number(n);
    advance(tick);
    const result = perform(state, Number(seat), command as Command);
    if ((result.ok ? 'ok' : result.code) !== answer ||
        (result.ok && JSON.stringify(outcome(result.made)) !== JSON.stringify(made)))
      throw Error('Order diverged at tick ' + tick);
    if (result.ok) accepted++;
    else rejected++;
  }
  if (JSON.stringify(last) !== JSON.stringify(saved[6])) throw Error('Log is missing saved orders');
  advance(through);
  return { state, report: {
    build: h.build, through, checkpoint: saved[4], accepted, rejected, last, gaps,
    lastLogTick: tail![0], openTail: tail![2] !== 'close', unconfirmed: orders.length - accepted - rejected,
    limitReachedAt: tail![2] === 'limit' ? tail![3] : undefined,
    recordedFrom: h.start,
  } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2];
  if (!path || statSync(path).size > MAX_PACKED) throw Error('Provide one bounded .ndjson.gz file');
  const data = gunzipSync(readFileSync(path), { maxOutputLength: MAX_BYTES });
  console.log(JSON.stringify(replayLog(data.toString('utf8')).report));
}
