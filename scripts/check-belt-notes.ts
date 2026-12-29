import { releases, type Release } from '../src/games/belt-foundry/release-notes.ts';
import { compareVersion, numericVersion } from '../src/pwa/version.js';

/** Run before signing and on clean rebuilds. The public list can have gaps. */
export function checkBeltNotes(version: string, history: readonly Release[] = releases) {
  if (history[0]?.version !== version) throw Error('Add Belt Foundry release notes for ' + version);
  for (const [i, entry] of history.entries()) {
    const v = entry.version;
    if (numericVersion(v)?.join('.') !== v || (i && !(compareVersion(history[i - 1].version, v) > 0)))
      throw Error('Use unique release numbers in descending order at ' + v);
    if (!entry.changes.length || entry.changes.some(line =>
      !/^[A-Z][^.!?\n]*\.$/.test(line) || !/\b[a-z]{2,}\b/.test(line) ||
      /\b(todo|tbd|fixme|placeholder|lorem|[0-9a-f]{7,})\b|\b(bug fixes|various fixes|minor improvements)\b/i.test(line) ||
      line.trim().split(/\s+/).length > 20))
      throw Error('Write a short, specific sentence for Belt Foundry ' + v);
  }
}
