import { loadPlayerId } from '../../../settings';
import { compareVersion, numericVersion } from '../../../pwa/version.js';
import { releases, type Release } from '../release-notes';
import { button, esc } from './icons';

// A blocked or full store must never stop a match. Keep failed writes for this tab.
const temporary = new Map<string, string>();
function read(key: string) {
  let stored: string | null = null;
  try { stored = localStorage.getItem(key); } catch { /* Storage unavailable. */ }
  return numericVersion(temporary.get(key) ?? stored ?? '')?.join('.');
}
function advance(key: string, version: string) {
  const previous = read(key);
  if (previous && compareVersion(previous, version) >= 0) return;
  try {
    localStorage.setItem(key, version);
    temporary.delete(key);
  } catch { temporary.set(key, version); }
}

function rows(changes: readonly Release[]) {
  return changes.map(({version, changes}) =>
    '<section data-version="' + esc(version) + '"><b>' + esc(version) + '</b><div>' +
    changes.map(text => '<p>' + esc(text) + '</p>').join('') + '</div></section>',
  ).join('');
}

/** Use the running document, never a pending download or a service worker version. */
export class MatchNotes {
  static open() {
    const build = document.querySelector<HTMLMetaElement>('meta[name="last-light-build"]')?.content;
    const version = numericVersion(build ?? '')?.join('.');
    if (version) return new MatchNotes(version, loadPlayerId());
  }

  private playedKey: string;
  private dismissedKey: string;
  html = '';

  constructor(private version: string, player: number) {
    const prefix = 'belt-foundry.notes.' + player + '.';
    this.playedKey = prefix + 'played';
    this.dismissedKey = prefix + 'dismissed';
    const last = read(this.playedKey);
    if ((last && compareVersion(last, version) >= 0) || read(this.dismissedKey) === version) return;
    const entries = releases.filter(r => compareVersion(r.version, version) <= 0 &&
      (!last || compareVersion(r.version, last) > 0));
    if (!entries.length) return;

    const first = releases[releases.length - 1].version;
    const missing = '<small>Notes before ' + first + ' are unavailable.</small>';
    const history = last
      ? rows(entries) + (compareVersion(last, first) < 0 ? missing : '')
      : rows(entries.slice(0, 1)) +
        '<details><summary>Earlier changes <small>Previous version unknown.</small></summary>' +
        rows(entries.slice(1)) + missing + '</details>';
    this.html = '<aside class="match-notes" aria-label="Release notes">' +
      '<div class="row"><strong>' + (last ? 'Changes since ' + esc(last) : 'What’s new') + '</strong>' +
      button('dismissNotes', 'Got it', 'check') + '</div><div class="notes-list scroll">' + history + '</div></aside>';
  }

  dismiss() {
    advance(this.dismissedKey, this.version);
    this.html = '';
  }

  started() {
    advance(this.playedKey, this.version);
  }
}
