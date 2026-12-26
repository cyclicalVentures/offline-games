/** iOS can shrink and pan the visual viewport without a layout resize.
 * Keep adjustment local to this game and only while an input is active. */
export function watchViewport(root: HTMLElement, signal: AbortSignal) {
  const visual = window.visualViewport;
  let frame = 0;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const focus = document.activeElement;
      const editing = focus instanceof HTMLInputElement && root.contains(focus);
      const keyboard = editing && visual && visual.scale === 1 && visual.height < innerHeight - 64;
      root.classList.toggle('keyboard', !!keyboard);
      if (keyboard) {
        root.style.height = visual.height + 'px';
        root.style.top = visual.offsetTop + 'px';
      } else {
        root.style.removeProperty('height');
        root.style.removeProperty('top');
      }
      if (editing) focus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  };
  // Older iPhones zoom the page with two fingers whatever `touch-action` says.
  for (const event of ['gesturestart', 'gesturechange'])
    root.addEventListener(event, (e) => e.preventDefault(), { signal, passive: false });
  for (const event of ['focusin', 'focusout']) root.addEventListener(event, update, { signal });
  visual?.addEventListener('resize', update, { signal });
  visual?.addEventListener('scroll', update, { signal });
  window.addEventListener('resize', update, { signal });
  screen.orientation?.addEventListener?.('change', update, { signal });
  document.addEventListener(
    'fullscreenchange',
    () => {
      const button = root.querySelector('[data-fullscreen]');
      if (button)
        button.textContent = document.fullscreenElement === root ? 'Exit full screen' : 'Full screen';
    },
    { signal },
  );
  signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
}

export function offerFullscreen(root: HTMLElement) {
  if (
    (navigator as Navigator & { standalone?: boolean }).standalone ||
    !document.fullscreenEnabled ||
    !root.requestFullscreen ||
    !document.exitFullscreen ||
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches
  )
    return;
  const button = document.createElement('button');
  const label = () => {
    button.textContent = document.fullscreenElement === root ? 'Exit full screen' : 'Full screen';
  };
  label();
  const row = root.querySelector('.menu-bg > .row');
  if (!row) return;
  row.insertBefore(button, row.lastElementChild);
  button.dataset.fullscreen = '';
  button.onclick = async () => {
    try {
      if (document.fullscreenElement === root) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      button.remove();
    }
  };
}
