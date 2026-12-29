/** Belt Foundry is played sideways. The Colony order book and Automation also fit upright.
 *
 * The game below the turn prompt keeps the shape it has on a turned phone, so nothing in it moves while the phone is
 * upright: not the camera, not a draft, not an open panel. It also keeps running. Whether a match
 * waits is not decided here. */
const isField = (e: Element | null) => e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement;

/** Puts a place for the game into `shell` and returns it. The request to turn covers it when needed.
 * Its line `[data-turn-status]` can say something short, for example that the match is paused. */
export function askToTurn(shell: HTMLElement, signal: AbortSignal) {
  shell.innerHTML = `<div class="stage"></div>
    <section class="turn" aria-label="Portrait view" hidden>
      <svg viewBox="0 0 120 120" aria-hidden="true"><path d="M22 43A43 43 0 0 1 91 27M91 12V28H75M98 77A43 43 0 0 1 29 93M29 108V92H45"/><rect x="40" y="24" width="40" height="72" rx="7"/></svg>
      <h2>Turn your phone sideways</h2><p data-turn-status role="status"></p>
      <button type="button" class="turn-back" hidden>Back to Colony</button></section>`;
  const [stage, sign] = shell.children as unknown as [HTMLElement, HTMLElement];
  const back = sign.querySelector<HTMLButtonElement>('.turn-back')!;
  // Leave the live offer and scroll container intact until the player actually turns.
  let pending: (() => void) | undefined;
  let width = 0;
  let left: Element | null = null;
  // Some full screens have an upright layout. Restore the landscape
  // guard as soon as it closes, including when a phase change hides the floor.
  let book: Element | null = null;
  const closed = new MutationObserver(() => {
    if (!book?.isConnected || book.closest('[hidden]')) look();
  });
  signal.addEventListener('abort', () => closed.disconnect(), { once: true });
  const look = () => {
    const [w, h] = [innerWidth, innerHeight];
    // A keyboard takes height only. A phone that was turned has another width.
    if (w === width && isField(document.activeElement)) return;
    width = w;
    closed.disconnect();
    book = h > w ? stage.querySelector('.trading-floor:not([hidden]) :is(.town-book, .auto-console)') : null;
    if (book) closed.observe(stage, { childList: true, subtree: true, attributeFilter: ['hidden'] });
    if (!book && h > w) pending = undefined;
    const proceed = h <= w ? pending : undefined;
    if (proceed) pending = undefined;
    back.hidden = !pending;
    const upright = h > w && (!book || !!pending);
    // The shell can be higher than the window, see base.css.
    Object.assign(stage.style, upright ? { width: shell.offsetHeight + 'px', height: w + 'px' } : { width: '', height: '' });
    if (sign.hidden === !upright) return;
    if (upright) {
      const now = document.activeElement;
      left = shell.contains(now) ? now : null;
      if (left instanceof HTMLElement) left.blur();
    }
    sign.hidden = !upright;
    stage.inert = upright;
    stage.dispatchEvent(new Event('turn-change'));
    shell.scrollTo(0, 0);
    if (!upright && left instanceof HTMLElement && left.isConnected) left.focus({ preventScroll: true });
    if (proceed && stage.querySelector('.trading-floor:not([hidden]) .town-book')) proceed();
  };
  // Browsers scroll even here to show a text field, and would leave it like that.
  shell.addEventListener('scroll', () => shell.scrollTo(0, 0), { signal });
  back.addEventListener('click', () => {
    pending = undefined;
    look();
  }, { signal });
  stage.addEventListener('landscape-needed', event => {
    if (innerHeight <= innerWidth || !stage.querySelector('.trading-floor:not([hidden]) .town-book')) return;
    event.preventDefault();
    pending = (event as CustomEvent<() => void>).detail;
    look();
  }, { signal });
  stage.addEventListener('automation-opened', look, { signal });
  for (const event of ['resize', 'orientationchange', 'pageshow']) window.addEventListener(event, look, { signal });
  matchMedia('(orientation: portrait)').addEventListener('change', look, { signal });
  document.addEventListener('focusout', () => requestAnimationFrame(look), { signal });
  look();
  return stage;
}
