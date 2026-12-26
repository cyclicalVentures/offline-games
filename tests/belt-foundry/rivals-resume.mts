/**
 * Saves a match of rivals at the worst moments, loads it and plays on beside the same match that was never saved.
 * Both have to stay the same to the last byte, and so does the winner. Changes nothing in the game.
 *
 *   npx tsx tests/belt-foundry/rivals-resume.mts --lineups rrrr,NNNN --seeds 701-702
 *
 * Moments, for each seat: a machine in the middle of a batch, a design that still waits for materials, a second ship
 * half built, the main ship in a fight, on its way home, and beside the depot. `r` is the game's own rival, `N` and `G`
 * the test rivals from lab/arranged.
 */
import { hashOf } from '../../src/games/belt-foundry/core/audit';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import type { Mind } from '../../src/games/belt-foundry/core/rivals';
import type { State } from '../../src/games/belt-foundry/core/state';
import { step } from '../../src/games/belt-foundry/core/step';
import { lead } from './lab/arranged';
import { option, range, table } from './lab/pool';
import { clock } from './matches';

const MOMENTS: Record<string, (state: State, seat: number) => unknown> = {
  production: (state, seat) => state.hulls.some((h) => h.owner === seat && h.parts.some((p) => p.fab?.left)),
  'a design waiting': (state, seat) => state.hulls.some((h) => h.owner === seat && !h.foundation && h.ghosts.length),
  'second ship half built': (state, seat) => state.hulls.some((h) => h.owner === seat && h.foundation),
  'in a fight': (state, seat) => (state.corps[seat].mind as Mind).war,
  'on the way home': (state, seat) => (state.corps[seat].mind as Mind).errand.kind === 'home',
  'at the depot': (state, seat) => (state.corps[seat].mind as Mind).errand.kind === 'depot',
};
const KINDS = { N: 'light', G: 'heavy' } as const;
const rows: (string | number)[][] = [];
for (const lineup of option('lineups', 'rrrr').split(','))
  for (const seed of range(option('seeds', '701'))) {
    const start = () => newMatch({ match: 'resume', seed, players: [...lineup].map((_, i) => ({ name: 'R' + i, human: false })) });
    const straight = start();
    let saved = start();
    const move = (state: State) => {
      [...lineup].forEach((c, seat) => {
        if (c === 'N' || c === 'G') lead(state, seat, KINDS[c], { arranged: null, refused: [] });
      });
      step(state);
    };
    const met: Record<string, number> = {};
    let saves = 0,
      size = 0,
      differs: number | null = null,
      last = 0;
    while (!straight.result && straight.tick < 45_000 && differs === null) {
      // Every moment for every seat, up to three times with some time in between.
      for (const [name, is] of Object.entries(MOMENTS))
        [...lineup].forEach((_, seat) => {
          const key = `${name} ${seat}`;
          if ((met[key] ?? 0) >= 3 || saved.tick < last + 7 || !is(saved, seat)) return;
          met[key] = (met[key] ?? 0) + 1;
          last = saved.tick;
          saved = JSON.parse(JSON.stringify(saved)) as State;
          saves++;
        });
      move(straight);
      move(saved);
      if (straight.tick % 200) continue;
      if (hashOf(straight) !== hashOf(saved)) differs = straight.tick;
      for (const { mind } of saved.corps) size = Math.max(size, JSON.stringify(mind).length);
    }
    const count = (name: string) => [...lineup].reduce((n, _, seat) => n + (met[`${name} ${seat}`] ?? 0), 0);
    const same = differs === null && hashOf(straight) === hashOf(saved) && String(straight.result?.winners) === String(saved.result?.winners);
    rows.push([lineup, seed, clock(straight.tick), saves, ...Object.keys(MOMENTS).map(count), size, JSON.stringify(saved).length, same ? 'the same to the end' : 'differs at ' + differs]);
  }
table(['Seats', 'Seed', 'Length', 'Saved and loaded', ...Object.keys(MOMENTS), 'Largest memory of a rival, bytes', 'Whole state, bytes', 'Result'], rows);
