import { RAW, GOOD_INFO, isRaw, type OwnShipView, type View, type RawGood } from '../shared';
import { displayTime, words } from './presentation';

export const goals = [
  'Choose an asteroid and tap Mine',
  'Wait for ore in the hold',
  'Approach the exchange depot',
  'Unload ore to your depot',
  'Sell ore to a bid',
  'Complete a refit',
];

/** Local guidance only. A receipt is permission to try, not proof of delivery. */
export class Lesson {
  private key: string;
  private progress = 0;
  private ship = 0;
  private cargo?: RawGood;
  private depot = 0;
  private aboard = 0;
  private tick = 0;
  private start = 0;
  private finish?: number;
  private interruptions = new Set<string>();
  hidden = false;
  get next() {
    return goals.findIndex((_, i) => !(this.progress & (1 << i)));
  }
  get completed() {
    return this.progress;
  }
  get hint() {
    if (this.next === 3 && this.cargo) return 'Unload ' + GOOD_INFO[this.cargo].name + ' in Cargo';
    if (this.next === 4 && this.cargo) return 'Sell ' + GOOD_INFO[this.cargo].name + ' to a bid';
    return goals[this.next] ?? 'First delivery complete';
  }
  get summary() {
    const elapsed = displayTime((this.finish ?? this.tick) - this.start);
    return elapsed + ' played · ' + ([...this.interruptions].join(', ') || 'No interruptions recorded');
  }
  constructor(v: View) {
    this.key = 'belt-foundry.lesson.1.' + v.match + '.' + v.seat;
    this.start = this.tick = v.tick;
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (!saved || !Number.isSafeInteger(saved.tick) || saved.tick > v.tick) return;
      this.progress = saved.progress & 63;
      this.hidden = !!saved.hidden;
      this.ship = Number(saved.ship);
      this.cargo = RAW.find((g) => g === saved.cargo);
      this.depot = Number(saved.depot);
      this.aboard = Number(saved.aboard);
      this.start = Number(saved.start);
      if (this.next < 0) this.finish = Number(saved.tick);
      this.interruptions = new Set((saved.interruptions ?? []).filter((s: unknown) => typeof s === 'string'));
    } catch {}
  }
  save() {
    const { progress, hidden, ship, cargo, depot, aboard, start, interruptions } = this;
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({
          tick: this.finish ?? this.tick,
          progress,
          hidden,
          ship,
          cargo,
          depot,
          aboard,
          start,
          interruptions: [...interruptions],
        }),
      );
    } catch {}
  }
  interrupt(reason: string) {
    if (this.next < 0 || this.interruptions.has(reason)) return;
    this.interruptions.add(reason);
    this.save();
  }
  update(v: View, old: View) {
    if (this.next < 0) return;
    this.tick = v.tick;
    const before = this.progress;
    const ships = Object.entries(v.ships).filter((pair): pair is [string, OwnShipView] => pair[1].own);
    const miner = ships.find(
      ([, s]) => s.route.some((p) => p.kind === 'mine') || s.mining !== null || s.activity === 'mining',
    );
    if (miner && this.next <= 1) {
      this.ship = +miner[0];
      this.progress |= 1;
    }
    const s = v.ships[this.ship];
    if (s?.own) {
      if (this.next === 1) {
        const prev = old.ships[this.ship];
        const raw =
          RAW.find((g) => (s.cargo.stock[g] ?? 0) > (prev?.own ? (prev.cargo.stock[g] ?? 0) : 0)) ??
          (s.activity === 'mining' ? RAW.find((g) => s.cargo.stock[g]) : undefined);
        if (raw) {
          this.aboard = s.cargo.stock[raw] ?? 0;
          this.cargo = raw;
          this.depot = v.me.depot.stock[raw] ?? 0;
          this.progress |= 2;
        }
      }
      if (this.next === 2 && s.depotInReach) this.progress |= 4;
      if (this.next === 3 && this.cargo) {
        const count = s.cargo.stock[this.cargo] ?? 0;
        this.aboard = Math.max(this.aboard, count);
        if ((v.me.depot.stock[this.cargo] ?? 0) > this.depot && count < this.aboard) this.progress |= 8;
      }
      const block = s.work.find((w) => w.blocked)?.blocked;
      if (block) this.interrupt(words(block));
    }
    if (
      this.next === 4 &&
      Object.values(v.me.fills).some(
        (f) =>
          f.tick >= this.start && f.side === 'sell' && isRaw(f.good) && f.good === this.cargo && f.qty > 0,
      )
    )
      this.progress |= 16;
    if (
      this.next === 5 &&
      (Object.values(v.feed).some((n) => n.code === 'moduleBuilt' && n.tick >= this.start) ||
        ships.some(([key, s]) => {
          const prev = old.ships[+key];
          return (
            prev?.own && Object.entries(s.modules).some(([id, m]) => m.built && !prev.modules[+id]?.built)
          );
        }))
    )
      this.progress |= 32;
    if (this.next < 0) this.finish = v.tick;
    if (before !== this.progress) this.save();
  }
}
