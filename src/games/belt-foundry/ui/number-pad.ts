import { paint } from './dom';
import { restBehind } from './picker';
import { button, esc, tool } from './icons';

export class Entry {
  replace = true;
  constructor(public digits: string, readonly decimal: boolean, public ceiling: number) {}

  typeDigit(key: string) {
    let next = this.replace ? '' : this.digits;
    if (key === 'clear') next = '';
    else if (key === 'back') next = this.digits.slice(0, -1);
    else if (['10', '50', '100'].includes(key)) next = key;
    else if (/^(?:[0-9]|00|\.)$/.test(key)) {
      next = (next + key).replace(/^0+(?=\d)/, '');
      if (next.startsWith('.')) next = '0' + next;
    } else return;
    if ((this.decimal ? /^\d{0,7}(?:\.\d{0,2})?$/ : /^\d{0,6}$/).test(next) && Number(next) <= this.ceiling) {
      this.replace = false;
      this.digits = next;
    }
  }
}

/** Draft digits stay local until Confirm. Use the same inert siblings as
 * the confirmation dialog. A top-layer modal would also block the match and rotation bars. */
export function numberPad(input: HTMLInputElement, maximum?: () => number) {
  const modal = document.createElement('dialog');
  const title = input.getAttribute('aria-label')!;
  modal.className = 'number-pad';
  modal.setAttribute('aria-label', title);
  const entry = new Entry(input.value, input.step === '0.01', Number(input.max));
  const maximumNow = () => Math.min(maximum?.() ?? Number(input.max), Number(input.max));
  const min = Number(input.min);
  const valid = () => Number(entry.digits) >= min && Number(entry.digits) <= Number(input.max);
  const key = (digit: string, label = digit, disabled = false) =>
    button('digit:' + digit, label, undefined, '', disabled);
  function draw() {
    entry.ceiling = Number(input.max);
    const max = maximumNow();
    const presets = entry.decimal ? '' : [10, 50, 100].map(n => key(String(n), String(n), n > entry.ceiling)).join('');
    paint(modal, `<header><b>${esc(title)}</b><output aria-live="polite" tabindex="-1">${entry.digits || '—'}</output>${tool('dismissDigits', 'Cancel', 'close', 'plain')}</header>
      <div class="number-grid">
        ${['7', '8', '9'].map(n => key(n)).join('')}${key('back', 'Backspace')}
        ${['4', '5', '6'].map(n => key(n)).join('')}${key('clear', 'Clear')}
        ${['1', '2', '3'].map(n => key(n)).join('')}${button('acceptDigits', 'Confirm', 'check', 'go', !valid())}
        ${entry.decimal ? key('.', '.', !entry.replace && entry.digits.includes('.')) : key('00')}${key('0')}${entry.decimal ? key('00') : key('max', 'Max', max < min)}
      </div>${presets ? '<div class="presets">' + presets + '</div>' : ''}`);
  }
  function act(action: string) {
    if (action === 'dismissDigits') return modal.close();
    if (action === 'acceptDigits') {
      if (!input.isConnected || !valid()) return;
      modal.close();
      input.value = String(Number(entry.digits));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const digit = action.split(':')[1];
    if (digit === 'max') {
      const max = maximumNow();
      if (max < min) return;
      entry.digits = String(max);
      entry.replace = true;
    } else entry.typeDigit(digit);
    draw();
  }
  modal.onclick = e => {
    e.stopPropagation();
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
    if (b && !b.disabled) act(b.dataset.do!);
  };
  modal.onkeydown = e => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      return modal.close();
    }
    const digit = e.key === 'Backspace' ? 'back' : e.key === 'Delete' ? 'clear' : e.key;
    if (e.key === 'Enter' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return;
    if (e.key === 'Enter' && !e.repeat) act('acceptDigits');
    else if (/^(\d|\.|back|clear)$/.test(digit)) {
      act('digit:' + digit);
      modal.querySelector('output')!.focus({ preventScroll: true });
    }
    else return;
    e.preventDefault();
  };
  input.closest('.console')!.append(modal);
  const wake = restBehind(modal);
  modal.onclose = () => {
    modal.remove();
    wake();
  };
  draw();
  modal.show();
  modal.querySelector('output')!.focus({ preventScroll: true });
  return () => {
    if (!input.isConnected || !input.getClientRects().length) modal.close();
    else if (modal.open) draw();
  };
}
