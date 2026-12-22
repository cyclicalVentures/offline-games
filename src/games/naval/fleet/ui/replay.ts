import { ordinal, type EventKind, type FleetEvent, type Frame, type Report } from '../model';
import { art, colors, escape, flag, icon, resource } from './visuals';
import type { Play } from './view';

export interface ReplayStep {
  title: string;
  events: FleetEvent[];
  frame: Frame;
  previous: Frame;
  turn: number;
}
export function replaySteps(report: Report, visibility: number): ReplayStep[] {
  const shown = report.events.filter((e) => (e.viewers & visibility) === visibility);
  const steps: ReplayStep[] = [],
    changeOwners = (frame: Frame, events: FleetEvent[], turn: number): Frame => {
      const owners = [...report.before.owners];
      for (const e of events)
        if (e.kind === 'capture' && e.turn <= turn && e.site !== undefined && e.slot !== undefined)
          owners[e.site] = e.slot;
      return { ...frame, owners };
    };
  function add(title: string, turn: number, events: FleetEvent[], f: Frame) {
    const prev = steps.at(-1)?.frame ?? report.before;
    steps.push({ title, turn, events, frame: f, previous: prev });
  }
  const fixed = shown.filter((e) => e.turn === 0 && e.kind === 'fix');
  if (fixed.length) {
    const repaired = structuredClone(report.before);
    for (const e of fixed) {
      if (e.slot !== undefined && e.system) delete repaired.ships[e.slot].damage[e.system];
      if (e.vessel !== undefined) {
        const b = repaired.vessels.find((b) => b.id === e.vessel);
        if (b) b.damage = null;
      }
    }
    add('Repairs', 0, fixed, repaired);
  }
  add(
    'All ships, make way',
    0,
    shown.filter((e) => e.turn === 0 && e.kind !== 'fix'),
    report.frames[0] ?? report.before,
  );
  for (const turn of [1, 2, 3, 4]) {
    const events = shown.filter((e) => e.turn === turn);
    if (events.length)
      add(
        ordinal(turn) + ' turn',
        turn,
        events,
        changeOwners(report.frames[turn] ?? report.before, shown, turn),
      );
  }
  const end = report.frames[5] ?? report.frames.at(-1) ?? report.before;
  const endEvents = shown.filter((e) => e.turn >= 5);
  const groups: [string, EventKind[]][] = [
    ['Production', ['income', 'mine', 'ruby']],
    ['Repairs & builds', ['salvage', 'repair', 'build', 'upgrade', 'failed']],
    ['Points', ['card', 'region']],
  ];
  for (const [title, kinds] of groups) {
    const events = endEvents.filter((e) => kinds.includes(e.kind));
    if (events.length)
      add(title, 5, events, title === 'Points' ? end : { ...end, points: [...report.before.points] });
  }
  return steps;
}
export function replayDeck(p: Play, report: Report, step: ReplayStep, done: boolean, fast: boolean) {
  const sh = p.state.ships[p.slot],
    f = step.frame.ships[p.slot],
    damage = Object.keys(f?.damage ?? {});
  const summary =
    step.events.find((e) =>
      ['hit', 'sink', 'return', 'capture', 'card', 'region', 'lamp', 'upgrade', 'ruby'].includes(e.kind),
    ) ?? step.events[0];
  const text = done
    ? `Round ${report.round} complete.`
    : (summary?.text ?? 'Orders are in. All ships, make way.');
  const opener =
    report.round === 1 && done
      ? `Your bots at a power station make energy every round. Guns free in round ${p.state.length === 'short' ? 3 : p.state.length === 'long' ? 5 : 4}.`
      : '';
  return `<div class="fl-replay-label"><b>R${report.round}</b><strong>${done ? 'Battle report' : escape(step.title)}</strong>${[1, 2, 3, 4].map((t) => `<i class="${t === step.turn ? 'active' : ''}">${ordinal(t)}</i>`).join('')}</div><section class="fl-replay-bottom">
    <div class="fl-replay-ship" style="--cutaway:url('${art.cutaway}')">${p.shared ? icon('wheel') : flag(sh.slot)}<b>${p.shared ? 'The fleet' : escape(sh.name) + '’s flagship'}</b>${!p.shared ? ['engine', 'crane', 'guns', ...(sh.levels.sonar ? ['sonar'] : [])].map((k) => `<span class="${damage.includes(k) ? 'fl-damaged-badge' : ''}" title="${k} ${damage.includes(k) ? 'down' : 'ready'}">${icon(k as 'engine' | 'crane' | 'guns' | 'sonar')}</span>`).join('') : ''}</div>
    <p role="status">${escape(opener || text)}</p><div class="fl-replay-keys">${done ? `<button data-action="battle-report">${icon('book')} Battle report</button><button class="fl-primary" data-action="continue-replay" data-testid="fleet-replay-continue">Continue ${icon('next')}</button>` : `<button data-action="faster">${icon('fast')}${fast ? 'Fast' : 'Speed up'}</button><button data-action="skip-replay" data-testid="fleet-replay-skip">Skip ${icon('skip')}</button>`}</div></section>`;
}
function replayMarker(e: FleetEvent) {
  return e.kind === 'card' || e.kind === 'region' ? resource('points', e.amount ?? 0) : '';
}
export function animateScores(
  root: HTMLElement,
  gameActive: boolean,
  previous: Map<string, DOMRect>,
  events: FleetEvent[] = [],
) {
  if (!gameActive || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll<HTMLElement>('[data-score-slot]').forEach((el) => {
    const key = el.dataset.scoreSlot!,
      before = previous.get(key),
      after = el.getBoundingClientRect();
    if (before && Math.abs(before.left - after.left) > 2)
      el.animate(
        [{ transform: `translateX(${before.left - after.left}px)` }, { transform: 'translateX(0)' }],
        { duration: 420, easing: 'ease-out' },
      );
    const e = events.find((e) => String(e.slot) === key && replayMarker(e));
    if (!e) return;
    const map = root.querySelector('.fl-map')?.getBoundingClientRect();
    if (!map) return;
    const particle = document.createElement('span');
    particle.className = 'fl-points-flight';
    particle.innerHTML = resource('points', e.amount ?? 0);
    particle.style.color = colors[Number(key)];
    root.append(particle);
    const ax = map.left + map.width * 0.5,
      ay = map.top + map.height * 0.42;
    particle.style.left = ax + 'px';
    particle.style.top = ay + 'px';
    const a = particle.animate(
      [
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(${after.left + after.width / 2 - ax}px,${after.top - ay}px)`, opacity: 0 },
      ],
      { duration: 850, easing: 'ease-in-out' },
    );
    a.onfinish = () => particle.remove();
  });
}
export class Effects {
  private audio: AudioContext | null = null;
  unlock(allowed: boolean) {
    if (!allowed) return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.audio ??= new Ctor();
        if (this.audio.state === 'suspended') void this.audio.resume().catch(() => {});
      }
    } catch {
      /* Sound is optional on this phone. */
    }
  }
  play(events: FleetEvent[], slot: number, local: boolean, muted: boolean) {
    if (!local || muted) return;
    if (
      events.some((e) => e.kind === 'hit' && (slot < 0 || e.target === slot)) &&
      /Android/i.test(navigator.userAgent)
    )
      navigator.vibrate?.(30);
    if (!this.audio || this.audio.state !== 'running') return;
    const types: Partial<Record<EventKind, [number, number, OscillatorType]>> = {
      shot: [113, 54, 'triangle'],
      return: [162, 69, 'triangle'],
      hit: [92, 43, 'square'],
      sink: [250, 65, 'sine'],
      capture: [289, 427, 'sine'],
      lamp: [437, 650, 'sine'],
      card: [539, 805, 'sine'],
      region: [490, 713, 'sine'],
      ruby: [666, 881, 'sine'],
      mine: [690, 770, 'sine'],
      fix: [340, 490, 'triangle'],
      repair: [340, 490, 'triangle'],
      spot: [747, 625, 'sine'],
    };
    const e = events.find((e) => types[e.kind]),
      audio = this.audio;
    if (!e) return;
    const [a, b, t] = e.weapon === 'torpedo' ? [240, 78, 'sine' as const] : types[e.kind]!,
      now = audio.currentTime,
      o = audio.createOscillator(),
      g = audio.createGain();
    o.type = t;
    o.frequency.setValueAtTime(a, now);
    o.frequency.exponentialRampToValueAtTime(b, now + 0.18);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.052, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    o.connect(g);
    g.connect(audio.destination);
    o.start(now);
    o.stop(now + 0.24);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  }
  close() {
    if (this.audio) void this.audio.close().catch(() => {});
    this.audio = null;
  }
}
