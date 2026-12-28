import sairaLicense from '../art/type/Saira-OFL.txt?url';
import plexLicense from '../art/type/Plex-OFL.txt?url';
import { button, tool, icon, esc } from './icons';
import { winning } from './winning';
export const libraryLink = `<a class="lib-back" href="./">${icon('back')} Games</a>`;
export function home(actions: string, note = '') {
  return `<main class="menu-bg"><div class="row">${libraryLink}${button('debug', 'Debug', 'inspect')}${button('help', 'How to play', 'help')}</div>
  <div class="home stack"><h1>BELT <span>FOUNDRY</span></h1>
  ${actions}${note ? `<div class="message">${esc(note)}</div>` : ''}</div></main>`;
}
export const lessons = [
  [
    'Build a warp drive',
    'Tap 0/3 at the top to see what the rooms need in this match and how far your rivals are. There’s no time limit.',
  ],
  [
    'Look inside',
    'Pinch to zoom. Tap a room to check its bots, power and supplies. A red symbol marks a blocker. Open Systems to find rooms by name.',
  ],
  [
    'Fly the ship',
    'Drag to pan. Choose Move and tap where to go, or drag from there to set the heading. The ship goes when you lift your finger. Queue adds another stop.',
  ],
  [
    'Find ore',
    'Tap a rock on the map, then Mine here. Resources lists the nearest rocks for each ore. The drill cuts nearby rock and wrecks. Auto collect sends bots through an airlock to fetch loose goods.',
  ],
  [
    'Edit Ship',
    'Choose Build, even in flight. Slow down to start a separate ship. Drag a room or tap its name, then Place. Tap to lay a part, or hold and then drag to paint a row. Apply a connected design. Save it as a blueprint to use it in every match.',
  ],
  [
    'Make parts',
    'Choose a recipe on a fabricator. Bots bring inputs and power. It goes on until storage is full, or until a limit that you set. Higher tiers can run earlier recipes.',
  ],
  [
    'Expand',
    'Use + New Ship or choose a station. Position the design near a working airlock. Use Transfer to send goods between your ships. Or tap a wreck and choose Claim: a bot flies over, and once the missing rooms are built it is your ship.',
  ],
];
export function help(step: number, back: string) {
  const [title, text] = lessons[step];
  return `<section class="window stack pad">
    <div class="row"><div class="line"><i class="bf-ore guide-robot"></i><h2>${step ? title : 'How to play'}</h2></div>${tool(back, 'Close guide', 'close')}</div>
    ${step ? '' : `<div class="actions">${button('practice', 'Warp practice', 'bot')}${button('colonyPractice', 'Colony practice', 'people', 'go')}</div>`}
    <div class="stack scroll">
    ${step ? '' : `<h3>Warp Race · ${title}</h3>${winning}`}<p>${text}</p>
    ${step === lessons.length - 1 ? `<div class="wrap"><small>Font licenses</small><a href="${sairaLicense}" target="_blank" rel="noopener">Saira</a><a href="${plexLicense}" target="_blank" rel="noopener">IBM Plex Mono</a></div>` : ''}
    </div>
    <div class="row">${tool('lesson:' + (step - 1), 'Previous lesson', 'back', '', !step)}
      <span>${step + 1} / ${lessons.length}</span>
      ${step === lessons.length - 1 ? button(back, 'Done', 'check', 'hot') : button('lesson:' + (step + 1), 'Next', 'next', 'go')}</div></section>`;
}
