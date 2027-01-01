import { expect, it } from 'vitest';
import { TICK_RATE, type OwnShipView } from '../src/games/belt-foundry/shared';
import { aimedAt } from '../src/games/belt-foundry/ui/controls';
import { canResume, combatBar, pausedPlan } from '../src/games/belt-foundry/ui/combat-controls';

const paused = { jobs: [2], route: [] };
const attack = { ship: 7, module: 4, helm: 'manual' as const, armed: true, visible: true };

it('keeps the manual target without a chase waypoint, including when a weapon goes offline', () => {
  const ship = { route: [], combat: { attack, paused } } as unknown as OwnShipView;
  expect(aimedAt(ship)).toEqual({ ship: 7, module: 4 });
  expect(canResume(ship.combat)).toBe(false);
  expect(combatBar({ attack: { ...attack, visible: false } }, 2)).toContain('Target out of sight');
  const html = combatBar({ attack: { ...attack, armed: false } }, 2);
  expect(html).toMatch(/data-do="pursue"[^>]+disabled/);
  expect(html).toContain('data-do="endAttack"');
  expect(html).not.toContain('data-do="stop"');
});

it.each(['lost','destroyed'] as const)('keeps job-only Resume when the %s notice fades', why => {
  const combat = { paused, ended: { why, ship: 7, module: 4, at: 100 } };
  expect(canResume(combat)).toBe(true);
  expect(combatBar(combat, 100)).toContain('Target ' + why);
  const after = combatBar(combat, 100 + 8 * TICK_RATE);
  expect(after).not.toContain('Target');
  expect(after).toContain('Job paused');
  expect(pausedPlan({ combat, x: 0, y: 0 })).toContain('data-do="resumeRoute"');
  expect(canResume({ended:combat.ended})).toBe(false);
});
