import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { Skill } from '../../src/games/belt-foundry/shared';
import { playMatch, type MatchReport } from './matches';

export interface Plan {
  seeds: readonly number[];
  seats?: number;
  skill?: Skill;
  minutes?: number;
  rotate?: boolean;
  /** How many matches run at once. */
  jobs?: number;
}

/** Plays several matches between rivals side by side, each in its own process. Reports come in seed order. */
export async function playAll(
  { seeds, jobs = 4, ...match }: Plan,
  each?: (report: MatchReport) => void,
): Promise<MatchReport[]> {
  const queue = [...seeds];
  const reports: MatchReport[] = [];
  // Each process takes the next seed when it is done, so none of them sits idle.
  await Promise.all(
    Array.from({ length: Math.min(queue.length, jobs) }, async () => {
      const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), 'play'], {
        stdio: ['pipe', 'pipe', 'inherit'],
      });
      const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      try {
        while (queue.length) {
          const seed = queue.shift()!;
          child.stdin.write(JSON.stringify({ ...match, seed }) + '\n');
          const { value, done } = await answers.next();
          if (done) throw Error('The process playing seed ' + seed + ' stopped early');
          const report = JSON.parse(value as string) as MatchReport;
          reports.push(report);
          each?.(report);
        }
      } finally {
        child.kill();
      }
    }),
  );
  return reports.sort((a, b) => a.seed - b.seed);
}

/** Runs in each process: one line in is one match to play, one line out is its report. */
async function play() {
  for await (const line of createInterface({ input: process.stdin }))
    console.log(JSON.stringify(playMatch(JSON.parse(line) as Parameters<typeof playMatch>[0])));
}
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'play') void play();
