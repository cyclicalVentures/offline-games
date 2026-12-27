import { esc, icon, tool } from './icons';
import { paint } from './dom';

/** One line of a list to choose from. `icon` and `note` are ready markup, `say` is read aloud. */
export interface Option {
  value: string;
  label: string;
  icon?: string;
  note?: string;
  say?: string;
}
interface Menu {
  label: string;
  options: Option[];
  value: string;
}
const menus = new Map<string, Menu>();
/** Forgets the lists of the last picture. The ones that are still there come back while it is drawn. */
export const freshMenus = () => menus.clear();

/** A button that shows what is chosen and opens the list. It takes the place of a <select>. */
export function pick(name: string, label: string, options: Option[], value: string) {
  menus.set(name, { label, options, value });
  const now = options.find((o) => o.value === value);
  return `<button type="button" class="pick" data-do="pick:${name}" data-value="${esc(value)}" aria-haspopup="listbox" aria-label="${esc(label + ': ' + (now?.label ?? 'none'))}">${now?.icon ?? ''}<span>${esc(now?.label ?? 'Choose')}</span>${icon('next')}</button>`;
}

/** Everything beside `front` rests until the returned function is called: no taps, no focus. */
export function restBehind(front: HTMLElement) {
  const others = [...front.parentElement!.children].filter((e) => e !== front && !e.matches('.attack-warning') && !(e as HTMLElement).inert) as HTMLElement[];
  const back = document.activeElement as HTMLElement | null;
  for (const e of others) e.inert = true;
  return () => {
    for (const e of others) e.inert = false;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
}

/** The open list. There is one for the whole game, above the panel that asked for it. What is behind
 * it goes on, and the list follows it: goods that arrive are counted, a list whose panel is gone
 * closes. */
export class Picker {
  private name = '';
  private at = '';
  private typed = '';
  private typing = 0;
  private wake?: () => void;
  constructor(
    private el: HTMLElement,
    chosen: (name: string, value: string) => void,
    signal: AbortSignal,
  ) {
    const end = (value?: string) => {
      const { name } = this;
      const before = menus.get(name)?.value;
      this.close();
      if (value !== undefined && value !== before) chosen(name, value);
    };
    el.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
        const option = (e.target as Element).closest<HTMLElement>('[role=option]');
        if (option) end(option.dataset.value);
        else if (e.target === el || (e.target as Element).closest('[data-do]')) end();
      },
      { signal },
    );
    el.addEventListener(
      'keydown',
      (e) => {
        const options = menus.get(this.name)?.options ?? [];
        const inList = !!(e.target as Element).closest('[role=listbox]');
        const i = options.findIndex((o) => o.value === this.at);
        const to = {
          ArrowDown: Math.min(options.length - 1, i + 1),
          ArrowUp: Math.max(0, i - 1),
          Home: 0,
          End: options.length - 1,
        }[e.key];
        if (e.key === 'Escape' || e.key === 'Tab') end();
        else if (to !== undefined) this.go(options[to]?.value);
        else if (inList && (e.key === 'Enter' || e.key === ' ')) end(this.at);
        else if (inList && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) this.type(e.key, options);
        else return;
        e.preventDefault();
        e.stopPropagation();
      },
      { signal },
    );
  }
  get open() {
    return !!this.name;
  }
  show(name: string) {
    const menu = menus.get(name);
    if (!menu) return;
    this.name = name;
    this.at = menu.value;
    this.render();
    this.wake = restBehind(this.el);
    const list = this.el.querySelector<HTMLElement>('[role=listbox]')!;
    list.focus({ preventScroll: true });
    this.go(menu.value);
  }
  close() {
    if (!this.name) return;
    this.name = '';
    this.el.replaceChildren();
    this.wake?.();
  }
  /** Moves the mark, as the arrow keys do. */
  private go(value = this.at) {
    this.at = value;
    this.render();
    this.el.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  }
  private type(key: string, options: Option[]) {
    clearTimeout(this.typing);
    this.typing = window.setTimeout(() => (this.typed = ''), 700);
    this.typed += key.toLowerCase();
    const hit = options.find((o) => o.label.toLowerCase().startsWith(this.typed));
    if (hit) this.go(hit.value);
  }
  render() {
    if (!this.name) return;
    const menu = menus.get(this.name);
    if (!menu) return this.close();
    const { label, options, value } = menu;
    paint(
      this.el,
      `<section class="picker" aria-label="${esc(label)}"><header><h2>${esc(label)}</h2>${tool('unpick', 'Close', 'close', 'plain')}</header>
      <div class="scroll" role="listbox" tabindex="0" aria-label="${esc(label)}" aria-activedescendant="pick-${esc(this.at)}">${options
        .map(
          (o) =>
            `<div role="option" id="pick-${esc(o.value)}" data-key="${esc(o.value)}" data-value="${esc(o.value)}" class="${o.value === this.at ? 'at' : ''}" aria-selected="${o.value === value}"${o.say ? ` aria-label="${esc(o.say)}"` : ''}>${o.icon ?? ''}<b>${esc(o.label)}</b>${o.note ?? ''}${o.value === value ? icon('check') : ''}</div>`,
        )
        .join('')}</div></section>`,
    );
  }
}
