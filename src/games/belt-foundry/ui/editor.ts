import {
  BLUEPRINTS,
  COLONY_MODULES,
  PRICES,
  GRID_MIN,
  GRID_MAX,
  MODULES,
  isBuildableIn,
  hasBotBay,
  LAYOUT_WORDS,
  isOld,
  nowadays,
  MAX_BLUEPRINT,
  addStock,
  bomOf,
  boundsOf,
  isProject,
  boxOf,
  REASONS,
  materials,
  type GameMode,
  type Pose,
  type ModuleType,
  type OwnShipView,
  type Command,
  type View,
  type Placed,
  CELL,
  pivotOf,
  reachOf,
  playBy,
  RECIPE_LIST,
} from '../shared';
import {
  Plan,
  intended,
  guarding,
  layOver,
  recoverable,
  refusal,
  renew,
  rotated,
  validate,
  mark,
  shift,
  suggested,
  placed,
  touched,
  type Kind,
  type Piece,
  type Stroke,
} from './plan';
import { accommodation, supplyPlan } from './expedition/planning';
import { skinFor, underbody, rim, doors } from './hull-skin';
import { Camera, clamp, type Point } from './gestures';
import { brush, dragGrid } from './manipulate';
import { connectCorridors, disconnected } from './corridors';
import { surface, room, outline, readout, tint } from './cutaway';
import { brass, coral, box, line, mint, frost, lettering, deckFont } from './atlas';
import { button, icon, tool, esc } from './icons';
import { contents, moduleText, shortName } from './presentation';
import { paint } from './dom';
import { splitAction } from './action-group';
import { quoteShortcut } from './procurement';
import { bill, budget, deliveries, planBill, lacking, launchBill, launchNeeds, launchOf, needs, shortOf, type Funds, type Launch, type LaunchScope } from './parts';
import { DRAFT, freeName, readDesign, sameRooms, type Design } from './designs';
import { coverageButton, coverageMode, drawCoverage } from './coverage';
import { drawPaths, pathsKey, pathsOn } from './paths';
import { TripMeter } from './trip-meter';
import { botsLine, capacityOf, capacityPanel, cargoIn, fewBots, lowPower, meters, powerLine, turnAdvice, thrustLine, thrustOf, type Capacity, type Making } from './capacity';
import { drawClearance, drawReach } from './reach';
import { effect, holds, operators, statRows } from './stats';
import { foldersIn, pathTo, thumbnail, PartsTree } from './tree';

/** Folders of the parts list that are open. They stay open when the builder closes. */
const opened = new Set<string>();
/** Outside of a match nobody knows yet which parts the project will ask for. */
const HOME = { project: { variant: 0, bom: BLUEPRINTS[0], prices: PRICES, recipes: RECIPE_LIST } };
/** What a room does, needs and withstands. Guns name what they do with steel, energy and operators at hand. */
export function facts(t: ModuleType, about = true, mode: GameMode = 'warp') {
  const d = MODULES[t];
  const gun = 'weapon' in d && d.weapon!.damage > 0;
  const size = MODULES[nowadays(t)];
  return `<div class="line">${thumbnail(t)}<b class="does">${effect(t)}</b></div>
    ${about ? `<p>${esc(moduleText(t, mode))}</p>` : ''}
    ${d.storage && !isBuildableIn(mode, t) ? `<small>Existing ${d.w}×${d.h} storage keeps its cargo and can still be moved. Choose a different size for new rooms.</small>` : ''}
    ${isOld(t) && !d.storage ? `<small>This one still has its old size. New ones take ${size.w} by ${size.h} cells.</small>` : ''}
    <dl class="stats">${statRows(t)
      .map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`)
      .join('')}</dl>
    ${gun ? '<small>DPS is damage a second with steel, energy and operators at hand.</small>' : ''}
    ${operators(t) || holds(t) ? '<small>Other bots carry energy and goods to it. They are not counted as operators.</small>' : ''}`;
}

export function initial(kind: Kind, s?: OwnShipView, mode: GameMode = 'warp'): Piece[] {
  if (kind === 'refit') return intended(s!);
  return [
    // Everything around two corridors, which is as cheap as it gets.
    { type: 'corridor', x: 0, y: 0, rot: 0 },
    { type: 'corridor', x: 1, y: 0, rot: 0 },
    { type: 'command', x: -1, y: -2, rot: 0 },
    { type: 'quarters', x: 1, y: -2, rot: 0 },
    isBuildableIn(mode, 'smallStorage') ? { type: 'smallStorage', x: -1, y: 1, rot: 0 } : { type: 'storage', x: -2, y: 1, rot: 0 },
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
  /** Only the camera sees these extra tiles. Every edit, undo and live rebase
   * replaces the draft array, so an old proposal can never be approved. */
  private corridors?: { base: Piece[]; layout: Piece[]; tiles: Set<Piece> };
  get connecting() {
    return this.corridors?.base === this.pieces;
  }
  private preview?: Piece[];
  private hover?: Piece;
  private tip = '';
  private hint = '';
  /** Picture of the part in the hand, for as long as it is not on the grid or a finger hides it. */
  private hand: HTMLElement;
  /** Around the finger for as long as it paints. */
  private ring: HTMLElement;
  private holding: () => boolean;
  private choice?: Piece;
  private tree: PartsTree;
  private metersKey = '';
  private trip?: TripMeter;
  private observer: ResizeObserver;
  private controller = new AbortController();
  private folded = false;
  private keepOpen = false;
  private framed?: { x: number; y: number; scale: number };
  scope: LaunchScope = 'core';
  get purchaseScope() {
    return this.kind === 'ship' || this.kind === 'station' ? this.scope : undefined;
  }
  /** Match the shortcut to its visible bill, even if the last bill inspected had another scope. */
  get quoteScope() {
    return this.purchaseScope ? (this.short ? 'core' : 'whole') : undefined;
  }
  /** Leave repeated painting and explicit palette choices alone. */
  private giveSpace() {
    if (!this.practice && !this.keepOpen && this.el.clientWidth <= 740) this.folded = true;
  }
  /** Places that a stroke leaves out, or rooms that hold up the group. */
  private marks: readonly Piece[] = [];
  /** The box that is drawn, as two corners on the grid. */
  private drawn?: [Point, Point];
  /** Rooms that a drawn box or a moving group shows instead of the group. */
  private seen?: ReadonlySet<Piece>;
  /** A stroke or a connectivity check has its own feedback, even on an unfinished design. */
  private suppressWarnings = false;
  /** Something was laid with the chosen part. It waits for the next stroke and is not on the grid itself. */
  private laid = false;
  /** What is there to lay with, for as long as the design stays the same. */
  private purse?: { pieces: Piece[]; view: View; spare: Funds };
  /** The core of a new ship, for as long as the design stays the same. */
  private launch?: { pieces: Piece[]; core: Launch | null };
  info?: ModuleType;
  ghost?: Piece;
  pan = false;
  select = false;
  group: ReadonlySet<Piece> = new Set();
  get pieces() {
    return this.plan.pieces;
  }
  get current() {
    return this.ghost ?? this.choice;
  }
  /** What Delete takes away: the group, or the one room that was tapped. */
  private get chosen(): ReadonlySet<Piece> {
    return this.select ? this.group : new Set(this.choice && [this.choice]);
  }
  private readonly workshopMode?: GameMode;
  get mode() {
    return this.view?.mode ?? this.workshopMode;
  }
  /** The ship that is edited or builds. A design outside of a match has none. */
  get ship() {
    const ship = this.view?.ships[this.id];
    return ship?.own ? ship : undefined;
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
    this.plan = new Plan(view ?? DRAFT + design!.id, id, kind, design?.pieces?.map(placed) ?? initial(kind, this.ship, view?.mode));
    // Standalone copies of passenger ships need the living-room catalogue too.
    if (!view && this.plan.pieces.some((p) => COLONY_MODULES.includes(p.type))) this.workshopMode = 'colony';
    if (design) this.plan.design = design.id;
    this.plan.name ||= design?.name ?? (kind === 'ship'
      ? freeName('Courier', Object.values(view!.ships).filter(s => s.own).map(s => s.name))
      : kind === 'station' ? 'Foundry' : this.ship!.name);
    el.innerHTML = `<div class="drydock"><header></header><aside class="tree"></aside><div class="drawing"><canvas tabindex="0" data-surface="builder" aria-label="Edit Ship. Drag rooms to move them or drag a part here."></canvas><div class="capacity"></div><div class="paths-key"></div><output></output></div><footer></footer><div class="in-hand" hidden></div><i class="brush-ring" hidden></i></div>`;
    if (kind !== 'station') {
      const trip = document.createElement('div');
      trip.className = 'trip-time';
      trip.title = 'Placed modules and bots, no cargo. From rest to a full stop with the same heading in open space.';
      trip.innerHTML = '<span>1,000-cell trip (empty)</span> <b aria-live="polite"></b>';
      el.querySelector('.capacity')!.after(trip);
      this.trip = new TripMeter(trip.querySelector('b')!);
    }
    this.hand = el.querySelector('.in-hand')!;
    this.ring = el.querySelector('.brush-ring')!;
    this.canvas = el.querySelector('canvas')!;
    const aside = el.querySelector<HTMLElement>('aside')!;
    this.tree = new PartsTree(aside, opened);
    this.holding = dragGrid(this.canvas, aside, this.cam, this, this.controller.signal);
    this.observer = new ResizeObserver(() => {
      const { framed, cam } = this;
      // Rotation and restoring the viewport after a sheet can shrink the grid.
      // Preserve an intentional pan or zoom, including one mid-gesture.
      if (framed && !this.holding() && cam.scale === framed.scale && cam.center.x === framed.x && cam.center.y === framed.y)
        this.frameHull();
      this.camera();
    });
    this.observer.observe(this.canvas);
    if (preferred) for (const key of pathTo(preferred.type, foldersIn(this.mode ?? 'warp'))) opened.add(key);
    this.refresh(view);
    this.fit();
    if (preferred) this.pickPart(preferred.type, false);
  }
  close() {
    this.trip?.close();
    this.observer.disconnect();
    this.controller.abort();
    this.el.replaceChildren();
  }
  fit() {
    this.frameHull();
    this.camera();
  }
  private frameHull() {
    const { cam } = this;
    surface(this.canvas, cam);
    const { x, y, w, h } = boundsOf(this.connecting ? this.corridors!.layout : [...this.pieces, ...(this.ghost ? [this.ghost] : [])]);
    cam.min = 3;
    cam.max = 144;
    const hint = Math.min(38, cam.height * 0.25);
    cam.scale = clamp(Math.min((cam.width - 24) / (w + 2), (cam.height - hint - 12) / (h + 0.8)), 3, 82);
    cam.center = { x: x + w / 2, y: y + h / 2 + hint / (2 * cam.scale) };
    this.framed = { ...cam.center, scale: cam.scale };
  }
  /** What a new ship cannot work without. A ship that stands already has none to pay for. */
  private get core() {
    if (this.kind === 'refit') return null;
    if (this.launch?.pieces !== this.pieces) this.launch = { pieces: this.pieces, core: launchOf(this.pieces, (this.view ?? HOME).project) };
    return this.launch.core;
  }
  /** What the core still lacks in reach, in words. Nothing if the ship can be placed. */
  get short() {
    const { view, core } = this;
    const lack = view && core ? shortOf(view, this.id, core) : {};
    return Object.keys(lack).length ? contents(lack) : '';
  }
  get canScrap() {
    const s = this.ship;
    return this.kind === 'refit' && !!s && !this.view?.result && !this.connecting && !this.ghost &&
      !this.pieces.length && this.plan.touched && !this.plan.stale(s) && Object.keys(s.modules).length > 0;
  }
  get issue() {
    if (this.canScrap) return 'Empty draft. Undo or select Scrap ship.';
    const { plan, ship: s } = this;
    if (this.view && !s) return hasBotBay(this.pieces) ? 'Ship lost. This plan can only be saved as a blueprint.' : LAYOUT_WORDS.noQuarters;
    // Only while the hand is on something. It takes over the present rooms when it lets go.
    if (s && plan.stale(s)) return 'The ship just changed.';
    if (s?.launchBlocked && this.kind !== 'refit') return REASONS.launchSpeed;
    const { problem, warning } = this.draft;
    if (problem) return problem;
    if (this.view && this.kind !== 'refit' && this.pieces.length && !this.core) return warning || REASONS.coreApart;
    const { move } = plan.change;
    for (const m of move) if (this.lock(m)) return this.lock(m);
    return '';
  }
  /** Draft arrays are replaced by every edit, history step or live rebase.
   * Ghosts and corridor proposals never change the committed draft's warnings. */
  private checked?: { pieces: Piece[]; result: ReturnType<typeof validate> };
  private get draft() {
    if (this.checked?.pieces !== this.pieces)
      this.checked = { pieces: this.pieces, result: validate(this.pieces, this.kind, this.plan.original) };
    return this.checked.result;
  }
  command(location?: Pose): Command | undefined {
    if (this.connecting || this.issue || (this.ghost && !this.laid)) return;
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
    const invalidate = next && this.corridors;
    if (invalidate) this.corridors = undefined;
    this.setPreview(next, focus, note, hint);
    if (invalidate) this.refresh();
    else this.camera();
  }
  private setPreview(next?: Piece[], focus?: Piece, note = '', hint = '') {
    this.hint = hint;
    this.preview = next;
    this.hover = focus;
    this.tip = note;
    this.marks = [];
    this.drawn = this.seen = undefined;
    this.suppressWarnings = false;
  }
  /** How much a stroke lays, what that takes and what of it nobody owns yet. */
  private tally({ added, skipped, full }: Stroke) {
    const { view, plan, ghost } = this;
    const { type } = ghost!;
    const cost = bomOf(type, (view ?? HOME).project);
    const all = addStock({}, cost, added.length);
    if (view && (this.purse?.pieces !== plan.pieces || this.purse.view !== view))
      this.purse = { pieces: plan.pieces, view, spare: budget(view, this.id, plan).spare };
    const short = view ? lacking(all, this.purse!.spare).missing : [];
    return [
      `${added.length} × ${MODULES[type].name}`,
      added.length ? contents(all) : '',
      short.length ? 'Missing: ' + contents(Object.fromEntries(short)).replaceAll(' · ', ', ') : '',
      skipped.length ? skipped.length + ' left out' : '',
      full ? `${MAX_BLUEPRINT} rooms is the most` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  stroke(s: Stroke, end = false) {
    const text = this.tally(s);
    if (!end) {
      this.show(s.next, s.added.at(-1), '', text);
      this.suppressWarnings = true;
    } else if (s.added.length) {
      this.plan.edit(s.next);
      this.laid = true;
      this.show(undefined, undefined, '', text);
      this.refresh();
    } else
      this.show(
        undefined,
        undefined,
        s.full
          ? `A design can have ${MAX_BLUEPRINT} rooms at most.`
          : s.skipped.length
            ? refusal(this.pieces, s.skipped[0])
            : 'That is there already. Go on where it is empty.',
      );
    this.marks = s.skipped;
    this.camera();
  }
  toggle(p: Piece) {
    const group = new Set(this.group);
    if (!group.delete(p)) group.add(p);
    this.group = group;
    this.show();
    this.refresh();
  }
  frame(a: Point, b: Point, end = false) {
    const group = new Set([...this.group, ...touched(this.pieces, a, b)]);
    this.show();
    if (end) {
      this.group = group;
      this.refresh();
      return;
    }
    this.drawn = [a, b];
    this.seen = group;
    this.suppressWarnings = true;
    this.hint = group.size === 1 ? '1 room' : group.size + ' rooms';
    this.camera();
  }
  shiftBy(by: Point, end = false) {
    const { next, moved, problem, blockers } = shift(this.pieces, this.group, by, (p) => !!this.lock(p));
    const still = !by.x && !by.y;
    if (still || (end && problem)) {
      this.show(undefined, undefined, still ? '' : problem + ' Nothing was moved.');
      if (!still) this.marks = blockers;
      this.camera();
      return;
    }
    if (end) {
      this.plan.edit(next);
      this.group = moved;
      this.show();
      this.refresh();
      return;
    }
    // A room that has to be repaired first holds the whole group where it is.
    const stuck = blockers.some((p) => this.group.has(p));
    this.show(stuck ? undefined : next, undefined, problem, 'Let go to place them');
    if (!stuck) this.seen = moved;
    this.marks = blockers;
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
    // From the corner of the builder, which begins beside the camera of the phone.
    const { left, top } = hand.offsetParent!.getBoundingClientRect();
    hand.style.transform = `translate(${at.x - left}px,${at.y - top}px) translate(-50%,-50%) rotate(${p.rot * 90}deg)`;
  }
  arm(at?: Point) {
    const { ring } = this;
    ring.hidden = !at;
    if (!at) return;
    const { left, top } = ring.offsetParent!.getBoundingClientRect();
    ring.style.transform = `translate(${at.x - left}px,${at.y - top}px) translate(-50%,-50%)`;
  }
  commit(next: Piece[], focus?: Piece) {
    if (focus && next.length > this.pieces.length && !brush(focus.type)) this.giveSpace();
    this.plan.edit(next);
    this.choice = focus;
    this.ghost = undefined;
    this.show();
    this.refresh();
  }
  /** Loading a blueprint autosaves over the current grid, including a restored draft. */
  get hasDraft() {
    if (this.kind === 'refit') return this.plan.touched;
    if (sameRooms(this.pieces, initial(this.kind, this.ship, this.mode))) return false;
    const saved = this.plan.design && readDesign(this.plan.design);
    return !saved || !sameRooms(this.pieces, saved.pieces);
  }
  /** Puts a saved design on the grid. Undo brings back what was there. */
  load(d: Design) {
    const { plan } = this;
    const editing = this.kind === 'refit';
    plan.edit(editing ? layOver(plan.original, d.pieces) : d.pieces.map(placed), {
      design: d.id,
      name: editing ? plan.name : d.name,
    });
    this.giveSpace();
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
    return !saved || saved.name !== plan.name || !sameRooms(saved.pieces, renew(plan.pieces));
  }
  choose(p?: Piece) {
    this.setChoice(p);
    this.refresh();
  }
  private setChoice(p?: Piece) {
    this.corridors = undefined;
    this.ghost = undefined;
    this.choice = p;
    this.pan = this.select = false;
    this.group = new Set();
    this.setPreview();
  }
  pickPart(kind: ModuleType, drag: boolean) {
    if (this.connecting) this.choose();
    // From the page of a room with an old size as well. What is built now has the present one.
    const t = nowadays(kind);
    const piece = suggested(t, this.pieces, this.preferred?.type === t ? this.preferred : undefined);
    this.select = false;
    this.group = new Set();
    if (!drag) {
      this.choice = undefined;
      this.pan = false;
      this.laid = false;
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
  /** One step back or forth. The part to lay and the group stay in the hand. */
  private step(back: boolean) {
    const { pieces, group, select, ghost, laid } = this;
    this.plan.history(back);
    this.choose();
    const now = this.pieces;
    if (select) {
      this.select = true;
      // Moving keeps the order. After anything else only the rooms that are still the same count.
      const same = now.length === pieces.length && now.every((p, i) => p.type === pieces[i].type);
      this.group = new Set(same ? now.filter((_, i) => group.has(pieces[i])) : now.filter((p) => group.has(p)));
    } else if (ghost && laid) {
      this.ghost = ghost;
      this.laid = true;
    }
    this.show();
  }
  private connect() {
    if (this.holding()) return;
    this.follow();
    this.setChoice();
    const base = this.pieces;
    const { status, added, blocked, message } = connectCorridors(base, this.plan.original);
    if (status === 'connected') {
      this.suppressWarnings = true;
      this.hint = message;
    } else if (status === 'blocked') {
      this.tip = message;
      this.marks = blocked.map(i => base[i]);
    } else {
      this.corridors = { base, layout: [...base, ...added], tiles: new Set(added) };
      this.frameHull();
    }
    this.refresh();
  }
  private corridorBar(n: number, spare?: Funds) {
    const cost = addStock({}, bomOf('corridor', (this.view ?? HOME).project), n);
    const missing = spare && lacking(cost, spare).missing;
    const short = missing?.length ? ` · <span class="gold">${contents(Object.fromEntries(missing))} missing</span>` : '';
    return `${tool('fitGrid', 'Fit hull', 'fit')}${tool('outGrid', 'Zoom out', 'minus')}${tool('inGrid', 'Zoom in', 'plus')}
      <div class="corridor-bill" role="status"><b>Preview · ${n} ${n === 1 ? 'tile' : 'tiles'}</b>
      <small>${contents(cost)}${short}</small></div>
      ${button('cancelCorridors', 'Cancel', 'close')}${button('applyCorridors', 'Apply corridors', 'check', 'go')}`;
  }
  act(key: string, arg: string) {
    const m = this.current;
    switch (key) {
      case 'connect':
        return this.connect();
      case 'cancelCorridors':
        return this.choose();
      case 'applyCorridors':
        if (this.connecting && !this.holding() && !this.preview && !(this.ship && this.plan.stale(this.ship)))
          this.commit(this.corridors!.layout);
        return;
      case 'fold':
        this.folded = !this.folded;
        this.keepOpen = !this.folded;
        break;
      case 'category':
      case 'family':
        this.tree.toggle(key + ':' + arg);
        break;
      case 'part':
        this.pickPart(arg as ModuleType, false);
        break;
      case 'pan':
        this.pan = !this.pan;
        this.select = false;
        this.group = new Set();
        this.ghost = this.choice = undefined;
        break;
      case 'select':
        if (this.select) this.choose();
        else {
          // A room that was chosen before is the first of the group.
          const { choice } = this;
          this.choose();
          this.select = true;
          if (choice && this.pieces.includes(choice)) this.group = new Set([choice]);
        }
        break;
      case 'clearGroup':
        this.group = new Set();
        this.show();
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
          if (this.ghost) {
            // On the grid again, to show how it lies now.
            this.ghost = this.laid ? { ...suggested(m.type, this.pieces), rot: next.rot } : next;
            this.laid = false;
            this.show();
          } else
            this.commit(
              this.pieces.map((p) => (p === m ? next : p)),
              next,
            );
        }
        break;
      case 'erase': {
        const gone = this.chosen;
        this.group = new Set();
        if (gone.size) this.commit(this.pieces.filter((p) => !gone.has(p)));
        break;
      }
      case 'place':
        if (this.ghost) this.commit([...this.pieces, this.ghost], this.ghost);
        break;
      case 'undo':
      case 'redo':
        this.step(key === 'undo');
        break;
      case 'resetPlan':
        this.plan.discard();
        this.plan.pieces =
          (this.kind === 'design' ? readDesign(this.plan.design!)?.pieces.map(placed) : undefined) ??
          (this.kind === 'refit' && !this.ship ? this.plan.original : initial(this.kind, this.ship, this.view?.mode));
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
  }
  /** Installed rooms can be inspected even when the catalogue no longer offers them. */
  chooseButton(type: ModuleType) {
    const t = nowadays(type);
    if (isBuildableIn(this.mode ?? 'warp', t)) return button('use:' + t, 'Choose ' + MODULES[t].name, 'plus', 'go');
  }
  selection(type: ModuleType, selected: boolean) {
    const p = selected ? this.current : undefined;
    return { type, id: this.kind === 'refit' ? p?.id : undefined, included: !!p && this.pieces.includes(p) };
  }
  panel(t?: ModuleType, selected = false) {
    const { view, plan } = this;
    const room = t && this.selection(t, selected);
    const order = view && planBill(view, this.id, plan, room);
    const data = order?.cost ?? (t ? bomOf(t, HOME.project) : plan.cost(HOME));
    if (t && view && room && room.id !== undefined) {
      const g = this.ship?.ghosts[room.id];
      const m = this.ship?.modules[room.id];
      const status = g ? deliveries([g]) : deliveries([], [m?.repairing ?? {}]);
      return facts(t, true, this.mode) + (g || m?.lacks ? status + bill(view, this.id, data, order?.funds) : '<p>Already installed.</p>');
    }
    const d = this.draft.report;
    const has = capacityOf(this.pieces, this.making(this.pieces));
    const { move, remove } = plan.change;
    const about = `<h3>${esc(plan.name)}</h3>
      <button type="button" class="row" data-do="capacity"><span><span class="${fewBots(has) ? 'gold' : ''}">${botsLine(has)}</span><br><span class="${lowPower(has) ? 'gold' : ''}">${powerLine(has)}</span></span>${icon('next')}</button>
      <dl class="stats"><dt>Size</dt><dd>${d.mass} mass · ${d.storage} storage</dd></dl>`;
    const warp = !view && (t ? isProject(t) : this.pieces.some((p) => isProject(p.type)));
    const varies = warp ? '<p>The warp modules take different parts in every match.</p>' : '';
    if (!t && this.kind !== 'refit') {
      // What it takes to place it is what one comes here for.
      const list = view ? launchBill(view, this.id, this.core, data, order!.funds, this.scope) : launchNeeds(this.core, data);
      return list + varies + about + button('resetPlan', view ? 'Reset draft' : 'Undo all changes', 'clear', 'danger');
    }
    return (
      (t ? facts(t, true, this.mode) : about) +
      (view
        ? bill(view, this.id, data, order?.funds) +
          (!t && this.ship ? deliveries(plan.pieces.flatMap((p) => p.id !== undefined && this.ship!.ghosts[p.id] ? [this.ship!.ghosts[p.id]] : [])) : '') +
          (!t && plan.touched ? this.issue ? `<p class="gold">${esc(this.issue)}</p>` : '<p>Apply once to commit this draft. Bots finish connected rooms as supplies arrive.</p>' : '') +
          (t && plan.change.add.length ? '<p>The rooms you already put on the grid are taken off first.</p>' : '')
        : needs(data)) +
      varies +
      (t || !(move.length + remove.length) ? '' : `<p>${move.length} moved at no cost · ${remove.length} removed.</p>`) +
      (t || !remove.length ? '' : `<p>Parts recovered · ${this.returns}<br>Parts and stock that won’t fit float beside the hull.</p>`) +
      (t ? '' : button('resetPlan', 'Reset draft', 'clear', 'danger'))
    );
  }
  /** Bots, power and thrust of what is on the grid, in full. */
  capacity() {
    const supplies = this.mode === 'colony' ? supplyPlan(this.pieces) : '';
    return supplies + capacityPanel(this.pieces, this.making(this.pieces), this.cargo());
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
  /** The ship changed under the draft. Rooms that are chosen stay chosen, unless they are gone. */
  private follow() {
    const { plan, ship } = this;
    const kept = ship && !this.holding() && plan.follow(ship);
    if (!kept) return;
    const still = (p: Piece) => {
      const now = kept.get(p) ?? p;
      return plan.pieces.includes(now) ? [now] : [];
    };
    if (this.choice) this.choice = still(this.choice)[0];
    this.group = new Set([...this.group].flatMap(still));
    this.show();
  }
  refresh(view = this.view, busy = false) {
    this.view = view;
    playBy((view ?? HOME).project);
    this.follow();
    if (!this.connecting) this.corridors = undefined;
    const pending = this.corridors;
    this.trip?.update(this.pieces);
    const { plan, ghost, current: m } = this,
      delta = plan.change;
    const changed = !!(delta.move.length || delta.add.length || delta.remove.length);
    const issue = this.issue;
    this.el.firstElementChild!.classList.toggle('folded', this.folded);
    const spare = view && budget(view, this.id, plan).spare;
    this.tree.update(view ?? { ...HOME, mode: this.mode }, ghost?.type, spare);
    const split = this.draft.report.issues.some(disconnected);
    const missing = this.missing;
    const home = this.kind === 'design',
      unsaved = home && this.unsaved;
    const chosen = this.chosen.size;
    const core = !!this.purchaseScope && !!this.short;
    const quote = view && !pending && !this.canScrap && (core || missing)
      ? quoteShortcut(view, this.id, plan, this.quoteScope, busy) : '';
    const bill = button('materials', core ? 'Whole bill' : missing ? missing + ' missing' : 'Bill',
      'cargo', !core && missing ? 'warn' : '', !!pending);
    const apply = home
      ? button('apply', 'Save', 'save', 'hot', !!pending || !unsaved || !hasBotBay(this.pieces) || (!!ghost && !this.laid))
      : this.canScrap ? button('scrapShip', 'Scrap ship', 'clear', 'danger', busy)
      : button('apply', this.kind === 'refit' ? 'Apply' : core ? 'Core parts' : 'Position',
        core ? 'cargo' : 'check', core ? 'warn' : 'hot', !!pending || busy || (!core && (!!issue || !changed || (!!ghost && !this.laid))));
    const rooms = this.mode === 'colony' && accommodation(this.pieces);
    const advice = rooms ? rooms.beds + ' berths · Air for ' + rooms.air : '';
    const subtitle = pending ? 'Preview only' : home && !unsaved ? 'Saved on this phone' : plan.saved || advice || (home ? 'Not saved yet' : 'Drag parts to the grid');
    paint(
      this.el.querySelector('header')!,
      `<button type="button" data-do="fold" aria-label="${this.folded ? 'Show' : 'Hide'} parts" aria-expanded="${!this.folded}" title="Parts">${icon('layers')}</button>
      <button type="button" data-do="paths" aria-pressed="${pathsOn()}" aria-label="Bot paths" title="Bot paths">${icon('paths')}</button>
      ${tool('connect', split ? 'Connect corridors · Disconnected' : 'Connect corridors', 'connect',
        (pending ? 'active ' : '') + (split ? 'disconnected' : ''))}
      ${coverageButton()}
      <div class="grow cut"><b>${view && !this.ship ? 'Ship lost · ' + esc(plan.name) : this.kind === 'refit' ? 'Edit Ship · ' + esc(this.ship!.name) : home ? esc(plan.name) : this.kind === 'ship' ? 'New ship · ' + esc(plan.name) : 'New station'}</b><small class="cut${!pending && rooms && rooms.air < rooms.beds ? ' gold' : ''}">${esc(subtitle)}</small></div>
      ${splitAction('Construction parts', bill, core ? '' : quote)}
      ${this.practice ? '' : tool('designs', home ? 'Name and blueprints' : 'Blueprints', 'design', '', !!pending)}
      ${this.ship && (!this.ship.still || this.ship.launchBlocked) ? tool('stop', 'Stop ship', 'stop', 'danger') : ''}
      ${tool('leaveGrid', 'Back', 'back')}${splitAction('Placement core', apply, core ? quote : '')}`,
    );
    const about = m ? tool('partInfo:' + m.type, 'Part info', 'info') : '';
    const turn = m ? tool('rotate', 'Rotate', 'rotate') : '';
    const place = ghost && !this.laid ? button('place', 'Place', 'check', brush(ghost.type) ? '' : 'go') : '';
    // Delete stays far from Place and Done, where a quick second tap would hit it.
    paint(
      this.el.querySelector('footer')!,
      pending ? this.corridorBar(pending.tiles.size, spare) : `
      ${this.kind === 'refit' && plan.touched && !plan.undo.length ? tool('resetPlan', 'Reset draft', 'undo', 'danger') : tool('undo', 'Undo', 'undo', '', !plan.undo.length)}${tool('redo', 'Redo', 'redo', '', !plan.redo.length)}
      ${ghost ? '' : `<button type="button" data-do="erase" class="danger" aria-label="Delete${chosen > 1 ? ` ${chosen} rooms` : ''}" ${chosen ? '' : 'disabled'}>${icon('clear')}<span>Delete</span></button>`}
      ${tool('fitGrid', 'Fit hull', 'fit')}${tool('outGrid', 'Zoom out', 'minus')}${tool('inGrid', 'Zoom in', 'plus')}
      ${tool('pan', 'Pan', 'move', this.pan ? 'active' : '')}${this.select ? '' : tool('select', 'Select several', 'select')}
      ${!ghost ? about + turn : ''}<span class="grow">${m ? esc(shortName(MODULES[m.type])) : this.select ? chosen + ' selected' : this.pan ? 'Drag to pan' : 'Drag to move'}</span>
      ${this.select ? splitAction('Selection', button('select', 'Done', 'check', 'go'), tool('clearGroup', 'Select none', 'close', '', !chosen)) : ''}
      ${ghost ? (place ? (brush(ghost.type) ? button('clearTool', 'Done', 'check', 'go') : tool('clearTool', 'Cancel placement', 'close')) : '') +
        splitAction('Place ' + MODULES[ghost.type].name, place || button('clearTool', 'Done', 'check', 'go'), turn, about) : ''}`,
    );
    this.camera();
  }
  camera() {
    const { cam, preview } = this;
    // A part that already laid something is in the hand, not on the grid.
    const ghost = this.laid ? undefined : this.ghost;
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
    const pending = this.connecting ? this.corridors : undefined;
    const list = preview ?? pending?.layout ?? (ghost ? [...this.pieces, ghost] : this.pieces);
    const { problem, warning: warn, marked, report } = list === this.pieces ? this.draft : validate(list, this.kind, this.plan.original);
    const shut = new Set(report.issues.flatMap((i) => (i.code === 'blockedFront' ? [list[i.at!]] : [])));
    const skin = skinFor(list);
    underbody(c, skin, s, frost);
    // What is being moved or chosen lies on top, also where rooms overlap.
    const front = this.hover ?? (this.laid && this.ghost ? undefined : this.current);
    const chosen = this.seen ?? this.group;
    const above = (p: Piece) => +(p === front || chosen.has(p));
    for (const p of list.slice().sort((a, b) => above(a) - above(b))) {
      const part = live(p, this.ship);
      if (pending?.tiles.has(p)) c.globalAlpha = 0.45;
      else if (p === ghost || p === this.hover || (this.preview && chosen.has(p)) || (p.id !== undefined && !part)) c.globalAlpha = 0.68;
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
    paint(this.el.querySelector('.paths-key')!, pathsOn() ? pathsKey(skin) : '');
    for (const p of list) {
      const part = live(p, this.ship);
      if (part) readout(c, { ...part, ...placed(p) }, s, 0);
    }
    // What has to stay free, for the part in the hand and for every one with something in the way.
    const refused = new Set(this.marks.flatMap((m) => guarding(list, m)));
    for (const p of list) if (p === front || shut.has(p) || refused.has(p)) drawClearance(c, p, s, list);
    const coverage = coverageMode(false, front ?? undefined);
    if (front && reachOf(front)) drawReach(c, front, s);
    if (coverage && list.length) {
      const { x, y } = pivotOf(list);
      drawCoverage(c, list.map((p) => ({ ...live(p, this.ship), ...placed(p) })), { x: x / CELL, y: y / CELL }, s, 0, coverage);
    }
    for (const p of list) {
      if (pending?.tiles.has(p)) {
        tint(c, p, s, '#2acbff80', list);
        outline(c, p, s, '#b5f1ff', true, list);
        continue;
      }
      const conflict = marked.has(mark(p));
      const selected = p === front || chosen.has(p);
      if (conflict || selected || (p.id === undefined ? this.view : this.ship?.ghosts[p.id])) {
        const color = conflict ? coral : selected ? brass : mint;
        outline(c, p, s, color, !selected && !conflict, list);
        if (conflict || selected) tint(c, p, s, color + (conflict && selected ? '70' : '30'), list);
      }
    }
    for (const p of this.marks) {
      tint(c, p, s, coral + '55', list);
      outline(c, p, s, coral, true, list);
    }
    const around = (x: number, y: number, w: number, h: number, color: string, fill: string, gap: number) => {
      c.save();
      c.setLineDash([8, 5]);
      c.lineWidth = 2;
      c.strokeStyle = color;
      c.fillStyle = fill;
      c.fillRect(x * s - gap, y * s - gap, w * s + 2 * gap, h * s + 2 * gap);
      c.strokeRect(x * s - gap, y * s - gap, w * s + 2 * gap, h * s + 2 * gap);
      c.restore();
    };
    if (chosen.size > 1 && !this.drawn) {
      const { x, y, w, h } = boundsOf([...chosen]);
      around(x, y, w, h, brass, 'transparent', 5);
    }
    if (this.drawn) {
      const [a, b] = this.drawn;
      around(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y), frost, frost + '22', 0);
    }
    c.restore();
    this.hand.classList.toggle('bad', !!front && marked.has(mark(front)));
    const output = this.el.querySelector('output')!;
    const fault = report.bots ? problem : LAYOUT_WORDS.noQuarters;
    const slow = this.ship?.launchBlocked && this.kind !== 'refit' && !this.hover;
    const warning = this.tip || (slow ? REASONS.launchSpeed : '') || (this.suppressWarnings || pending ? '' : fault || (this.hint ? warn : this.issue || warn));
    const advice = this.suppressWarnings || pending ? '' : turnAdvice(report);
    const short = pending || warning || this.hint || this.current || this.select ? '' : this.short;
    output.classList.toggle('error', !!warning);
    // The text gives way to a part that is dragged to where it is.
    const { hover } = this;
    output.classList.toggle('high', !!hover && cam.project({ x: 0, y: hover.y + boxOf(hover).h }).y > cam.height - 44);
    output.textContent =
      warning ||
      (pending && 'Move a room, then tap Connect again') ||
      this.hint ||
      (ghost
        ? brush(ghost.type)
          ? 'Tap to lay one · Hold, then drag to paint'
          : 'Tap to place · Hold, then drag for several'
        : this.ghost
          ? 'Hold, then drag to lay more · Done to finish'
          : this.select
            ? this.group.size
              ? 'Drag a selected room to move all of them'
              : 'Tap rooms or draw a box around them'
            : short
              ? 'To place it, bots still need ' + short.replaceAll(' · ', ', ')
              : advice ? 'Flight advice · ' + advice : this.pan
                ? 'Drag to pan'
                : 'Drag a room · Pinch to zoom');
    if (ghost) output.title = contents(bomOf(ghost.type, (this.view ?? HOME).project));
  }
}
