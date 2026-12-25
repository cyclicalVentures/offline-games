import { BATCHES, KINDS, bag, type Bag } from '../bag';

export interface Needs {
  /** Units of each good the bill asks for, with every ingredient on the way there. */
  want: Bag;
  /** Whole batches still to run, by good. */
  batches: Bag;
  /** Ore still to dig. */
  short: Bag;
}
const RAWS = 6;

/** Works a bill of parts back to whole batches and ore, after what is already there. */
export function workBack(bill: Bag, have: Bag): Needs {
  const want = [...bill],
    batches = bag(),
    short = bag();
  for (let g = KINDS - 1; g >= 0; g--) {
    const missing = want[g] - have[g];
    if (missing <= 0) continue;
    if (g < RAWS) {
      short[g] = missing;
      continue;
    }
    const batch = BATCHES[g]!;
    batches[g] = Math.ceil(missing / batch.output);
    for (let i = 0; i < KINDS; i++) want[i] += batch.inputs[i] * batches[g];
  }
  return { want, batches, short };
}
