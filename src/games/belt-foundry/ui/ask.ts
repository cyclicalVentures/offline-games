import { button, esc } from './icons';
import { restBehind } from './picker';

/** Asks before something that cannot be taken back. The match behind it goes on, so whoever asked has
 * to look again at what is true now before doing it. Tapping beside the question or Escape means no. */
export function ask(
  root: HTMLElement,
  { title, text = '', yes, no = 'Cancel' }: { title: string; text?: string; yes: string; no?: string },
  signal?: AbortSignal,
) {
  root.querySelector(':scope > .ask')?.dispatchEvent(new Event('leave'));
  const el = document.createElement('div');
  el.className = 'ask';
  el.innerHTML = `<section class="stack" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text">
    <h2 id="ask-title">${esc(title)}</h2><p id="ask-text">${esc(text)}</p>
    <div class="actions">${button('no', no)}${button('yes', yes, undefined, 'danger')}</div></section>`;
  root.append(el);
  const wake = restBehind(el);
  el.querySelector<HTMLElement>('[data-do=no]')!.focus({ preventScroll: true });
  return new Promise<boolean>((resolve) => {
    const end = (answer: boolean) => {
      if (!el.isConnected) return;
      el.remove();
      wake();
      resolve(answer);
    };
    el.addEventListener('leave', () => end(false));
    signal?.addEventListener('abort', () => end(false), { once: true });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if (key || e.target === el) end(key === 'yes');
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Escape') return;
      e.preventDefault();
      end(false);
    });
  });
}
