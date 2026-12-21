import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';

export interface Burst { rate: number; pcm: string }
export interface SpeakerBurst extends Burst { volume: number }
declare global {
  interface Window {
    sendToOtherPhone(burst: SpeakerBurst): Promise<void>;
    playIntoMic(burst: Burst): void;
  }
}

export async function connectAudio(page: Page, ...others: Page[]) {
  let last: SpeakerBurst | undefined;
  await page.exposeFunction('sendToOtherPhone', (burst: SpeakerBurst) => {
    last = burst;
    return Promise.all(others.map(other => other.evaluate(b => window.playIntoMic(b), burst)));
  });
  await installMicrophone(page);
  return () => last;
}

export async function installMicrophone(page: Page) {
  await page.addScriptTag({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
}
