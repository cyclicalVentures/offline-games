/**
 * Finds the best of all plans that keep within their limits: the most of `gain · x` with `rows · x <= limits` and nothing
 * below zero. Doing nothing must be possible, so no limit is below zero. It only adds, takes away, multiplies and divides,
 * which every engine rounds alike, and it counts its steps and never looks at a clock. So a saved match gets the same
 * plan again on any phone.
 */
export interface Program {
  gain: number[];
  /** `[variable, factor]` for every one that is not zero. */
  rows: [variable: number, factor: number][][];
  limits: number[];
}

const TINY = 1e-9;
/** Steps without any gain before it takes the careful way, which cannot go round in circles. */
const STUCK = 40;

export class Tableau {
  /** The last row is the gain, the last column the limits. */
  readonly cells: Float64Array;
  readonly wide: number;
  /** Which variable each row stands for, and each column. From `n` on they are what is left of each limit. */
  readonly inRow: Int32Array;
  readonly inColumn: Int32Array;
  steps = 0;

  constructor(
    readonly n: number,
    readonly m: number,
    from?: Tableau,
  ) {
    this.wide = n + 1;
    this.cells = from ? from.cells.slice() : new Float64Array((m + 1) * (n + 1));
    this.inRow = from ? from.inRow.slice() : Int32Array.from({ length: m }, (_, i) => n + i);
    this.inColumn = from ? from.inColumn.slice() : Int32Array.from({ length: n }, (_, j) => j);
  }
  static of({ gain, rows, limits }: Program): Tableau {
    const t = new Tableau(gain.length, rows.length);
    rows.forEach((row, i) => {
      for (const [j, factor] of row) t.cells[i * t.wide + j] += factor;
      // A hair more room for each, all different, so that hardly ever two of them end at the same moment.
      t.cells[i * t.wide + t.n] = Math.max(0, limits[i]) + 1e-7 * (1 + (i % 97));
    });
    gain.forEach((g, j) => (t.cells[t.m * t.wide + j] = g));
    return t;
  }
  copy = () => new Tableau(this.n, this.m, this);

  /** Swaps what a row and a column stand for. */
  private pivot(r: number, s: number) {
    const { cells, wide, m, n } = this;
    const from = r * wide;
    const p = 1 / cells[from + s];
    const used: number[] = [];
    for (let j = 0; j <= n; j++) {
      if (j === s) continue;
      const v = cells[from + j];
      if (v === 0) continue;
      cells[from + j] = v * p;
      used.push(j);
    }
    for (let i = 0; i <= m; i++) {
      if (i === r) continue;
      const at = i * wide;
      const f = cells[at + s];
      if (f === 0) continue;
      for (const j of used) cells[at + j] -= f * cells[from + j];
      cells[at + s] = -f * p;
    }
    cells[from + s] = p;
    const row = this.inRow[r];
    this.inRow[r] = this.inColumn[s];
    this.inColumn[s] = row;
    this.steps++;
  }

  /** False when it needed more than `most` steps, or when there is no end to what could be gained. */
  solve(most: number): boolean {
    const { cells, wide, m, n } = this;
    const last = m * wide;
    let still = 0;
    while (this.steps < most) {
      const careful = still > STUCK;
      let s = -1;
      for (let j = 0; j < n; j++) {
        const g = cells[last + j];
        if (g <= TINY) continue;
        if (s < 0 || (careful ? this.inColumn[j] < this.inColumn[s] : g > cells[last + s])) s = j;
      }
      if (s < 0) return true;
      let r = -1,
        best = 0;
      for (let i = 0; i < m; i++) {
        const a = cells[i * wide + s];
        if (a <= TINY) continue;
        const ratio = cells[i * wide + n] / a;
        if (r < 0 || ratio < best || (ratio === best && this.inRow[i] < this.inRow[r])) {
          r = i;
          best = ratio;
        }
      }
      if (r < 0) return false;
      still = best > TINY ? 0 : still + 1;
      this.pivot(r, s);
    }
    return false;
  }

  /** How much of each variable the plan has. */
  values(): Float64Array {
    const x = new Float64Array(this.n);
    this.inRow.forEach((v, i) => {
      if (v < this.n) x[v] = Math.max(0, this.cells[i * this.wide + this.n]);
    });
    return x;
  }
  /** What a little more room under each limit would be worth. */
  worth(): Float64Array {
    const y = new Float64Array(this.m);
    this.inColumn.forEach((v, j) => {
      if (v >= this.n) y[v - this.n] = Math.max(0, -this.cells[this.m * this.wide + j]);
    });
    return y;
  }

  /**
   * What each unit is worth when the limits move by `way` for every unit, step by step up to `far` units: `[units, worth of
   * one]`. The plan is changed as it goes, so use a copy.
   */
  along(way: readonly [row: number, change: number][], far: number, most: number): [units: number, worth: number][] {
    const { cells, wide, m, n } = this;
    const last = m * wide;
    const found: [number, number][] = [];
    let at = 0;
    const end = this.steps + most;
    while (at < far - TINY) {
      // How every row and the gain change with one more unit.
      const change = new Float64Array(m + 1);
      const place = new Map<number, number>();
      this.inColumn.forEach((v, j) => place.set(v, j));
      for (const [row, by] of way) {
        const j = place.get(n + row);
        if (j === undefined) {
          const i = this.inRow.indexOf(n + row);
          change[i] += by;
        } else {
          for (let i = 0; i < m; i++) change[i] += by * cells[i * wide + j];
          change[m] -= by * cells[last + j];
        }
      }
      let r = -1,
        room = far - at;
      for (let i = 0; i < m; i++) {
        if (change[i] >= -TINY) continue;
        const until = Math.max(0, cells[i * wide + n]) / -change[i];
        if (until < room) {
          room = until;
          r = i;
        }
      }
      if (room > TINY) found.push([room, change[m]]);
      at += room;
      for (let i = 0; i < m; i++) cells[i * wide + n] += room * change[i];
      if (r < 0 || this.steps >= end) break;
      // That row has nothing left. What takes its place costs the least.
      let s = -1,
        best = 0;
      for (let j = 0; j < n; j++) {
        const a = cells[r * wide + j];
        if (a >= -TINY) continue;
        const ratio = cells[last + j] / a;
        if (s < 0 || ratio < best || (ratio === best && this.inColumn[j] < this.inColumn[s])) {
          s = j;
          best = ratio;
        }
      }
      if (s < 0) break;
      this.pivot(r, s);
    }
    return found;
  }
}
