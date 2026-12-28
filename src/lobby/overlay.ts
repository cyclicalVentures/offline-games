import { connectionCard, micNotice } from '../transport/wifi/connection-card';
import './overlay.css';
import { loadPlayerName } from '../settings';
import type { Mending } from './mend';
import { addPhone, mending, watchMending } from './room';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const button = (key: string, label: string, first = false) =>
  `<button type="button" data-mend="${key}"${first ? ' class="first"' : ''}>${label}</button>`;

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
  if (done)
    return {
      ...card,
      phase: 'done',
      title: `${who} ${all.length > 1 ? 'are' : 'is'} back`,
      text: '',
      progress: null,
      choices: [],
    };
  if (ask)
    return {
      ...card,
      phase: 'ask',
      title: `Lost the connection to ${who}`,
      text: `The phones can find each other by sound. For that this phone listens for ${all.length > 1 ? 'theirs' : who + '’s'} with the microphone. Nothing is recorded.`,
      progress: null,
      choices: [{ key: 'allow', label: 'Find by sound' }, code, ...card.choices],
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
      return {
        ...busy,
        text: host ? `Calling ${now}…` : `Telling ${now} that you are here…`,
        listening: true,
      };
    case 'waiting':
      if (!step.progress)
        return { ...busy, text: 'Something else uses the microphone right now.', progress: null };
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
    const html = connectionCard({
      title: escape(card.title),
      done: card.phase === 'done',
      body: `<div>${card.text ? `<p>${escape(card.text)}</p>` : ''}
        ${card.progress === null ? '' : '<div class="bar"><i></i></div>'}
        ${card.phase === 'busy' ? micNotice(card.listening) : ''}</div>`,
      actions: card.choices
        .map(({ key, label }, i) => button(key, label, i === 0 && card.phase !== 'busy'))
        .join(''),
    });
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
      else
        void addPhone(
          status.host,
          loadPlayerName().trim() || 'Player',
          signal,
          status.phones.map((p) => p.id),
        ).catch(() => {});
    },
    { signal },
  );
}
