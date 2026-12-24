import type { Page } from 'playwright-core';
export async function exchangeCodes(host: Page, guest: Page) {
  for (const [from, to] of [
    [host, guest],
    [guest, host],
  ]) {
    const dlg = from.locator('dialog.ll-pair[open]:not(#reader)');
    await dlg
      .locator('canvas')
      .waitFor()
      .catch(async (error) => {
        throw new Error((await dlg.innerText()) + ' ' + error);
      });
    const code = await dlg.locator('textarea').inputValue();
    await to.locator('dialog[open] [data-paste]').click();
    await to.locator('#incoming-code').fill(code);
    await to.locator('#paste-panel button').click();
  }
}

export async function trackChannels(p: Page) {
  await p.addInitScript(() => {
    const channels: RTCDataChannel[] = [];
    const original = window.RTCPeerConnection;
    Object.defineProperty(window, 'testChannels', { value: channels });
    window.RTCPeerConnection = class extends original {
      constructor(config?: RTCConfiguration) {
        super(config);
        this.addEventListener('datachannel', (e) => channels.push(e.channel));
      }
      createDataChannel(label: string, init?: RTCDataChannelInit) {
        const channel = super.createDataChannel(label, init);
        channels.push(channel);
        return channel;
      }
    };
  });
}
export async function interruptPhone(away: Page, duration: number) {
  await away.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  await away.waitForTimeout(450);
  await away.evaluate(() => {
    const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
    const open = channels.filter((c) => c.readyState === 'open');
    if (!open.length) throw Error('Expected an open Wi-Fi channel');
    open.forEach((c) => c.close());
  });
  await away.waitForTimeout(duration);
  await away.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await away.waitForFunction(
    () => {
      const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
      return channels.some((c) => c.readyState === 'open');
    },
    undefined,
    { timeout: 10000 },
  );
}
