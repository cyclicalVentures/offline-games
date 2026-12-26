import type { Command, View } from '../../../shared';
import { recipes } from '../factory';
import { build, scrap, settings, tidy } from './factory';
import { escort, layOut } from './guard';
import { survey, type Mind } from './survey';
import { travel } from './travel';
import { healthOf, war } from './war';

export { newMind, type Mind } from './survey';

/**
 * The rivals of 0.13.0, exactly as they were. A match that was begun with them goes on with them, so that a
 * saved one leads where it would have led. New matches never use them. Nothing in this folder changes any more,
 * but for one thing: another recipe takes a fabricator time now, in every match. The old way to choose one would begin
 * that time again and again, so they choose it like the new ones.
 */
export function decide(view: View, mind: Mind): Command[] {
  const s = survey(view, mind);
  if (!s) return [];
  const off = scrap(s);
  // The main ship goes on with its work unless it is the one that fights.
  const fight = war(s);
  const busy = mind.war?.ship === s.id;
  if (busy && !off) mind.strength = healthOf(s.ship);
  return [
    ...settings(s),
    ...recipes(s),
    // Two designs for one ship at a time would undo each other.
    ...(off ?? tidy(s) ?? build(s)),
    ...layOut(s),
    ...fight,
    ...(busy || off ? [] : travel(s)),
    ...escort(s),
  ];
}
