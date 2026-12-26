import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';

/**
 * Runs jobs in a few processes of their own, at the lowest priority unless NICE says otherwise, and writes each answer to a file at once.
 * Jobs that are in the file already are not run again, so a study can be stopped and taken up later.
 */
export async function runAll<Job, Answer>(script: string, jobs: readonly Job[], file: string, { at = 2, each }: { at?: number; each?: (done: number) => void } = {}): Promise<Map<string, Answer>> {
  const known = new Map<string, Answer>();
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file))
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.endsWith('}')) continue;
      const { job, answer } = JSON.parse(line) as { job: Job; answer: Answer };
      known.set(JSON.stringify(job), answer);
    }
  const queue = jobs.filter((j) => !known.has(JSON.stringify(j)));
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(at, queue.length) }, async () => {
      const child = spawn('nice', ['-n', process.env.NICE ?? '19', process.execPath, '--import', 'tsx', script, 'work'], { stdio: ['pipe', 'pipe', 'inherit'] });
      const answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      try {
        for (let job = queue.shift(); job; job = queue.shift()) {
          child.stdin.write(JSON.stringify(job) + '\n');
          const { value, done: stopped } = await answers.next();
          if (stopped) throw Error('A process stopped at ' + JSON.stringify(job));
          const answer = JSON.parse(value as string) as Answer;
          known.set(JSON.stringify(job), answer);
          appendFileSync(file, JSON.stringify({ job, answer }) + '\n');
          each?.(++done);
        }
      } finally {
        child.kill();
      }
    }),
  );
  return known;
}
/** The other end: one line in is a job, one line out is its answer. */
export async function work<Job, Answer>(answer: (job: Job) => Answer) {
  for await (const line of createInterface({ input: process.stdin })) process.stdout.write(JSON.stringify(answer(JSON.parse(line) as Job)) + '\n');
}

/** The middle and a 95% interval for an average, drawing whole groups again and again, for example both duels of a seed. */
export function interval(groups: readonly (readonly number[])[]): { mean: number; low: number; high: number } {
  const all = groups.flat();
  const mean = all.reduce((a, b) => a + b, 0) / Math.max(1, all.length);
  let a = 1;
  const roll = () => (a = (a * 48271) % 2147483647) / 2147483647;
  const means = Array.from({ length: 2000 }, () => {
    let sum = 0,
      n = 0;
    for (let i = 0; i < groups.length; i++) for (const v of groups[Math.floor(roll() * groups.length)]) (sum += v), n++;
    return sum / Math.max(1, n);
  }).sort((x, y) => x - y);
  return { mean, low: means[50] ?? mean, high: means[1949] ?? mean };
}
export const option = (name: string, fallback: string) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
};
export const range = (text: string) =>
  text.split(',').flatMap((part) => {
    const [from, to = from] = part.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
export const table = (head: string[], rows: (string | number)[][]) => console.log([head, head.map(() => '---'), ...rows].map((r) => '| ' + r.join(' | ') + ' |').join('\n'));
