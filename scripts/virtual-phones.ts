import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';

export interface Burst { rate: number; pcm: string }
export interface SpeakerBurst extends Burst { volume: number }
export interface MicInterval { start: number; end: number }
declare global {
  interface Window {
    sendToOtherPhone(burst: SpeakerBurst): Promise<void>;
    playIntoMic(burst: Burst): MicInterval | undefined;
    suspendTestSound(): Promise<void>;
  }
}

export async function connectAudio(page: Page, others: Page[], onDelivery?: (burst: SpeakerBurst, interval: MicInterval) => void, passes?: (burst: SpeakerBurst) => boolean) {
  let last: SpeakerBurst | undefined;
  await page.exposeFunction('sendToOtherPhone', (burst: SpeakerBurst) => {
    last = burst;
    if (passes && !passes(burst)) return;
    return Promise.all(others.map(async other => {
      let interval;
      try { interval = await other.evaluate(b => window.playIntoMic?.(b), burst); }
      catch (error) {
        if (error instanceof Error && /context was destroyed|navigation|execution context is not available/i.test(error.message)) return;
        throw error;
      }
      if (interval) onDelivery?.(burst, interval);
    }));
  });
  await page.addInitScript({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
  await installMicrophone(page);
  return () => last;
}

export async function installMicrophone(page: Page) {
  await page.addScriptTag({ path: fileURLToPath(new URL('./virtual-mic.js', import.meta.url)) });
}
