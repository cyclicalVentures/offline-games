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
  if (await p.locator('.bf .hud').count())
    await p.waitForFunction(
      (v) =>
        parseFloat(getComputedStyle(document.querySelector('.bf .hud')!).paddingLeft) ===
        Math.max(v, innerWidth <= 355 ? 0 : 6),
      insets.left,
    );
  return insets;
}
