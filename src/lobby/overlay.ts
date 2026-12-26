import './overlay.css';
import { loadPlayerName } from '../settings';
import type { Mending } from './mend';
import { addPhone, mending, watchMending } from './room';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const button = (key: string, label: string, first = false) =>
  `<button type="button" data-mend="${key}"${first ? ' class="first"' : ''}>${label}</button>`;

const phone = (x: number, tilt: number, fill: string) =>
  `<g transform="translate(${x} 52) rotate(${tilt})"><rect x="-19" y="-34" width="38" height="68" rx="7" fill="#0a1824" stroke="#b6cce7" stroke-width="2.5"/><rect x="-14" y="-27" width="28" height="52" rx="2" fill="${fill}"/><path d="M-5 29.5h10" stroke="#b6cce7" stroke-width="2.5" stroke-linecap="round"/></g>`;
const together = `<svg class="mend-art" viewBox="0 0 132 104" aria-hidden="true">${phone(29, -7, '#2c6f8e')}${phone(103, 7, '#2f8f74')}
  <g fill="none" stroke="#ffcd51" stroke-width="3.5" stroke-linecap="round"><path class="wave" d="M57 41q5 11 0 22"/><path class="wave" d="M66 36q8 16 0 32"/><path class="wave" d="M75 41q5 11 0 22"/></g></svg>`;
const check = `<svg class="mend-art" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#66f4c0"/><path d="m13 23 6 6 12-14" fill="none" stroke="#08241c" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const microphone = `<svg viewBox="0 0 15 18" aria-hidden="true"><rect x="4.5" y="1" width="6" height="10" rx="3" fill="currentColor"/><path d="M1.5 8.5a6 6 0 0 0 12 0M7.5 14.5V17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

export interface Card {
  phase: 'ask' | 'tap' | 'failed' | 'busy' | 'done';
  title: string;
  text: string;
  /** 0..1, or null when there is nothing to measure. */
  progress: number | null;
  /** The microphone is open right now. */
  listening: boolean;
  choices: { key: 'allow' | 'code' | 'retry' | 'skip'; label: string }[];
}
/** What both players read while their phones look for each other. */
export function cardOf({ phones, host, ask, step, done }: Mending): Card {
  const all = phones.map((p) => p.name);
  const who = list(all);
  const now = phones.find((p) => p.id === step?.phone)?.name ?? all[0];
  const card: Card = {
    phase: 'busy',
    title: `Hold your phone next to ${all.length > 1 ? 'the phones of ' + who : who + '’s phone'}`,
    text: '',
    progress: step?.progress ?? 0,
    listening: false,
    choices: [{ key: 'skip', label: 'Not now' }],
  };
  const code = { key: 'code', label: 'Use a code' } as const;
  if (done) return { ...card, phase: 'done', title: `${who} ${all.length > 1 ? 'are' : 'is'} back`, text: '', progress: null, choices: [] };
  if (ask)
    return {
      ...card,
      phase: 'ask',
      title: `Lost the connection to ${who}`,
      text: `The phones can find each other by sound. For that this phone listens for ${all.length > 1 ? 'theirs' : who + '’s'} with the microphone. Nothing is recorded.`,
      progress: null,
      choices: [
        { key: 'allow', label: 'Find by sound' },
        code,
        ...card.choices,
      ],
    };
  // The microphone of the other phone may be blocked. Only this one can show the code it needs then.
  const busy: Card = { ...card, choices: [code, ...card.choices] };
  if (phones.every((p) => p.away) && step?.phase === 'listening')
    return {
      ...busy,
      title: `${who} ${all.length > 1 ? 'are' : 'is'} in another app`,
      text: `Hold the phones next to each other when ${all.length > 1 ? 'they are' : who + ' is'} back. This phone listens until then.`,
      progress: null,
      listening: true,
    };
  switch (step?.phase) {
    case 'tap':
      return {
        ...card,
        phase: 'tap',
        text: 'The browser wants a tap before it opens the microphone.',
        progress: null,
        choices: [{ key: 'allow', label: 'Find by sound' }, code, ...card.choices],
      };
    case 'failed':
      return {
        ...card,
        phase: 'failed',
        title: `${who} ${all.length > 1 ? 'are' : 'is'} still missing`,
        text: step.problem,
        progress: null,
        choices: [{ key: 'retry', label: 'Try again' }, code, ...card.choices],
      };
    case 'joining':
      return { ...card, title: `Found ${now}`, text: 'Connecting over Wi-Fi…', listening: true };
    case 'sending':
      return { ...busy, text: host ? `Calling ${now}…` : `Telling ${now} that you are here…`, listening: true };
    case 'waiting':
      if (!step.progress) return { ...busy, text: 'Something else uses the microphone right now.', progress: null };
      return { ...busy, text: `No answer from ${now} yet. Trying again in a moment.`, listening: true };
    case 'listening':
      return { ...busy, text: `Listening for ${now}…`, listening: true };
    default:
      return { ...busy, text: 'Getting ready…' };
  }
}

/** Shows it in front of whatever is open, for as long as somebody is missing. */
export function mountMending(signal: AbortSignal) {
  const root = document.createElement('div');
  root.className = 'mend';
  root.hidden = true;
  root.setAttribute('role', 'status');
  document.body.append(root);
  signal.addEventListener('abort', () => root.remove());
  let shape = '';
  watchMending(signal, (status) => {
    root.hidden = !status;
    document.documentElement.toggleAttribute('data-mending', !!status && !status.done);
    if (!status) {
      shape = '';
      return;
    }
    const card = cardOf(status);
    root.dataset.phase = card.phase;
    const html = `<div class="mend-card">${card.phase === 'done' ? check : together}<div>
      <h2>${escape(card.title)}</h2>${card.text ? `<p>${escape(card.text)}</p>` : ''}
      ${card.progress === null ? '' : '<div class="bar"><i></i></div>'}
      ${card.phase === 'busy' ? `<div class="mic${card.listening ? ' on' : ''}">${microphone}${card.listening ? 'Microphone on. Nothing is recorded.' : 'Microphone off'}</div>` : ''}</div>
      <div class="choices">${card.choices.map(({ key, label }, i) => button(key, label, i === 0 && card.phase !== 'busy')).join('')}</div></div>`;
    // The bar and the waves keep moving while only the numbers change.
    if (html !== shape) root.innerHTML = shape = html;
    const bar = root.querySelector<HTMLElement>('.bar i');
    if (bar) bar.style.transform = `scaleX(${Math.max(0.04, card.progress ?? 0)})`;
  });
  root.addEventListener(
    'click',
    (e) => {
      const key = (e.target as Element).closest<HTMLElement>('[data-mend]')?.dataset.mend;
      const { status } = mending;
      if (!key || !status) return;
      if (key === 'allow') void mending.allow();
      else if (key === 'retry') mending.retry();
      else if (key === 'skip') mending.skip();
      else void addPhone(status.host, loadPlayerName().trim() || 'Player', signal).catch(() => {});
    },
    { signal },
  );
}
