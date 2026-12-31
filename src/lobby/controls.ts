import { escape } from '../games/naval/fleet/ui/visuals';
import { allows, lobbyHint, onRole, role, titleOf, type Title } from './role';
import { linkStatus, type WifiView } from './state';
import './controls.css';

type Screen = Title | 'launcher';

// Keep existing click delegation and game-specific setup steps outside the view.
const actions = {
  launcher: ['data-lobby="host"', 'data-lobby="join"'],
  'belt-foundry': ['data-do="host"', 'data-do="guest"'],
  'last-light': ['data-action="host-setup"', 'data-action="join-setup"'],
  'catan-web': ['data-role="host"', 'data-role="join"'],
  four: ['data-role="host"', 'data-role="join"'],
  stratego: ['data-role="host"', 'data-role="join"'],
};
const pairing = {
  'belt-foundry': 'data-do="pair"',
  'last-light': 'data-action="wifi-pair"',
  'catan-web': 'data-role="pair"',
  four: 'data-pair',
  stratego: 'data-pair',
};

export const pairingHint = 'Use the same Wi-Fi or hotspot. Pair once by QR or paste a code. Remembered phones can use sound.';

function entry(screen: Screen) {
  const lobby = screen === 'launcher';
  return {
    host: allows(true),
    join: allows(false, lobby ? undefined : screen) && !(lobby && role() === 'guest'),
    hint: lobbyHint(),
  };
}

export function wifiControls(screen: Screen) {
  const [host, join] = actions[screen];
  const state = entry(screen);
  return `<div data-wifi-controls="${screen}" role="group" aria-label="Wi-Fi multiplayer">
    <button type="button" data-wifi-role="host" ${host}${state.host ? '' : ' disabled'}>Host over Wi-Fi</button>
    <button type="button" data-wifi-role="join" ${join}${state.join ? '' : ' disabled'}>Join over Wi-Fi</button>
    <small data-lobby-hint role="status"${state.hint ? '' : ' hidden'}>${escape(state.hint)}</small>
  </div>`;
}

/** Patch only the controls so incoming lobby updates preserve names and focus. */
export function refreshWifiControls(root: ParentNode, busy = false) {
  for (const group of root.querySelectorAll<HTMLElement>('[data-wifi-controls]')) {
    const state = entry(titleOf(group.dataset.wifiControls) ?? 'launcher');
    group.querySelector<HTMLButtonElement>('[data-wifi-role=host]')!.disabled = busy || !state.host;
    group.querySelector<HTMLButtonElement>('[data-wifi-role=join]')!.disabled = busy || !state.join;
    const hint = group.querySelector<HTMLElement>('[data-lobby-hint]')!;
    hint.textContent = state.hint;
    hint.hidden = !state.hint;
  }
}

export function watchWifiControls(signal: AbortSignal) {
  onRole(signal, () => refreshWifiControls(document));
}

export function pairButton(
  game: Title,
  { state, full, busy, hidden, again }: Partial<WifiView> & { busy?: boolean; hidden?: boolean; again?: boolean } = {},
) {
  if (full) return '';
  const retry = again || state === 'lost' || state === 'reconnecting';
  const label = state === 'pairing' ? linkStatus(state) : retry ? 'Pair again' : 'Pair a phone';
  return `<button type="button" data-wifi-pair ${pairing[game]}${hidden ? ' hidden' : ''}${busy || state === 'pairing' ? ' disabled' : ''}>${label}</button>`;
}
