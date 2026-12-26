/**
 * Whole matches between rivals in which some of them build heavy cannons where the game gives them light ones.
 * The build plan is swapped just before each rival thinks, so the game itself stays as it is.
 *
 *   npx tsx tests/belt-foundry/heavy-rivals.ts --seeds 701-708 [--lineups LLLL,HLHL,LHLH,HHHH] [--json file]
 *
 * L builds light cannons, H heavy ones: on its main ship, as its second gun and on its second ship.
 * Both have their shield on the same spot, which leaves room for a heavy gun.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { ModuleType, Placed } from '../../src/games/belt-foundry/shared';
import { newMind } from '../../src/games/belt-foundry/core/rivals/first';
import { GROWTH, SECOND_GUN } from '../../src/games/belt-foundry/core/rivals/first/growth';
import { GUARD } from '../../src/games/belt-foundry/core/rivals/first/guard';
import { clock, playMatch, type CorpReport } from './matches';

const option = (name: string, fallback: string) =>
  process.argv.includes('--' + name) ? process.argv[process.argv.indexOf('--' + name) + 1] : fallback;

interface Job {
  seed: number;
  lineup: string;
}
interface Report extends Job {
  tick: number;
  winners: number[];
  shots: number;
  audit: string[];
  stalls: number;
  corps: (CorpReport & { heavy: number; light: number; first: number | null })[];
}

const at = (type: ModuleType, x: number, y: number): Placed => ({ type, x, y, rot: 0 });
const step = (name: string) => GROWTH.find((s) => s.name === name)!.modules;
const guardGun = GUARD.modules.findIndex((m) => m.type === 'cannon');
function plan(kind: string) {
  const heavy = kind === 'H';
  const gun = heavy ? 'heavyCannon' : 'cannon';
  step('a gun')[0] = heavy ? at(gun, 2, -6) : at(gun, 2, -5);
  step('a shield')[0] = at('shield', -5, -4);
  SECOND_GUN.modules[0] = at(gun, 0, 3);
  (GUARD.modules as Placed[])[guardGun] = at(gun, 0, 3);
}
function play({ seed, lineup }: Job): Report {
  const most = [...lineup].map(() => ({ heavy: 0, light: 0, first: null as number | null }));
  const { tick, winners, shots, audit, stalls, corps } = playMatch({
    seed,
    seats: lineup.length,
    meddle: (state) => {
      // It is about the rivals of 0.13.0, whose plan is swapped here.
      if (!state.tick) for (const corp of state.corps) corp.mind = newMind();
      // The same turn order as in core/rivals: one seat at a time, every 20 ticks.
      const seat = [...lineup].findIndex((_, i) => (state.tick + 1 + i * 7) % 20 === 0);
      if (seat >= 0) plan(lineup[seat]);
      if (state.tick % 100) return;
      most.forEach((m, i) => {
        const parts = state.hulls.filter((h) => h.owner === i).flatMap((h) => h.parts);
        m.heavy = Math.max(m.heavy, parts.filter((p) => p.type === 'heavyCannon').length);
        m.light = Math.max(m.light, parts.filter((p) => p.type === 'cannon').length);
        if (m.heavy + m.light) m.first ??= state.tick;
      });
    },
  });
  return { seed, lineup, tick, winners, shots, audit, stalls: stalls.length, corps: corps.map((c, i) => ({ ...c, ...most[i] })) };
}

if (process.argv[2] === 'play') {
  for await (const line of createInterface({ input: process.stdin })) console.log(JSON.stringify(play(JSON.parse(line) as Job)));
} else {
  const [from, to = from] = option('seeds', '701-708').split('-').map(Number);
  const queue = option('lineups', 'LLLL,HLHL,LHLH,HHHH')
    .split(',')
    .flatMap((lineup) => Array.from({ length: to - from + 1 }, (_, i): Job => ({ seed: from + i, lineup })));
  const reports: Report[] = [];
  await Promise.all(
    Array.from({ length: Number(option('jobs', '4')) }, async () => {
      const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), 'play'], { stdio: ['pipe', 'pipe', 'inherit'] });
      const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      for (let job = queue.shift(); job; job = queue.shift()) {
        child.stdin.write(JSON.stringify(job) + '\n');
        reports.push(JSON.parse((await answers.next()).value as string) as Report);
      }
      child.stdin.end();
    }),
  );
  const file = option('json', '');
  if (file) writeFileSync(file, JSON.stringify(reports));
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const rows = [['Guns', 'Matches', 'Half over by', 'Won by light : heavy', 'Shots a match', 'Company', 'Modules lost', 'Fights over ore, leader, answer', 'Second ship', 'Most guns at once', 'First gun by']];
  rows.push(rows[0].map(() => '---'));
  for (const [name, fits] of [
    ['all light', (l: string) => !l.includes('H')],
    ['half and half', (l: string) => l.includes('H') && l.includes('L')],
    ['all heavy', (l: string) => !l.includes('L')],
  ] as const) {
    const list = reports.filter((r) => fits(r.lineup));
    if (!list.length) continue;
    const won = (kind: string) => list.filter((r) => r.winners.some((w) => r.lineup[w] === kind)).length;
    for (const kind of ['L', 'H']) {
      const corps = list.flatMap((r) => r.corps.filter((_, i) => r.lineup[i] === kind));
      if (!corps.length) continue;
      const mean = (read: (c: (typeof corps)[number]) => number) => (corps.reduce((n, c) => n + read(c), 0) / corps.length).toFixed(1);
      const times = corps.map((c) => c.first ?? Infinity);
      rows.push([name, `${list.length}`, clock(middle(list.map((r) => r.tick))), `${won('L')} : ${won('H')}`, `${Math.round(list.reduce((n, r) => n + r.shots, 0) / list.length)}`, kind === 'H' ? 'heavy' : 'light', mean((c) => c.lost), `${mean((c) => c.wars.ore)}, ${mean((c) => c.wars.lead)}, ${mean((c) => c.wars.answer)}`, `${Math.round((100 * corps.filter((c) => c.guards).length) / corps.length)}%`, mean((c) => (kind === 'H' ? c.heavy : c.light)), Number.isFinite(middle(times)) ? clock(middle(times)) : 'half never']);
    }
  }
  console.log(rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n'));
  console.log(`\n${reports.length} matches, audit problems ${reports.reduce((n, r) => n + r.audit.length, 0)}, standstills ${reports.reduce((n, r) => n + r.stalls, 0)}, open at the end ${reports.filter((r) => !r.winners.length).length}.`);
}
