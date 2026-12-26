import {
  BLUEPRINTS,
  GRID_MIN,
  GRID_MAX,
  MODULES,
  bomOf,
  boundsOf,
  isProject,
  boxOf,
  materials,
  type Pose,
  type ModuleType,
  type OwnShipView,
  type Command,
  type View,
  type Placed,
  CELL,
  pivotOf,
  reachOf,
} from '../shared';
import {
  Plan,
  intended,
  layOver,
  recoverable,
  rotated,
  validate,
  mark,
  suggested,
  placed,
  type Kind,
  type Piece,
} from './plan';
import { skinFor, underbody, rim, doors } from './hull-skin';
import { Camera, clamp } from './gestures';
import { brush, dragGrid } from './manipulate';
import { surface, room, outline, readout, tint } from './cutaway';
import { brass, coral, box, line, mint, frost, lettering, deckFont } from './atlas';
import { button, icon, tool, esc } from './icons';
import { botText, contents } from './presentation';
import { paint } from './dom';
import { bill, budget, needs } from './parts';
import { DRAFT, readDesign, sameRooms, type Design } from './designs';
import { coverageOn, drawCoverage } from './coverage';
import { drawPaths, hasCutOff, pathsKey, pathsOn } from './paths';
import { botsLine, capacityOf, capacityPanel, cargoIn, fewBots, lowPower, meters, powerLine, thrustLine, thrustOf, type Capacity, type Making } from './capacity';
import { drawClearance, drawReach } from './reach';
import { effect, holds, operators, statRows } from './stats';
import { pathTo, thumbnail, tree } from './tree';

/** Folders of the parts list that are open. They stay open when the builder closes. */
const opened = new Set<string>();
/** Outside of a match nobody knows yet which parts the project will ask for. */
const HOME = { project: { variant: 0, bom: BLUEPRINTS[0] } };
/** What a room does, needs and withstands. Guns name what they do with steel, energy and operators at hand. */
export function facts(t: ModuleType, about = true) {
  const d = MODULES[t];
  const gun = 'weapon' in d && d.weapon!.damage > 0;
  return `<div class="line">${thumbnail(t)}<b class="does">${effect(t)}</b></div>
    ${about ? `<p>${esc(botText(d.about))}</p>` : ''}
    <dl class="stats">${statRows(t)
      .map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`)
      .join('')}</dl>
    ${gun ? '<small>DPS is damage a second with steel, energy and operators at hand.</small>' : ''}
    ${operators(t) || holds(t) ? '<small>Other bots carry energy and goods to it. They are not counted as operators.</small>' : ''}`;
}

export function initial(kind: Kind, s?: OwnShipView): Piece[] {
  if (kind === 'refit') return intended(s!);
  return [
    // Everything around two corridors, which is as cheap as it gets.
    { type: 'corridor', x: 0, y: 0, rot: 0 },
    { type: 'corridor', x: 1, y: 0, rot: 0 },
    { type: 'command', x: -1, y: -2, rot: 0 },
    { type: 'quarters', x: 1, y: -2, rot: 0 },
    { type: 'storage', x: -2, y: 1, rot: 0 },
    { type: 'reactor', x: 1, y: 1, rot: 0 },
    { type: 'airlock', x: 2, y: 0, rot: 0 },
    ...(kind !== 'station' ? [{ type: 'thruster' as const, x: -2, y: 0, rot: 2 as const }] : []),
  ];
}
const numbers = ({ bots, output, advised }: Capacity) => [bots, output, advised.bots, advised.power].join();
/** The real room behind a piece on the grid. */
const live = (p: Piece, ship?: OwnShipView) => (p.id === undefined ? undefined : ship?.modules[p.id]);

export class Editor {
  readonly cam = new Camera();
  readonly plan: Plan;

  private canvas: HTMLCanvasElement;
  private preview?: Piece[];
  private hover?: Piece;
  private tip = '';
  private hint = '';
  /** Picture of the part in the hand, for as long as it is not on the grid or a finger hides it. */
  private hand: HTMLElement;
  private choice?: Piece;
  private treeKey = '';
  private metersKey = '';
  private observer: ResizeObserver;
  private controller = new AbortController();
  private folded = false;
  info?: ModuleType;
  ghost?: Piece;
  pan = false;
  get pieces() {
    return this.plan.pieces;
  }
  get current() {
    return this.ghost ?? this.choice;
  }
  /** The ship that is edited or builds. A design outside of a match has none. */
  get ship() {
    return this.view?.ships[this.id] as OwnShipView | undefined;
  }
  constructor(
    private el: HTMLElement,
    private view: View | undefined,
    readonly id: number,
    readonly kind: Kind,
    private practice: boolean,
    private preferred?: Placed,
    /** What to work on when there is no match. */
    design?: Pick<Design, 'id' | 'name'> & Partial<Design>,
  ) {
    this.plan = new Plan(view ?? DRAFT + design!.id, id, kind, design?.pieces?.map(placed) ?? initial(kind, this.ship));
    if (design) this.plan.design = design.id;
    this.plan.name ||= design?.name ?? (kind === 'ship' ? 'Courier' : kind === 'station' ? 'Foundry' : this.ship!.name);
    el.innerHTML = `<div class="drydock"><header></header><aside class="tree"></aside><div class="drawing"><canvas tabindex="0" data-surface="builder" aria-label="Edit Ship. Drag rooms to move them or drag a part here."></canvas><div class="capacity"></div><div class="paths-key"></div><output></output></div><footer></footer><div class="in-hand" hidden></div></div>`;
    this.hand = el.querySelector('.in-hand')!;
    this.canvas = el.querySelector('canvas')!;
    const aside = el.querySelector<HTMLElement>('aside')!;
    dragGrid(this.canvas, aside, this.cam, this, this.controller.signal);
    this.observer = new ResizeObserver(() => this.camera());
    this.observer.observe(this.canvas);
    if (preferred) for (const key of pathTo(preferred.type)) opened.add(key);
    this.refresh(view);
    this.fit();
    if (preferred) this.pickPart(preferred.type, false);
  }
  close() {
    this.observer.disconnect();
    this.controller.abort();
    this.el.replaceChildren();
  }
  fit() {
    const { cam } = this;
    surface(this.canvas, cam);
    const { x, y, w, h } = boundsOf([...this.pieces, ...(this.ghost ? [this.ghost] : [])]);
    cam.min = 3;
    cam.max = 144;
    cam.scale = clamp(Math.min((cam.width - 24) / (w + 2), (cam.height - 32) / (h + 1.7)), 3, 82);
    cam.center = { x: x + w / 2, y: y + h / 2 + 0.3 };
    this.camera();
  }
  get issue() {
    const { plan, ship: s } = this;
    if (s && plan.stale(s)) return 'Hull changed. Reset the draft to get current rooms.';
    if (s && !s.still && this.kind === 'refit') return 'Stop this ship to apply changes.';
    const invalid = validate(this.pieces, this.kind, this.plan.original).problem;
    if (invalid) return invalid;
    const { move } = plan.change;
    for (const m of move) if (this.lock(m)) return this.lock(m);
    return '';
  }
  command(location?: Pose): Command | undefined {
    if (this.issue || this.ghost) return;
    if (this.kind !== 'refit')
      return (
        location && {
          type: 'buildShip',
          near: this.id,
          ...location,
          blueprint: { name: this.plan.name, modules: this.pieces.map(placed) },
        }
      );
    return {
      type: 'refit',
      ship: this.id,
      modules: this.pieces.map((m) => ({ ...placed(m), id: m.id ?? null })),
    };
  }
  lock(m: Piece) {
    const part = live(m, this.ship);
    return part && part.health < 100
      ? 'Repair to 100% before moving or rotating. Bots repair with replacement parts.'
      : '';
  }
  show(next?: Piece[], focus?: Piece, note = '', hint = '') {
    this.hint = hint;
    this.preview = next;
    this.hover = focus;
    this.tip = note;
    this.camera();
  }
  carry(p?: Piece, at?: { x: number; y: number }) {
    const { hand } = this;
    hand.hidden = !p;
    if (!p || !at) return;
    const { w, h } = MODULES[p.type];
    const s = clamp(this.cam.scale, 34 / Math.min(w, h), 150 / Math.max(w, h));
    if (hand.dataset.type !== p.type) {
      hand.dataset.type = p.type;
      hand.innerHTML = thumbnail(p.type);
    }
    // The picture is square, with the longer side of the part from edge to edge.
    hand.style.width = hand.style.height = Math.max(w, h) * s + 'px';
    const { left, top } = this.el.getBoundingClientRect();
    hand.style.transform = `translate(${at.x - left}px,${at.y - top}px) translate(-50%,-50%) rotate(${p.rot * 90}deg)`;
  }
  commit(next: Piece[], focus?: Piece, keepBrush = false) {
    if (keepBrush && next.length === this.pieces.length) {
      this.show(undefined, undefined, 'Paint empty cells along the hull.');
      return;
    }
    this.plan.edit(next);
    this.choice = focus;
    if (!keepBrush) this.ghost = undefined;
    this.show();
    this.refresh();
  }
  /** Puts a saved design on the grid. Undo brings back what was there. */
  load(d: Design) {
    const { plan } = this;
    plan.design = d.id;
    if (this.kind !== 'refit') plan.name = d.name;
    plan.edit(this.kind === 'refit' ? layOver(plan.original, d.pieces) : d.pieces.map(placed));
    this.choose();
    this.fit();
  }
  /** This work is now the saved design. */
  keep(d: Design) {
    const { plan } = this;
    plan.design = d.id;
    if (this.kind === 'design') {
      plan.name = d.name;
      plan.discard();
    } else plan.save();
    plan.saved = 'Saved as “' + d.name + '”';
    this.refresh();
  }
  /** Is there anything on the grid that the saved design does not have? */
  get unsaved() {
    const { plan } = this;
    const saved = plan.design === undefined ? undefined : readDesign(plan.design);
    return !saved || saved.name !== plan.name || !sameRooms(saved.pieces, plan.pieces);
  }
  choose(p?: Piece) {
    this.ghost = undefined;
    this.choice = p;
    this.pan = false;
    this.show();
    this.refresh();
  }
  pickPart(t: ModuleType, drag: boolean) {
    const piece = suggested(t, this.pieces, this.preferred?.type === t ? this.preferred : undefined);
    if (!drag) {
      this.choice = undefined;
      this.pan = false;
      this.ghost = piece;
      this.show();
      this.refresh();
      const p = this.cam.project(piece);
      if (
        p.x < 10 ||
        p.y < 10 ||
        p.x + boxOf(piece).w * this.cam.scale > this.cam.width ||
        p.y + boxOf(piece).h * this.cam.scale > this.cam.height
      )
        this.fit();
    }
    return piece;
  }
  act(key: string, arg: string) {
    const m = this.current;
    switch (key) {
      case 'fold':
        this.folded = !this.folded;
        break;
      case 'category':
      case 'family': {
        const folder = key + ':' + arg;
        if (!opened.delete(folder)) opened.add(folder);
        break;
      }
      case 'part':
        this.pickPart(arg as ModuleType, false);
        break;
      case 'pan':
        this.pan = !this.pan;
        this.ghost = this.choice = undefined;
        break;
      case 'clearTool':
        this.choose();
        break;
      case 'rotate':
        if (m) {
          if (this.lock(m)) {
            this.show(undefined, m, this.lock(m));
            return;
          }
          const next = rotated(m);
          if (this.ghost) this.ghost = next;
          else
            this.commit(
              this.pieces.map((p) => (p === m ? next : p)),
              next,
            );
        }
        break;
      case 'erase':
        if (this.choice) this.commit(this.pieces.filter((p) => p !== this.choice));
        break;
      case 'place':
        if (this.ghost) this.commit([...this.pieces, this.ghost], this.ghost);
        break;
      case 'undo':
      case 'redo':
        this.plan.history(key === 'undo');
        this.choose();
        break;
      case 'resetPlan':
        this.plan.discard();
        this.plan.pieces =
          (this.kind === 'design' ? readDesign(this.plan.design!)?.pieces.map(placed) : undefined) ?? initial(this.kind, this.ship);
        if (this.kind === 'design') this.plan.name = readDesign(this.plan.design!)?.name ?? this.plan.name;
        this.plan.original = this.kind === 'refit' ? this.pieces : [];
        this.plan.undo.length = this.plan.redo.length = 0;
        this.plan.saved = '';
        this.choose();
        this.fit();
        break;
      case 'fitGrid':
        this.fit();
        break;
      case 'inGrid':
      case 'outGrid':
        this.cam.zoom(key === 'inGrid' ? 1.35 : 1 / 1.35);
        break;
    }
    this.refresh();
    // Bring in what a folder holds, as far as there is space, but never lose the folder itself.
    if (opened.has(key + ':' + arg)) {
      const limb = this.el.querySelector(`[data-key="${key}:${arg}"]`);
      limb?.scrollIntoView({ block: 'nearest' });
      limb?.firstElementChild!.scrollIntoView({ block: 'nearest' });
    }
  }
  panel(t?: ModuleType) {
    const { view, plan } = this;
    const { project } = view ?? HOME;
    const data = t ? bomOf(t, project) : plan.cost(view ?? HOME);
    const d = validate(this.pieces, this.kind, this.plan.original).report;
    const has = capacityOf(this.pieces, this.making(this.pieces));
    const { move, remove } = plan.change;
    return (
      (t
        ? facts(t)
        : `<h3>${esc(plan.name)}</h3>
      <button type="button" class="row" data-do="capacity"><span><span class="${fewBots(has) ? 'gold' : ''}">${botsLine(has)}</span><br><span class="${lowPower(has) ? 'gold' : ''}">${powerLine(has)}</span></span>${icon('next')}</button>
      <dl class="stats"><dt>Size</dt><dd>${d.mass} mass · ${d.storage} storage</dd></dl>`) +
      (view
        ? bill(view, this.id, data, this.practice, budget(view, this.id, plan)[t ? 'spare' : 'funds']) +
          (t && plan.change.add.length ? '<p>The rooms you already put on the grid are taken off first.</p>' : '')
        : needs(data)) +
      (!view && (t ? isProject(t) : this.pieces.some((p) => isProject(p.type)))
        ? '<p>The warp modules take different parts in every match.</p>'
        : '') +
      (t || !(move.length + remove.length) ? '' : `<p>${move.length} moved at no cost · ${remove.length} removed.</p>`) +
      (t || !remove.length ? '' : `<p>Parts recovered · ${this.returns}<br>Parts and stock that won’t fit float beside the hull.</p>`) +
      (t ? '' : button('resetPlan', view ? 'Reset draft' : 'Undo all changes', 'clear', 'danger'))
    );
  }
  /** Bots, power and thrust of what is on the grid, in full. */
  capacity() {
    return capacityPanel(this.pieces, this.making(this.pieces), this.cargo());
  }
  /** Units aboard the ship that is changed here. A new ship and a blueprint have none. */
  private cargo() {
    const { ship } = this;
    return ship ? cargoIn(Object.values(ship.modules), ship.handling.mass) : undefined;
  }
  private making(list: readonly Piece[]): Making {
    return new Map(
      list.flatMap((p, i) => {
        const good = live(p, this.ship)?.fab?.good;
        return good ? [[i, good] as const] : [];
      }),
    );
  }
  get returns() {
    const { ship, view } = this;
    return ship && view ? contents(recoverable(ship, view.project, this.plan.change.remove)) : '';
  }
  get missing() {
    const { view } = this;
    if (!view) return 0;
    const { near, all } = budget(view, this.id, this.plan).funds;
    return materials(this.plan.cost(view), near, all).reduce((sum, r) => sum + r.missing, 0);
  }
  refresh(view = this.view, busy = false) {
    this.view = view;
    const { plan, ghost, current: m } = this,
      delta = plan.change;
    const changed = !!(delta.move.length || delta.add.length || delta.remove.length);
    const issue = this.issue;
    this.el.firstElementChild!.classList.toggle('folded', this.folded);
    const spare = view && budget(view, this.id, plan).spare;
    const treeKey = [...opened, ghost?.type, view?.project.variant, JSON.stringify(spare)].join('/');
    if (treeKey !== this.treeKey) {
      this.treeKey = treeKey;
      paint(this.el.querySelector('aside')!, tree(view ?? HOME, opened, ghost?.type, spare));
    }
    const missing = this.missing;
    const home = this.kind === 'design',
      unsaved = home && this.unsaved;
    paint(
      this.el.querySelector('header')!,
      `${tool('fold', this.folded ? 'Show parts' : 'Hide parts', 'layers')}
      <button type="button" data-do="paths" aria-pressed="${pathsOn()}" aria-label="Bot paths" title="Bot paths">${icon('paths')}</button>
      <button type="button" data-do="coverage" aria-pressed="${coverageOn()}" aria-label="Ranges and sight" title="Ranges and sight">${icon('coverage')}</button>
      <div class="grow cut"><b>${this.kind === 'refit' ? 'Edit Ship · ' + esc(this.ship!.name) : home ? esc(plan.name) : this.kind === 'ship' ? 'New ship' : 'New station'}</b><small>${esc(home && !unsaved ? 'Saved on this phone' : plan.saved || (home ? 'Not saved yet' : 'Drag parts to the grid'))}</small></div>
      ${button('materials', missing ? missing + ' missing' : 'Parts', 'cargo', missing ? 'warn' : '')}
      ${this.practice ? '' : tool('designs', home ? 'Name and blueprints' : 'My blueprints', 'design')}
      ${this.ship && !this.ship.still && this.kind === 'refit' ? button('stop', 'Stop', 'pause', 'danger') : ''}${button('leaveGrid', 'Back', 'back')}${
        home
          ? button('apply', 'Save', 'save', 'hot', !unsaved || !!ghost)
          : button('apply', this.kind === 'refit' ? 'Apply' : 'Position', 'check', 'hot', !!issue || !changed || !!ghost || busy)
      }`,
    );
    paint(
      this.el.querySelector('footer')!,
      `
      ${tool('undo', 'Undo', 'undo', '', !plan.undo.length)}${tool('redo', 'Redo', 'redo', '', !plan.redo.length)}
      ${tool('fitGrid', 'Fit hull', 'fit')}${tool('outGrid', 'Zoom out', 'minus')}${tool('inGrid', 'Zoom in', 'plus')}
      ${tool('pan', 'Pan', 'move', this.pan ? 'active' : '')}<span class="grow cut">${m ? esc(MODULES[m.type].name) : 'Drag to move'}</span>
      ${m ? tool('partInfo:' + m.type, 'Part info', 'info') + tool('rotate', 'Rotate', 'rotate') + (ghost ? (brush(ghost.type) ? button('clearTool', 'Done', 'check', 'go') : tool('clearTool', 'Cancel placement', 'close')) + button('place', 'Place', 'check', brush(ghost.type) ? '' : 'go') : tool('erase', 'Remove', 'clear', 'danger')) : ''}`,
    );
    this.camera();
  }
  camera() {
    const { cam, preview, ghost } = this;
    const c = surface(this.canvas, cam),
      s = cam.scale;
    const origin = cam.project({ x: 0, y: 0 });
    box(c, 0, 0, cam.width, cam.height, '#091d31');
    c.save();
    c.fillStyle = '#9ccbe2';
    c.font = deckFont(lettering.grid);
    c.textBaseline = 'top';
    for (let i = GRID_MIN; i <= GRID_MAX + 1; i++) {
      const major = i % 4 === 0;
      const color = i === 0 ? '#6396b7' : major ? '#355f80' : '#1c3b57';
      const x = origin.x + i * s,
        y = origin.y + i * s;
      line(c, color, 1, x, 0, x, cam.height);
      line(c, color, 1, 0, y, cam.width, y);
    }
    if (s >= 12)
      for (let i = GRID_MIN; i <= GRID_MAX + 1; i += 4) {
        const x = origin.x + i * s,
          y = origin.y + i * s;
        const mark = (a: number, b: number) => {
          c.lineWidth = 4;
          c.strokeStyle = '#091d31';
          c.strokeText(String(i), a, b);
          c.fillText(String(i), a, b);
        };
        line(c, '#8abed8', 2, x, 0, x, 6);
        line(c, '#8abed8', 2, 0, y, 6, y);
        if (x > 29 && x < cam.width - 26) mark(x + 4, 3);
        if (y > 16 && y < cam.height - 18) mark(6, y + 3);
      }
    c.restore();
    c.save();
    c.translate(origin.x, origin.y);

    c.globalAlpha = 1;
    const list = preview ?? (ghost ? [...this.pieces, ghost] : this.pieces);
    const { problem, warning: warn, marked, report } = validate(list, this.kind, this.plan.original);
    const shut = new Set(report.issues.flatMap((i) => (i.code === 'blockedFront' ? [list[i.at!]] : [])));
    const skin = skinFor(list);
    underbody(c, skin, s, frost);
    // What is being moved or chosen lies on top, also where rooms overlap.
    const front = this.hover ?? this.current;
    for (const p of front ? [...list.filter((m) => m !== front), ...list.filter((m) => m === front)] : list) {
      const part = live(p, this.ship);
      if (p === ghost || p === this.hover || (p.id !== undefined && !part)) c.globalAlpha = 0.68;
      room(c, p, s, part);
      c.globalAlpha = 1;
    }
    doors(c, skin, s);
    rim(c, skin, s);
    if (pathsOn()) drawPaths(c, skin, s);
    // A part in the hand counts already, so that what it changes is seen before it is placed.
    const making = this.making(list);
    const cargo = this.cargo();
    const key = JSON.stringify([list.map(placed), [...making], list.length > this.pieces.length, cargo]);
    if (key !== this.metersKey) {
      this.metersKey = key;
      const has = capacityOf(list, making);
      const held = list.length > this.pieces.length ? front?.type : undefined;
      const thrust = thrustOf(list, cargo);
      const same =
        !!held &&
        numbers(has) === numbers(capacityOf(this.pieces, making)) &&
        thrustLine(thrust) === thrustLine(thrustOf(this.pieces, cargo));
      paint(this.el.querySelector('.capacity')!, meters(has, thrust, same ? undefined : held));
    }
    paint(this.el.querySelector('.paths-key')!, pathsOn() ? pathsKey(hasCutOff(skin)) : '');
    for (const p of list) {
      const part = live(p, this.ship);
      if (part) readout(c, { ...part, ...placed(p) }, s, 0);
    }
    // What has to stay free, for the part in the hand and for every one with something in the way.
    for (const p of list) if (p === front || shut.has(p)) drawClearance(c, p, s, list);
    if (front && reachOf(front)) drawReach(c, front, s, MODULES[front.type].shield ? frost : brass);
    else if (coverageOn() && list.length) {
      const { x, y } = pivotOf(list);
      drawCoverage(c, list.map((p) => ({ ...live(p, this.ship), ...placed(p) })), { x: x / CELL, y: y / CELL }, s, 0);
    }
    for (const p of list) {
      const conflict = marked.has(mark(p));
      const selected = p === front;
      if (conflict || selected || (p.id === undefined ? this.view : this.ship?.ghosts[p.id])) {
        const color = conflict ? coral : selected ? brass : mint;
        outline(c, p, s, color, !selected && !conflict, list);
        if (conflict || selected) tint(c, p, s, color + (conflict && selected ? '70' : '30'), list);
      }
    }
    c.restore();
    this.hand.classList.toggle('bad', !!front && marked.has(mark(front)));
    const output = this.el.querySelector('output')!;
    const warning = this.tip || problem || (this.hint ? warn : this.issue || warn);
    output.classList.toggle('error', !!warning);
    // The text gives way to a part that is dragged to where it is.
    const { hover } = this;
    output.classList.toggle('high', !!hover && cam.project({ x: 0, y: hover.y + boxOf(hover).h }).y > cam.height - 44);
    output.textContent =
      warning ||
      this.hint ||
      (ghost
        ? brush(ghost.type)
          ? 'Drag to paint · Tap Done to finish'
          : 'Tap a cell or use Place'
        : this.pan
          ? 'Drag to pan'
          : 'Drag a room · Pinch to zoom');
    if (ghost) output.title = contents(bomOf(ghost.type, (this.view ?? HOME).project));
  }
}
