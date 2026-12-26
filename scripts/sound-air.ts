/**
 * Lets test pages hear each other through the air, also pages of different browsers.
 *
 *   const air = await connectAir([host, guest], { noise: 0.01 });   // before page.goto
 *   air.asked(guest)                     how often the page wanted the microphone, 0 for a healthy return
 *   air.untapped(guest)                  how many of those came without a tap just before
 *   air.opened(guest)                    how often it got it
 *   await air.open(guest)                microphones open right now
 *   await air.microphone(guest, 'denied') or 'prompt' or 'granted'
 *   air.far(guest, true)                 out of earshot
 *   air.said                             every sound: which page, when, how long
 *
 * The counts live here and not in the page, so they go on after a reload.
 * The microphone is a stand-in: the app's own code from the captured samples to
 * the speaker runs as on a phone, the browser's question and the hardware do not.
 * With 'prompt' the player says yes after 0.4 s and the browser forgets it again,
 * as Safari does. A browser still wants a tap on the page before it plays sound.
 * It takes over the microphone, so do not combine it with virtual-phones.ts.
 */
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';

export type Microphone = 'granted' | 'prompt' | 'denied';
export interface AirOptions {
  /** How much of the speaker's level arrives at another phone. */
  gain?: number;
  /** Level of the hiss at every microphone. A message arrives at about 0.02 with the usual gain. */
  noise?: number;
  /** How much of its own sound a phone hears. */
  echo?: number;
  /** Extra time on the way. Passing the samples on takes some 20 to 100 ms by itself. */
  delayMs?: number;
  microphone?: Microphone;
  /** Loses this sound on its way from one page to another. */
  lost?: (from: number, to: number) => boolean;
}
interface Sound {
  id: string;
  rate: number;
  pcm: string;
  volume: number;
}
interface PageAir {
  set(change: { permission?: Microphone; noise?: number; echo?: number; delayMs?: number }): void;
  play(sound: Sound, gain: number): number;
  cut(id: string): void;
  readonly open: number;
}
type Here = Window & { soundAir: PageAir };

export async function connectAir(pages: Page[], options: AirOptions = {}) {
  const { gain = 0.12, noise = 0.0005, echo = 0.9, delayMs = 10, microphone = 'granted' } = options;
  const counts = pages.map(() => ({ asked: 0, untapped: 0, opened: 0 }));
  const outside = new Set<number>();
  const said: { from: number; at: number; seconds: number }[] = [];
  const of = (page: Page) => {
    const i = pages.indexOf(page);
    if (i < 0) throw Error('This page is not in the room.');
    return i;
  };
  /** Calls into a page that may be loading or gone just now. It hears nothing then. */
  const tell = async <T>(page: Page, run: () => Promise<T>) => {
    try {
      return await run();
    } catch (error) {
      if (page.isClosed() || /destroyed|navigation|not available|has been closed|crashed/i.test(String(error))) return;
      throw error;
    }
  };
  const others = (from: number) =>
    pages.map((page, to) => ({ page, to })).filter(({ to }) => to !== from && !outside.has(to) && !outside.has(from));
  const start = { permission: microphone, noise, echo, delayMs };
  const file = fileURLToPath(new URL('./sound-air.js', import.meta.url));
  await Promise.all(
    pages.map(async (page, from) => {
      await page.exposeFunction('airNote', (what: string) => {
        const count = counts[from];
        if (what.startsWith('asked')) count.asked++;
        if (what === 'asked without a tap') count.untapped++;
        if (what === 'opened') count.opened++;
      });
      await page.exposeFunction('airPlay', async (sound: Sound) => {
        said.push({ from, at: Date.now(), seconds: Buffer.byteLength(sound.pcm, 'base64') / 4 / sound.rate });
        await Promise.all(
          others(from)
            .filter(({ to }) => !options.lost?.(from, to))
            .map(({ page }) =>
              tell(page, () => page.evaluate(([s, g]) => (window as unknown as Partial<Here>).soundAir?.play(s, g), [sound, gain] as const)),
            ),
        );
      });
      await page.exposeFunction('airCut', (id: string) =>
        Promise.all(
          others(from).map(({ page }) => tell(page, () => page.evaluate((i) => (window as unknown as Partial<Here>).soundAir?.cut(i), id))),
        ).then(() => {}),
      );
      await page.addInitScript(`window.soundAirStart = ${JSON.stringify(start)}`);
      await page.addInitScript({ path: file });
      // A page that is loaded already joins as it is.
      await page.evaluate(`window.soundAirStart = ${JSON.stringify(start)}`);
      await page.addScriptTag({ path: file });
    }),
  );
  return {
    said,
    asked: (page: Page) => counts[of(page)].asked,
    untapped: (page: Page) => counts[of(page)].untapped,
    opened: (page: Page) => counts[of(page)].opened,
    open: (page: Page) => page.evaluate(() => (window as unknown as Here).soundAir.open),
    microphone: (page: Page, permission: Microphone) =>
      page.evaluate((permission) => (window as unknown as Here).soundAir.set({ permission }), permission),
    noise: (page: Page, noise: number) =>
      page.evaluate((noise) => (window as unknown as Here).soundAir.set({ noise }), noise),
    far(page: Page, away: boolean) {
      if (away) outside.add(of(page));
      else outside.delete(of(page));
    },
  };
}
