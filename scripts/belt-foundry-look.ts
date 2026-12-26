/** Finds controls that still look like the ones a browser brings along. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

/** No native window may open. Call this before the page is loaded. */
export async function noNativeWindows(p: Page, errors: string[]) {
  p.on('dialog', (d) => {
    errors.push('native ' + d.type() + ': ' + d.message());
    void d.dismiss();
  });
}

/** Everything that is on the screen now. A control is default-looking if it still asks the browser to
 * draw it (`appearance`), if it has the colours and edges of a control nobody styled, or its letters. */
export async function styled(p: Page, scene: string) {
  const bad = await p.evaluate(() => {
    const bad: string[] = [];
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden';
    };
    const look = (e: Element) => {
      const s = getComputedStyle(e);
      return {
        skin: [s.backgroundColor, s.backgroundImage, s.borderTopStyle, s.borderTopColor, s.borderTopLeftRadius].join(' '),
        font: s.fontFamily,
      };
    };
    // What this browser makes of a control without any style of ours.
    const plain = (e: Element) => {
      const twin = document.createElement(e.tagName);
      if (e instanceof HTMLInputElement) twin.setAttribute('type', e.type);
      twin.style.cssText = 'all: revert';
      document.body.append(twin);
      const found = look(twin);
      twin.remove();
      return found;
    };
    const front = document.querySelector('dialog[open]:last-of-type') ?? document;
    const name = (e: Element) =>
      e.tagName.toLowerCase() + ' ' + ((e as HTMLElement).dataset.do ?? e.getAttribute('name') ?? e.id ?? '') + ' “' + (e.textContent ?? '').trim().slice(0, 24) + '”';
    for (const e of front.querySelectorAll('select,meter,datalist,input:is([type=range],[type=checkbox],[type=radio],[type=color],[type=date],[type=time])'))
      if (seen(e)) bad.push(name(e) + ' is a native control');
    for (const e of front.querySelectorAll<HTMLElement>('button,input,textarea,summary,progress,[role=option]')) {
      if (!seen(e) || (e instanceof HTMLInputElement && e.type === 'file')) continue;
      const s = getComputedStyle(e);
      const own = look(e);
      const theirs = plain(e);
      if (e.tagName !== 'SUMMARY' && e.getAttribute('role') !== 'option') {
        // Firefox-only `textfield` counts as undrawn, it has no spin buttons.
        if (s.appearance !== 'none') bad.push(name(e) + ' is drawn by the browser: ' + s.appearance);
        if (own.skin === theirs.skin) bad.push(name(e) + ' has the default colours');
        if (e.tagName !== 'PROGRESS' && own.font === theirs.font) bad.push(name(e) + ' has the default letters ' + own.font);
      } else if (e.tagName === 'SUMMARY' && s.display === 'list-item' && s.listStyleType !== 'none') bad.push(name(e) + ' has the default triangle');
      if (e.matches('input,textarea') && parseFloat(s.fontSize) < 16) bad.push(name(e) + ' would make an iPhone zoom: ' + s.fontSize);
      if (e.matches(':disabled') && s.opacity === '1') bad.push(name(e) + ' does not look disabled');
    }
    for (const e of front.querySelectorAll<HTMLElement>('.bf *')) {
      const s = getComputedStyle(e);
      if (seen(e) && /auto|scroll/.test(s.overflowY + s.overflowX) && e.scrollHeight > e.clientHeight + 1 && 'scrollbarWidth' in s && s.scrollbarWidth === 'auto')
        bad.push(e.className + ' has the default scrollbar');
    }
    return bad;
  });
  assert.deepEqual(bad, [], scene);
}

/** Goes on with the Tab key. The ring round the control has to be ours. */
export async function ringed(p: Page, scene: string, steps = 3) {
  for (let i = 0; i < steps; i++) {
    await p.keyboard.press('Tab');
    const ring = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return;
      const s = getComputedStyle(e);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor };
    });
    if (ring) assert(ring.style === 'solid' && ring.width >= 2, scene + ' focus ring ' + JSON.stringify(ring));
  }
}
