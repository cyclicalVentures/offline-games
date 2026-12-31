import { expect, it } from 'vitest';
import { newMatch } from '../../src/games/belt-foundry/core/match';
import { step } from '../../src/games/belt-foundry/core/step';
import { viewFor } from '../../src/games/belt-foundry/core/seat';
import { exampleDraft } from '../../src/games/belt-foundry/ui/examples';
import { launchOf } from '../../src/games/belt-foundry/ui/parts';
import { Plan } from '../../src/games/belt-foundry/ui/plan';
import { orderFor, placementForecast, quoteShortcut, review } from '../../src/games/belt-foundry/ui/procurement';

it.each(['warp', 'colony'] as const)('%s checks only the chosen bill at every depot and on submission', mode => {
  const state = newMatch({ match: mode, mode, seed: 7, players: [{ name: 'Pilot', human: true }] });
  for (let i = 0; i < 60; i++) step(state);
  const v = viewFor(state, 0);
  const ship = state.hulls[0].id;
  const draft = new Plan(v, ship, 'ship', exampleDraft('miner', mode)!.pieces);
  const core = launchOf(draft.pieces, v.project)!;
  const before = JSON.stringify(v.me);
  const shortcut = quoteShortcut(v, ship, draft, 'core', false);
  expect(shortcut).toContain('data-do="quoteParts:core"');
  expect(shortcut).toContain('aria-label="Review core purchase"');
  expect(quoteShortcut({ ...v, practice: true }, ship, draft, 'core', false)).toBe('');
  expect(quoteShortcut(v, ship, draft, 'whole', true)).toContain('disabled');
  for (let depot = 0; depot < 3; depot++) {
    const initial = review(v, ship, draft, depot, undefined, 'core');
    const whole = review(v, ship, draft, depot, undefined, 'whole');
    const required = review(v, ship, new Plan(v, ship, 'ship', [...core.rooms]), depot);
    expect(initial.rows).toEqual(required.rows);
    expect(initial.units).toBe(26);
    expect(whole.rows.find(r => r.good === 'motor')?.need).toBe(5);
    const motor = initial.rows.find(r => r.good === 'motor')!;
    expect(orderFor(v, initial, motor)).toMatchObject({ good: 'motor', qty: 4, station: depot });
    expect(placementForecast(v, initial)?.left).toEqual([]);
    const noMotors = { ...whole, rows: whole.rows.map(r => r.good === 'motor' ? { ...r, filled: 2 } : r) };
    expect(placementForecast(v, noMotors)?.left).toContain('Motor × 2');
  }
  expect(JSON.stringify(v.me)).toBe(before);
});
