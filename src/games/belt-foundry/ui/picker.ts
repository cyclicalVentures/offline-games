import { esc } from './icons';

/** One line of a list to choose from. `icon` and `note` are ready markup, `say` is read aloud. */
export interface Option {
  value: string;
  label: string;
  icon?: string;
  note?: string;
  say?: string;
}
/** A short segmented control or a grid of choices. Long inventories can be
 * narrowed in place. The selection stays in the caller's model. */
export function pick(name: string, label: string, options: Option[], value: string) {
  const filter = options.length > 10;
  const single = options.length === 1 && options[0].value === value;
  const render = (o: Option) => {
    const body = `${o.icon ?? ''}<span>${esc(o.label)}</span>${o.note ?? ''}`;
    if (single) return `<span class="only-choice">${body}</span>`;
    return `<button type="button" data-do="option:${esc(name)}:${esc(o.value)}" data-value="${esc(o.value)}"
      aria-pressed="${o.value === value}"${o.say ? ' aria-label="' + esc(o.say) + '"' : ''}>${body}</button>`;
  };
  return `<div class="choices" data-options="${esc(name)}" data-value="${esc(value)}" data-key="choices-${esc(name)}" role="group" aria-label="${esc(label)}">
    ${filter ? `<input type="search" data-filter="${esc(name)}" placeholder="Find ${esc(label.toLowerCase())}" autocomplete="off" aria-label="Search ${esc(label)}">` : ''}
    <div class="choice-grid scroll">${options.map(render).join('')}</div>
    ${filter ? '<small role="status">No matches</small>' : ''}
  </div>`;
}

/** Match only the visible name, never stock levels or ingredient amounts. */
export function filterChoices(input: HTMLInputElement) {
  const query = input.value.trim().toLowerCase();
  for (const b of input.parentElement!.querySelectorAll<HTMLButtonElement>('[data-value]')) {
    b.hidden = !!query && !b.querySelector(':scope > span')?.textContent?.toLowerCase().includes(query);
  }
}

// Reveal a preselected endpoint or recipe on entry, then respect manual scrolling.
const previous = new WeakMap<HTMLElement, string>();
export function refreshChoices(root: HTMLElement) {
  for (const group of root.querySelectorAll<HTMLElement>('[data-options]')) {
    const search = group.querySelector<HTMLInputElement>('input[data-filter]');
    if (search?.value) filterChoices(search);
    const value = group.dataset.value!;
    if (previous.get(group) === value) continue;
    previous.set(group, value);
    const item = group.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!item) continue;
    const grid = item.parentElement!;
    if (item.offsetTop < grid.scrollTop || item.offsetTop + item.offsetHeight > grid.scrollTop + grid.clientHeight)
      grid.scrollTop = item.offsetTop;
  }
}

/** Move focus without committing a recipe or placing an order. Native Enter
 * and Space share the pointer path. */
export function choiceKeys(root: HTMLElement, signal: AbortSignal) {
  let prefix = '', until = 0;
  root.addEventListener('keydown', e => {
    const target = e.target;
    if (!(target instanceof HTMLButtonElement) || e.ctrlKey || e.metaKey || e.altKey) return;
    const grid = target.closest('.choice-grid');
    if (!grid) return;
    const rows = [...grid.querySelectorAll<HTMLButtonElement>('button:not([hidden])')];
    const at = rows.indexOf(target);
    let next: HTMLButtonElement | undefined;
    if (e.key === 'Home') next = rows[0];
    else if (e.key === 'End') next = rows.at(-1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = rows[at + 1];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = rows[at - 1];
    else if (e.key.length === 1 && e.key !== ' ') {
      prefix = (performance.now() < until ? prefix : '') + e.key.toLowerCase();
      until = performance.now() + 700;
      next = rows.find(b => b.querySelector(':scope > span')?.textContent?.toLowerCase().startsWith(prefix));
    } else return;
    e.preventDefault();
    next?.focus();
  }, { signal });
}

/** Everything beside `front` rests until the returned function is called: no taps, no focus. */
export function restBehind(front: HTMLElement) {
  const others = [...front.parentElement!.children].filter((e) => e !== front && !e.matches('.match-watch') && !(e as HTMLElement).inert) as HTMLElement[];
  const back = document.activeElement as HTMLElement | null;
  for (const e of others) e.inert = true;
  return () => {
    for (const e of others) e.inert = false;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
}
