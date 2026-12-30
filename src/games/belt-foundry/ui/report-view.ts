import { bindSurface, type Camera, type Point } from './gestures';

/** Full-screen, read-only inspection shared by ships, price history and the starting map.
 * No gameplay shortcuts, camera or orders pass through a report. */
export function openReport(
  root: HTMLElement,
  modal: HTMLDialogElement,
  signal: AbortSignal,
  cam: Camera,
  keyPrefix: 'ship' | 'startMap' | 'price',
  draw: (fit?: boolean) => void,
  action?: (key: string) => void,
  tap?: (p: Point) => void,
) {
  modal.classList.add('report-view');
  function act(key: string) {
    if (key === keyPrefix + 'Back' || key === 'Escape') return modal.close();
    if (key === keyPrefix + 'Fit' || key === 'f') return draw(true);
    if (key === keyPrefix + 'In' || key === '+' || key === '=') cam.zoom(1.5);
    else if (key === keyPrefix + 'Out' || key === '-') cam.zoom(1 / 1.5);
    else if (key === 'ArrowLeft' || key === 'ArrowRight')
      cam.center.x += (key === 'ArrowLeft' ? -60 : 60) / cam.scale;
    else if (key === 'ArrowUp' || key === 'ArrowDown')
      cam.center.y += (key === 'ArrowUp' ? -60 : 60) / cam.scale;
    else return action?.(key);
    draw();
  }
  modal.onclick = (e) => {
    e.stopPropagation();
    const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (key) act(key);
  };
  modal.onkeydown = (e) => {
    e.stopPropagation();
    if (!e.metaKey && !e.ctrlKey && !e.altKey) act(e.key);
  };
  const canvas = modal.querySelector('canvas');
  if (canvas)
    bindSurface(
      canvas,
      cam,
      () => 'pan',
      () => draw(),
      () => {},
      (_, p) => tap?.(p),
    );
  const resize = new ResizeObserver(() => draw(true));
  const dispose = () => {
    resize.disconnect();
    signal.removeEventListener('abort', dispose);
    modal.remove();
  };
  signal.addEventListener('abort', dispose);
  modal.onclose = dispose;
  root.append(modal);
  modal.showModal();
  if (canvas) resize.observe(canvas);
  draw(true);
}
