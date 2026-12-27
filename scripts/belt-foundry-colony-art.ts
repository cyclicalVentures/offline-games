/** Pictures of everything that only a colony match draws. `BELT_SHOTS` is the folder for them. */
import { chromium } from 'playwright-core';
import { site } from './belt-foundry-play';

const out = process.env.BELT_SHOTS ?? '/tmp';
const server = await site('dev');
const url = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERROR', e.message));
await page.goto(url);
const draw = async (name: string, what: string, ...args: unknown[]) => {
  const data = await page.evaluate(
    async ([what, args]) => {
      const art = await import(/* @vite-ignore */ '/tests/belt-foundry-colony-art.ts' as string);
      const el = document.createElement('canvas');
      art[what as string](el, ...(args as unknown[]));
      return el.toDataURL('image/png');
    },
    [what, args] as const,
  );
  const { writeFile } = await import('node:fs/promises');
  await writeFile(`${out}/${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
};
await draw('rooms', 'rooms', 96);
await draw('rooms-small', 'rooms', 34);
await draw('rooms-tiny', 'rooms', 18);
await draw('town', 'town', 300, [0, 24, 90]);
await draw('town-close', 'town', 760, [48]);
await browser.close();
await server.close();
