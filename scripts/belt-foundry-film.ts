/** Optional contact sequences from the actual launcher. Observe dev host
 * views for annotation only. Production has no observer. Never inject state. */
import { mkdir, writeFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { mode } from './belt-foundry-play';
export async function film(p: Page, section: string, seconds: number, interval = 135) {
  const folder = process.env.BELT_FILM;
  if (!folder) return;
  if (mode === 'contract') throw Error('No staged captures');
  const dir = folder + '/' + section;
  await mkdir(dir, { recursive: true });
  const frames = [];
  const start = performance.now();
  let idx = 0;
  do {
    const now = performance.now();
    const name = String(++idx).padStart(3, '0') + '.jpg';
    const info =
      mode === 'dev'
        ? await p.evaluate(() => {
            const { view, ship, cellSize } = window.watchBelt;
            const modules = Object.values(ship?.modules ?? {});
            return {
              tick: view.tick,
              px: +cellSize.toFixed(1),
              crew: Object.entries(view.bots)
                .filter(([, b]) => b.task || b.carrying)
                .map(([id, b]) => [
                  +id,
                  b.task,
                  b.step,
                  b.carrying,
                  b.place === 'depot' ? 'depot' : 'ship' in b.place ? 'aboard' : 'eva',
                ]),
              hands: Object.entries(view.bots).flatMap(([id, b]) =>
                b.act && (b.act.end === null || b.act.end > view.tick)
                  ? [[+id, b.act.do, b.act.good, b.act.at]]
                  : [],
              ),
              active: modules
                .filter((m) => m.status.state === 'running' && (m.staff || m.burn))
                .map((m) => m.type),
              damage: modules.filter((m) => m.health < 100).map((m) => [m.type, m.health]),
              batch: modules.find((m) => m.fab?.batch)?.fab?.batch,
              shots: Object.values(view.shots).map((s) => s.result),
            };
          })
        : {};
    await p.screenshot({ path: dir + '/' + name, type: 'jpeg', quality: 94 });
    frames.push({ name, ms: Math.round(now - start), ...info });
    const left = interval - performance.now() + now;
    if (left > 0) await p.waitForTimeout(left);
  } while (performance.now() - start < seconds * 1000);
  await writeFile(dir + '/frames.json', JSON.stringify(frames));
  console.log(section, frames.length, 'full launcher frames');
}
