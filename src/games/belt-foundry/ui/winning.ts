import { MODULES, PROJECT } from '../shared';

const names = PROJECT.map((type) => MODULES[type].name);
/** All three have the same number of operators. The most, should that ever change. */
const posts = Math.max(...PROJECT.map((type) => MODULES[type].posts?.length ?? 0));
/**
 * What the host asks for before it calls a winner, see `finishLine` in core/step.ts: on one ship, whole and switched on,
 * a bot at every post, and energy left, all in the same moment. Nothing else wins a match.
 */
export const conditions = [
  `Build three rooms on <b>one ship</b>: ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`,
  `Each one finished and switched on, with <b>energy</b> and <b>${posts} bots</b> at their posts.`,
  'All three running <b>at the same time</b>. The first company to do that wins at once.',
] as const;
export const winning = `<ul class="rules">${conditions.map((c) => `<li>${c}</li>`).join('')}</ul>`;
/** Losing every ship is not the end, see `runRelief` in core/match.ts, and nor is destroying all others a win. */
export const survival = 'Destroying rivals does not win. A company that loses every ship gets a new one.';
