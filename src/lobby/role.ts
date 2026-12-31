/** The authenticated Wi-Fi lobby is a star. Its centre hosts new network
 * tables. Existing save roles, local play and sound-only games are separate. */
const titles = {
  'belt-foundry': 'Belt Foundry',
  'catan-web': 'Catan Web',
  four: 'Four Fathoms',
  stratego: 'Signal Ridge',
  'last-light': 'Last Light',
};
export type Title = keyof typeof titles;
export const titleOf = (value: unknown) =>
  typeof value === 'string' && Object.hasOwn(titles, value) ? (value as Title) : undefined;

type Side = 'host' | 'guest' | 'restoring';
let side: Side | undefined;
let centre = '';
let selected: Title | undefined;
const changes = new EventTarget();

export function setLobby(sideNow?: Side, name = '', game?: Title) {
  if (side === sideNow && centre === name && selected === game) return;
  side = sideNow;
  centre = name;
  selected = game;
  changes.dispatchEvent(new Event('change'));
}
export function onRole(signal: AbortSignal, draw: () => void) {
  changes.addEventListener('change', draw, { signal });
  draw();
}
export const role = () => side;
export const hostGame = () => (side === 'guest' ? selected : undefined);
export function allows(host: boolean, title?: Title) {
  if (!side) return true;
  if (side === 'restoring') return false;
  if (host) return side === 'host';
  return side === 'guest' && (!title || !selected || selected === title);
}
export function lobbyHint() {
  if (side === 'restoring') return 'Restoring your lobby…';
  if (side === 'host') return 'You host this Wi-Fi lobby.';
  if (!side) return '';
  return selected ? centre + ' · ' + titles[selected] : 'Waiting for ' + centre + ' to choose a game.';
}
