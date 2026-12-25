import type { View } from '../shared';

/**
 * Changes between two views. A list starts with 0 for a new value, 1 for changed
 * and removed fields, or 2 for changed positions in a list of the same length.
 */
export type Patch =
  | [0, unknown]
  | [1, Record<string, Patch>]
  | [1, Record<string, Patch>, string[]]
  | [2, Record<string, Patch>];

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null;

/** Reuses every part of `prev` that has not changed, so `===` shows what did. */
export function share<T>(prev: unknown, next: T): T {
  if (prev === next || !isObject(prev) || !isObject(next)) return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  const keys = Object.keys(next);
  let same = Object.keys(prev).length === keys.length;
  let copy: Fields | null = null;
  for (const key of keys) {
    const old = prev[key];
    const value = share(old, next[key]);
    if (value !== next[key])
      (copy ??= (Array.isArray(next) ? [...next] : { ...next }) as Fields)[key] = value;
    if (value !== old || !Object.hasOwn(prev, key)) same = false;
  }
  return (same ? prev : (copy ?? next)) as T;
}

/** Null when nothing changed. */
export function diff(prev: unknown, next: unknown): Patch | null {
  if (prev === next) return null;
  if (!isObject(prev) || !isObject(next) || Array.isArray(prev) !== Array.isArray(next)) return [0, next];
  const list = Array.isArray(next);
  if (list && (prev as unknown as unknown[]).length !== next.length) return [0, next];
  const changes: Record<string, Patch> = {};
  let count = 0;
  const keys = Object.keys(next);
  for (const key of keys) {
    if (!Object.hasOwn(prev, key)) {
      changes[key] = [0, next[key]];
      count++;
      continue;
    }
    const change = diff(prev[key], next[key]);
    if (change) {
      changes[key] = change;
      count++;
    }
  }
  if (list) return !count ? null : count * 2 > next.length ? [0, next] : [2, changes];
  const gone = Object.keys(prev).filter((key) => !Object.hasOwn(next, key));
  if (!count && !gone.length) return null;
  if (count === keys.length && keys.length > 1 && gone.length) return [0, next];
  return gone.length ? [1, changes, gone] : [1, changes];
}

/** Builds the next view. Never changes the old one. */
export function applyPatch(prev: unknown, patch: Patch): unknown {
  if (patch[0] === 0) return patch[1];
  if (!isObject(prev) || Array.isArray(prev) !== (patch[0] === 2))
    throw Error('A change does not fit the last view.');
  const next = (Array.isArray(prev) ? [...prev] : { ...prev }) as Fields;
  for (const [key, change] of Object.entries(patch[1])) {
    if (change[0] !== 0 && !Object.hasOwn(prev, key)) throw Error('A change does not fit the last view.');
    next[key] = applyPatch(prev[key], change);
  }
  if (patch[0] === 1) for (const key of patch[2] ?? []) delete next[key];
  return next;
}

/** Ticks between the poses a view carries for something that keeps moving. The fast lane has the rest. */
const POSE = 10;
/** Keeps the last pose of everything that moves on, so that views do not change only because of that. */
export function rested(prev: View | null, next: View): View {
  if (!prev) return next;
  for (const key of ['ships', 'rocks'] as const)
    for (const [id, body] of Object.entries(next[key])) {
      const old = prev[key][Number(id)] as typeof body | undefined;
      if (!old || old.sighting !== body.sighting || body.at !== next.tick || body.at - old.at >= POSE) continue;
      const { x, y, heading, at } = old;
      Object.assign(body, { x, y, heading, at });
    }
  return next;
}
