import type { Page } from 'playwright-core';
export async function exchangeCodes(host: Page, guest: Page, qrPhotos = false) {
  for (const [from, to] of [
    [host, guest],
    [guest, host],
  ]) {
    const dlg = from.locator('dialog.ll-pair[open]:not([data-peer-update]):not(#reader)');
    await dlg
      .locator('canvas')
      .waitFor()
      .catch(async (error) => {
        throw new Error((await dlg.innerText()) + ' ' + error);
      });
    if (qrPhotos) {
      // Use each browser's actual QR pixels and the receiver's production image reader.
      const png = await dlg
        .locator('canvas')
        .evaluate((c) => (c as HTMLCanvasElement).toDataURL('image/png'));
      await to.locator('dialog[open] [data-read]').click();
      await to.locator('#qr-file').setInputFiles({
        name: 'code.png',
        mimeType: 'image/png',
        buffer: Buffer.from(png.split(',')[1], 'base64'),
      });
      await to.locator('dialog#reader[open]').waitFor({ state: 'hidden' });
      continue;
    }
    const code = await dlg.locator('textarea').inputValue();
    await to.locator('dialog[open] [data-paste]').click();
    await to.locator('#incoming-code').fill(code);
    await to.locator('#paste-panel button').click();
  }
  // The reply is only a description. Wait for both data channels to open.
  await Promise.all(
    [host, guest].map((p) =>
      p.locator('dialog.ll-pair[open]:not([data-peer-update])').waitFor({ state: 'hidden', timeout: 37000 }),
    ),
  );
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
export async function background(away: Page, hidden: boolean) {
  await away.evaluate((hidden) => {
    if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    else Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent(hidden ? 'pagehide' : 'pageshow', { persisted: true }));
  }, hidden);
}
export async function interruptPhone(away: Page, duration: number) {
  const verified = (after: number) =>
    away.waitForFunction(
      (after) => {
        const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
        const events: string[] = JSON.parse(localStorage.getItem('offline-games.wifi.events') || '[]');
        return (
          channels.length > after &&
          channels.filter((c) => c.readyState === 'open').length >= 2 &&
          events
            .reverse()
            .find((s) =>
              /Backup verified|Switched to backup|Backup channel closed|Host code ready|Reply code ready/.test(
                s,
              ),
            )
            ?.includes('Backup verified')
        );
      },
      after,
      { timeout: 20000 },
    );
  await verified(0);
  await background(away, true);
  await away.waitForTimeout(450);
  const before = await away.evaluate(() => {
    const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
    const open = channels.filter((c) => c.readyState === 'open');
    if (open.length < 2) throw Error('Expected a primary and a verified backup');
    open[0].close();
    return channels.length;
  });
  await away.waitForTimeout(duration);
  await background(away, false);
  await verified(before);
}
