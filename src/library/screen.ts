/** What a phone says about the size of its screen. Installed apps on iPhones can get a page that is
 * shorter than the screen, and that shows only on the phone itself. The last few measurements are
 * listed under Remembered phones. They stay on this phone. */
const KEY = 'offline-games.screen';

export const installed = () =>
  !!(navigator as Navigator & { standalone?: boolean }).standalone ||
  matchMedia('(display-mode: standalone)').matches;

export function measureScreen(game?: Element) {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe);
  const s = getComputedStyle(probe);
  const edges = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat).join(' ');
  // How long the two ways to ask for the whole height really are.
  probe.style.boxSizing = 'border-box';
  const [large, now] = ['100vh', '100dvh'].map((height) => {
    probe.style.height = height;
    return probe.offsetHeight;
  });
  probe.remove();
  const view = visualViewport;
  const r = game?.getBoundingClientRect();
  return [
    installed() ? 'app' : 'browser',
    innerHeight > innerWidth ? 'upright' : 'sideways',
    'screen ' + screen.width + '×' + screen.height,
    'window ' + innerWidth + '×' + innerHeight,
    view ? 'visible ' + Math.round(view.height) + ' from ' + Math.round(view.offsetTop) : '',
    'page ' + document.documentElement.clientHeight,
    'vh ' + large + ' dvh ' + now,
    r ? 'game ' + Math.round(r.top) + ' to ' + Math.round(r.bottom) : '',
    'edges ' + edges,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function screens(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}
export function noteScreen(when: string, game?: Element) {
  const line = when + ' · ' + measureScreen(game);
  try {
    const last = screens();
    if (last.at(-1)?.slice(9) === line) return;
    localStorage.setItem(KEY, JSON.stringify([...last.slice(-7), new Date().toISOString().slice(11, 19) + ' ' + line]));
  } catch {
    /* Nice to have. */
  }
}
