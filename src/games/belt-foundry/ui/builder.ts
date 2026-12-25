import { frontOf } from '../shared';
import { idOf, placement } from './presentation';
import { type Placement, Draft, inspectLayout, overlap, spin, contains } from './draft';
import { Camera, clamp, type Point } from './gestures';
import { button, esc, tool } from './icons';
import { bounds, boxCenter, xy, label, amber, red, cyan } from './scene';
import { badge, tile } from './tiles';
import { tabs } from './widgets';
import type { Palette } from './presentation';

export function blueprint(parts: Palette, id: string, x: number, y: number, turn = 0) {
  const def = parts.find((m) => m.id === id);
  if (!def) throw Error('This module is unavailable in this version.');
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || ![0, 90, 180, 270].includes(turn))
    throw Error('Invalid blueprint placement.');
  let m: Placement = { x, y, part: id, glyph: def.glyph, w: def.w, h: def.h, turn: 0 };
  for (let i = 0; i < turn; i += 90) m = spin(m);
  return m;
}
export function totals(parts: Palette, pieces: Placement[]) {
  const bill: Record<string, number> = {};
  for (const m of pieces) {
    const def = parts.find((p) => p.id === m.part);
    if (def) for (const [id, n] of Object.entries(def.bill)) bill[id] = (bill[id] ?? 0) + n;
  }
  return bill;
}
// Move a full drawing as a rigid grid shape. Rotate rectangles about the grid
// origin first, then translate the chosen port to the parent's outward cell.
export function alongside(parent: Placement, plan: Placement[]) {
  const front = frontOf(placement(parent))[0];
  const facing = (parent.turn + 180) % 360;
  let index = plan.findIndex((p) => p.part === 'airlock' && p.turn === facing);
  if (index === -1) index = plan.findIndex((p) => p.part === 'airlock');
  if (index === -1) throw Error('This drawing needs an airlock to pair with the parent.');
  let out = plan;
  for (let i = 0; i < 3 && out[index].turn !== facing; i++) {
    out = out.map((m) => ({ ...spin(m), x: -m.y - m.h, y: m.x }));
  }
  const dx = front.x - out[index].x,
    dy = front.y - out[index].y;
  return out.map((m) => ({ ...m, x: m.x + dx, y: m.y + dy }));
}
export class Builder {
  port?: number;
  lock(parent: Placement[]) {
    const ports = parent.filter((m) => m.part === 'airlock');
    return ports.find((m) => idOf(m) === this.port) ?? ports[0];
  }
  cam = new Camera();
  draft = new Draft();
  group = '';
  overlay = 'Deck';
  selected?: Placement;
  hovering?: Point;
  newHull = false;
  get current() {
    return this.draft.ghost ?? this.selected;
  }
  fit(parent: Placement[]) {
    const dims = bounds([...parent, ...this.draft.pieces]);
    this.cam.center = boxCenter(dims);
    this.cam.min = 5;
    this.cam.max = 112;
    this.cam.scale = clamp(
      Math.min((this.cam.width - 104) / (dims.w + 1), this.cam.height / (dims.h + 1.2)),
      5,
      78,
    );
  }
  select(parts: Palette, id: string, existing: Placement[]) {
    const p = this.lock(existing) ?? existing.at(-1);
    const candidate = blueprint(parts, id, p ? p.x + p.w : 0, p?.y ?? 0);
    const all = [...existing, ...this.draft.pieces];
    if (this.newHull && p && p.part === 'airlock' && !this.draft.pieces.length) {
      const at = frontOf(placement(p))[0];
      candidate.x = at.x;
      candidate.y = at.y;
      if (id === 'airlock') candidate.turn = (p.turn + 180) % 360;
      while (all.some((n) => overlap(candidate, n))) candidate.y++;
    } else {
      const attached = all
        .filter((m) =>
          this.newHull
            ? this.draft.pieces.includes(m) && (m.glyph === 'walkway' || m.glyph === 'lock')
            : m.glyph === 'walkway',
        )
        .flatMap((m) => [
          { ...candidate, x: m.x, y: m.y - candidate.h },
          { ...candidate, x: m.x, y: m.y + 1 },
          { ...candidate, x: m.x - candidate.w, y: m.y },
          { ...candidate, x: m.x + 1, y: m.y },
        ])
        .find((m) => !all.some((n) => overlap(m, n)));
      if (attached) Object.assign(candidate, attached);
      else while (all.some((n) => overlap(candidate, n))) candidate.x++;
    }
    this.draft.ghost = candidate;
    this.selected = undefined;
    const point = this.cam.project(boxCenter(candidate));
    if (point.x > this.cam.width - 24 || point.y > this.cam.height - 24 || point.x < 24 || point.y < 24)
      this.cam.center = boxCenter(candidate);
  }
  pick(at: Point, existing: Placement[]) {
    const cell = this.cam.world(at);
    return [...this.draft.pieces, ...existing].find((m) => contains(m, cell));
  }
  palette(parts: Palette) {
    const groups = [...new Set(parts.map((m) => m.group))];
    const category = this.group || groups[0];
    return `<aside class="palette">
    <span class="choice"><select name="group" aria-label="Module category">${groups.map((g) => `<option value="${esc(g)}" ${g === category ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></span>
    <div class="scroll" data-key="${esc(category)}">${parts
      .filter((m) => m.group === category)
      .map(
        (m) =>
          `<button data-do="part:${esc(m.id)}" class="${this.draft.ghost?.part === m.id ? 'active' : ''}">${badge(m.glyph)}<span>${esc(m.label)}<small>${m.w} × ${m.h}</small></span></button>`,
      )
      .join('')}</div></aside>`;
  }
  layout(parts: Palette, parent: Placement[], capacity: string, status = '') {
    const { draft: d } = this;
    const bill = totals(parts, d.ghost ? [...d.pieces, d.ghost] : d.pieces);
    const count = Object.values(bill).reduce((s, n) => s + n, 0);
    const report = inspectLayout(this.newHull ? d.pieces : [...parent, ...d.pieces]);
    const hint = report.conflicts.length
      ? 'Overlap'
      : report.gaps.length
        ? 'Gap in hull'
        : report.blocked.length
          ? 'Check paths'
          : !d.pieces.length
            ? 'Tap a module'
            : status || 'Connected';
    return `<div class="designer" data-key="builder">${this.palette(parts)}
    <section class="drydock">
      <div class="row buildbar"><div class="line">
      ${button('hull', this.newHull ? 'New hull' : 'Refit', undefined, 'plain')}
      <span class="cut">${count} unit${count === 1 ? '' : 's'} · ${status === 'Needs fixes' ? status : d.ghost ? 'Preview' : hint}<small class="room"> · ${esc(capacity)}</small></span></div>
      ${button('materials', 'Review', undefined, 'hot')}</div>
      <div class="grid-space">
        <div data-surface="builder" tabindex="0" role="application" aria-label="Ship grid. Tap to place. Arrows move, Enter selects." class="surface"></div>
        <div class="vertical">${tool('fit', 'Fit hull', 'fit')}${tool('overlay', this.overlay === 'Crew'?'Bot paths':this.overlay + ' layers', 'layers', this.overlay === 'Deck' ? '' : 'active')}</div>
        ${this.current ? `<div class="selected-tile">${esc(parts.find((m) => m.id === this.current?.part)?.label)} · ${this.current.w} × ${this.current.h}${d.ghost ? ' · Tap a cell' : ''}</div>` : ''}
      </div>
      <div class="tools">
      ${button('blueprints', 'Plans', 'save')}
      ${button('undo', 'Undo', 'undo', '', !d.undo.length)}
      ${button('redo', 'Redo', 'redo', '', !d.redo.length)}
      ${button('rotate', 'Rotate', 'rotate', '', !d.ghost && !d.pieces.includes(this.selected!))}
      ${button('erase', d.ghost ? 'Cancel' : 'Erase', d.ghost ? 'close' : 'clear', '', !d.ghost && !d.pieces.includes(this.selected!))}
      ${this.selected && parent.includes(this.selected) ? button('module', 'Inspect', 'inspect', 'go') : d.ghost ? button('place', 'Place', 'check', 'go') : button('zoom', 'Zoom', 'plus')}
      </div></section></div>`;
  }
  layers() {
    return tabs(
      'layer',
      { Deck: 'Deck', Crew: 'Bot paths', Power: 'Power', Access: 'Access' },
      this.overlay,
    );
  }
  draw(
    parent: Placement[],
    decoration: (piece: Placement, scale: number) => string,
    crew: string,
    queued: (p: Placement) => boolean = () => false,
  ) {
    const { cam, draft } = this,
      s = cam.scale;
    const offset = cam.project({ x: 0, y: 0 });
    const { ghost } = draft;
    const hovering = ghost && this.hovering ? this.cam.world(this.hovering) : ghost;
    const preview =
      ghost && hovering ? { ...ghost, x: Math.floor(hovering.x), y: Math.floor(hovering.y) } : undefined;
    const all = [...parent, ...draft.pieces];
    const report = inspectLayout(this.newHull ? draft.pieces : all);
    const draw = (m: Placement) => {
      const plan = draft.pieces.includes(m),
        pending = m === preview,
        dim = this.newHull && parent.includes(m);
      const p = cam.project(m),
        w = m.w * s,
        h = m.h * s;
      const problem =
        (report.blocked.includes(m) && this.overlay === 'Access') ||
        report.conflicts.includes(m) ||
        report.gaps.includes(m) ||
        (pending && all.some((n) => overlap(m, n))) ||
        (this.newHull && plan && parent.some((n) => overlap(m, n)));
      const stroke = problem ? red : pending || m === this.selected ? amber : plan ? cyan : '';
      return `<g data-module="${esc(m.part)}" data-cell="${m.x},${m.y},${m.turn}" data-stage="${dim ? 'parent' : pending ? 'preview' : plan ? 'plan' : queued(m) ? 'queued' : 'installed'}" transform="translate(${xy(p)})" opacity="${dim ? 0.45 : pending ? 0.84 : 1}">
        ${tile(m.glyph, 0, 0, w, h, m.turn)}
        ${!plan && !pending ? decoration(m, s) : ''}
        ${stroke ? `<rect width="${w}" height="${h}" rx="4" fill="${stroke}30" stroke-width="${pending ? 3.5 : 2.5}" stroke="${stroke}" stroke-dasharray="${plan ? '7 3' : 'none'}"/>` : ''}
        ${problem ? label({ x: w / 2, y: h / 2 + 5 }, '!', red, 21) : ''}
      </g>`;
    };
    const paths =
      this.overlay === 'Crew' || this.overlay === 'Access'
        ? report.edges
            .map(
              ([a, b]) =>
                `<path d="M${xy(cam.project(a))}L${xy(cam.project(b))}" stroke="#73ffcc" stroke-width="4" stroke-dasharray="7 4"/>`,
            )
            .join('')
        : '';
    return `<svg width="100%" height="100%" aria-hidden="true">
      <defs><pattern id="bf-grid" width="${s}" height="${s}" x="${offset.x}" y="${offset.y}" patternUnits="userSpaceOnUse"><path d="M0 ${s}V0H${s}" stroke="#3b6b99" stroke-width="1.3" fill="none"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#bf-grid)"/>
      ${all.map(draw).join('')}${paths}${crew}${preview ? draw(preview) : ''}</svg>`;
  }
}
