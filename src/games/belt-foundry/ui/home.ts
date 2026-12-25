import { button, tool, icon, esc } from './icons';
export const libraryLink = `<a class="lib-back" href="./">${icon('back')} Games</a>`;
export function home(actions: string, note = '') {
  return `<main class="menu-bg"><div class="row">${libraryLink}${button('help', 'How to play', 'help')}</div>
  <div class="home stack"><h1>BELT <span>FOUNDRY</span></h1>
  ${actions}${note ? `<div class="message">${esc(note)}</div>` : ''}</div></main>`;
}
export const lessons = [
  [
    'Find ore',
    'Select your miner, then a revealed asteroid. Choose Mine. The ship needs to reach the deposit before workers can haul ore.',
  ],
  [
    'Set a course',
    'Choose Move, then tap a destination. Drag from that point to set the final heading. Queue adds numbered stops. Pan in browse mode or pinch with two fingers.',
  ],
  [
    'Deliver a small load',
    'Tap the exchange station to approach. Open Cargo and unload a few units. Stay within range until the robots finish. They need a clear path to an airlock.',
  ],
  [
    'Sell from the depot',
    'Open Exchange and select your ore. Check the bids, choose Sell, set a minimum price and confirm. Empty bids can leave your order unfilled.',
  ],
  [
    'Refit your miner',
    'In Build, place a corridor against an existing one. Review materials and commit. Crew deliver parts from the hold. Collect purchases from the depot first.',
  ],
  [
    'Win the race',
    'Open the trophy to see the common blueprint. Power a Warp Energy Core, Hyperspace Manifold and Warp GNC on one connected hull. A stationary base works too.',
  ],
];
export function help(step: number, back: string) {
  const [title, text] = lessons[step];
  return `<section class="window stack pad">
    <div class="row"><div class="line"><i class="bf-ore guide-robot"></i><h2>${title}</h2></div>${tool(back, 'Close guide', 'close')}</div>
    <p>${text}</p>
    <div class="row">${tool('lesson:' + (step - 1), 'Previous lesson', 'back', '', !step)}
      <span>${step + 1} / ${lessons.length}</span>
      ${step === lessons.length - 1 ? button(back, 'Done', 'check', 'hot') : button('lesson:' + (step + 1), 'Next', 'next', 'go')}</div></section>`;
}
