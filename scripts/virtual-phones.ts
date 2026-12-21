import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';

export interface Burst { rate: number; pcm: string }
declare global {
  interface Window {
    sendToOtherPhone(burst: Burst): Promise<void>;
    playIntoMic(burst: Burst): void;
  }
}

export async function connectAudio(page: Page, other: Page) {
  await page.exposeFunction('sendToOtherPhone', (burst: Burst) => other.evaluate(b => window.playIntoMic(b), burst));
  await page.addScriptTag({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
}
