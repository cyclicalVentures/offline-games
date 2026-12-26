import { MAX_NAME } from '../shared';
import { button, esc } from './icons';
import { restBehind } from './picker';

interface Question {
  title: string;
  text?: string;
  yes: string;
  no?: string;
}
/** Asks before something that cannot be taken back. The match behind it goes on, so whoever asked has
 * to look again at what is true now before doing it. Tapping beside the question or Escape means no. */
export const ask = (root: HTMLElement, question: Question, signal?: AbortSignal) =>
  put(root, question, signal).then((answer) => answer !== null);

/** Asks for a name, starting from the one it has now. Null when the player leaves it as it is. */
export const askName = (root: HTMLElement, name: string, question: Question, signal?: AbortSignal) =>
  put(root, question, signal, name).then((answer) => answer?.trim() || null);

function put(root: HTMLElement, { title, text = '', yes, no = 'Cancel' }: Question, signal?: AbortSignal, name?: string) {
  root.querySelector(':scope > .ask')?.dispatchEvent(new Event('leave'));
  const el = document.createElement('div');
  el.className = 'ask';
  el.innerHTML = `<section class="stack" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-text">
    <h2 id="ask-title">${esc(title)}</h2>${
      name === undefined
        ? `<p id="ask-text">${esc(text)}</p>`
        : `<label>${esc(text)}<input name="answer" maxlength="${MAX_NAME}" autocomplete="off" enterkeyhint="done" value="${esc(name)}"></label>`
    }
    <div class="actions">${button('no', no)}${button('yes', yes, undefined, name === undefined ? 'danger' : 'go')}</div></section>`;
  root.append(el);
  const wake = restBehind(el);
  const field = el.querySelector('input');
  (field ?? el.querySelector<HTMLElement>('[data-do=no]')!).focus({ preventScroll: true });
  field?.select();
  return new Promise<string | null>((resolve) => {
    const end = (answer: boolean) => {
      if (!el.isConnected) return;
      el.remove();
      wake();
      resolve(answer ? (field?.value ?? '') : null);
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
      const done = e.key === 'Enter' && e.target === field;
      if (!done && e.key !== 'Escape') return;
      e.preventDefault();
      end(done);
    });
  });
}
