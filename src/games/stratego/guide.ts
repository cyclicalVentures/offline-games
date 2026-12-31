import { escape } from '../naval/fleet/ui/visuals';
import { BOMB, FLAG, HIDDEN, MARSHAL, MINER, SCOUT, SPY, counts, other, type LastMove, type Side, type View } from './rules';
import notice from './Ben-Letchford-MIT.txt?raw';

export const colors = ['Red', 'Blue'];
export const names = ['', 'Spy', 'Scout', 'Miner', 'Sergeant', 'Lieutenant', 'Captain',
  'Major', 'Colonel', 'General', 'Marshal', 'Flag', 'Bomb', 'Hidden'];
export const coordinates = (cell: number) =>
  'ABCDEFGHIJ'[cell % 10] + (10 - Math.floor(cell / 10));
export const label = (rank: number) => (rank < FLAG ? rank + ' · ' : '') + names[rank];

const paths: Record<number, string> = {
  [SPY]: 'M2 12Q12 1 22 12Q12 23 2 12ZM10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  [SCOUT]: 'M3 17L12 7l9 10M8 17l4-4 4 4',
  [MINER]: 'M4 5Q15 4 20 17M4 20L15 8',
  [MARSHAL]: 'M3 8l4 3 5-7 5 7 4-3-3 10H6z',
  [FLAG]: 'M5 21V3m1 1c6-4 8 4 15 0l-3 5 3 4c-6 4-10-4-15 0',
  [BOMB]: 'M15 9l2-3 3 3-3 2m2-4 2-4M9 8a7 7 0 1 0 .1 0M6 14l3-3',
  [HIDDEN]: 'M3 16l6-9 4 5 3-4 5 8H3Zm6 3h6',
};
export function badge(side: Side, rank: number) {
  const path = paths[rank];
  return `<span class="sr-badge sr-${side}${path && rank < FLAG ? ' sr-special' : ''}" aria-hidden="true">${rank < FLAG ? rank : ''}
    ${path ? `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>` : ''}</span>`;
}

export function tip(rank: number) {
  switch (rank) {
    case SPY: return 'Attack the Marshal to win. Defending against it loses.';
    case SCOUT: return 'Move or attack any distance along an open line.';
    case MINER: return 'The only rank that can disarm a bomb.';
    case MARSHAL: return 'Highest rank. Watch for bombs and a Spy attack.';
    case FLAG: return 'Stays here. Protect it to stay in the game.';
    case BOMB: return 'Stays here. Stops every attacker except a Miner.';
    default: return 'Beats lower numbers. Matching ranks both fall.';
  }
}

function modal(root: HTMLElement, html: string, kind: string, close: string) {
  root.querySelector<HTMLDialogElement>('dialog.sr-sheet')?.close();
  const d = document.createElement('dialog');
  d.className = 'sr-sheet ' + kind;
  d.setAttribute('aria-labelledby', 'sr-title');
  d.innerHTML = `<section>${html}</section><button class="sr-primary" autofocus>${close}</button>`;
  d.onclose = () => d.remove();
  d.querySelector('button')!.onclick = () => d.close();
  root.append(d);
  d.showModal();
  d.scrollTop = 0;
}

export function guide(root: HTMLElement, view?: View) {
  const rows = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, BOMB, FLAG].map((rank) => {
    const count = (s: Side) => view?.lost[s].filter((r) => r === rank).length || 0;
    return `<tr><th scope="row">${badge(0, rank)}${names[rank]}</th><td>${counts[rank]}</td>
      <td>${count(0)}</td><td>${count(1)}</td></tr>`;
  }).join('');
  modal(root, `<h2 id="sr-title">Field guide</h2>
    <p>Hide your flag among 40 posts. Tap two of yours to swap them or drag one onto another. Ready locks the formation. Red moves first.</p>
    <h3>Cross the ridge</h3>
    <p>Move one square up, down, left or right. The Scout (2) can travel or attack farther in a straight line. Lakes and pieces block the path. Flags and bombs stay put.</p>
    <p>Tap a post to see legal moves. A gold ring marks an attack. Capture the flag or leave the other side with no moves. If neither can move, you draw.</p>
    <h3>Win a battle</h3>
    <p>Both sides see the two ranks. The higher number holds the square. A tie removes both. The Spy (1) can beat the Marshal (10) only by attacking. Only a Miner (3) survives a bomb.</p>
    <table><thead><tr><th>Rank</th><th>Each</th><th>Red lost</th><th>Blue lost</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>Break the chase</h3>
    <p>One piece may cross the same two squares three times in succession. Scout paths and attacks count. Move another piece or change course before the fourth crossing.</p>
    <p>If your opponent keeps escaping from beside you, you cannot keep threatening those pieces by restoring a previous position. You may return directly to your last square within the crossing limit.</p>
    <h3>Offline play</h3><p>The host phone keeps both armies. Each player sees only their ranks and public battles. Other lobby phones can watch. Return to Games and open the saved match to reconnect.</p>
    <h3>Rules engine</h3><p>Adapted from Ben Letchford’s stratego.io under the MIT license.</p>
    <pre>${escape(notice)}</pre>`, 'sr-guide', 'Back');
}

export function battle(root: HTMLElement, last: LastMove) {
  const b = last.battle;
  if (!b) return;
  const { attack, defence, outcome } = b;
  const won = outcome === 'won' || outcome === 'flag', tie = outcome === 'equal';
  const card = (rank: number, side: Side, role: string, lost: boolean) =>
    `<div class="sr-card ${lost ? 'sr-fell' : 'sr-held'}"><small>${colors[side]} · ${role}</small>
      ${badge(side, rank)}<b>${names[rank]}</b><strong>${lost ? 'Removed' : 'Holds'}</strong></div>`;
  const reason = tie ? 'Equal ranks leave the square empty.' :
    outcome === 'flag' ? 'Any mobile rank can take the flag.' :
    defence === BOMB ? (won ? 'The Miner disarms the bomb.' : 'Only a Miner can disarm a bomb.') :
    attack === SPY && defence === MARSHAL ? 'The Spy strikes first and wins.' :
    defence === SPY ? 'The Spy’s advantage requires an attack.' : 'The higher rank takes the square.';
  const winner = won ? last.side : other(last.side);
  modal(root, `<small>Battle at ${coordinates(last.to)}</small>
    <h2 id="sr-title">${tie ? 'Both fall' : colors[winner] + (outcome === 'flag' ? ' takes the flag' : ' holds ' + coordinates(last.to))}</h2>
    <div class="sr-duel">${card(attack, last.side, 'attack', !won)}${card(defence, other(last.side), 'defence', won || tie)}</div>
    <p>${reason}</p>`, 'sr-battle', 'Continue');
}
