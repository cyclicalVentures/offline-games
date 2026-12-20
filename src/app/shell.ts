/** App shell: header with version, in-memory navigation, shared "enable audio" gate. */
import { mountFour } from '../games/four/ui';
import { radio } from '../net/radio';
import { loadString, saveString } from '../settings';
import { mountLab } from './lab';

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const k of kids) el.append(k);
  return el;
};

/** Ensure the radio is running; shows a tap-to-start overlay if a user gesture is needed. */
function gateAudio(): Promise<void> {
  if (radio.started) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const btn = h('button', { className: 'big primary' }, '🔊 Tap to enable sound + microphone');
    const msg = h('p', { className: 'hint' }, 'The game talks to other phones with sound, so it needs your mic. Nothing is recorded or sent anywhere.');
    const overlay = h('div', { className: 'overlay' }, h('div', { className: 'card' }, msg, btn));
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await radio.start();
        overlay.remove();
        resolve();
      } catch (e) {
        btn.disabled = false;
        msg.textContent = `Couldn't start audio: ${e}. Check microphone permission in Settings.`;
        reject(e);
      }
    };
    document.body.append(overlay);
  });
}

export function mountShell(app: HTMLElement, version: string) {
  const title = h('h1', { className: 'home' }, '🌊 Sonar Link');
  title.onclick = () => go('');
  const header = h('header', {}, title, h('span', { className: 'ver' }, `v${version}`));
  const view = h('div', { className: 'view' });
  app.append(header, view);
  let cleanup: (() => void) | null = null;

  // Navigation is in-memory on purpose: changing the URL (even the hash) makes iOS
  // home-screen apps ask for microphone permission again.
  function go(r: string) {
    cleanup?.();
    cleanup = null;
    view.innerHTML = '';
    if (r === 'lab') cleanup = mountLab(view);
    else if (r === 'four') cleanup = mountFour(view, () => gateAudio());
    else home();
    window.scrollTo(0, 0);
  }

  function home() {
    const nameIn = h('input', { type: 'text', value: loadString('player.name'), placeholder: 'Your name', maxLength: 12 });
    nameIn.oninput = () => saveString('player.name', nameIn.value.trim());
    view.append(
      h(
        'main',
        { className: 'home' },
        h('label', { className: 'name' }, h('span', {}, 'Your name'), nameIn),
        h('a', { className: 'tile', onclick: () => go('four') }, h('b', {}, '🐙 Four Fathoms'), h('span', {}, 'Two-player four-in-a-row over sound. Proof of concept for the netcode.')),
        h('a', { className: 'tile', onclick: () => go('lab') }, h('b', {}, '🔊 Modem Lab'), h('span', {}, 'Test the sound link between phones: signal meters, packet-loss test, recordings.')),
        h('a', { className: 'tile soon' }, h('b', {}, '🚢 Submarine strategy'), h('span', {}, 'Coming soon…')),
        h('p', { className: 'hint' }, 'Tip: add this app to your home screen so it works with no internet.'),
      ),
    );
  }

  go('');
}
