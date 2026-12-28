import { LAYOUT_WORDS, MAX_NAME, hasBotBay, type Placed } from '../shared';
import { decode, renew, type Piece } from './plan';

/**
 * Ship and station designs that a player keeps on this phone. They belong to no match, need no
 * connection and never leave the phone. Only a build order sends the rooms of one to the host.
 * Every design has its own entry, so that one bad entry cannot take the others with it.
 */
export interface Design {
  id: string;
  name: string;
  pieces: Placed[];
  /** When it was saved, in milliseconds. */
  updated: number;
}
const KEY = 'belt-foundry.design.1.';
/** Work on a design that is not saved yet. Same content as the drafts of a match. */
export const DRAFT = 'belt-foundry.design-draft.1.';

const ids = (prefix: string) =>
  Object.keys(localStorage).flatMap((k) => (k.startsWith(prefix) ? [k.slice(prefix.length)] : []));

/** A name that the host accepts too. */
export const cleanName = (text: string) =>
  text
    .replace(/[\p{Cc}<>]/gu, '')
    .trim()
    .slice(0, MAX_NAME)
    .trim();

export function readDesign(id: string): Design | undefined {
  try {
    const { name, pieces, updated } = JSON.parse(localStorage.getItem(KEY + id)!);
    return { id, name: cleanName(String(name)) || 'Blueprint', pieces: renew(decode(pieces)), updated: Number(updated) || 0 };
  } catch {
    return;
  }
}
/** All designs, the last saved first. */
export function designs(): Design[] {
  try {
    return ids(KEY)
      .flatMap((id) => readDesign(id) ?? [])
      .sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
  } catch {
    return [];
  }
}
/** Designs that somebody began and never saved. */
export function begun(): { id: string; name: string; pieces: Piece[] }[] {
  try {
    return ids(DRAFT).flatMap((id) => {
      if (localStorage.getItem(KEY + id) !== null) return [];
      const draft = readDraft(id);
      return draft ? [{ id, ...draft }] : [];
    });
  } catch {
    return [];
  }
}
export function readDraft(id: string) {
  try {
    const { name, pieces } = JSON.parse(localStorage.getItem(DRAFT + id)!);
    return { name: cleanName(String(name)) || 'Blueprint', pieces: decode(pieces) };
  } catch {
    return;
  }
}
/** Throws when the phone does not take it. What was saved before then still stands. */
export function writeDesign({ id, name, pieces }: Pick<Design, 'id' | 'name' | 'pieces'>, now = Date.now()) {
  const design: Design = { id, name: cleanName(name) || 'Blueprint', pieces: renew(pieces), updated: now };
  if (!hasBotBay(design.pieces)) throw Error(LAYOUT_WORDS.noQuarters);
  const text = JSON.stringify({ name: design.name, pieces: design.pieces, updated: now });
  try {
    localStorage.setItem(KEY + id, text);
    if (localStorage.getItem(KEY + id) !== text) throw Error();
  } catch {
    throw Error('This phone has no room to save the blueprint. Your work is still open here.');
  }
  return design;
}
export function dropDesign(id: string) {
  localStorage.removeItem(KEY + id);
  localStorage.removeItem(DRAFT + id);
}
/** “Courier”, then “Courier 2”, “Courier 3”. */
export function freeName(wanted: string, taken: string[]) {
  const name = cleanName(wanted) || 'Blueprint';
  if (!taken.includes(name)) return name;
  const stem = name.replace(/ \d+$/, '');
  for (let i = 2; ; i++) {
    const end = ' ' + i;
    const next = stem.slice(0, MAX_NAME - end.length).trim() + end;
    if (!taken.includes(next)) return next;
  }
}
export const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(8))].map((n) => n.toString(16).padStart(2, '0')).join('');

export const sameRooms = (a: readonly Placed[], b: readonly Placed[]) =>
  a.length === b.length && a.every((m, i) => (['type', 'x', 'y', 'rot'] as const).every((k) => m[k] === b[i][k]));
