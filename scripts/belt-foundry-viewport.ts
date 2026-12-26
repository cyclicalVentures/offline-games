import type { Page, CDPSession } from 'playwright-core';
export const widths = [
  [568, 320, 0],
  [844, 390, 47],
  [852, 393, 59],
  [932, 430, 59],
  [956, 440, 62, 0],
  [956, 440, 0, 62],
  // Upright: only the request to turn the phone.
  [390, 844, 47],
];
export async function viewport(
  p: Page,
  cdp: CDPSession | undefined,
  width: number,
  height: number,
  edge: number,
  opposite = edge,
) {
  await p.setViewportSize({ width, height });
  const insets =
    width < height
      ? { left: 0, right: 0, top: edge, bottom: 34 }
      : { left: edge, right: opposite, top: 0, bottom: edge || opposite ? 21 : 0 };
  if (cdp) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  else
    await p.evaluate((insets) => {
      // WebKit automation does not have the Chromium cutout API. Substitute
      // the four hardware inset values only, leaving the game's layout intact.
      for (const [side, px] of Object.entries(insets))
        document.documentElement.style.setProperty('--test-inset-' + side, px + 'px');
      const visit = (rules: CSSRuleList) => {
        for (const r of rules) {
          if (r instanceof CSSStyleRule && r.selectorText.includes('.bf')) {
            // WebKit can serialize a font shorthand with var() as empty
            // longhands. Reassigning cssText then silently drops the font.
            for (const name of new Set([...Array.from(r.style), 'padding'])) {
              const value = r.style.getPropertyValue(name);
              if (!value.includes('safe-area-inset')) continue;
              r.style.setProperty(
                name,
                value.replace(/env\(safe-area-inset-(left|right|top|bottom)\)/g, 'var(--test-inset-$1)'),
                r.style.getPropertyPriority(name),
              );
            }
          } else if ('cssRules' in r) visit(r.cssRules as CSSRuleList);
        }
      };
      for (const sheet of document.styleSheets) visit(sheet.cssRules);
    }, insets);
  // Behind another page WebKit may keep an old style for it.
  if (await p.locator('.bf .hud:visible').count())
    await p.waitForFunction(
      (v) =>
        parseFloat(getComputedStyle(document.querySelector('.bf .hud')!).paddingLeft) ===
        Math.max(v, 6),
      insets.left,
    );
  return insets;
}

/** What is wrong with the layout right now: small, hidden, clipped or off-screen controls and odd text sizes. */
export async function flaws(p: Page, area: Awaited<ReturnType<typeof viewport>>, primary = ''): Promise<string[]> {
  return p.evaluate(
    ({ area, primary }) => {
      const bad = new Set<string>();
      const root = document.querySelector<HTMLElement>('.bf')!;
      const labels = [...root.querySelectorAll('[title],[aria-label],[alt],[placeholder]')].flatMap((el) =>
        ['title', 'aria-label', 'alt', 'placeholder'].map((k) => el.getAttribute(k)),
      );
      if (/refit/i.test([root.innerText, document.title, ...labels].join(' ')))
        bad.add('obsolete editing label');
      const theme = getComputedStyle(root);
      const sizes = ['heading', 'section', 'body', 'meta', 'control'].map((k) =>
        theme.getPropertyValue('--size-' + k).trim(),
      );
      sizes.push('16px');
      for (const node of root.querySelectorAll<HTMLElement>('.console *')) {
        if (
          !node.getClientRects().length ||
          ![...node.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
        )
          continue;
        const size = getComputedStyle(node).fontSize;
        if (!sizes.includes(size)) bad.add('off-scale ' + node.tagName + ' ' + size);
      }
      if (
        document.documentElement.scrollWidth > innerWidth + 1 ||
        document.documentElement.scrollHeight > innerHeight + 1
      )
        bad.add('document overflow');
      for (const e of root.querySelectorAll<HTMLElement>('button,input,select,a')) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || e.closest('[inert]') || getComputedStyle(e).visibility === 'hidden')
          continue;
        const id = e.dataset.do ?? e.getAttribute('name') ?? e.tagName;
        // The line above the grid may not cover any of it. A row under Parts opens the same page, see the capacity test.
        const tall = id === 'capacity' && e.closest('.capacity') ? 23.9 : 43.9;
        if (r.width < 43.9 || r.height < tall)
          bad.add(id + ' ' + Math.floor(r.width) + '×' + Math.floor(r.height));
        if (r.left < area.left - 1 || r.right > innerWidth - area.right + 1)
          bad.add(id + ' outside x ' + Math.floor(r.left) + '…' + Math.ceil(r.right));
        if (
          !e.closest('.scroll,.tree,.tools,.listing,.detail') &&
          (r.top < area.top - 1 || r.bottom > innerHeight - area.bottom + 1)
        )
          bad.add(id + ' outside y');
        if (
          id === primary &&
          !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          bad.add(id + ' obscured');
      }
      for (const e of root.querySelectorAll<HTMLElement>(
        '.hud,.orders,.sheet,.drydock,.trading-floor,.sheet>.scroll,.coach',
      )) {
        if (e.scrollWidth > e.clientWidth + 1)
          bad.add(e.className + ' clipped ' + (e.scrollWidth - e.clientWidth) + 'px');
      }
      const tools = root.querySelector<HTMLElement>('.tools');
      if (tools && tools.scrollHeight > tools.clientHeight + 1) bad.add('camera controls clipped');
      return [...bad];
    },
    { area, primary },
  );
}
