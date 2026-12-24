import {firstIsland} from './view';
import { ordinal, type EventKind, type FleetEvent, type Frame, type Report } from '../model';
import { art, colors, escape, flag, icon, resource, piece, title, buildName } from './visuals';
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
      const lamp = events.find(e => e.kind === 'lamp' && e.slot !== undefined && e.turn <= turn);
      return { ...frame, owners, keeper: lamp?.slot ?? report.before.keeper };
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
  // Follow each shot through impact and cargo transfer. The frame still shows
  // the result of the simultaneous turn. Only group events visible to this viewer.
  for (const turn of [-1, 1, 2, 3, 4]) {
    const events = shown.filter(e => e.turn === turn);
    if (!events.length) continue;
    const frame = turn < 0 ? report.shore ?? report.before : changeOwners(report.frames[turn] ?? report.before, shown, turn);
    const remaining = new Set(events);
    for (const event of events) {
      if (event.shotId === undefined || !event.weapon) continue;
      const volley = events.filter(e => e.shotId === event.shotId);
      for (const e of volley) remaining.delete(e);
      const label = {guns:'Guns', laser:'Laser', patrol:'Patrol boat', torpedo:'Torpedo', return:'Return fire', shore:'Shore guns'}[event.weapon];
      add(label, turn, volley, frame);
    }
    if (remaining.size) add(ordinal(turn) + ' turn', turn, [...remaining], frame);
  }
  const end = report.frames[5] ?? report.frames.at(-1) ?? report.before;
  const endEvents = shown.filter((e) => e.turn >= 5);
  const groups: [string, EventKind[], Frame][] = [
    ['Production', ['deploy', 'income', 'mine'], report.production ?? end],
    ['Loading rubies', ['load'], report.loaded ?? end],
    ['Home port', ['dock'], report.docked ?? end],
    ['Salvage', ['salvage'], report.docked ?? end],
    ['Repairs and builds', ['repair', 'build', 'upgrade', 'failed'], end],
    ['Rubies home', ['win'], end],
  ];
  for (const [title, kinds, f] of groups) {
    const events = endEvents.filter((e) => kinds.includes(e.kind));
    if (events.length) add(title, 5, events, f);
  }
  return steps;
}
function broadside(p: Play, step: ReplayStep, fast: boolean) {
  const [shot] = step.events;
  if (!shot?.weapon || shot.slot === undefined || shot.target === undefined) return '';
  const impact = step.events.find(e => e.kind === 'armor' || e.kind === 'hit' || e.kind === 'sink');
  const cargo = step.events.find(e => e.kind === 'take')?.amount ?? 0;
  const result = shot.kind === 'miss' ? 'Miss' : impact?.kind === 'armor' ? 'Armor held' :
    impact?.kind === 'sink' ? 'Sunk' : impact ? title(impact.system!) + ' disabled' : 'Already down';
  const side = (slot: number, vessel: number | undefined, source: boolean) => {
    const sh = p.state.ships[slot];
    const unit = step.frame.vessels.find(v => v.id === vessel);
    const shore = source && shot.kind === 'shore';
    const name = shore ? 'Shore guns' : unit ? buildName(unit.kind) : title(sh.hull);
    return `<div class="fl-combatant" style="--paint:url(#fl-paint-${slot});--captain:${colors[slot]}">
      <b>${flag(slot)}<span>${escape(sh.name)}</span></b>
      ${shore ? icon('guns') : piece(unit?.kind ?? sh.hull)}
      <small>${name}${cargo ? ' ' + resource('rubies', (source ? '+' : '−') + cargo) : ''}</small></div>`;
  };
  return `<div class="fl-broadside fl-weapon-${shot.weapon} ${fast ? 'fl-salvo-fast' : ''}" data-impact="${impact?.kind ?? 'miss'}">
    ${side(shot.slot, shot.vessel, true)}
    <div class="fl-salvo"><div aria-hidden="true"><i></i><i></i><i></i></div>
    <b>${result}</b>${cargo ? '<span>← '+resource('rubies',cargo)+'</span>' : ''}</div>
    ${side(shot.target, shot.targetVessel, false)}
  </div>`;
}
function receipts(step: ReplayStep) {
  const totals = new Map<number,Map<NonNullable<FleetEvent['resource']>,number>>();
  for (const e of step.events) {
    if (!e.amount || e.slot === undefined) continue;
    const key = e.resource ?? (['dock','load','raid','lamp'].includes(e.kind) ? 'rubies' : null);
    if (!key) continue;
    const row = totals.get(e.slot) ?? new Map();
    row.set(key, (row.get(key) ?? 0) + e.amount);
    totals.set(e.slot, row);
  }
  if (!totals.size) return '';
  return '<div class="fl-receipts">'+ [...totals].map(([slot, amounts]) =>
    '<div>'+flag(slot)+[...amounts].map(([type,n])=>resource(type,'+'+n)).join('')+'</div>').join('')+'</div>';
}
export function replayDeck(p: Play, report: Report, step: ReplayStep, done: boolean, fast: boolean, paused = false, at = 0) {
  const sh = p.state.ships[p.slot],
    f = step.frame.ships[p.slot],
    damage = Object.keys(f?.damage ?? {});
  const combat = !done && broadside(p,step,fast);
  const summary =
    step.events.find((e) =>
      ['hit', 'sink', 'return', 'capture', 'take', 'raid', 'shore', 'lamp', 'upgrade', 'load', 'dock', 'win'].includes(e.kind),
    ) ?? step.events[0];
  const text = done
    ? `Round ${report.round} complete.`
    : combat ? (step.events.find(e => e.kind === 'take')?.text ?? step.events[0].text) : (summary?.text ?? 'Orders are in. All ships, make way.');
  const opener =
    report.round === 1 && done
      ? `${p.shared ? 'Capture an island' : 'Capture '+firstIsland(p).name}. Assign a bot to mine. Load the rubies and dock at ${p.shared ? 'your home port' : p.state.places[sh.home].name} to bank them.`
      : '';
  return `<div class="fl-replay-label"><b>R${report.round}</b><strong>${done ? 'Battle report' : escape(step.title)}</strong>${[1, 2, 3, 4].map((t) => `<i class="${t === step.turn ? 'active' : ''}">${ordinal(t)}</i>`).join('')}</div><section class="fl-replay-bottom">
    ${combat || (!done && receipts(step)) || `<div class="fl-replay-ship" style="--cutaway:url('${art.cutaway}')">${p.shared ? icon('wheel') : flag(sh.slot)}<b>${p.shared ? 'The fleet' : escape(sh.name) + '’s flagship'}</b>${!p.shared ? ['engine', 'crane', 'guns', ...(sh.levels.sonar ? ['sonar'] : [])].map((k) => `<span class="${damage.includes(k) ? 'fl-damaged-badge' : ''}" title="${k} ${damage.includes(k) ? 'down' : 'ready'}">${icon(k as 'engine' | 'crane' | 'guns' | 'sonar')}</span>`).join('') : ''}</div>`}
    <p role="status">${escape(opener || text)}</p><div class="fl-replay-keys">${done ? `<button data-action="battle-report">${icon('book')} Battle report</button><button class="fl-primary" data-action="continue-replay" data-testid="fleet-replay-continue">Continue ${icon('next')}</button>` : `<button data-action="prev-step" aria-label="Previous event" ${at ? '' : 'disabled'}>${icon('back')}</button><button data-action="pause-replay">${paused ? 'Play' : 'Pause'}</button><button data-action="next-step" aria-label="Next event">${icon('next')}</button><button data-action="faster">${icon('fast')}${fast ? 'Fast' : '1×'}</button><button data-action="skip-replay" data-testid="fleet-replay-skip">Skip ${icon('skip')}</button>`}</div></section>`;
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
    const docked = events.filter(e => String(e.slot) === key && e.kind === 'dock');
    const e = docked[0];
    if (!e) return;
    const map = root.querySelector('.fl-map')?.getBoundingClientRect();
    if (!map) return;
    const particle = document.createElement('span');
    particle.className = 'fl-dock-flight';
    particle.innerHTML = resource('rubies', docked.reduce((n,event) => n + (event.amount ?? 0), 0));
    particle.style.color = colors[Number(key)];
    root.append(particle);
    const port = root.querySelector(`.fl-site[data-id="${e.site}"]`)?.getBoundingClientRect() ?? map;
    const ax = port.left + port.width / 2, ay = port.top + port.height / 2;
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
      dock: [539, 805, 'sine'],
      raid: [490, 713, 'sine'],
      take: [666, 881, 'sine'],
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
