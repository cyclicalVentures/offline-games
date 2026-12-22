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
