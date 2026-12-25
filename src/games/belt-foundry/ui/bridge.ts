import { helm } from './controls';
import { Designs } from './designs';
import { goals, Lesson } from './lesson';
import { fitBelt, world } from './world';
import { Live, buildSummary, construction } from './match';
import { GOOD_INFO, type BeltSession, type View, toRadians, inspect, STARTER } from '../shared';
import { movement, poses, piece, placement, displayTime, words, contents } from './presentation';
import { Builder, blueprint, totals, alongside } from './builder';
import { stockForBuild } from './parts';
import { Flight, type Target } from './flight';
import { Exchange, good } from './exchange';
import { paint } from './dom';
import { type Placement, Draft, inspectLayout, saveSketch, sketches, spin } from './draft';
import { bindSurface, type Gesture, local, type Point, type Pointers } from './gestures';
import { esc, icon, button, fmt, tool } from './icons';
import { badge, tileDefs } from './tiles';
import { miniature, label } from './scene';
import { step, stepper, tabs, meter } from './widgets';
import { help } from './home';
import { sample } from './fixture';
import { present, board, batches, idOf, preview as quotePreview, type Display } from './presentation';
import { energyText, energyTile, workers, logistics, recipe } from './inspection';

const split = (s: string) => {
  const i = s.indexOf(':');
  return i === -1 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
};
const tips = [
  'Tap an asteroid',
  'Plot a mining approach',
  'Approach the exchange station',
  'Preview an unload in Cargo',
  'Review a sell order',
  'Plan a refit and review materials',
];
const titles: Record<string, string> = {
  menu: 'Flight menu',
  digits: 'Enter value',
  alerts: 'Alerts',
  race: 'Project race',
  contact: 'Target module',
  fleet: 'Fleet',
  find: 'Resources',
  cargo: 'Cargo & depot',
  jobs: 'Bot priorities',
  route: 'Waypoints',
  overlay: 'Blueprint layers',
  module: 'Module',
  materials: 'Materials',
  parts: 'Review missing parts',
  blueprints: 'Blueprints',
  portfolio: 'Portfolio',
  transfer: 'Transfer',
  hull: 'Construction',
  guide: 'Flight school',
  recipe: 'Production chain',
  notes: 'Practice plan',
  systems: 'Ship systems',
  help: 'How to play',
};
export class Bridge {
  flight = new Flight();
  build = new Builder();
  market = new Exchange();
  view: View;
  data: Display;
  live?: Live;
  private siteStatus(piece: Placement, size: number) {
    const m = this.ship.own.modules[idOf(piece)];
    if (!m) return '';
    const w = size * piece.w,
      h = size * piece.h;
    const progress = m.site?.progress ?? m.health;
    if (!m.site && progress === 100 && m.on) return '';
    const color = m.built ? '#ff9c7c' : '#ffd868';
    return `<rect width="${w}" height="${h}" fill="#05172c77" stroke="${color}" stroke-dasharray="3 3"/>
      <rect y="${h - 4}" width="${(w * progress) / 100}" height="4" fill="${color}"/>
      ${w >= 25 ? label({ x: w / 2, y: h / 2 + 5 }, m.on || m.site ? progress + '%' : 'Off', color, Math.min(15, w * 0.39)) : ''}`;
  }
  get bay() {
    return board(
      this.ship.own,
      this.live && !this.live.session.pause
        ? this.live.session.poses.time(performance.now())
        : this.view.tick,
    );
  }
  routes = new Map<string, Target[]>();
  page = 'map';
  panel = '';
  tip = 0;
  completed = 0;
  partner?: { name: string; completed: number };
  share?: (n: number) => void;
  started = Date.now();
  elapsed = 0;
  hiddenTips = false;

  get done() {
    return tips.filter((_, i) => this.completed & (1 << i)).length;
  }
  get peerProgress() {
    return tips.filter((_, i) => (this.partner?.completed ?? 0) & (1 << i)).length;
  }
  lesson = 0;
  preset = 'Industrial';
  priorities = new Map<string, number>();
  job = '';
  cargo = '';
  load = false;
  amount = 1;
  retain = 0;
  info = '';
  product = 'Steel';
  notes: string[] = [];
  designs?: Designs;
  private get invalid() {
    return (
      this.live &&
      this.page === 'build' &&
      this.data.ships.length &&
      this.draft.pieces.length &&
      !construction(this).valid
    );
  }
  private builders = new Map<string, Builder>();
  private issue() {
    if (this.live) return [this.live.issue, 'jobs'];
    const all = this.build.newHull ? this.draft.pieces : [...this.ship.blocks, ...this.draft.pieces];
    const r = inspectLayout(all);
    if (r.conflicts.length || r.gaps.length || r.blocked.length) return ['Hull access', 'layer:Access'];
    if (this.used >= this.ship.cap) return ['Storage full', 'cargo'];
    if (!this.space) return ['Depot full', 'portfolio'];
    if (this.draft.pieces.length) {
      const shortage = Object.entries(totals(this.data.parts, this.draft.pieces)).find(
        ([id, n]) => n > (this.ship.hold[id] ?? 0),
      );
      if (shortage) return ['Need ' + this.short(shortage[0])?.label, 'materials'];
    }
    return ['Miner needs power', 'layer:Power'];
  }
  private observer: ResizeObserver;
  private stage: HTMLElement;
  private surface?: HTMLElement;
  private pointers?: Pointers;
  private maps = new Set<string>();
  private timer?: number;
  private paused = false;
  private actionFocus?: HTMLElement;
  private dragging = false;
  private graph = '';
  get ship() {
    return this.flight.selected(this.data.ships);
  }
  get used() {
    return Object.values(this.ship.hold).reduce((a, b) => a + b, 0);
  }
  get deposited() {
    return this.data.instruments.reduce((a, b) => a + b.stock, 0);
  }
  get space() {
    return this.data.cap - this.deposited - this.data.incoming;
  }
  get screen() {
    return this.page === 'map' ? this.flight : this.build;
  }
  get cam() {
    return this.screen.cam;
  }
  get draft() {
    return this.build.draft;
  }
  lessonState?: Lesson;
  get guide() {
    if (this.lessonState) return this.hiddenTips ? '' : this.lessonState.hint;
    return this.hiddenTips ? '' : (tips[this.tip] ?? 'Practice complete · View results');
  }
  constructor(
    readonly el: HTMLElement,
    signal: AbortSignal,
    readonly exit: () => void,
    public status = 'Demo',
    session?: BeltSession,
  ) {
    this.view = session?.view ?? sample;
    this.data = present(this.view);
    if (session) {
      this.live = new Live(this, session, signal);
      this.lessonState = new Lesson(this.view);
      this.hiddenTips = this.lessonState.hidden;
    }
    this.flight.ship = this.data.ships[0]?.key ?? '';
    if (session) {
      this.designs = new Designs(this.view);
      const last = this.designs.last();
      if (last && this.data.ships.some((s) => s.key === last)) this.flight.ship = last;
      this.build = this.designs.open(this.flight.ship, this.data.parts);
    }
    this.info = 'Sample data · Plan routes, refits and orders. No simulation or fills.';
    el.innerHTML =
      tileDefs() +
      '<main class="console"><header class="hud"></header><div class="stage"><div class="view"></div><div class="panels"></div><div class="toast" role="status"></div></div></main>';
    this.stage = el.querySelector('.stage')!;
    this.observer = new ResizeObserver(() => this.resize());
    signal.addEventListener(
      'abort',
      () => {
        this.observer.disconnect();
        clearTimeout(this.timer);
      },
      { once: true },
    );
    el.addEventListener(
      'click',
      (e) => {
        const b = (e.target as Element).closest<HTMLElement>('[data-do]');
        if (!b || b.closest('button:disabled')) return;
        const [key, arg] = split(b.dataset.do!);
        if (key === 'inc' || key === 'dec') {
          step(el, key, arg);
          return;
        }
        if (!this.panel) this.actionFocus = b;
        this.run(key, arg);
      },
      { signal },
    );
    el.addEventListener('input', (e) => this.input(e.target as HTMLInputElement), { signal });
    el.addEventListener('keydown', (e) => this.keyboard(e), { signal });
    el.addEventListener('pointerdown', (e) => this.drag(e), { signal });
    if (session) {
      let frame = 0,
        previous = 0,
        lastView = 0;
      const draw = (now: number) => {
        if (signal.aborted) return;
        if (!document.hidden && now - previous >= 32) {
          if (session.view !== this.view && now - lastView > 150) {
            this.refresh();
            lastView = now;
          } else if (
            this.surface &&
            !session.pause &&
            (this.page === 'build'
              ? this.ship?.own.robots.total > this.ship?.own.robots.idle
              : this.data.ships.some((s) => s.own.route.length) ||
                this.data.sites.some((s) => s.deposit.live && (s.deposit.vx || s.deposit.vy)) ||
                Object.keys(this.view.me.outside).length ||
                Object.values(this.view.ships).some((s) => !s.own))
          )
            this.draw();
          previous = now;
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
      const off = session.subscribe((reason) => {
        if (reason === 'pause' || reason === 'link' || reason === 'saved' || reason === 'receipt')
          this.refresh();
      });
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(frame);
          off();
        },
        { once: true },
      );
      this.refresh();
    } else this.render();
  }
  refresh() {
    const live = this.live;
    if (!live || live.signal.aborted) return;
    const session = live.session;
    const view = session.view;
    if (!view) return;
    const old = this.view;
    this.view = view;
    this.data = present(view);
    if (this.lessonState) {
      this.lessonState.update(view, old);
      if (session.pause) this.lessonState.interrupt(session.pause.reason);
      this.completed = this.lessonState.completed;
      this.tip = this.lessonState.next;
    }
    const { flight: f, build: b } = this;
    this.status = session.mode === 'solo' ? 'Solo' : session.link.state;
    this.info = 'Match time ' + displayTime(view.tick);
    if (!this.data.ships.some((s) => s.key === f.ship)) {
      this.choose(this.data.ships[0]?.key ?? '');
      this.panel = 'fleet';
    }
    if (!this.data.ships.length) {
      this.panel = 'menu';
      this.render();
      return;
    }
    if (b.selected && !b.draft.pieces.includes(b.selected)) {
      b.selected = this.ship.blocks.find((m) => m.part === b.selected?.part && idOf(m) === idOf(b.selected!));
      if (!b.selected && this.panel === 'module') this.panel = '';
    }
    if (!this.ship.own.docked.includes(Number(live.target))) live.target = 'depot';
    f.group = f.group.filter((k) => {
      const h = view.ships[+k];
      return h?.own && helm(h).flight;
    });
    if (this.panel === 'contact' && !live.contact?.sync(view, live.ship)) {
      this.panel = 'fleet';
      live.contact = undefined;
      this.toast('Contact lost.');
    }
    if (
      (f.mode === 'move' && !helm(this.ship.own).flight) ||
      (f.mode === 'formation' && f.group.length < 2)
    ) {
      this.pointers?.cancel();
      f.mode = 'pan';
      f.queue = false;
      f.ghost = undefined;
    }
    this.routes = new Map(
      this.data.ships.map((s) => [
        s.key,
        s.own.route.map((p) => ({ x: p.x, y: p.y, angle: toRadians(p.heading) })),
      ]),
    );
    // A peer, countdown or reconnect can change this without a local button press.
    if (this.paused && !session.pause && this.panel === 'menu') this.panel = '';
    if ((session.pause && !this.paused) || (view.result && !old.result)) this.panel = 'menu';
    if (session.pause || view.result) {
      if (this.pointers?.active) this.pointers.cancel();
      f.mode = 'pan';
      f.queue = false;
    }
    this.paused = !!session.pause;
    this.render();
  }
  toast(msg: string) {
    const t = this.stage.querySelector<HTMLElement>('.toast')!;
    t.textContent = msg;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (t.textContent = ''), 2900);
  }
  render() {
    if (this.page === 'build' && !this.dragging) this.designs?.remember(this.flight.ship, this.build);
    const { data: d, market: m } = this;
    if (this.live && !d.ships.length) {
      paint(this.el.querySelector('.hud')!, button('menu', 'Menu', 'menu'));
      this.observer.disconnect();
      this.surface = undefined;
      this.stage.querySelector('.panels')!.replaceChildren();
      this.stage.querySelector<HTMLElement>('.view')!.inert = false;
      paint(
        this.stage.querySelector('.view')!,
        `<section class="scroll stack pad" style="height:100%"><h2>No active hull</h2><p>Check the project standings or leave the race.</p>${this.live.project()}${this.live.mission()}</section>`,
      );
      return;
    }
    const urgent =
      !this.live ||
      !!this.live.latest ||
      !!this.live.session.pause ||
      this.ship.own.work.some((w) => !!w.blocked) ||
      Object.keys(this.ship.own.shortage).length > 0 ||
      ['noEnergy', 'noThrust', 'noCommand'].includes(this.ship.own.activity);
    const nav = (key: string, name: string, glyph: 'map' | 'build' | 'trade') =>
      button('page:' + key, name, glyph, this.page === key ? 'active' : '');
    paint(
      this.el.querySelector('.hud')!,
      `<nav aria-label="Game views">${nav('map', 'Map', 'map')}${nav('build', 'Build', 'build')}${nav('exchange', 'Exchange', 'trade')}</nav>
      <div class="grow"></div>
      ${button('portfolio', fmt(d.cash), 'cash', 'credits')}
      ${button('race', d.stages[0] + '/3', 'project', 'project')}
      ${button('alerts', urgent ? this.issue()[0] : 'Alerts', urgent ? 'alert' : 'bell', urgent ? 'alert urgent' : 'alert routine')}
      <span data-state="${esc(this.status)}" class="signal ${this.status === 'Solo' ? 'local' : ''}">${this.status === 'Solo' ? '' : icon('link')}${esc(this.status)}</span>${tool('menu', 'Menu', 'menu')}`,
    );
    const content =
      this.page === 'map'
        ? this.flight.layout(d.ships, d.sites, this.routes, this.guide)
        : this.page === 'build'
          ? this.build.layout(
              d.parts,
              this.ship.blocks,
              this.used + '/' + this.ship.cap,
              this.invalid ? 'Needs fixes' : this.designs?.status(this.build),
            )
          : m.html(d.instruments, d.cash, this.space, this.orders(true), !!this.live?.busy);
    const view = this.stage.querySelector<HTMLElement>('.view')!;
    paint(view, content);
    const surface = view.querySelector<HTMLElement>('[data-surface]') ?? undefined;
    if (this.surface !== surface) {
      this.observer.disconnect();
      this.surface = surface;
      if (this.pointers?.active) this.pointers.cancel();
      this.pointers = undefined;
      if (surface) {
        this.pointers = bindSurface(
          surface,
          this.cam,
          () => this.mode(),
          () => {
            this.flight.follow = false;
            this.draw();
          },
          (a, b) => this.preview(a, b),
          (mode, a, b) => this.commitGesture(mode, a, b),
        );
        this.observer.observe(surface);
        this.resize();
      }
    }
    this.reserveControls();
    this.draw();
    view.inert = !!this.panel;
    const parent = this.stage.querySelector<HTMLElement>('.panels')!;
    const previous = parent.firstElementChild?.getAttribute('data-key');
    const sheetTitle =
      this.panel === 'digits'
        ? { qty: 'Quantity', budget: 'Total budget', price: m.resting ? 'Limit price' : m.buy ? 'Cap' : 'Floor', trigger: 'Trigger' }[
            m.field
          ]
        : this.live && this.panel === 'guide'
          ? 'First delivery'
          : titles[this.panel];
    const panel = this.panel ? this.panelHtml() : '';
    const { body, footer } = typeof panel === 'string' ? { body: panel, footer: '' } : panel;
    paint(
      parent,
      !this.panel
        ? ''
        : `<div class="shade" data-key="${esc(this.panel)}">
      <section class="sheet" role="dialog" aria-label="${esc(sheetTitle)}">
        <div class="row"><h2>${esc(sheetTitle)}</h2>${this.panel === 'digits' ? `<output class="gold" aria-live="polite">${esc(m.digits) || '0'}</output>` : ''}${tool('close', 'Close', 'close', 'plain')}</div>
        <div class="scroll stack" data-key="${this.panel === 'jobs' ? esc(this.job) : this.panel === 'parts' && this.live?.review?.submitted ? 'receipts' : this.panel}">${body}</div>
        ${footer ? '<div class="actions confirm-bar">' + footer + '</div>' : ''}
      </section></div>`,
    );
    if (this.panel && previous !== this.panel) parent.querySelector('button')?.focus({ preventScroll: true });
    if (!this.panel && previous) this.actionFocus?.focus({ preventScroll: true });
    const sheet = parent.querySelector('.shade') as HTMLElement | null;
    if (sheet)
      sheet.onclick = (e) => {
        if (e.target === sheet) this.run('close', '');
      };
  }
  // Measure controls only on layout changes, outside the animation loop.
  private reserveControls() {
    if (!this.surface || this.page !== 'map') return;
    const rect = this.surface.getBoundingClientRect();
    this.flight.obscured = Array.from(this.stage.querySelectorAll('.vertical,.tip')).map((node) => {
      const b = node.getBoundingClientRect();
      return {
        p: { x: b.left - rect.left + b.width / 2, y: b.top - rect.top + b.height / 2 },
        w: b.width / 2 + 6,
        h: b.height / 2 + 4,
      };
    });
  }
  private resize() {
    const s = this.surface;
    if (!s) return;
    const cam = this.cam;
    if (this.pointers?.active && (s.clientWidth !== cam.width || s.clientHeight !== cam.height))
      this.pointers.cancel();
    this.reserveControls();
    const before = cam.width / cam.height;
    cam.width = s.clientWidth;
    cam.height = s.clientHeight;
    if (cam.width < 1 || cam.height < 1) return;
    if (!this.maps.has(this.page) || Math.abs(before - cam.width / cam.height) > 0.75) {
      this.fit();
      this.maps.add(this.page);
    }
    this.draw();
  }
  fit(overview = false) {
    if (this.page === 'build') this.build.fit(this.ship.blocks);
    else if (this.live) {
      fitBelt(this.flight, this.view, overview);
      if (!overview && this.ship) this.flight.cam.center = { x: this.ship.x, y: this.ship.y };
    } else this.flight.fit({ x: 400, y: 166 }, 825, 355);
  }
  draw() {
    if (!this.surface || !this.ship) return;
    const { ships, station, sites } = this.data;
    if (this.live) {
      poses(this.data, this.live.session, performance.now());
      if (this.flight.follow && !this.pointers?.active)
        this.flight.cam.center = { x: this.ship.x, y: this.ship.y };
    }
    const { overlay, cam } = this.build;
    const bay = this.bay;
    const graph =
      this.page === 'map'
        ? this.flight.draw(ships, sites, station, this.routes, (scene) => {
            world(scene, this.view, this.live?.session, this.live?.ship);
          })
        : this.build.draw(
            this.ship.blocks,
            (piece, size) =>
              overlay === 'Power' ? energyTile(piece, size, bay.buffers) : this.siteStatus(piece, size),
            ['Crew', 'Deck'].includes(overlay)
              ? workers(
                  cam,
                  bay.crew,
                  this.el.classList.contains('calm') || matchMedia('(prefers-reduced-motion:reduce)').matches,
                )
              : '',
            (piece) => this.ship.own.modules[idOf(piece)]?.built === false,
          );
    if (this.graph !== graph || !this.surface.firstElementChild) {
      this.surface.innerHTML = graph;
      this.graph = graph;
    }
  }
  mode(): Gesture {
    if (this.page === 'map') return this.flight.mode === 'pan' ? 'pan' : 'order';
    return this.draft.ghost ? 'place' : 'pan';
  }
  preview(a?: Point, b?: Point) {
    this.flight.ghost = a && b ? [a, b] : undefined;
    this.build.hovering = b;
    const hint = this.stage.querySelector('[data-pose]');
    if (hint) hint.textContent = this.flight.poseHint();
    this.draw();
  }
  commitGesture(mode: Gesture, a: Point, b: Point) {
    const f = this.flight;
    if (this.panel || mode !== this.mode() || this.live?.session.pause) return;
    if (mode === 'order') {
      const destinations = f.destinations(a, b, this.data.ships);
      if (f.mode === 'formation' && Math.hypot(b.x - a.x, b.y - a.y) < 15) {
        this.toast('Drag a line to space the ships.');
        return;
      }
      if (this.live) void this.live.send(movement(destinations, f.queue));
      else for (const d of destinations) this.route(d.key, d.point);
      if (!f.queue) f.mode = 'pan';
    } else if (mode === 'place') {
      const err = this.draft.place(this.cam.world(b), this.ship.blocks);
      if (err) this.toast(err);
    } else if (this.page === 'map') {
      const key = f.scene?.pick(a);
      if (this.data.ships.some((s) => s.key === key)) {
        this.choose(key!);
        this.advance(0);
      } else if (key?.startsWith('r') && this.live) {
        this.live.action('contact', key.slice(1));
      } else {
        f.target = key ?? '';
        if (key && key !== 'depot') this.advance(0);
      }
    } else {
      const m = this.build.pick(a, this.ship.blocks);
      this.build.selected = m;
      if (m && this.ship.blocks.includes(m)) this.panel = 'module';
    }
    this.render();
  }
  route(key: string, point: Target) {
    const old = this.flight.queue ? (this.routes.get(key) ?? []) : [];
    if (old.length >= 12) {
      this.toast('This plan already has 12 stops.');
      return;
    }
    this.routes.set(key, [...old, point]);
  }
  private drag(e: PointerEvent) {
    const button = (e.target as Element).closest<HTMLElement>('[data-do^="part:"]');
    if (!button || e.button !== 0 || this.dragging) return;
    const id = split(button.dataset.do!)[1];
    const s = this.surface!;
    button.setPointerCapture(e.pointerId);
    const inside = (p: Point) => p.x > 0 && p.y > 0 && p.x < s.clientWidth && p.y < s.clientHeight;
    button.onpointermove = (event) => {
      if (!button.hasPointerCapture(event.pointerId)) return;
      const p = local(s, event);
      if (!this.dragging && inside(p)) {
        this.dragging = true;
        this.build.select(this.data.parts, id, this.ship.blocks);
      }
      if (this.dragging) this.preview(p, p);
    };
    const stop = (event: PointerEvent) => {
      button.onpointermove = button.onpointerup = button.onpointercancel = null;
      if (!this.dragging) return;
      this.dragging = false;
      this.el.addEventListener('click', (ev) => ev.stopImmediatePropagation(), {
        capture: true,
        once: true,
        signal: AbortSignal.timeout(80),
      });
      this.preview();
      const p = local(s, event);
      if (event.type === 'pointerup' && inside(p)) this.commitGesture('place', p, p);
      else {
        this.draft.ghost = undefined;
        this.render();
      }
    };
    button.onpointerup = button.onpointercancel = stop;
  }
  private keyboard(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      this.run(this.panel ? 'close' : 'browse', '');
      return;
    }
    if (this.panel === 'digits' && /^[0-9.]$|^Backspace$/.test(e.key)) {
      e.preventDefault();
      this.run('digit', e.key === 'Backspace' ? 'back' : e.key);
      return;
    }
    if (!this.surface || e.target !== this.surface) return;
    const cam = this.cam;
    const delta = 45;
    const pan = (x: number, y: number) => (cam.center = cam.world({ x: p.x + x, y: p.y + y }));
    const p = { x: cam.width / 2, y: cam.height / 2 };
    if (e.key === 'ArrowUp') pan(0, -delta);
    else if (e.key === 'ArrowDown') pan(0, delta);
    else if (e.key === 'ArrowLeft') pan(-delta, 0);
    else if (e.key === 'ArrowRight') pan(delta, 0);
    else if (e.key === 'Enter') {
      this.commitGesture(this.mode(), p, p);
      return;
    } else if (e.key === '+' || e.key === '-') cam.zoom(e.key === '+' ? 1.3 : 0.77);
    else return;
    e.preventDefault();
    this.draw();
    this.surface.insertAdjacentHTML('beforeend', '<i class="key"></i>');
  }
  private input(t: HTMLInputElement) {
    this.live?.input(t);
    const { market: m } = this;
    switch (t.name) {
      case 'qty':
      case 'price':
      case 'trigger':
        m[t.name] = t.valueAsNumber;
        break;
      case 'kind':
        m.kind = t.value as typeof m.kind;
        break;
      case 'group':
        this.build.group = t.value;
        break;
      case 'blueprint':
        this.draft.name = t.value;
        this.designs?.remember(this.flight.ship, this.build);
        return;
      case 'amount':
      case 'retain':
        this[t.name] = t.valueAsNumber;
        break;
      default:
        return;
    }
    this.render();
  }
  advance(i: number) {
    if (this.live || this.tip !== i) return;
    this.completed |= 1 << i;
    this.tip = tips.findIndex((_, k) => !(this.completed & (1 << k)));
    this.share?.(this.completed);
    if (this.tip < 0) {
      this.elapsed += Date.now() - this.started;
      this.started = 0;
      this.panel = 'guide';
    } else if (!this.hiddenTips && this.page !== 'map') this.toast(tips[this.tip]);
  }
  choose(key: string) {
    if (this.flight.ship !== key) {
      this.builders.set(this.flight.ship, this.build);
      this.build = this.builders.get(key) ?? this.designs?.open(key, this.data.parts) ?? new Builder();
      if (key) this.designs?.select(key);
      this.maps.delete('build');
    }
    this.flight.ship = key;
    this.flight.target = '';
  }
  private short(id: string) {
    return this.data.instruments.find((i) => i.id === id);
  }
  private orders(quick = false) {
    const item = this.market.item(this.data.instruments);
    const available = item.stock - item.locked;
    const pickup =
      this.live && quick && available > 0
        ? button('pickup:' + item.id, 'Collect ' + available + ' ' + GOOD_INFO[item.id].ticker, 'cargo', 'go')
        : '';
    return (
      pickup +
      (this.live ? '' : button('notes', 'Practice plan · ' + this.notes.length, 'save')) +
      (this.data.orders
        .map(
          (row, i) =>
            `<div class="row rule">${esc(row.description)}${['open', 'waiting'].includes(row.state) ? button('cancel:' + (this.live ? row.id : i), 'Cancel') : ''}</div>`,
        )
        .join('') || '<p>No open orders</p>')
    );
  }
  private panelHtml(): string | { body: string; footer: string } {
    const { data: d, flight: f, ship: s, build: b, draft } = this;
    const routes = this.routes.get(s.key) ?? [];
    const storage = `<div class="row"><span>Depot · ${this.deposited} + ${d.incoming} incoming</span><span>${this.space} / ${d.cap} free</span></div>${meter(this.deposited + d.incoming, d.cap, 'Depot')}`;
    switch (this.panel) {
      case 'digits':
        return this.market.keypad();
      case 'menu':
        if (this.live) return this.live.mission();
        return `<p>${esc(this.info)}</p>
        ${button('notes', 'Practice plan · ' + this.notes.length, 'save')}
        ${button('guide', 'Flight school', 'bot')}${button('help', 'How to play', 'help')}
        ${button('motion', this.el.classList.contains('calm') ? 'Use system motion' : 'Reduce motion', 'layers')}
        ${button('save', 'Save plan', 'save', 'go')}${button('exit', 'Back to title', 'back')}`;
      case 'alerts':
        if (this.live) return this.live.alerts();
        return `${button(this.issue()[1], this.ship.name + ' · ' + this.issue()[0], 'alert', 'go')}
        ${button('systems', 'Energy and bots', 'power')}<p>${esc(this.info)}</p>${this.guide ? button('guide', this.guide, 'help') : ''}
        ${this.space === 0 ? button('cargo', 'Depot full · Collect stock', 'alert') : ''}
        ${this.used >= s.cap ? button('depot', 'Storage full · Find depot', 'cargo') : ''}
        ${draft.pieces.length ? button('materials', 'Check refit materials', 'build') : ''}${button('jobs', 'Bot priorities', 'jobs')}`;
      case 'help':
        return help(this.lesson, 'close');
      case 'recipe':
        return recipe(d, batches, this.product);
      case 'systems':
        return logistics(this.bay);
      case 'notes':
        return `<p>These are practice instructions only. They do not move goods, reserve credits or submit orders.</p>
        ${this.notes.length ? this.notes.map((line, i) => `<div class="row rule"><span>${esc(line)}</span>${tool('drop:' + i, 'Remove instruction ' + (i + 1), 'clear')}</div>`).join('') : '<p>No instructions yet. Plan a transfer or review an exchange order.</p>'}
        ${button('save', 'Save plan', 'save', 'go')}`;
      case 'guide':
        if (this.lessonState)
          return `<h3>First delivery · ${this.done}/6</h3>${meter(this.done, 6, 'First delivery')}
          <p>${esc(this.lessonState.summary)}</p>
          ${goals.map((t, i) => button('guideStep:' + i, i + 1 + '. ' + t, this.completed & (1 << i) ? 'check' : 'next', i === this.tip ? 'active' : '')).join('')}
          ${button('skip', 'Dismiss tips')}`;
        return `<div class="row"><h3>${this.done === 6 ? 'Practice complete' : 'Practice steps'}</h3><strong>${this.done} / 6</strong></div>
        ${meter(this.done, 6, 'Practice')}
        ${this.partner ? `<div class="row">${esc(this.partner.name)}<span data-partner>${this.peerProgress} / 6</span></div>${meter(this.peerProgress, 6, 'Partner')}` : ''}
        <p>${this.done === 6 ? 'Finished in ' + Math.floor(this.elapsed / 1000) + ' seconds. Your practice plan stays on this phone.' : 'Choose a step to practice. The sample stock stays fixed.'}</p>
        ${tips.map((t, i) => button('guideStep:' + i, i + 1 + '. ' + t, this.completed & (1 << i) ? 'check' : 'next', i === this.tip ? 'active' : '')).join('')}
        ${button('skip', 'Dismiss tips')}`;
      case 'race':
        return `<p>Power all three modules on the same connected hull to win. A stationary base qualifies.</p>
        ${this.live ? this.live.project() : d.companies.map((c, i) => `<div class="row"><span>${esc(c)}</span><span>${d.stages[i]} / 3</span></div>${meter(d.stages[i], 3, c)}`).join('')}
        <h3>Shared blueprint</h3>
        ${d.parts
          .filter((p) => p.group === 'Project')
          .map(
            (p) =>
              `<div class="line">${badge(p.glyph)}<span class="grow">${esc(p.label)}<br><small>${Object.entries(
                p.bill,
              )
                .map(([k, v]) => v + ' ' + esc(this.short(k)?.label))
                .join(', ')}</small></span>${button('plan:' + p.id, 'Plan')}</div>`,
          )
          .join('')}`;
      case 'contact':
        return this.live?.contact?.panel(this.view, +s.key, this.live.busy) ?? '';
      case 'fleet':
        return `${this.live?.combat() ?? ''}${d.ships
          .map(
            (
              ship,
            ) => `<div class="line"><button class="grow ${s === ship ? 'active' : ''}" data-do="ship:${ship.key}">${miniature(ship.blocks)}${esc(ship.name)}</button>
        ${button('group:' + ship.key, f.group.includes(ship.key) ? 'Grouped' : 'Group', 'group', f.group.includes(ship.key) ? 'active' : '', !!this.live && !helm(ship.own).flight)}</div>`,
          )
          .join('')}
        <div class="actions">${button('formation', 'Formation', 'group', 'go', f.group.length < 2)}${button('ungroup', 'Ungroup')}</div>
        <p>Group ships, then drag a line for their final positions.</p>${button('route', 'Waypoints', 'route')}${this.live?.fleet() ?? ''}`;
      case 'route':
        return `${routes.length ? routes.map((p, i) => `<div class="row rule"><b>${i + 1}</b> ${s.own.route[i] ? words(s.own.route[i].kind) + ' · ' + displayTime(s.own.route[i].eta) + ' to stop' : fmt(p.x) + ', ' + fmt(p.y)} <span>${p.angle === undefined ? 'Auto' : fmt((p.angle * 180) / Math.PI) + '°'}</span></div>`).join('') : '<p>No waypoints</p>'}
        <div class="actions">${button('pop', 'Undo', 'undo', '', !routes.length)}${button('clear', 'Clear', 'clear', '', !routes.length)}${button('move', 'Move', 'move', 'hot', !!this.live && !helm(s.own).flight)}</div>`;
      case 'find':
        return d.sites
          .map((site) =>
            button(
              'site:' + site.key,
              site.label +
                ' · ' +
                (site.deposit.kind === 'asteroid' ? site.qty + ' units' : contents(site.deposit.stock)) +
                (!site.deposit.live
                  ? ' · Last seen ' + displayTime(site.deposit.seen)
                  : site.deposit.leaves !== null
                    ? ' · Leaves ' + displayTime(site.deposit.leaves)
                    : ''),
              'mine',
            ),
          )
          .join('');
      case 'portfolio':
        return `<div class="row"><strong>${d.cash} cr available</strong><span>${d.escrow} in escrow</span></div>${storage}
        ${button('cargo', 'Transfer goods', 'cargo')}<h3>My orders</h3>${this.orders()}${this.live?.account() ?? ''}<h3>News</h3>${d.news.map((news) => '<p>' + esc(news) + '</p>').join('')}`;
      case 'cargo':
        return `<div class="row"><h3>${esc(s.name)}</h3><span>Storage room ${this.used} / ${s.cap}</span></div>${meter(this.used, s.cap, 'Storage room')}${storage}

        ${this.live?.transfers() ?? button('approach', 'Approach depot', 'move', 'go')}
        <div class="row"><small>Item</small><small>Storage room · Depot · Held</small></div>
        ${d.instruments
          .filter((i) => i.stock || s.hold[i.id] || this.live)
          .map(
            (i) =>
              `<button class="row" data-do="cargoItem:${esc(i.id)}"><span class="line">${good(i)} ${esc(i.label)}</span><span>${s.hold[i.id] ?? 0} · ${i.stock} · ${i.locked} ${icon('next')}</span></button>`,
          )
          .join('')}`;
      case 'transfer': {
        const i = this.short(this.cargo)!;
        const { available, space } = this.live?.amount(i.id) ?? {
          available: this.load ? i.stock - i.locked : (s.hold[i.id] ?? 0),
          space: this.load ? s.cap - this.used : this.space,
        };
        const max = Math.max(0, Math.min(available - this.retain, space));
        const valid =
          Number.isSafeInteger(this.amount) &&
          Number.isSafeInteger(this.retain) &&
          this.retain >= 0 &&
          this.amount > 0 &&
          this.amount <= max;
        const partner = this.live && this.live.target !== 'depot';
        const waiting = this.live && !partner && !s.own.depotInReach;
        return {
          body: `<div class="row"><span class="line">${good(i)}<b>${esc(i.label)}</b></span><small>${available} available · ${space} free</small></div>
        ${tabs('direction', { unload: partner ? 'Send to ship' : 'Unload to depot', load: 'Collect to ship' }, this.load ? 'load' : 'unload')}
        <div class="row">Units ${stepper('amount', 'Units', this.amount, 1, Math.max(1, max))}</div>
        <small class="${waiting ? 'gold' : 'mint'}">${waiting ? 'Bots start when the ship reaches the depot.' : 'Bots need a clear airlock.'}</small>
        <div class="row">Keep at source ${stepper('retain', 'Keep at source', this.retain, 0, available)}</div>
        ${this.live?.stockRules(i.id) ?? ''}${button('tradeItem', 'View market', 'trade')}`,
          footer:
            button('maximum', 'Max ' + max, undefined, '', !max) +
            button(
              'transfer',
              this.live
                ? (waiting ? 'Queue ' : 'Transfer ') +
                    (valid ? this.amount + ' ' + GOOD_INFO[i.id].ticker : 'transfer')
                : 'Plan transfer',
              'cargo',
              'go',
              !valid || !!this.live?.busy,
            ),
        };
      }
      case 'jobs': {
        if (this.live) return this.live.jobs();
        const keys = ['Production', 'Unload', 'Energy', 'Repair', 'Combat'];
        return `<div class="row"><h3>${esc(s.name)} · Bot priorities</h3>${button('systems', '2 busy · 2 idle', 'bot')}</div>
          ${tabs('preset', { Industrial: 'Industrial', Trading: 'Trading', Combat: 'Combat' }, this.preset)}
          ${keys.map((k, i) => `<button class="row ${this.job === k ? 'active' : ''}" data-do="job:${k}"><span>${k}</span><b>${this.priorities.get(k) ?? this.defaults()[i]} / 9</b></button>`).join('')}
          ${this.job ? this.priority(this.job) : ''}<p>Higher numbers go first. Emergency repairs take precedence. A module setting overrides its category.</p>
          ${button('page:build', 'Inspect a module', 'build')}`;
      }
      case 'module': {
        if (this.live) return this.live.module();
        const selected = b.selected;
        if (!selected) return '';
        const p = d.parts.find((p) => p.id === selected.part)!;
        const id = p.label + ' · ' + selected.x + ', ' + selected.y;
        return `<div class="line">${badge(p.glyph)}<h3>${esc(id)}</h3></div>
          ${energyText(this.bay.buffers.get(idOf(selected)))}
          <p>${inspectLayout(s.blocks).blocked.includes(selected) ? 'Check corridor access' : 'Connected to the walkway'}</p>
          ${this.priority(id)}${button('layer:Crew', 'Bot paths', 'bot')}`;
      }
      case 'overlay':
        return `${b.layers()}<p>Check the walkway to the airlock. Red marks a gap or blocked access. Dashes show planned modules.</p>${logistics(this.bay)}`;
      case 'hull': {
        const locks = s.blocks.filter((m) => m.part === 'airlock' && s.own.modules[idOf(m)]?.built);
        return `${button('refit', 'Refit ' + s.name, 'build', !b.newHull ? 'active' : '')}
        <h3>Build alongside</h3>
        ${locks.length ? '<p>Choose the parent airlock. Bots cross at this port until the new hull can launch.</p>' : '<p>Finish an airlock on the parent first.</p>'}
        <div class="wrap">${locks.map((m) => button('port:' + idOf(m), ['Right', 'Bottom', 'Left', 'Top'][m.turn / 90] + ' · ' + m.x + ', ' + m.y, 'link', m === b.lock(s.blocks) ? 'active' : '')).join('')}</div>
        ${button('alongside', 'Start with one airlock', 'ship', '', !locks.length)}
        ${button('starter', 'Use Prospector layout', 'ship', 'go', !locks.length)}
        ${button('sister', 'Copy ' + s.name, 'layers', '', !locks.length)}
        <small>Changing the layout replaces your draft. Save a blueprint to keep it.</small>
        ${button('blueprints', 'Blueprints', 'save')}`;
      }
      case 'parts':
        return this.live?.review?.html() ?? '';
      case 'materials': {
        const bill = totals(d.parts, draft.pieces);
        const report = inspectLayout(b.newHull ? draft.pieces : [...s.blocks, ...draft.pieces]);
        const paired = draft.pieces.some(
          (m) =>
            m.glyph === 'lock' &&
            s.blocks.some((n) => n.glyph === 'lock' && Math.abs(m.x - n.x) + Math.abs(m.y - n.y) === 1),
        );
        const review = buildSummary(this);
        const stock =
          this.live?.parts() ??
          Object.entries(bill).map(([id, n]) => stockForBuild(this.view, s.own, this.short(id)!.id, n, true));
        const queueNeeds = this.live?.parts(true).some((p) => p.buy);
        const buyParts =
          this.live && stock.some((p) => p.buy)
            ? button('reviewParts', 'Review missing parts', undefined, 'go')
            : '';
        const queued = Object.values(s.own.modules).filter((m) => !m.built).length;
        return {
          footer: buyParts + review.action,
          body: `<h3>${draft.pieces.length ? draft.pieces.length + ' planned · ' + (b.newHull ? 'New hull' : 'Refit') : esc(s.name) + ' · ' + words(s.own.activity)}</h3>
        ${draft.pieces.length && this.designs ? '<small>' + this.designs.status(b) + ' · Leave any time. Queueing spends no credits.</small>' : ''}
        ${queued ? '<div class="row"><b class="gold">Queued · ' + queued + ' under construction</b>' + (queueNeeds ? button('reviewParts:queued', draft.pieces.length ? 'Review queue' : 'Review missing parts', 'trade') : '') + '</div>' : ''}
        ${review.summary}
        ${this.live?.shortages() ?? ''}
        ${!this.live && b.newHull && !paired ? '<p role="alert">Place an airlock alongside the parent port.</p>' : ''}
        ${report.gaps.length || report.blocked.length || report.conflicts.length ? `<div role="alert">Gaps ${report.gaps.length} · Overlaps ${report.conflicts.length} · No access ${report.blocked.length}</div>${button('layer:Access', 'Trace gaps', 'layers')}` : ''}
        ${
          draft.pieces.length
            ? `<div class="bill headings"><span>Item</span><span>Needed</span><span>Available</span><span>Owned</span><span>Missing</span></div>
        ${stock
          .map(({ good: id, needed, available, owned, missing, depot, linked, inbound, open, buy, take }) => {
            const i = this.short(id)!;
            const est = quotePreview(i.book, true, buy);
            const info = [
              depot ? depot + ' depot' + (take && s.own.depotInReach ? ' · Bots fetch on queue' : '') : '',
              linked ? linked + ' linked' : '',
              inbound ? inbound + ' inbound' : '',
              open ? open + ' on order' : '',
              buy ? 'Asks cover ' + est.size + '/' + buy + ' for ' + fmt(est.cost) + ' cr' : '',
            ]
              .filter(Boolean)
              .join(' · ');
            const action = buy
              ? button('short:' + id, 'Buy ' + buy, undefined, 'go')
              : missing && open
                ? button('portfolio', 'Orders')
                : take && !s.own.depotInReach
                  ? button((this.live ? 'takePart:' : 'cargoItem:') + id, 'Collect ' + take)
                  : '';
            return `<div class="part-row"><div class="bill" data-good="${id}"><button class="plain" data-do="recipe:${id}">${esc(i.label)}</button><b>${needed}</b><b>${available}</b><b>${owned}</b><b class="${missing ? 'gold' : 'mint'}">${missing}</b></div>
          ${info || action ? `<div class="row"><small>${info}</small>${action}</div>` : ''}</div>`;
          })
          .join('')}
        <small>Available counts verified access only. Owned includes free stock and incoming transfers. Linked access may be unconfirmed.</small>`
            : '<p>Choose a part, then tap a free cell. Touch an existing module to inspect it.</p>'
        }
        <div class="actions">${button('cargo', 'Cargo', 'cargo')}${button('blueprints', 'Blueprints', 'save')}</div>`,
        };
      }
      case 'blueprints': {
        let saved = '';
        try {
          saved = sketches()
            .map((item, i) => button('load:' + i, item.name + ' · ' + item.plan.length + ' parts', 'layers'))
            .join('');
        } catch {
          saved = '<p>Storage unavailable</p>';
        }
        return `<input name="blueprint" value="${esc(draft.name)}" maxlength="24" placeholder="Blueprint name" aria-label="Blueprint name">
        ${button('saveSketch', 'Save planned modules', 'save', 'go', !draft.pieces.length)}
        <h3>Load a copy</h3>${saved || '<p>No saved blueprints yet.</p>'}`;
      }
      default:
        return '';
    }
  }
  defaults() {
    return this.preset === 'Trading'
      ? [4, 9, 6, 5, 3]
      : this.preset === 'Combat'
        ? [3, 4, 8, 8, 9]
        : [7, 5, 6, 5, 3];
  }
  priority(job: string, value = this.priorities.get(job)) {
    return `<h3>${esc(job)}</h3>${tabs('priority', { '2': 'Low', '5': 'Normal', '8': 'High' }, String(value))}
      <div class="wrap ranks">${Array.from({ length: 9 }, (_, i) => button('priority:' + (i + 1), String(i + 1), undefined, value === i + 1 ? 'active' : '')).join('')}</div>`;
  }
  run(key: string, arg: string): void {
    const { flight: f, build: b, market: m, data: d, ship: s, draft } = this;
    this.toast('');
    const item = m.item(d.instruments);
    try {
      if (this.live && ['move', 'approach', 'dock', 'follow'].includes(key) && !helm(s.own).flight) {
        this.toast(helm(s.own).reason);
        return;
      }
      if (this.live?.action(key, arg)) {
        this.render();
        return;
      }
      switch (key) {
        case 'close':
          this.panel = '';
          break;
        case 'menu':
        case 'notes':
        case 'systems':
        case 'drop':
          if (key === 'drop') {
            this.notes.splice(Number(arg), 1);
            break;
          }
          this.panel = key;
          break;
        case 'recipe':
          this.product = arg;
          this.panel = key;
          break;
        case 'quote':
          m.open(this.short(arg)!);
          this.page = 'exchange';
          this.panel = '';
          break;
        case 'guide':
        case 'race':
        case 'route':
        case 'overlay':
        case 'module':
        case 'jobs':
        case 'cargo':
        case 'hull':
        case 'blueprints':
        case 'portfolio':
        case 'fleet':
        case 'alerts':
        case 'find':
        case 'help':
        case 'materials':
          this.panel = key;
          if (key === 'jobs') this.job = '';
          if (
            key === 'materials' &&
            draft.pieces.length &&
            !this.live &&
            inspect([...s.blocks, ...draft.pieces].map(placement)).buildable
          )
            this.advance(5);
          break;
        case 'motion':
          this.el.classList.toggle('calm');
          break;
        case 'lesson':
          this.lesson = Number(arg);
          break;
        case 'skip':
          this.hiddenTips = true;
          if (this.lessonState) {
            this.lessonState.hidden = true;
            this.lessonState.save();
          }
          this.panel = '';
          break;
        case 'guideStep':
          this.hiddenTips = false;
          if (this.lessonState) {
            this.lessonState.hidden = false;
            this.lessonState.save();
            this.panel = ['find', 'systems', 'cargo', 'cargo', '', ''][+arg];
            this.page = arg === '5' ? 'build' : arg === '4' ? 'exchange' : 'map';
            break;
          }
          this.tip = Number(arg);
          if (!this.started) this.started = Date.now();
          this.panel = '';
          this.page = this.tip === 5 ? 'build' : this.tip === 4 ? 'exchange' : 'map';
          break;
        case 'save':
          this.save();
          this.toast('Plan saved on this device.');
          break;
        case 'exit':
          this.exit();
          return;
        case 'page':
          if (this.page !== arg) {
            f.mode = 'pan';
            f.queue = false;
            m.review = false;
          }
          this.page = arg;
          this.panel = '';
          break;
        case 'zoom':
          this.cam.zoom(1.3);
          break;
        case 'out':
          this.cam.zoom(0.77);
          break;
        case 'fit':
          this.fit(true);
          break;
        case 'center':
          f.follow = !f.follow;
          f.cam.center = { x: s.x, y: s.y };
          f.cam.scale = Math.max(f.scale * 1.5, f.cam.scale);
          break;
        case 'ship':
          this.choose(arg);
          this.page = 'map';
          this.panel = '';
          f.cam.center = { x: this.ship.x, y: this.ship.y };
          this.advance(0);
          break;
        case 'group':
          f.group = f.group.includes(arg) ? f.group.filter((k) => k !== arg) : [...f.group, arg];
          break;
        case 'ungroup':
          f.group = [];
          f.mode = 'pan';
          break;
        case 'formation':
        case 'move':
          f.mode = key;
          f.target = '';
          this.panel = '';
          this.page = 'map';
          break;
        case 'browse':
          f.mode = 'pan';
          f.queue = false;
          f.target = '';
          if (this.page === 'build') draft.ghost = undefined;
          break;
        case 'queue':
          f.queue = !f.queue;
          break;
        case 'pop':
          this.routes.get(s.key)?.pop();
          break;
        case 'clear':
          this.routes.delete(s.key);
          break;
        case 'site':
        case 'depot': {
          f.mode = 'pan';
          this.page = 'map';
          this.panel = '';
          f.target = arg || 'depot';
          f.follow = false;
          const p = d.sites.find((a) => a.key === arg) ?? d.station;
          f.cam.center = { x: p.x, y: p.y };
          if (key === 'site') this.advance(0);
          break;
        }
        case 'mine':
        case 'approach': {
          const p = d.sites.find((a) => key === 'mine' && a.key === f.target) ?? d.station;
          this.route(s.key, { x: p.x - 45, y: p.y + 15 });
          this.advance(key === 'mine' ? 1 : 2);
          this.page = 'map';
          f.target = '';
          this.panel = '';
          this.toast('Approach plotted · Demo only');
          break;
        }
        case 'preset':
          this.preset = arg;
          for (const k of ['Production', 'Unload', 'Energy', 'Repair', 'Combat']) this.priorities.delete(k);
          break;
        case 'job':
          this.job = arg;
          break;
        case 'priority': {
          const n = b.selected;
          const id =
            this.panel === 'module' && n
              ? d.parts.find((p) => p.id === n.part)!.label + ' · ' + n.x + ', ' + n.y
              : this.job;
          this.priorities.set(id, Number(arg));
          break;
        }
        case 'cargoItem':
          this.panel = 'transfer';
          this.cargo = arg;
          this.amount = 1;
          this.retain = 0;
          this.load = !s.hold[arg];
          if (
            this.live &&
            this.panel === 'transfer' &&
            this.live.target !== 'depot' &&
            !s.own.docked.includes(this.live.target)
          )
            this.live.target = 'depot';
          break;
        case 'direction':
          this.load = arg === 'load';
          this.amount = 1;
          this.retain = 0;
          break;
        case 'maximum': {
          const i = this.short(this.cargo)!;
          this.amount = Math.min(
            (this.load ? i.stock - i.locked : s.hold[i.id]) - this.retain,
            this.load ? s.cap - this.used : this.space,
          );
          break;
        }
        case 'transfer':
          if (!this.load) this.advance(3);
          this.notes.push(
            s.key +
              ' · ' +
              (this.load ? 'Collect ' : 'Unload ') +
              this.amount +
              ' ' +
              this.cargo +
              ' · Keep ' +
              this.retain,
          );
          this.toast('Added to practice plan · No goods moved');
          this.panel = 'cargo';
          break;
        case 'plan':
          this.page = 'build';
          b.group = d.parts.find((p) => p.id === arg)!.group;
          this.panel = '';
          b.select(d.parts, arg, s.blocks);
          break;
        case 'part':
          b.select(d.parts, arg, s.blocks);
          break;
        case 'undo':
        case 'redo':
          draft.history(key === 'undo');
          b.selected = undefined;
          break;
        case 'rotate': {
          if (draft.ghost) draft.ghost = spin(draft.ghost);
          else if (b.selected) {
            const next = spin(b.selected);
            draft.update(draft.pieces.map((n) => (n === b.selected ? next : n)));
            b.selected = next;
          }
          break;
        }
        case 'erase':
          if (draft.ghost) draft.ghost = undefined;
          else if (b.selected) {
            draft.update(draft.pieces.filter((n) => n !== b.selected));
            b.selected = undefined;
          }
          break;
        case 'place':
          if (draft.ghost) {
            const err = draft.place(draft.ghost, s.blocks);
            if (err) throw Error(err);
          }
          break;
        case 'layer':
          this.page = 'build';
          b.overlay = arg;
          this.panel = '';
          break;
        case 'port': {
          const lock = s.blocks.find((m) => m.part === 'airlock' && idOf(m) === +arg);
          if (!lock) break;
          if (b.newHull && draft.pieces.some((m) => m.part === 'airlock'))
            draft.update(alongside(lock, draft.pieces));
          b.port = +arg;
          if (b.newHull && draft.ghost?.part === 'airlock') b.select(d.parts, 'airlock', s.blocks);
          if (b.newHull) this.fit();
          break;
        }
        case 'starter':
        case 'sister': {
          const parent = b.lock(s.blocks);
          if (!parent) break;
          const plan = key === 'starter' ? STARTER.modules.map(piece) : s.blocks;
          const layout = alongside(parent, plan);
          if (draft.pieces.length && !confirm('Replace the current drawing?')) break;
          b.newHull = true;
          b.draft = new Draft();
          b.draft.name = (key === 'starter' ? STARTER.name : s.name).slice(0, 19) + ' II';
          b.draft.update(layout);
          b.selected = undefined;
          this.panel = '';
          this.fit();
          break;
        }
        case 'alongside':
        case 'refit':
          if (draft.pieces.length && !confirm('Replace the current drawing?')) break;
          b.newHull = key === 'alongside';
          b.draft = new Draft();
          b.selected = undefined;
          this.panel = '';
          if (b.newHull) {
            const lock = d.parts.find((p) => p.glyph === 'lock')!;
            b.select(d.parts, lock.id, s.blocks);
          }
          break;
        case 'saveSketch':
          saveSketch(draft.name.trim(), draft.pieces, { newHull: b.newHull, port: b.port });
          this.toast('Blueprint saved');
          break;
        case 'load': {
          const copy = sketches()[Number(arg)];
          const plan = copy.plan.map((p) => blueprint(d.parts, p.part, p.x, p.y, p.turn));
          if (draft.pieces.length && !confirm('Replace the current drawing?')) break;
          if (typeof copy.pose?.newHull === 'boolean') {
            b.newHull = copy.pose.newHull;
            b.port = Number.isSafeInteger(copy.pose.port) ? copy.pose.port : undefined;
          }
          const parent = b.lock(s.blocks);
          draft.update(
            !copy.pose && b.newHull && parent && plan.some((p) => p.part === 'airlock')
              ? alongside(parent, plan)
              : plan,
          );
          draft.name = copy.name + ' copy';
          draft.ghost = b.selected = undefined;
          this.panel = '';
          this.fit();
          break;
        }
        case 'tradeItem':
          m.open(this.short(this.cargo)!, 'ticket', false);
          this.page = 'exchange';
          this.panel = '';
          break;
        case 'short': {
          const i = this.short(arg)!;
          const need =
            this.live?.parts().find((p) => p.good === i.id)?.buy ??
            totals(d.parts, draft.pieces)[arg] - (s.hold[arg] ?? 0) - i.stock + i.locked;
          if (need <= 0) break;
          m.open(i, 'ticket', true, need);
          const preview = quotePreview(i.book, true, m.qty);
          if (preview.worst) m.price = preview.worst;
          this.page = 'exchange';
          this.panel = '';
          break;
        }
        case 'digits':
          m.field = arg as typeof m.field;
          m.digits = Number.isFinite(m[m.field]) ? String(m[m.field]) : '';
          m.replace = true;
          this.panel = 'digits';
          break;
        case 'digit':
          m.typeDigit(arg);
          break;
        case 'acceptDigits':
          if (Number(m.digits) > 0) {
            m[m.field] = Number(m.digits);
            this.panel = '';
          }
          break;
        case 'list':
          m.focus = false;
          break;
        case 'market':
          m.tab = arg;
          m.review = false;
          break;
        case 'good':
          m.open(this.short(arg)!);
          break;
        case 'side':
          if (m.tab !== 'ticket' || m.buy !== (arg === 'buy')) m.open(item, 'ticket', arg === 'buy');
          break;
        case 'review':
          if (m.tab !== 'ticket' || m.preview(item, d.cash, this.space).problem) break;
          m.review = true;
          if (!m.buy) this.advance(4);
          break;
        case 'edit':
          m.review = false;
          break;
        case 'submit': {
          if (!m.review || m.preview(item, d.cash, this.space).problem) break;
          this.notes.push(
            (m.buy ? 'Buy ' : 'Sell ') +
              m.qty +
              ' ' +
              item.label +
              ' · ' +
              m.kind +
              ' at ' +
              m.price +
              (m.stop ? ' · Trigger ' + m.trigger : ''),
          );
          this.toast('Added to practice plan · No trade submitted');
          m.review = false;
          m.tab = 'orders';
          break;
        }
        case 'cancel':
          this.notes.push('Cancel · ' + d.orders[Number(arg)].description);
          this.panel = 'notes';
          break;
      }
    } catch (e) {
      this.toast(e instanceof Error ? e.message : 'Cannot complete action.');
    }
    this.render();
  }
  static storage = 'belt-foundry.preview.1';
  save() {
    localStorage.setItem(
      Bridge.storage,
      JSON.stringify({
        routes: [...this.routes],
        draft: this.draft.pieces,
        notes: this.notes,
        completed: this.completed,
        hiddenTips: this.hiddenTips,
        elapsed: (this.started ? Date.now() - this.started : 0) + this.elapsed,
        tip: this.tip,
        preset: this.preset,
        priorities: [...this.priorities],
        newHull: this.build.newHull,
        ship: this.flight.ship,
        other: [...this.builders]
          .filter(([k]) => k !== this.flight.ship)
          .map(([k, v]) => [k, { draft: v.draft.pieces, newHull: v.newHull }]),
      }),
    );
  }
  restore() {
    const plan = JSON.parse(localStorage.getItem(Bridge.storage)!);
    if (
      !this.data.ships.some((s) => s.key === plan.ship) ||
      !Array.isArray(plan.draft) ||
      !Number.isInteger(plan.tip) ||
      plan.tip < -1 ||
      plan.tip > 5
    )
      throw Error('This practice plan cannot be read.');
    this.routes = new Map(plan.routes);
    for (const route of this.routes.values()) {
      if (
        !Array.isArray(route) ||
        route.length > 12 ||
        route.some(
          (t) =>
            !Number.isFinite(t.x) ||
            !Number.isFinite(t.y) ||
            (t.angle !== undefined && !Number.isFinite(t.angle)),
        )
      )
        throw Error('Invalid practice route.');
    }
    this.draft.pieces = plan.draft.map((m: Placement) =>
      blueprint(this.data.parts, m.part, m.x, m.y, m.turn),
    );
    this.notes = Array.isArray(plan.notes) ? plan.notes : [];
    this.completed = plan.completed ?? 0;
    this.hiddenTips = !!plan.hiddenTips;
    this.elapsed = Number(plan.elapsed) || 0;
    if (this.completed === 63) this.started = 0;
    this.tip = plan.tip;
    this.priorities = new Map(plan.priorities);
    this.preset = plan.preset;
    this.build.newHull = plan.newHull;
    this.flight.ship = plan.ship;
    this.builders.clear();
    for (const [key, record] of plan.other ?? []) {
      const builder = new Builder();
      builder.draft.pieces = record.draft.map((m: Placement) =>
        blueprint(this.data.parts, m.part, m.x, m.y, m.turn),
      );
      builder.newHull = record.newHull;
      this.builders.set(key, builder);
    }
    this.render();
  }
}
