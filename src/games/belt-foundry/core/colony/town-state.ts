/**
 * What the colony remembers from one tick to the next. This file and `town.ts` belong to the economy lane, which can add
 * whatever it needs, as long as it is plain JSON.
 */
export interface Town {
  /** The place of the colony's own account among all of them. Its cash is the treasury, and its goods lie at its station. */
  account: number;
  /** Beds in finished homes. */
  homes: number;
  farms: number;
}
