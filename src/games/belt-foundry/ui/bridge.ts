import { pairButton } from '../../../lobby/controls';
import { Automation, automationAction } from './automation';
import { activeJobs, basicOrders, jobTitle, prioritySteps, unlocked } from './automation-state';
import { approachControl, flightControls, mineControl } from './flight-controls';
import { splitAction } from './action-group';
import { FleetAttention } from './fleet-attention';
import { orderTitle } from './ship-production';
import './automation.css';
import { miningContact } from './mining-contact';
import { visibleName } from './identity';
import { AirlockHelp, stranded } from './airlock';
import { depotAt, stationName, stationNear, stops } from './station';
import {
  CELL,
  CREDIT,
  MAX_NAME,
  PROJECT,
  isProject,
  MODULES,
  hasBotBay,
  exchanges,
  goodsIn,
  GOOD_INFO,
  BOT_RANGE,
  REASONS,
  fromRadians,
  parseCommand,
  units,
  stockAboard,
  personName,
  usedDepot,
  clamp,
  type BeltSession,
  type View,
  type Command,
  type Outcome,
  type ModuleType,
  type Priority,
  type Stance,
  type Good,
  type FabGood,
  type OwnShipView,
  type Pose,
  type OrderKind,
  isGood,
  targetsOn,
  playBy,
} from '../shared';
import { button, esc, fmt, icon, tool } from './icons';
import { TransferPlan } from './expedition/transfer';
import { inspectPrice } from './price-detail';
import { inspectHull } from './final-ship';
import { inspectStart } from './starting-map';
import { numberPad } from './number-pad';
import { directTrip, settlement } from './expedition/offers';
import { Unload } from './unload';
import { outside, passengerHud, passengerSheet } from './expedition/passengers';
import { deadline, guide } from './expedition/guide';
import { coverageButton, switchCoverage } from './coverage';
import { pathsKey, pathsOn, switchPaths } from './paths';
import { skinFor } from './hull-skin';
import { badge, stockKinds } from './atlas';
import { holdRow, paint } from './dom';
import { bindSurface, heading, distance, type Point, type Pointers } from './gestures';
import { bindShortcuts } from './shortcuts';
import { Belt, type SceneState, type Picked } from './belt';
import { factoryInfo, freighterInfo, onTheWay, tripsOf } from './freight';
import { factoriesOf } from './neutral';
import { hasCargo, ShipSale } from './ship-sale';
import { Exchange, orders } from './exchange';
import { pickupFlight } from './pickup-flight';
import { receiptOrder, scrollPosition, tradeBanner, type AcceptedTrade, type TicketCommand } from './order-feedback';
import { isPage, outcome, rememberPage, reportPage, type Page } from './outcome';
import { Editor } from './editor';
import { sheet, step, stepper, tabs, type SheetData } from './widgets';
import { choiceKeys, filterChoices, pick, refreshChoices } from './picker';
import { ask } from './ask';
import { boltWarning } from './bolts';
import { Alerts, arrived, message, newAttack, noticeTarget, noticeText, reliefTime, replacement } from './match';
import { Contact, Haul, spaceFor, aimedAt, owned, project, ready, rivalsFor, stances, stanceTabs, transfers } from './controls';
import {
  cells,
  bots,
  roomInfo,
  filterList,
  ghostInfo,
  ores,
  plannedRoom,
  stuckRooms,
  systems,
  stocks,
} from './inspection';
import { debugMenu, disclosure } from './debug';
import { holdCard, holdOf, roster } from './hold';
import { Lesson, firingSpot, nextBatch } from './lesson';
import { ColonyLesson } from './expedition/lesson';
import { displayTime, contents, words, instruments, shortName } from './presentation';
import { MatchWatch } from './awareness';
import { attackWarning, keepBlueprint, recoverDrafts } from './attack';
import { checkoutPanel, purchase, purchaseButton, purchaseSummary, review, type Checkout } from './procurement';
import { bayAdvice, siteBill } from './parts';
import { shortageActions, supplyOptions } from './shortages';
import './shortages.css';
import { repeatRoute } from './repeat-route';
import { constructionJob, productionControls, sharingControl } from './materials';
import { PickupDraft } from './purchases';
import { nearbySite, type Kind } from './plan';
import { resourcesButton, Stores, warpClock } from './stores';
import { canResume, combatBar, pausedPlan } from './combat-controls';
import { Shelf } from './shelf';
import { shipRates } from './throughput';
import { inventory, recipeOf } from './goods';
import { Liquidation, type ResourceFilter } from './liquidation';
import { claimer, rescueButton, sender, wreckBody, wreckButton } from './wreck';

const select = (id: number): Picked => ({ kind: 'ship', id });

export class Bridge {
  view: View;
  readonly scene: Belt;
  readonly state: SceneState;
  private pointers: Pointers;
  private panel = '';
  private person?: number;
  private collapsed = false;
  private moving = false;
  /** The room that was just tapped, until the host has answered. */
  private marking?: { ship: number; module: number };
  private editor?: Editor;
  private positioning = false;
  private market = new Exchange();
  private readonly sales = new Map<number, ShipSale>();
  private get shipSale() {
    let sale = this.sales.get(this.id);
    if (!sale) this.sales.set(this.id, sale = new ShipSale(this.id));
    return sale;
  }
  private ticket?: {
    floor: 'inventory' | 'market'; market: Exchange; resource: Good; opened: boolean; craft: number; scroll: () => void;
  };
  private tradeNotice?: AcceptedTrade;
  private tradeError = '';
  private restoreScroll?: () => void;
  private partsBack?: { panel: string; scroll: () => void };
  private partsNotice?: { panel: string; text: string };
  private pickups = new PickupDraft();
  private cart?: Checkout;
  private lastPurchase = -1;
  private pickupChanged = -1;
  // A guest receipt can precede the projection showing the purchased stock.
  private get buying() {
    return this.busy || this.view.tick <= this.lastPurchase;
  }
  private valuation = new Liquidation();
  private refreshPad?: () => void;
  /** The selected Resources page above the map or builder. */
  private floor: '' | 'inventory' | 'rates' | 'transfer' | 'market' | 'colony' | 'bulk' | 'automation' = '';
  private bulk?: Unload;
  private transfer?: TransferPlan;
  /** The page about the end of the match that is open over everything else. */
  private page: Page | '' = '';
  private lastPage: Page = 'overall';
  /** The panel that was open before it, to come back to. */
  private under = '';
  private panelBack?: () => void;
  /** The station that was chosen on the map. Otherwise it is the nearest one. */
  private place?: number;
  private haul = new Haul();
  private stores = new Stores();
  private automation?: Automation;
  private automationBack?: { floor: 'inventory' | 'rates' | 'transfer'; scroll: () => void };
  private readonly watch: MatchWatch;
  private draftBack?: { id: number; kind: Kind };
  private readonly upright = document.createElement('button');
  private shelf = new Shelf();
  private eject: { good: Good; amount: number } = { good: 'steel', amount: 1 };
  private mission?: Lesson;
  private colonyLesson?: ColonyLesson;
  private contact?: Contact;
  private resource: Good = 'steel';
  private resourceFilter: ResourceFilter = 'all';
  private replacing?: number;
  private craft = recipeOf(this.resource)?.output ?? 1;
  /** On a narrow phone: one resource instead of the list. */
  private opened = false;
  private info?: ModuleType;
  private shipNames = new Map<number, string>();
  private currentTab?: HTMLElement;
  private tabResize = new ResizeObserver(() => this.revealTab());
  private recovered = new Set<number>();
  private warning = '';
  private selectedInfo = false;
  private allowed: Good[] = [];
  private limit?: number | null;
  private sending = false;
  private dismiss = 0;
  private rename = '';
  private renameFor?: number;
  private alerts: Alerts;
  private attention = new FleetAttention();
  private airlock = new AirlockHelp();
  private lastSave = 0;
  private original?: HTMLElement;
  private scrollKey = '';
  /** Rooms at the top of the systems list. Chosen when it opens, so that nothing moves below a finger. */
  private urgent = { ship: 0, rooms: [] as string[] };
  private ended = false;
  private shownPause = false;
  /** The player put the pause card away to look at the map. */
  private peeking = false;
  private framedMine = false;
  /** The rooms the player agreed to dismantle. */
  private agreed = '';
  private get nearestOre() {
    const s = this.ship;
    if (!s) return;
    return Object.entries(this.view.rocks)
      .filter(([, r]) => r.live && r.ores.length)
      .sort(([, a], [, b]) => distance(s, a) - distance(s, b))[0];
  }
  private query = <T extends HTMLElement = HTMLElement>(q: string) => this.el.querySelector<T>(q)!;
  get busy() {
    return this.sending || !!this.session.pending.length;
  }
  get id() {
    // A freight review belongs to the carrier. Keep the map selection and
    // unfinished transfer intact while its Automation screen is open.
    return this.floor === 'automation' && this.automation ? this.automation.ship : this.state.ship;
  }
  get ship() {
    const s = this.view.ships[this.id];
    return s?.own ? s : undefined;
  }
  get moduleId() {
    if (this.floor === 'automation' && this.panel === 'module') return this.automation?.room;
    const f = this.state.focus;
    return f?.kind === 'ship' && f.id === this.id ? f.module : undefined;
  }
  get site() {
    const f = this.state.focus;
    return f?.kind === 'site' ? this.view.rocks[f.id] : undefined;
  }
  /** The station that the depot panel is about. */
  get station() {
    return this.place ?? stationNear(this.view, this.id);
  }
  private get exchangeStation() {
    return this.view.map.stations[this.station]?.colony ? stationNear(this.view, this.id) : this.station;
  }
  /** The station with everything that more room costs, or else the nearest. */
  private get payer() {
    const { stations, expansion } = this.view.me.depot;
    const cost = expansion?.cost ?? {};
    const able = stations.slice(0, exchanges(this.view.map))
      .findIndex(({ stock, held }) => stockKinds(cost).every((g) => (stock[g] ?? 0) - (held[g] ?? 0) >= cost[g]!));
    return able < 0 ? this.exchangeStation : able;
  }
  /** Where goods can be fetched. */
  private get stops() {
    const m = this.market;
    return stops(this.view, m.buy && m.tab === 'ticket' ? m.destination ?? this.id : this.id);
  }
  get cash() {
    return (this.view.me.cash - this.view.me.cashHeld) / CREDIT;
  }
  get free() {
    return this.view.me.depot.capacity - usedDepot(this.view.me.depot);
  }
  constructor(
    readonly el: HTMLElement,
    private signal: AbortSignal,
    readonly exit: () => void,
    readonly session: BeltSession,
    fresh = false,
  ) {
    this.view = session.view!;
    playBy(this.view.project);
    this.alerts = new Alerts(this.view);
    this.attention.update(this.view);
    const first = owned(this.view)[0];
    this.state = { ship: first?.id ?? -1, queue: false, follow: true };
    if (this.view.practice && this.view.colony) this.colonyLesson = new ColonyLesson();
    else if (this.view.practice && first) this.mission = new Lesson(this.view, first.s);
    else if (fresh && this.view.colony && !this.view.result) this.panel = 'race';
    el.innerHTML = `<main class="console${this.view.colony ? ' expedition' : ''}${this.colonyLesson ? ' training shuttle' : ''}">
      <div class="sky-field"><canvas data-surface="map" aria-label="Belt. Drag to pan, pinch to zoom, tap to inspect." tabindex="0"></canvas></div><div class="view-field"></div>
      <div class="flight-ui"><header class="hud"></header><div class="tools"></div><div class="auto-launch"></div><div class="paths-key"></div><div class="stores"></div><div class="orders"></div><div class="depot-index" hidden></div></div>
      <div class="workshop" hidden></div><div class="trading-floor" hidden></div><div class="outcome" hidden></div>
      <div class="panels"></div><div class="holding"></div><div class="practice"></div><div class="toast" role="status"></div>
      </main>`;
    this.watch = new MatchWatch(el, signal, action => this.run(action));
    el.addEventListener('turn-change', () => this.showWatch(), { signal });
    choiceKeys(el, signal);
    // The chart needs landscape. The queue can be opened upright without turning twice.
    el.closest('.bf')?.querySelector('.turn')?.append(this.upright);
    this.upright.className = 'turn-automation';
    this.upright.hidden = true;
    this.upright.addEventListener('click', () => {
      if (this.upright.hidden || !this.ship) return;
      this.run('automation');
      el.dispatchEvent(new Event('automation-opened'));
    }, { signal });
    signal.addEventListener('abort', () => this.upright.remove(), { once: true });
    const surface = this.query<HTMLCanvasElement>('canvas');
    const free = this.query('.view-field');
    this.scene = new Belt(surface, session, free);
    if (!this.scene.restore(this.state)) this.scene.fit(first?.s);
    const { cam } = this.scene;
    const course = (a: Point, b: Point) => {
      const angle = heading(a, b);
      const p = cam.world(a);
      return {
        x: Math.round(p.x),
        y: Math.round(p.y),
        heading: angle === undefined ? null : fromRadians(angle),
      };
    };
    let prior = this.state.goal;
    let touched: Picked | undefined, sighting: number | undefined;
    this.pointers = bindSurface(
      surface,
      cam,
      at => {
        // A moving hull can turn under a finger before it lifts. Remember the
        // room in the picture that was touched. A drag or pinch never commits it.
        if (!this.pointers.active) {
          prior = this.state.goal;
          touched = !this.moving && !this.positioning ? this.scene.pick(at) : undefined;
          sighting = touched?.kind === 'ship' ? session.view!.ships[touched.id]?.sighting : undefined;
        }
        if (this.moving || this.positioning) this.scene.suspend(this.state, 'order');
        return this.moving || this.positioning ? 'order' : 'pan';
      },
      (change, moved) => {
        if (signal.aborted) return;
        if (change === 'pan') this.scene.pushed(this.state);
        else if (change === 'zoom') this.scene.resizing(this.state);
        else this.scene.settle(this.state, moved);
        this.draw();
      },
      (a, b) => {
        if (this.moving || this.positioning) this.state.goal = a && b ? course(a, b) : prior;
        this.draw();
      },
      (mode, a, b) => {
        if (mode === 'pan') {
          if (touched?.kind === 'ship') {
            const ship = session.view!.ships[touched.id];
            if (!ship || ship.sighting !== sighting || (touched.module !== undefined &&
              !ship.modules[touched.module] && !(ship.own && ship.ghosts[touched.module]))) return;
          }
          this.attacking ? this.strike(touched) : this.pick(touched);
        } else if (this.moving) this.fly(course(a, b));
        else this.state.goal = course(a, b);
        this.render();
      },
    );
    bindShortcuts(this.query('.console'), surface, signal, {
      context: () => {
        const { focus } = this.state;
        if (this.editor || this.floor || this.pointing || session.pause || this.view.result || this.view.practice ||
          !this.ship || (focus?.kind === 'site' && !this.site)) return;
        return JSON.stringify([this.id, this.panel, focus, this.site?.sighting, this.state.queue, this.collapsed]);
      },
      hull: () => {
        if (touched?.kind !== 'ship' || !this.pointers.active) return;
        const hit = touched;
        const { id, module } = hit;
        const seen = sighting;
        return {
          id,
          visible: () => {
            const ship = session.view!.ships[id];
            return !!ship && ship.sighting === seen &&
              (module === undefined || !!ship.modules[module] || (ship.own && !!ship.ghosts[module]));
          },
          inspect: () => { this.pick(hit); this.render(); },
          follow: () => { this.followHull(id); this.render(); },
        };
      },
      cancelMap: () => this.pointers.cancel(),
      run: key => this.run(key),
    });
    const observer = new ResizeObserver(() => {
      // A finger that was down when the phone turned did not mean this place.
      this.pointers.cancel();
      this.scene.resize(this.state);
      this.draw();
    });
    observer.observe(surface);
    // The same for the part that the controls leave free.
    const covered = new ResizeObserver(() => {
      this.scene.resize(this.state);
      this.draw();
    });
    covered.observe(free);
    // Turning the phone does not always change the map's own size.
    matchMedia('(orientation: portrait)').addEventListener('change', () => this.pointers.cancel(), { signal });
    el.addEventListener(
      'click',
      (e) => {
        const advanced = (e.target as Element).closest('.sheet .advanced > summary')?.parentElement;
        if (advanced instanceof HTMLDetailsElement) {
          const restore = holdRow(advanced.closest<HTMLElement>('.scroll')!, advanced);
          e.preventDefault();
          advanced.open = !advanced.open;
          restore?.();
          return;
        }
        const b = (e.target as Element).closest<HTMLElement>('[data-do]');
        if (!b || b.closest(':disabled,[inert]')) return;
        if (b.hasAttribute('data-part') && (e as MouseEvent).detail > 0) return;
        if (b instanceof HTMLInputElement && b.readOnly) b.blur();
        if (!this.panel) {
          this.original = b;
          this.query('.toast').textContent = '';
        }
        if (b.dataset.do!.startsWith('partInfo:')) this.selectedInfo = !!b.closest('.drydock footer');
        this.run(b.dataset.do!);
      },
      { signal },
    );
    el.addEventListener(
      'input',
      (e) => {
        const t = e.target as HTMLInputElement;
        if (t.dataset.filter) return filterChoices(t);
        const m = this.market;
        if (t.name === 'name') this.rename = t.value;
        this.shelf.input(t.name, t.value);
        if (this.floor === 'automation') {
          // The game's keypad emits input only on Confirm. Bind it to the job opened, even after a reorder.
          if (t.name.startsWith('autoGoal-')) this.manage('auto', 'quantity', t.name.slice(9), t.valueAsNumber);
          else this.automation?.input(t.name, t.valueAsNumber);
        }
        if (t.name === 'craft') this.craft = Math.min(100000, Math.max(1, Math.floor(t.valueAsNumber) || 1));
        if (t.name === 'limit') this.limit = t.valueAsNumber;
        if (t.name === 'discard') this.eject.amount = t.valueAsNumber;
        if ((t.name === 'amount' || t.name === 'transferQty' || t.name.startsWith('load-') || t.name.startsWith('parcel-')) && t.valueAsNumber > Number(t.max))
          t.value = t.max;
        if (t.name === 'transferQty' && this.transfer) {
          if (this.transfer.tab === 'passengers') this.transfer.cargo.n = Number(t.value);
          else this.transfer.cargo.edit(Number(t.value), this.view, this.id);
        }
        if (t.name === 'amount') this.haul.edit(Number(t.value), this.view, this.id);
        if (t.name.startsWith('load-')) this.bulk?.amount(this.view, t.name, Number(t.value));
        if (t.name.startsWith('parcel-')) this.pickups.amount(t.name.slice(7), Number(t.value));
        const keep = 'keep-' + this.id + '-';
        if (this.floor === 'market' && m.tab === 'cargo' && t.name.startsWith(keep)) {
          const g = t.name.slice(keep.length);
          if (isGood(g)) this.shipSale.keep(g, t.valueAsNumber);
        }
        if (t.name === 'qty' || t.name === 'price' || t.name === 'budget' || t.name === 'trigger') {
          m[t.name] = Number(t.value);
          this.tradeError = '';
        }
        this.render();
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        const pad = this.query<HTMLDialogElement>('.number-pad[open]');
        if (pad) {
          if (e.key === 'Escape') pad.close();
          return;
        }
        if (!e.altKey && !e.ctrlKey && !e.metaKey && e.target instanceof HTMLInputElement && e.target.readOnly && e.target.dataset.do &&
          (e.key === ' ' || e.key === 'Enter' || /^[0-9]$/.test(e.key))) {
          e.preventDefault();
          this.run(e.target.dataset.do);
          if (/^[0-9]$/.test(e.key)) this.query<HTMLButtonElement>(`.number-pad [data-do="digit:${e.key}"]`)?.click();
          return;
        }
        if (
          signal.aborted ||
          e.defaultPrevented ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.target instanceof HTMLInputElement
        )
          return;
        if (e.key === 'Escape')
          this.run(
            this.panel
              ? 'close'
              : this.moving || this.attacking || this.positioning
                ? 'cancel'
                : this.floor
                  ? 'leaveMarket'
                  : this.editor
                    ? this.editor.connecting ? 'cancelCorridors' : 'leaveGrid'
                    : 'menu',
          );
        if (e.key === '+' || e.key === '-')
          this.run(
            this.editor && !this.positioning
              ? e.key === '+'
                ? 'inGrid'
                : 'outGrid'
              : e.key === '+'
                ? 'in'
                : 'out',
          );
        if (e.target === surface && e.key.startsWith('Arrow')) {
          e.preventDefault();
          this.scene.pushed(this.state);
          cam.center.x += (({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0) * 60) / cam.scale;
          cam.center.y += (({ ArrowDown: 1, ArrowUp: -1 }[e.key] ?? 0) * 60) / cam.scale;
          this.draw();
        }
      },
      { signal },
    );
    const save = () => this.scene.save(this.id, this.state.follow);
    window.addEventListener('pagehide', save, { signal });
    if (this.view.colony) document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.alerts.update(this.view, false);
    }, { signal });
    let frame = 0,
      painted = 0,
      refresh = 0;
    const loop = (now: number) => {
      if (signal.aborted) return;
      if (!document.hidden) {
        if (!this.floor && !this.editor && !session.pause) this.scene.resolution.sample(now);
        if (now - refresh >= 145 && this.view !== session.view) {
          this.refresh();
          painted = refresh = now;
        }
        if (now - painted >= 30 && (!session.pause || this.scene.gliding)) {
          this.draw(now);
          painted = now;
        }
        if (now - this.lastSave > 1800) {
          if (!this.positioning) save();
          this.lastSave = now;
        }
      }
      frame = requestAnimationFrame(loop);
    };
    let recording = false;
    const showRecording = () => {
      const next = session.mode === 'guest' && !!session.lobby.recording;
      if (next !== recording) {
        recording = next;
        this.toast(next ? disclosure : 'Host recording stopped.');
      }
    };
    showRecording();
    const unsubscribe = session.subscribe((reason) => {
      if (reason === 'lobby') showRecording();
      if (reason === 'view' && session.view) this.scene.checkTarget(this.state);
      if (reason === 'view' && this.mission && session.view) {
        const s = session.view.ships[this.id];
        if (s?.own) this.mission.update(session.view, s);
      }
      if (reason === 'link' || reason === 'pause' || reason === 'receipt' || reason === 'saved')
        this.refresh();
    });
    signal.addEventListener(
      'abort',
      () => {
        save();
        cancelAnimationFrame(frame);
        unsubscribe();
        observer.disconnect();
        covered.disconnect();
        this.tabResize.disconnect();
        clearTimeout(this.dismiss);
        this.editor?.close();
      },
      { once: true },
    );
    this.refresh();
    frame = requestAnimationFrame(loop);
  }
  refresh() {
    const v = this.session.view;
    if (!v || this.signal.aborted) return;
    playBy(v.project);
    const arrival = replacement(this.view, v);
    const attack = newAttack(this.view, v);
    const taken = arrived(this.view, v);
    const { link, pause } = this.session;
    const live = !v.colony || (!document.hidden && (link.state === 'connected' || link.state === 'none') &&
      !['restored', 'disconnected', 'away'].includes(pause?.reason ?? ''));
    // A guest can get the new book before the confirmation. Compare them
    // together after the host responds, whichever arrives first.
    const trade = this.sending && (this.ticket || this.cart) && live ? undefined : this.alerts.update(v, live);
    this.view = v;
    this.attention.update(v);
    // A guest can receive the cancellation receipt before its final order snapshot.
    if (this.replacing !== undefined) {
      const order = v.me.orders[this.replacing];
      if (!order || this.floor !== 'market' || this.market.tab !== 'orders') this.replacing = undefined;
      else if (order.state === 'cancelled') {
        const prior = v.me.purchases?.[this.replacing];
        this.replacing = undefined;
        this.beginTicket();
        this.market.replaceOrder(instruments(v).find((i) => i.id === order.good)!, order, this.cash);
        this.market.destination = prior ? prior.ship : this.ship ? this.id : null;
        this.resource = order.good;
      }
    }
    if (this.floor === 'automation' && !unlocked(this.ship?.automation)) {
      this.query<HTMLDialogElement>('.number-pad[open]')?.close();
    }
    if (this.floor === 'automation' && !this.ship && v.ships[this.state.ship]?.own) this.closeAutomation();
    if (!this.ship) {
      if (this.floor === 'transfer' || this.floor === 'rates' || this.floor === 'automation') this.leaveFloor(false);
      if (this.editor) {
        this.positioning = false;
        this.state.blueprint = undefined;
        this.state.goal = undefined;
      } else {
        const first = owned(v)[0];
        if (first && !arrival && !this.floor && !this.session.pause && !v.result) this.choose(first.id);
        else {
          this.scene.inspect(this.state);
          this.state.ship = first?.id ?? -1;
          this.state.focus = undefined;
          this.state.goal = undefined;
          this.moving = false;
          this.sheathe();
        }
      }
    }
    this.watchAttack(v);
    if (arrival?.ship !== undefined) {
      if (!this.editor && !this.floor && !this.session.pause) this.choose(arrival.ship);
      this.toast(noticeText(arrival));
    } else if (attack && (attack.code !== 'attacked' || (!this.editor && !this.floor && !this.panel))) this.toast(noticeText(attack, v));
    else if (taken) {
      // Whoever still looks at the wreck goes on with the ship that it is now.
      const { focus } = this.state;
      const here = focus?.kind === 'site' && focus.id === taken.rock;
      if (here && taken.code === 'claimed' && !this.editor && !this.floor && !this.session.pause) this.choose(taken.ship!);
      this.toast(trade ?? noticeText(taken, v));
    } else if (trade) this.toast(trade);
    if (this.contact && !this.contact.visible(v, this.id)) {
      this.contact = undefined;
      if (this.panel === 'contact') {
        this.panel = '';
        this.toast('Contact lost.');
      }
    }
    if (this.ship) this.mission?.update(v, this.ship);
    if (this.mission && this.ship && !this.editor && !this.panel) {
      if (!this.framedMine && (this.mission.phase === 'mining' || this.mission.phase === 'collect')) {
        const entry = this.nearestOre;
        if (entry) {
          this.framedMine = true;
          this.state.follow = false;
          this.scene.frameWork(this.ship, entry[1]);
        }
      } else if (this.framedMine && this.mission.phase === 'fab') {
        this.choose(this.id);
        this.framedMine = false;
      }
    }
    if (v.result && !this.ended) {
      // Stop the gesture before switching surfaces. A result must never apply an
      // edit or leave a move, attack or placement waiting for the next map tap.
      clearTimeout(this.dismiss);
      this.query('.toast').textContent = '';
      this.pointers.cancel();
      this.el.querySelector('.console > .ask')?.dispatchEvent(new Event('leave'));
      this.query<HTMLDialogElement>('.number-pad')?.close();
      if (this.floor) this.leaveFloor(false);
      this.moving = this.positioning = false;
      this.sheathe();
      this.state.queue = false;
      this.state.blueprint = this.state.goal = this.state.focus = undefined;
      this.scene.inspect(this.state);
      // Preserve an in-memory draft if storage is full. It can reopen on extension.
      if (this.editor && this.saveGrid()) this.leaveGrid();
      this.panel = '';
      this.page = this.lastPage = reportPage(v);
      this.ended = true;
    } else if (!v.result && this.ended) {
      const preview = this.query<HTMLDialogElement>('.report-view');
      preview?.close();
      preview?.remove();
      this.query('.outcome').replaceChildren();
      // Only a new host view can reopen the map after an extension.
      this.ended = false;
      this.page = '';
    }
    this.showDelivery();
    const hint = this.airlock.reminder(v, this.id, live && !pause && !document.hidden && !this.panel && !this.editor &&
      !this.floor && !this.moving && !this.attacking && !this.warning && !this.query('.toast').textContent);
    if (hint) this.toast(hint);
    if (this.session.pause && !this.shownPause) {
      this.peeking = false;
      if (this.panel === 'menu') this.panel = '';
    }
    this.shownPause = !!this.session.pause;
    this.render();
  }
  private watchAttack(v: View) {
    for (const { id, s } of owned(v)) this.shipNames.set(id, s.name);
    this.warning = attackWarning(v, this.shipNames);
    if (this.draftBack && !v.ships[this.draftBack.id]?.own) this.draftBack = undefined;
    // Also recover device drafts if the ship was lost after the player
    // jumped to the map, or while this phone was disconnected.
    for (const { code, ship } of Object.values(v.feed)) {
      if (code !== 'shipLost' || ship === undefined || v.ships[ship] || this.recovered.has(ship)) continue;
      this.recovered.add(ship);
      try {
        recoverDrafts(v, ship, this.editor?.id === ship ? this.editor.plan : undefined);
      } catch {
        this.toast('Ship lost. No room to copy its draft to My blueprints.');
      }
    }
  }
  private draw(now = performance.now()) {
    if (!this.floor && !this.page && (!this.editor || this.positioning || this.view.result)) {
      const state = this.state;
      state.mark = this.marking ?? (this.ship && aimedAt(this.ship));
      if (this.mission?.focus && !this.panel && this.ship) {
        const item = Object.entries(this.ship.modules).find(([, m]) => m.type === this.mission?.focus);
        if (item) state.focus = { kind: 'ship', id: this.id, module: Number(item[0]) };
      }
      const allowDepotList = !this.panel && !this.pointing && !this.positioning && !this.mission && !this.colonyLesson;
      this.scene.draw(state, now, allowDepotList);
      const index = this.query('.depot-index');
      const show = this.scene.groupedDepots;
      if (show && !index.firstChild)
        paint(index, button('depots', exchanges(this.view.map) + ' depots', 'depot'));
      if (index.hidden === show) index.hidden = !show;
    }
  }
  /** A direct choice, including compound ship and station IDs. */
  private picked(name: string, value: string) {
    if (this.floor === 'automation') this.automation?.pick(name, value);
    if (this.ticket) this.tradeError = '';
    if (name === 'kind') this.market.kind = value as OrderKind;
    if (name === 'saleShip') this.market.ship = +value;
    if (name === 'buyTo') {
      this.market.at ??= this.stops.find((s) => s.near)?.station;
      this.market.destination = value === 'depot' ? null : +value;
    }
    if (name.startsWith('routePurchase-')) void this.send({ type: 'routePurchase', order: +name.slice(14), ship: +value });
    if (name === 'rateShip' && (this.floor === 'rates' || this.floor === 'inventory') && this.view.ships[+value]?.own) {
      this.choose(+value);
      this.under = '';
    }
    if (name === 'collectTo') this.pickups.choose(+value);
    if (name === 'recipe') this.run('setRecipe:' + value);
    if (name === 'discardKind') this.eject = { good: value as Good, amount: 1 };
    if (name === 'transferShip' && this.transfer && this.view.ships[+value]?.own) {
      this.choose(+value);
      this.under = '';
      this.transfer.switchShip(this.view, this.id);
    } else if (this.floor === 'transfer') this.transfer?.choose(name, value);
    if (name === 'peer') {
      this.haul.pinned = false;
      if (value.startsWith('depot:')) {
        this.haul.peer = 'depot';
        this.haul.station = Number(value.slice(6));
      } else this.haul.peer = +value;
    }
    this.render();
    if (name === 'transferShip') this.showOffer();
  }
  /** Asks first. The match goes on meanwhile, so `act` has to look at what is true then. */
  private sure(question: Parameters<typeof ask>[1], act: () => void) {
    void ask(this.query('.console'), question, this.signal).then((yes) => {
      if (!yes || this.signal.aborted) return;
      act();
      this.render();
    });
  }
  private showDelivery() {
    if (!this.view.colony || this.session.pause || document.hidden || this.query('.toast').textContent) return;
    const delivery = this.alerts.nextDelivery(this.view);
    if (delivery) this.toast(delivery);
  }
  private toast(text: string) {
    const t = this.query('.toast');
    clearTimeout(this.dismiss);
    t.textContent = text;
    this.dismiss = window.setTimeout(() => {
      t.textContent = '';
      this.showDelivery();
    }, 4100);
  }
  private async send(command: Command, accepted?: (made: Outcome | null, tick: number) => void, refused?: (error: string) => void) {
    if (this.session.pause) {
      this.peeking = false;
      this.render();
      return;
    }
    if (!parseCommand(command)) {
      if (refused) {
        refused('Check the selected point and quantities.');
        this.render();
      } else this.toast('Check the selected point and quantities.');
      return;
    }
    if (this.busy) {
      this.toast('Waiting for the host to confirm.');
      return;
    }
    const cargo = this.floor === 'transfer' ? this.transfer?.cargo : this.panel === 'transfer' ? this.haul : undefined;
    const confirmHaul = command.type === 'transfer' || command.type === 'pickup' || command.type === 'unload'
      ? cargo?.receipt(this.id) : undefined;
    this.sending = true;
    this.render();
    try {
      const receipt = await this.session.send(command);
      if (this.signal.aborted) return;
      if (this.session.view) this.view = this.session.view;
      if (!receipt.ok && refused) {
        refused(message(receipt));
        return;
      }
      if (receipt.ok) {
        if (command.type === 'routePurchase' || command.type === 'visitDepot') this.pickupChanged = receipt.tick;
        accepted?.(receipt.made, receipt.tick);
        if (receipt.made?.type === 'transfer' && confirmHaul) {
          confirmHaul(receipt.made.transfer, receipt.tick);
          // The host's transfer row owns progress and cancellation on this screen.
          if ((this.panel === 'transfer' && this.haul === cargo) ||
              (this.floor === 'transfer' && this.transfer?.cargo === cargo)) return;
        }
        if (refused) {
          if (this.tradeNotice?.command === command) this.alerts.confirmed(command, receipt);
          return;
        }
        // After a recipe or target change, put the new operating reason back in
        // view. Ordinary simulation updates must preserve the player's scroll.
        if (command.type === 'setRecipe' && this.panel === 'module' && this.moduleId === command.module)
          this.scrollKey = '';
      }
      const note =
        command.type === 'buildShip' && !receipt.ok && receipt.code === 'obstructed'
          ? 'Something is in the way. Tap open space inside the circle and try again.'
          : message(receipt);
      // Successful executions arrive through the private feed, even when the receipt arrives first.
      if (note !== 'Order confirmed' && !(receipt.ok && receipt.made?.type === 'order' && receipt.made.filled))
        this.toast(note);
    } catch (e) {
      if (!this.signal.aborted) {
        if (refused) refused(String(e));
        else this.toast(String(e));
      }
    } finally {
      this.sending = false;
      if (!this.signal.aborted) this.refresh();
    }
  }
  /**
   * Sends the ship off as soon as the finger lifts. This does not wait for earlier
   * orders, because in a fight the newest one counts. Appending stops goes on until Done.
   */
  private fly(goal: Pose | { x: number; y: number; heading: number | null }) {
    const { state, id: ship, session } = this;
    if (session.pause) {
      this.peeking = false;
      return;
    }
    if (!state.queue) {
      this.moving = false;
      this.resume();
    }
    state.goal = goal;
    const warning = this.ship ? boltWarning(this.view, this.ship, goal) : '';
    const settle = (note: string) => {
      if (this.signal.aborted) return;
      if (state.goal === goal) state.goal = undefined;
      if (note !== 'Order confirmed') this.toast(note);
      else if (warning) this.toast(warning);
      this.refresh();
    };
    void session
      .send({ type: 'move', ship, ...goal, queue: state.queue })
      .then((receipt) => settle(message(receipt)), (error) => settle(String(error)));
  }
  private get attacking() {
    return !!this.state.aiming;
  }
  /** Choosing what to attack: from here a tap on a room of a rival ship is the order. */
  private takeAim(s: OwnShipView) {
    const { state, view: v } = this;
    this.pointers.cancel();
    this.panel = '';
    this.moving = false;
    state.goal = undefined;
    const selected = state.focus?.kind === 'ship' ? state.focus.id : undefined;
    state.focus = undefined;
    state.aiming = true;
    const { open } = rivalsFor(v, this.id);
    if (selected !== undefined && open.includes(selected)) {
      if (!this.scene.reachable(v.ships[selected])) this.approach(selected);
      else this.scene.inspect(state, { kind: 'ship', id: selected });
      return;
    }
    this.scene.inspect(state);
    this.scene.suspend(state, 'order');
    // The one it attacks already, or the nearest. A ship that is in view and large enough stays where it is.
    const ordered = aimedAt(s)?.ship;
    const [first] = ordered !== undefined && open.includes(ordered) ? [ordered] : open;
    if (first !== undefined && !open.some((id) => this.scene.reachable(v.ships[id]))) this.approach(first);
  }
  private approach(id: number) {
    this.scene.close(this.state, id);
  }
  private followHull(id: number) {
    if (!this.view.ships[id]) return;
    this.pick({ kind: 'ship', id });
    this.panel = '';
    this.approach(id);
  }
  private sheathe() {
    if (this.state.aiming) this.scene.inspect(this.state);
    this.state.aiming = false;
  }
  /** A tap while choosing. Only a room of a rival ship is an order. Anything else says what to do and changes nothing. */
  private strike(hit?: Picked) {
    const { view: v, id: ship, session } = this;
    if (session.pause) {
      this.peeking = false;
      return;
    }
    if (hit?.kind === 'freighter' || hit?.kind === 'factory') return this.toast('It belongs to no company. Nobody can attack it.');
    const { id: target, module } = hit?.kind === 'ship' ? hit : { id: -1 };
    const t = v.ships[target];
    if (!t || t.own) return this.toast(rivalsFor(v, ship).problem || 'Tap a room of a rival ship.');
    const contact = new Contact(target, t.sighting, ship);
    // Between the rooms or from too far away to tell them apart: why not this ship, or a closer look at it.
    contact.module = module ?? targetsOn(v, target)[0];
    const { problem, order } = contact.review(v, ship);
    if (!order) return this.toast(problem);
    if (module === undefined) {
      this.approach(target);
      return this.toast(visibleName(v, target) + ' · Now tap a room.');
    }
    const mark = { ship: target, module };
    const { type } = t.modules[module];
    const warning = this.ship ? boltWarning(v, this.ship, t) : '';
    this.sheathe();
    this.resume();
    // Shown at once, and from the next view on because the ship has the order.
    this.marking = mark;
    const settle = (note: string) => {
      if (this.signal.aborted) return;
      if (this.marking === mark) this.marking = undefined;
      this.toast(note === 'Order confirmed' ? [`Attacking ${contact.visible(this.view, this.id) ? visibleName(this.view, target) : 'target'}`, MODULES[type].name, warning].filter(Boolean).join(' · ') : note);
      this.refresh();
    };
    // Like a course, this does not wait for earlier orders. In a fight the newest one counts.
    void session.send(order).then((receipt) => settle(message(receipt)), (error) => settle(String(error)));
  }
  private choose(id: number) {
    const s = this.view.ships[id];
    if (!s?.own) return;
    if (id !== this.id) this.haul = new Haul();
    this.state.ship = id;
    this.state.focus = select(id);
    this.place = undefined;
    this.state.goal = undefined;
    this.state.queue = false;
    this.moving = false;
    this.sheathe();
    this.contact = undefined;
    this.collapsed = false;
    this.scene.fit(s);
    this.state.follow = true;
    this.panel = '';
  }
  /** The order is given or dropped: back to the ship, if the view had been on it. */
  private resume() {
    this.state.steady = this.pointing;
    this.scene.back(this.state);
  }
  /** The next touch on the map says where to, or what to attack. */
  private get pointing() {
    return this.moving || this.attacking || this.positioning;
  }
  private pick(hit?: Picked) {
    if (this.view.result) {
      this.panel = '';
      this.state.focus = hit;
      if (hit?.kind === 'ship' && this.view.ships[hit.id]?.own) this.choose(hit.id);
      return;
    }
    if (this.colonyLesson) {
      this.state.focus = hit;
      if (hit?.kind === 'ship' && hit.person !== undefined) {
        const person = this.view.colony!.people[hit.person];
        if (person) this.toast(`${personName(person.looks)} · Health ${person.health}% · Happiness ${person.happiness}%`);
      } else if (hit?.kind === 'ship' && hit.module !== undefined) {
        const room = this.ship?.modules[hit.module];
        if (room) this.toast(MODULES[room.type].name + ' · ' + MODULES[room.type].about);
      }
      if (hit?.kind === 'depot') this.toast(stationName(this.view, hit.station));
      return;
    }
    this.limit = undefined;
    this.panel = '';
    this.scene.inspect(this.state, hit);
    this.state.focus = hit;
    this.place = hit?.kind === 'depot' ? hit.station : undefined;
    if (!hit) return;
    if (hit.kind === 'ship' && hit.id === this.id) this.resume();
    else if (hit.kind === 'site' || hit.kind === 'depot') this.scene.suspend(this.state, 'selection');
    if (hit.kind === 'depot') {
      this.panel = 'depot';
      return;
    }
    if (hit.kind === 'site') {
      this.panel = 'site';
      return;
    }
    if (hit.kind === 'freighter' || hit.kind === 'factory') {
      this.panel = 'neutral';
      return;
    }
    const s = this.view.ships[hit.id];
    if (!s) return;
    if (!s.own) {
      this.contact = new Contact(hit.id, s.sighting, this.id);
      this.contact.module = hit.module;
      this.panel = 'contact';
    } else {
      this.collapsed = false;
      if (hit.id !== this.id) {
        this.state.ship = hit.id;
        this.haul = new Haul();
        this.state.queue = false;
      }
      if (hit.person !== undefined) {
        this.person = hit.person;
        this.panel = 'person';
      } else if (hit.module !== undefined) this.panel = 'module';
    }
  }
  /** The ship and a place, both on the map. */
  private show(s: OwnShipView, d: { x: number; y: number; radius: number }) {
    this.state.follow = false;
    this.scene.both(s, d);
  }
  private edit(kind: Kind, part?: ModuleType) {
    if (!this.ship) return;
    if (this.draftBack?.id === this.id && this.draftBack.kind === kind) this.draftBack = undefined;
    this.panel = '';
    this.moving = false;
    this.sheathe();
    this.pointers.cancel();
    this.query('.toast').textContent = '';
    const target = this.query('.workshop');
    target.hidden = false;
    this.editor = new Editor(target, this.view, this.id, kind, this.view.practice, this.mission?.suggested);
    if (part) this.editor.pickPart(part, false);
  }
  private shelve(key: string, arg: string) {
    const e = this.editor!;
    const done = this.shelf.act(key, arg, e, false);
    if (!done) return false;
    const design = done.open;
    if (design) {
      const load = () => {
        if (this.editor !== e || this.panel !== 'designs') return;
        this.panel = '';
        e.load(design);
        this.query('.toast').textContent = '';
      };
      if (e.hasDraft) this.sure({
        title: 'Replace this draft?',
        text: `Open “${design.name}” over your draft? Undo can restore it while this editor is open. Your ship won’t change yet.`,
        yes: 'Replace draft',
        no: 'Keep draft',
      }, load);
      else load();
    } else {
      if (done.close) this.panel = '';
      if (done.note) this.toast(done.note);
    }
    return true;
  }
  /** Leaving for a warning has exactly the same draft semantics as Back.
   * It never confirms a dialog, places a hull or sends an edit to the host. */
  private saveGrid() {
    if (!this.editor) return true;
    const { plan } = this.editor;
    plan.save();
    if (!this.ship) {
      try {
        keepBlueprint(plan);
      } catch {
        this.toast('No room for a blueprint. Your draft is still open.');
        return false;
      }
    } else if (plan.saved === 'Draft only in memory') {
      this.toast('No room to save this draft. It is still open.');
      return false;
    }
    return true;
  }
  private leaveGrid() {
    this.editor?.close();
    this.editor = undefined;
    this.panel = '';
    this.query('.workshop').hidden = true;
    this.state.blueprint = undefined;
    this.state.goal = undefined;
    if (this.positioning) this.choose(this.id);
    this.positioning = false;
    if (!this.ship) {
      const first = owned(this.view)[0];
      if (first) this.choose(first.id);
      else {
        this.state.ship = -1;
        this.state.focus = undefined;
        this.scene.fit();
      }
    }
  }
  private placeHull() {
    const e = this.editor,
      s = this.ship;
    if (!e || !s) return;
    this.panel = '';
    this.positioning = true;
    this.state.blueprint = e.pieces;
    this.state.blueprintName = e.plan.name;
    this.state.follow = false;
    this.scene.cam.center = { x: s.x, y: s.y };
    this.scene.cam.scale = (Math.min(this.scene.cam.high, this.scene.cam.wide) * 0.43) / BOT_RANGE;
    this.state.goal = nearbySite(this.view, s, e.pieces);
  }
  private scrapShip() {
    const e = this.editor;
    if (!e?.canScrap || this.busy || this.id !== e.id || !this.ship || this.view.result) return;
    const draft = e.pieces;
    this.sure({
      title: 'Scrap ' + this.ship.name + '?',
      text: 'This removes the ship and its bots. Cargo and parts float as salvage for anyone. Ship jobs and transfers stop. You cannot undo this.',
      yes: 'Scrap ship', no: 'Keep ship',
    }, () => {
      if (this.editor !== e || e.pieces !== draft || !e.canScrap || this.id !== e.id ||
          !this.ship || this.busy || this.view.result || this.session.pause) return;
      void this.send({ type: 'scrapShip', ship: e.id }, () => {
        e.plan.discard();
        if (this.editor === e) {
          this.leaveGrid();
          // A receipt can precede the next view on a guest.
          const other = owned(this.view).find(({ id }) => id !== e.id);
          if (this.id === e.id && other) this.choose(other.id);
        }
      });
    });
  }
  private apply() {
    const e = this.editor;
    if (!e || e.connecting || !this.ship || this.busy) return;
    if (e.kind !== 'refit' && !this.positioning) {
      // Reviewing the core is safe while moving. Only positioning needs a valid launch.
      if (e.short) { e.scope = 'core'; this.panel = 'materials'; return; }
      const issue = e.issue;
      if (issue) return this.toast(issue);
      this.placeHull();
      return;
    }
    const g = this.state.goal;
    const position: Pose | undefined = g && { ...g, heading: g.heading ?? this.ship.heading };
    const command = e.command(position);
    if (!command) return this.toast(e.issue || 'Place the room first.');
    const { remove } = e.plan.change;
    if (e.kind === 'refit' && remove.length && this.agreed !== String(remove)) {
      const bay = remove.some(id => this.ship!.modules[id] && MODULES[this.ship!.modules[id].type].bots);
      this.sure(
        {
          title: (bay ? 'Refit ' : 'Dismantle ') + (remove.length === 1 ? 'one room?' : remove.length + ' rooms?'),
          text: (bay ? 'Bots keep working until a bay is connected to Command. The refit can reuse ' : 'You get back ') +
            e.returns + '. What does not fit floats beside the ship.',
          yes: bay ? 'Refit' : 'Dismantle',
        },
        () => {
          this.agreed = String(remove);
          this.apply();
        },
      );
      return;
    }
    this.agreed = '';
    void this.send(command, (made) => {
      e.plan.discard();
      if (this.editor === e) this.leaveGrid();
      if (made?.type === 'ship') this.choose(made.ship);
      else if (e.kind === 'refit' && (this.mission || this.state.follow)) this.choose(this.id);
    });
  }
  private async buyParts(cart: Checkout) {
    if (cart.results || this.buying || this.session.pause) return;
    this.sending = true;
    try {
      const task = purchase(cart, () => {
        const { view, pause } = this.session;
        return !this.signal.aborted && !pause && this.panel === 'buyMissing' && this.cart === cart &&
          this.id === cart.ship && this.editor?.plan === cart.draft && view?.ships[cart.ship]?.own && !view.result
          ? view : undefined;
      }, async command => {
        const receipt = await this.session.send(command);
        if (receipt.ok) {
          this.lastPurchase = receipt.tick;
          if (this.cart === cart) this.alerts.confirmed(command, receipt);
        }
        return receipt;
      });
      this.render();
      await task;
      const summary = purchaseSummary(cart);
      if (this.cart === cart && this.panel === 'buyMissing' && summary) {
        // A direct quote returns to the bill after payment so the receipt and outstanding parts stay visible.
        this.closePanel();
        if (!this.panel && this.editor) this.panel = 'materials';
        this.partsNotice = { panel: this.panel, text: summary + ' · ' + stationName(this.view, cart.station) };
      }
    } finally {
      this.sending = false;
      if (!this.signal.aborted) this.refresh();
    }
  }
  private closePanel() {
    if (this.panel === 'buyMissing') {
      this.panel = this.partsBack?.panel ?? (this.editor ? 'materials' : 'construction');
      this.restoreScroll = this.partsBack?.scroll;
      this.partsBack = undefined;
      this.cart = undefined;
      if (!this.panel) this.original?.focus({ preventScroll: true });
      return;
    }
    this.panel = this.panel === 'filter' ? 'module' : '';
    if (!this.panel) this.original?.focus({ preventScroll: true });
  }
  /** Opens Resources: the inventory, or the market that the depot runs. */
  private enter(floor: 'inventory' | 'rates' | 'transfer' | 'market' | 'colony' | 'bulk' | 'automation') {
    this.tradeNotice = undefined;
    if (!this.floor) {
      this.under = this.panel;
      if (this.panel) this.panelBack = scrollPosition(this.query('.panels'));
    }
    this.panel = '';
    this.floor = floor;
  }
  private leaveFloor(back = true) {
    if (this.ticket) this.market = this.ticket.market;
    this.ticket = this.tradeNotice = undefined;
    this.tradeError = '';
    this.restoreScroll = back ? this.panelBack : undefined;
    this.panelBack = undefined;
    this.automation = this.automationBack = undefined;
    this.floor = '';
    const { focus } = this.state;
    this.place = focus?.kind === 'depot' ? focus.station : undefined;
    this.panel = back ? this.under : '';
    this.under = '';
  }
  private inspect(g: Good) {
    if (g !== this.resource) this.craft = recipeOf(g)?.output ?? 1;
    this.resource = g;
    this.opened = true;
    this.enter('inventory');
  }
  /** The market list, the book of one resource, or an order for some of it. */
  private enterMarket(g?: Good, tab = 'book', n = 1, buy = true) {
    if (this.view.practice) return;
    if (tab !== 'ticket' && g) {
      this.ticket = undefined;
      this.tradeError = '';
    }
    const at = this.floor === 'market' ? this.market.at : this.place;
    this.enter('market');
    this.market.focus = false;
    if (!g) {
      this.ticket = undefined;
      this.market.tab = !this.editor && hasCargo(this.view, this.id) ? 'cargo' : 'book';
    }
    if (g) {
      this.resource = g;
      this.market.open(instruments(this.view).find((i) => i.id === g)!, tab, buy, n, this.cash, this.ship ? this.id : null);
    }
    this.market.at = at !== undefined && at < exchanges(this.view.map) ? at : undefined;
  }
  private openTransfer(tab: TransferPlan['tab'] = 'goods', station = this.place, good?: Good) {
    if (!this.view.colony || !this.ship || this.editor) return;
    this.transfer = new TransferPlan(this.view, this.id, station, tab, good);
    this.enter('transfer');
  }
  private transferAction(key: string, arg: string, side?: string) {
    const { view: v, transfer: t, ship: s, id: ship } = this;
    if (!v.colony || !s || !t || t.ship !== ship) return;
    if (key === 'approach' && t.station !== undefined) {
      void this.send({ type: 'visitDepot', ship, station: t.station, queue: this.state.queue }, () => this.leaveFloor(false));
    } else if (key === 'cancelBoard') void this.send({ type: 'board', ship, count: 0 });
    else if (key === 'recall') void this.send({ type: 'disembark', ship, people: [], least: null });
    else if (key === 'sendTransfer') {
      const command = t.command(v, s);
      if (command) void this.send(command, () => {
        t.selected.clear();
        if (command.type === 'board' || command.type === 'disembark') this.toast('Order received · Stay in range during the crossing.');
      });
    } else t.edit(key, arg, side, v, s);
  }
  /** The form can replace either the inventory list or any tab of a market
   * detail. Its pickup ship is independent of the current ship selection. */
  private beginTicket() {
    this.needBack = undefined;
    this.tradeNotice = undefined;
    this.tradeError = '';
    this.ticket = {
      floor: this.floor === 'inventory' ? 'inventory' : 'market',
      market: this.market.tab === 'ticket' && this.ticket ? this.ticket.market : Object.assign(new Exchange(), this.market),
      resource: this.resource, opened: this.opened, craft: this.craft,
      scroll: scrollPosition(this.query('.trading-floor')),
    };
  }
  private closeTicket() {
    const t = this.ticket;
    if (!t) return;
    this.ticket = undefined;
    this.tradeError = '';
    this.market = t.market;
    if (this.floor !== 'market') return;
    this.floor = t.floor;
    this.resource = t.resource;
    this.opened = t.opened;
    this.craft = t.craft;
    this.restoreScroll = t.scroll;
  }
  private submitTrade(command: TicketCommand) {
    const source = this.ticket;
    if (!source || this.busy) return;
    this.tradeError = '';
    void this.send(command, made => {
      // Leaving a pending order to look at another page or open another
      // ticket must not let a late receipt close that page.
      if (this.ticket !== source) return;
      const visible = this.floor === 'market';
      this.closeTicket();
      if (visible) this.tradeNotice = { command, made };
    }, note => {
      if (this.ticket === source) this.tradeError = note;
      else this.toast(note);
    });
  }
  private trade(key: string, arg: string, at?: string) {
    if (this.floor === 'bulk' && this.bulk) {
      const draft = this.bulk;
      if (key === 'leaveMarket') {
        if (this.view.colony && this.ship) this.enter('transfer');
        else this.leaveFloor();
      } else if (key === 'destination' && (draft.sent || draft.station !== +arg)) this.bulk = new Unload(+arg);
      else if (key === 'clearLoads') this.bulk = new Unload(draft.station);
      else if (key === 'loadShip' && !this.busy) draft.toggleShip(this.view, +arg);
      else if (key === 'load' && isGood(at ?? '')) draft.toggle(this.view, +arg, at as Good);
      else if (key === 'sendLoads') {
        const command = draft.command(this.view);
        if (command) void this.send(command, () => { draft.sent = true; });
      }
      return;
    }
    if (this.floor === 'transfer' && key !== 'floor' && key !== 'leaveMarket') {
      this.transferAction(key, arg, at);
      return;
    }
    const m = this.market,
      { stops } = this,
      item = m.item(instruments(this.view));
    switch (key) {
      case 'produce': {
        const recipe = recipeOf(this.resource, this.view.mode);
        if (this.floor === 'inventory' && this.ship && !this.editor && recipe && (arg === 'make' || arg === 'maintain'))
          void this.send({ type: 'produce', ship: this.id, good: recipe.good, qty: this.craft, kind: arg });
        break;
      }
      case 'work': {
        const order = this.ship?.production?.find(o => o.id === Number(at) && o.good === this.resource);
        if (this.floor === 'inventory' && !this.editor && order && order.job === undefined && (arg === 'pause' || arg === 'resume' || arg === 'cancel'))
          void this.send({ type: 'productionOrder', ship: this.id, order: order.id, action: arg });
        break;
      }
      case 'rateRoom':
        if ((this.floor === 'rates' || this.floor === 'inventory') && !this.editor && this.ship?.modules[+arg]?.fab) {
          this.leaveFloor(false);
          this.pick({ kind: 'ship', id: this.id, module: +arg });
        }
        break;
      case 'resourcesFilter':
        if (arg === 'all' || arg === 'owned' || arg === 'needed') this.resourceFilter = arg;
        break;
      case 'flyPurchase': {
        if (this.busy || this.editor || !this.session.view || this.session.view.tick <= this.pickupChanged) break;
        const orders = this.floor === 'market' && m.tab === 'orders';
        const notice = this.tradeNotice;
        if (!orders && receiptOrder(notice) !== +arg) break;
        // Reject stale buttons after a fill, reassignment, loss or a new route.
        const action = 'flyPurchase:' + arg + ':' + at;
        const flight = pickupFlight(this.session.view, +arg);
        if (!flight?.command || flight.action !== action || pickupFlight(this.view, +arg)?.action !== action) {
          this.toast('Pickup changed. Check My orders.');
          break;
        }
        const { command } = flight;
        void this.send(command, () => {
          // A late receipt must not close another ticket or a builder draft.
          if (orders ? this.floor !== 'market' || this.market.tab !== 'orders' : this.tradeNotice !== notice) return;
          this.leaveFloor(false);
          this.choose(command.ship);
        });
        break;
      }
      case 'dismissTrade':
        this.tradeNotice = undefined;
        break;
      case 'showOrders': {
        if (!this.tradeNotice) break;
        const id = receiptOrder(this.tradeNotice);
        this.enterMarket(this.tradeNotice.command.good, 'orders');
        if (id !== undefined) this.restoreScroll = () => {
          const target = this.query('.trading-floor').querySelector('[data-key="load-' + id + '"]');
          target?.querySelector('.actions')?.scrollIntoView({ block: 'nearest' });
        };
        break;
      }
      case 'trade':
        if (at && isGood(at)) {
          this.beginTicket();
          this.enterMarket(at, 'ticket', 1, arg === 'buy');
          if (!m.buy) m.source(m.item(instruments(this.view)), stops, this.id);
        }
        break;
      case 'level': {
        this.beginTicket();
        const station = m.at;
        m.open(item, 'ticket', arg === 'buy', 1, this.cash, this.ship ? this.id : null);
        m.at = station;
        if (!m.buy) m.source(item, stops, this.id);
        m.kind = 'limit';
        m.price = Number(at) / CREDIT;
        break;
      }
      case 'quantity':
        this.tradeError = '';
        m.qty = Math.max(1, Math.min(+arg, m.maximum(item, this.cash, this.free, stops)));
        break;
      case 'good':
        this.enterMarket(arg as Good);
        break;
      case 'floor':
        if (arg !== 'colony' && innerHeight > innerWidth &&
          !this.el.dispatchEvent(new CustomEvent('landscape-needed', {
            cancelable: true, bubbles: true, detail: () => this.run('floor:' + arg),
          }))) break;
        // The same resource stays in front on both sides, and an order that was begun stays too.
        if (arg === 'rates' && this.ship && !this.editor) {
          this.enter('rates');
          break;
        }
        if (this.floor === 'rates' && arg === 'inventory') {
          this.enter('inventory');
          break;
        }
        if (arg === 'colony' && this.view.colony) {
          if (this.editor || !this.ship) this.enter('colony');
          else this.openTransfer('colony', this.view.colony.station);
          break;
        }
        if (arg === this.floor) {
          if (arg === 'transfer' && this.transfer?.tab === 'colony') this.transferAction('manifest', 'goods');
          break;
        }
        if (arg === 'market' && !this.editor && hasCargo(this.view, this.id) && !this.ticket) {
          this.enterMarket();
          break;
        }
        if (arg === 'transfer') {
          this.openTransfer('goods', this.floor === 'market' ? m.at ?? this.place : this.place, this.floor === 'market' ? m.selected as Good : this.resource);
        } else if (this.floor === 'transfer' && this.transfer) {
          const { good } = this.transfer.cargo;
          if (arg === 'inventory') this.inspect(good);
          else {
            this.enterMarket(good);
            const station = this.transfer.station;
            if (station !== undefined && station < exchanges(this.view.map)) m.at = station;
          }
        } else if (arg === 'inventory') {
          const { focus } = m;
          this.inspect(m.selected as Good);
          this.opened = focus;
        } else {
          const { opened } = this;
          if (m.selected !== this.resource) this.enterMarket(this.resource);
          else this.enter('market');
          m.focus = opened;
          if (!opened && m.tab === 'ticket') m.tab = 'book';
        }
        break;
      case 'depot':
      case 'site': {
        // Both are places on the map.
        if (this.editor) break;
        const to = key + ':' + (arg || this.exchangeStation);
        this.leaveFloor(false);
        this.run(to);
        break;
      }
      case 'fetch':
        this.tradeError = '';
        if (m.buy) m.at = +arg;
        else m.source(item, stops, this.id, +arg);
        m.review = false;
        break;
      case 'market':
        if (this.ticket && m.tab === 'ticket' && arg === 'book' && !this.panel) {
          this.closeTicket();
          break;
        }
        this.ticket = this.tradeNotice = undefined;
        this.tradeError = '';
        this.panel = '';
        m.focus = true;
        m.tab = arg;
        m.review = false;
        break;
      case 'list':
        m.focus = this.opened = false;
        break;
      case 'side':
        this.tradeError = '';
        if (m.tab !== 'ticket') {
          this.beginTicket();
          const at = m.at;
          m.open(item, 'ticket', arg === 'buy', 1, this.cash, this.ship ? this.id : null);
          m.at = at;
        }
        else m.buy = arg === 'buy';
        if (!m.buy) m.source(item, stops, this.id, m.at);
        break;
      case 'allGoods':
        m.tab = 'book';
        m.focus = false;
        break;
      case 'showCargo':
        if (!this.editor && this.ship) m.tab = 'cargo';
        break;
      case 'cargoDepot':
      case 'includeCargo':
      case 'sellHold': {
        if (this.floor !== 'market' || m.tab !== 'cargo' || this.editor || !this.ship || this.busy) break;
        const sale = this.shipSale;
        if (key === 'includeCargo' && isGood(arg)) sale.toggle(arg);
        else if (key === 'cargoDepot') {
          const plan = sale.plan(this.view, this.ship);
          if (!plan.near && plan.station === +arg && ready(this.ship)) {
            void this.send({ type: 'visitDepot', ship: this.id, station: +arg, queue: this.state.queue },
              () => { sale.message = 'Route set. Sell when the ship is in range.'; });
          }
        } else if (key === 'sellHold') {
          const command = sale.command(this.view, arg, at);
          if (command) void this.send(command, (made, tick) => {
            if (made?.type === 'transfer') sale.accepted(made.transfer, tick);
          }, note => { sale.message = note; });
        }
        break;
      }
      case 'sellCargo': {
        if (m.tab !== 'ticket' || m.buy || m.review || m.preview(item, this.cash, this.free, stops).problem) break;
        const sale = m.command(item, stops);
        if (sale.type === 'sellCargo') this.submitTrade(sale);
        break;
      }
      case 'review':
        if (!m.preview(item, this.cash, this.free, stops).problem) m.review = true;
        break;
      case 'edit':
        this.tradeError = '';
        m.review = false;
        break;
      case 'submit': {
        if (m.tab !== 'ticket' || (!m.review && m.kind !== 'market')) break;
        const back = this.needBack;
        if (back?.via === 'needBuy' && m.buy && back.good === m.selected) {
          const n = supplyOptions(this.view, back.ship, back.ref, back.good)?.buy;
          if (!n || m.qty > n) {
            this.tradeError = n ? 'Now short ' + n + '. Adjust quantity to continue.' : 'No remaining shortage. Return to the plan.';
            m.review = false;
            break;
          }
        }
        const order = m.command(item, stops);
        if (order.type === 'placeOrder' && !m.preview(item, this.cash, this.free, stops).problem) this.submitTrade(order);
        break;
      }
      case 'cancelOrder':
        void this.send({ type: 'cancelOrder', order: +arg });
        break;
      case 'stopPickup':
        void this.send({ type: 'routePurchase', order: +arg, ship: null });
        break;
      case 'reviewPaid':
        this.pickups.expanded = !this.pickups.expanded;
        break;
      case 'selectPaid':
        if (!this.busy && this.view.tick > this.pickupChanged) this.pickups.selectPaid(this.view);
        break;
      case 'pickLot':
        this.pickups.toggle(this.view, arg);
        break;
      case 'collectPaid': {
        const command = this.pickups.command(this.view);
        if (command) void this.send(command, () => this.pickups.clear());
        break;
      }
      case 'clearPaid':
        this.pickups.clear();
        break;
      case 'replaceOrder':
        this.sure({
          title: 'Cancel order #' + arg + ' and prepare a replacement?',
          text: 'The old order loses its place. You can edit the unfilled amount before submitting a new order.',
          yes: 'Cancel & replace', no: 'Keep order',
        }, () => void this.send({ type: 'cancelOrder', order: +arg }, () => { this.replacing = +arg; }));
        break;
      case 'pickup': {
        if (!this.ship || this.editor) break;
        if (this.view.colony) {
          this.openTransfer('goods', Number(at), arg as Good);
          const transfer = this.transfer!;
          transfer.cargo.receive = true;
          transfer.cargo.select(arg as Good, this.id);
          break;
        }
        this.leaveFloor(false);
        this.panel = 'transfer';
        this.haul = new Haul();
        this.haul.station = Number(at);
        this.haul.pinned = true;
        this.haul.receive = true;
        this.haul.select(arg as Good, this.id);
        break;
      }
      case 'portfolio':
        this.panel = 'portfolio';
        break;
      case 'leaveMarket':
        this.leaveFloor();
        break;
    }
  }
  /** Only a draft link lives on the phone. The original plan and any physical
   * work already begun stay with the host. Resolve IDs again on every action. */
  private needBack?: { ship: number; ref: string; good: Good; via: string };
  private reviewNeed(via: string, good: Good, ref: string) {
    const { view: v, id: ship } = this;
    const x = supplyOptions(v, ship, ref, good);
    if (!x) return this.toast('This shortage has changed.');
    if (via === 'needBuy' && x.buy) {
      const item = instruments(v).find(i => i.id === good);
      if (!item) return;
      const s = this.ship!;
      const at = s.near.station ?? stationNear(v, ship);
      this.beginTicket();
      this.enterMarket(good, 'ticket', Math.min(x.buy, 100000));
      this.market.at = v.map.stations[at]?.colony ? stationNear(v, ship) : at;
      if (!item.receivers.some(r => r.id === ship) || !spaceFor(s, good)) this.market.destination = null;
      const quote = this.market.preview(item, this.cash, this.free, this.stops);
      if (quote.p.cost > 0) this.market.budget = quote.p.cost;
      this.market.review = !quote.problem && quote.p.size > 0;
    } else if (via === 'needStock' && x.stock) {
      const { draft } = x.stock;
      if (v.colony) {
        this.openTransfer('goods', draft.station, good);
        const cargo = this.transfer!.cargo;
        cargo.peer = draft.peer;
        cargo.station = draft.station;
        cargo.receive = true;
        cargo.select(good, ship);
        cargo.sync(ship, [{ good, max: draft.n }]);
        cargo.edit(draft.n);
      } else {
        this.leaveFloor(false);
        this.haul = draft;
        this.panel = 'transfer';
      }
    } else if (via === 'needMake' && x.factory) {
      if (x.factory.id !== ship) this.choose(x.factory.id);
      this.inspect(good);
      this.craft = Math.min(x.n, 100000);
    } else if (via === 'needMine' && x.mine) {
      this.leaveFloor(false);
      this.choose(x.mine.ship);
      this.pick({ kind: 'site', id: x.mine.rock });
      this.show(this.ship!, v.rocks[x.mine.rock]);
    } else return this.toast('Availability changed. Check the plan again.');
    this.needBack = { ship, ref, good, via };
  }

  private returnToNeed() {
    const back = this.needBack;
    this.needBack = undefined;
    this.leaveFloor(false);
    if (!back || this.view.result || !this.view.ships[back.ship]?.own) return;
    const { ship, ref } = back;
    this.choose(ship);
    const s = this.ship!, id = Number(ref.slice(1));
    if (ref === 'build') this.panel = 'construction';
    else if (ref.startsWith('g')) {
      if (s.ghosts[id]) this.pick({ kind: 'ship', id: ship, module: id });
      else this.panel = 'construction';
    } else {
      const o = s.production?.find(row => row.id === id);
      if (o?.job !== undefined) {
        this.automation = new Automation(this.view, ship, String(o.job));
        this.enter('automation');
      } else if (o) this.inspect(o.good);
      else this.toast('Original order no longer active.');
    }
  }

  private openAutomation(manager: Automation) {
    if (this.floor === 'inventory' || this.floor === 'rates' || this.floor === 'transfer')
      this.automationBack = { floor: this.floor, scroll: scrollPosition(this.query('.trading-floor')) };
    this.automation = manager;
    this.enter('automation');
  }

  private closeAutomation() {
    if (this.automationBack) {
      this.floor = this.automationBack.floor;
      this.restoreScroll = this.automationBack.scroll;
      this.automation = this.automationBack = undefined;
    } else this.leaveFloor();
  }

  private manage(key: string, arg: string, n: string, qty?: number) {
    const manager = this.automation;
    const s = this.ship;
    if (!manager || !s || this.id !== manager.ship) return;
    if (key === 'leaveMarket') {
      if (!this.view.ships[this.state.ship]?.own) {
        this.leaveFloor(false);
        this.choose(manager.ship);
      } else this.closeAutomation();
      return;
    }
    if (key === 'construction' && constructionJob(s)) {
      this.panel = 'construction';
      return;
    }
    if (!unlocked(s.automation)) return;
    if (key === 'autoRoom') {
      if (s.modules[+arg]) {
        manager.room = +arg;
        this.limit = undefined;
        this.panel = 'module';
      }
      return;
    }
    if (this.busy) return;
    const command = manager.act(this.view, s, key, arg, n, qty);
    if (!command) return;
    const send = async (order: Command): Promise<void> => {
      const steps = order.type === 'automationJob' && (order.action === 'up' || order.action === 'down')
        ? prioritySteps(s, order.job, order.action) : 1;
      for (let i = 0; i < steps; i++) {
        if (this.automation !== manager || this.id !== manager.ship || !unlocked(this.ship?.automation)) return;
        let accepted = false;
        await this.send(order, () => {
          accepted = true;
          manager.accepted(s, order);
        }, error => manager.refused(error));
        if (!accepted) return;
      }
      // Several ores make several jobs. The host has to take each before the next goes out.
      const next = manager.more();
      if (next) await send(next);
    };
    if ((command.type === 'automationJob' || command.type === 'productionOrder') && command.action === 'cancel') {
      const job = command.type === 'automationJob' ? activeJobs(s).find(j => j.id === command.job) :
        basicOrders(s).find(o => o.id === command.order);
      if (!job) return;
      const title = 'plan' in job ? jobTitle(job) : orderTitle(job);
      this.sure({ title: 'Remove ' + title + '?', yes: 'Remove job', no: 'Keep job' }, () => {
        if (this.ship && manager.act(this.view, this.ship, key, arg, n)) void send(command);
      });
    } else void send(command);
  }

  run(action: string) {
    const [key, arg, n] = action.split(':');
    const { state, session, view: v, ship: s, id: ship, editor: e } = this;
    const module = this.moduleId;
    const room = s && module !== undefined ? s.modules[module] : undefined;
    const send = (c: Command, ok?: () => void) => void this.send(c, ok);
    const done = () => {
      this.panel = '';
      this.moving = false;
      this.sheathe();
      state.goal = undefined;
      this.resume();
    };
    if (key === 'course' && this.colonyLesson && s && !this.busy && !session.pause) {
      const order = this.colonyLesson.act(arg, v, ship, s);
      if (order) send(order, () => {
        if (s.near.station !== null && ['transfer', 'board', 'disembark'].includes(order.type)) {
          state.follow = false;
          this.scene.frameWork(s, v.map.stations[s.near.station]);
        } else this.choose(ship);
      });
      this.render();
      return;
    }
    const onCarrier = this.floor === 'automation' && ship !== state.ship;
    // Following an order or shortage into another screen selects its owner.
    // Back from the review itself returns to the ship that opened Transfer.
    if (onCarrier && (key === 'resource' || key === 'rates' || key.startsWith('need'))) {
      this.leaveFloor(false);
      this.choose(ship);
    }
    if (key.startsWith('need') && isGood(arg) && n && !this.busy && !e && !v.result) {
      this.reviewNeed(key, arg, n);
      this.render();
      return;
    }
    const back = this.needBack;
    if (back && !onCarrier && (key === 'leaveMarket' || (key === 'market' && arg === 'book' && !!this.ticket) ||
        (key === 'close' && !this.floor && (this.panel === 'transfer' || this.panel === 'site')))) {
      this.returnToNeed();
      this.render();
      return;
    }
    if (back && (key === 'floor' || key === 'dangerMap' || key === 'switchShip' || key === 'mine' || key === 'approach'))
      this.needBack = undefined;
    if (key === 'planFreight' && !e && !v.result && !this.busy && isGood(n)) {
      const cargo = this.floor === 'transfer' && this.transfer?.tab === 'goods' && this.transfer.station !== v.colony?.station
        ? this.transfer.cargo : this.panel === 'transfer' ? this.haul : undefined;
      const draft = cargo?.planFreight(v, ship, +arg, n);
      if (draft) this.openAutomation(draft);
      else this.toast('Transfer changed. Check the cargo and carrier.');
      this.render();
      return;
    }
    if (key === 'repeatRoute' && !e && !v.result && !this.busy && isGood(n)) {
      const draft = repeatRoute(v, +arg, n, ship);
      if (!draft) this.toast('Check the delivery and available Core ships.');
      else {
        this.leaveFloor(false);
        this.choose(draft.ship);
        this.automation = draft;
        this.enter('automation');
      }
      this.render();
      return;
    }
    if (key === 'startingMap') {
      if (this.page && v.result) inspectStart(this.query('.console'), v.report?.startingMap, this.signal);
      return;
    }
    if (key === 'inspectPrice') {
      if (this.page === 'goods' && v.result && isGood(arg)) inspectPrice(this.query('.console'), v, arg, this.signal);
      return;
    }
    if (key === 'inspectHull') {
      if (this.page) inspectHull(this.query('.console'), v, +arg, +n, this.signal);
      return;
    }
    if (key === 'digits') {
      const input = this.query<HTMLInputElement>(`input[name="${CSS.escape(arg)}"]`);
      if (input) {
        const max = arg === 'qty' ? () => this.market.maximum(this.market.item(instruments(this.view)), this.cash, this.free, this.stops) : undefined;
        this.refreshPad = numberPad(input, max);
      }
      return;
    }
    if (key === 'inc' || key === 'dec') {
      step(this.el, key, arg);
      return;
    }
    if (key === 'option') {
      const choice = this.el.querySelector<HTMLElement>(`[data-do="${CSS.escape(action)}"]`);
      if (choice && choice.getAttribute('aria-pressed') === 'false') this.picked(arg, choice.dataset.value!);
      return;
    }
    if (key === 'dangerMap') {
      if (!this.saveGrid()) return;
      this.query<HTMLDialogElement>('.number-pad[open]')?.close();
      if (e && this.ship && (e.plan.touched || e.kind !== 'refit' || e.plan.design)) this.draftBack = { id: e.id, kind: e.kind };
      this.el.querySelector('.console > .ask')?.dispatchEvent(new Event('leave'));
      this.pointers.cancel();
      if (this.floor) this.leaveFloor(false);
      if (e) this.leaveGrid();
      this.panel = '';
      this.peeking = !!session.pause;
      if (v.ships[+arg]?.own) this.choose(+arg);
      else if (this.ship) this.choose(this.id);
      else this.scene.fit();
    } else if (key === 'draftBack' && this.draftBack && !e && !this.floor && !v.result) {
      const { id, kind } = this.draftBack;
      if (v.ships[id]?.own) {
        this.choose(id);
        this.edit(kind);
      }
    } else if (key === 'close') this.closePanel();
    else if (key === 'stores') this.stores.toggle();
    else if (key === 'hide' || key === 'hold') this.peeking = key === 'hide';
    else if (key === 'skip' || key === 'exit') {
      this.exit();
      return;
    } else if (key === 'nextLesson' || key === 'lessonTour') this.mission?.next(key === 'lessonTour');
    else if (key === 'debug') debugMenu(this.el.closest<HTMLElement>('.bf')!, this.signal, session);
    else if (key === 'save')
      void session.save().then(
        () => this.toast('Saved at ' + displayTime(session.savedTick)),
        (err) => this.toast(String(err)),
      );
    else if (key === 'pair') void session.pair().catch((err) => this.toast(String(err)));
    else if (key === 'pause' && !session.pause && session.phase === 'playing') session.askPause();
    else if (key === 'resume') {
      if (!holdOf(session, v)?.resume) return;
      session.resume();
      if (this.panel === 'menu') this.panel = '';
    } else if (key === 'concede') {
      this.sure({ title: 'Concede this match?', yes: 'Concede' }, () => send({ type: 'concede' }));
    } else if (key === 'draw') send({ type: 'offerDraw', on: !v.corps[v.seat].offersDraw });
    else if (key === 'expandDepot') send({ type: 'expandDepot', station: this.payer });
    else if (key === 'buyMissing' || key === 'pickupParts' || key === 'quoteParts') {
      const direct = key === 'quoteParts';
      const allowed = direct ? e && !this.positioning && !this.floor && !this.panel && !e.connecting &&
        e.id === ship && arg === (e.quoteScope ?? 'refit') :
        ['partInfo', 'construction', 'materials', 'buyMissing'].includes(this.panel);
      if (s && allowed && !this.buying && !v.practice && !v.result) {
        if (direct && e?.quoteScope) e.scope = e.quoteScope;
        if (this.panel !== 'buyMissing') {
          this.partsNotice = undefined;
          this.partsBack = { panel: this.panel, scroll: scrollPosition(this.query('.panels')) };
        }
        const station = key === 'pickupParts' ? +arg : this.panel === 'buyMissing' ? this.cart?.station : undefined;
        const selection = this.panel === 'partInfo' && this.info ? e?.selection(this.info, this.selectedInfo) :
          this.panel === 'buyMissing' ? this.cart?.selection : undefined;
        const scope = this.panel === 'buyMissing' ? this.cart?.scope : direct || this.panel === 'materials' ? e?.purchaseScope : undefined;
        this.cart = review(v, ship, e?.plan, station, selection, scope);
        this.panel = 'buyMissing';
      }
    } else if (key === 'confirmParts' && this.panel === 'buyMissing' && this.cart) void this.buyParts(this.cart);
    else if (key === 'bulk' && s && !e && +arg < exchanges(v.map)) {
      this.bulk = new Unload(+arg);
      this.enter('bulk');
    } else if (key === 'repeatHaul' && s && !this.busy && isGood(n)) {
      if (this.floor === 'transfer' && this.transfer?.tab === 'goods') this.transfer.cargo.repeat(v, ship, +arg, n);
      else if (this.panel === 'transfer') this.haul.repeat(v, ship, +arg, n);
    } else if (key === 'cancelTransfer') send({ type: 'cancelTransfer', transfer: +arg });
    else if (key === 'resource' && isGood(arg)) this.inspect(arg);
    else if (key === 'rates' && s && !e) this.enter('rates');
    else if (key === 'resources') {
      this.opened = false;
      this.enter('inventory');
    } else if (key === 'exchange') this.enterMarket(isGood(arg) ? arg : undefined);
    else if (key === 'extend' && session.mode !== 'guest' && v.seat === 0 && v.result?.reason === 'cash') {
      send({ type: 'extend' });
    } else if (key === 'result') {
      this.panel = '';
      this.page = this.lastPage;
    } else if (key === 'page' && isPage(arg)) {
      this.page = this.lastPage = arg;
      rememberPage(v, arg);
    } else if (key === 'seeMap') this.page = '';
    else if (key === 'menu' || key === 'race' || key === 'alerts') {
      this.panel = key;
      if (key === 'alerts') this.alerts.open(v);
    } else if (key === 'partsQueue' && s && !this.busy && !v.result) {
      const job = constructionJob(s);
      if (arg === 'start' && !job && this.panel === 'construction' && units(s.materials?.batches ?? {}))
        send({ type: 'queueParts', ship, action: arg });
      else if (job && ((arg === 'pause' && !job.paused) || (arg === 'resume' && job.paused)))
        send({ type: 'queueParts', ship, action: arg });
      else if (job && arg === 'cancel') {
        const cancel = () => {
          if (this.id === ship && this.ship && constructionJob(this.ship) && !this.busy)
            send({ type: 'queueParts', ship, action: 'cancel' });
        };
        if (this.panel === 'construction') cancel();
        else this.sure({ title: 'Stop making parts?', yes: 'Remove job', no: 'Keep job' }, cancel);
      }
    } else if (key === 'automation' && s && !e && !v.result) {
      this.openAutomation(new Automation(v, ship, arg, v.rocks[+n]?.ores));
    } else if (this.floor === 'automation' && !this.panel) this.manage(key, arg, n);
    else if (this.floor && this.floor !== 'automation') this.trade(key, arg, n);
    else if (key === 'paths') switchPaths();
    else if (key === 'coverage') switchCoverage();
    else if (key === 'apply') this.apply();
    else if (key === 'scrapShip') this.scrapShip();
    else if (key === 'leaveGrid') {
      if (this.saveGrid()) this.leaveGrid();
    } else if (key === 'cancel') {
      if (this.positioning) {
        this.positioning = false;
        state.blueprint = undefined;
        this.scene.fit(s);
        state.follow = true;
      }
      // The next Move changes the course again, it does not add to it.
      if (this.moving) state.queue = false;
      done();
    } else if (key === 'stop') {
      const stop = () => { if (this.id === ship) send({ type: 'stop', ship }, done); };
      if (s?.combat?.paused) this.sure({
        title: 'Stop and discard the paused route?',
        text: s.combat.attack ? 'Use End attack to keep the paused route.' : 'You will lose the saved stops and paused jobs.',
        yes: 'Stop and discard', no: 'Keep route',
      }, stop);
      else stop();
    } else if (key === 'endAttack' || key === 'pursue' || key === 'resumeRoute') {
      const attack = s?.combat?.attack;
      if (key === 'resumeRoute' ? canResume(s?.combat) :
        attack && (key === 'endAttack' || (attack.helm === 'manual' && attack.armed))) {
        this.pointers.cancel();
        send({ type: key, ship }, () => { if (this.id === ship) done(); });
      }
    } else if (e && !this.positioning && !v.result) {
      if (key === 'partInfo') {
        this.info = arg as ModuleType;
        this.panel = 'partInfo';
      } else if (key === 'partsScope' && this.panel === 'materials' && (arg === 'core' || arg === 'whole')) {
        e.scope = arg;
        this.partsNotice = undefined;
      } else if (key === 'materials' || key === 'capacity') {
        if (key === 'materials') e.scope = e.purchaseScope && e.short ? 'whole' : 'core';
        this.panel = key;
      } else if (key === 'designs') {
        this.shelf.open(e);
        this.panel = key;
      } else if (this.shelve(key, arg)) {
        // Designs live on this phone. They work while the host is away too.
      } else if (key === 'use') {
        this.panel = '';
        e.pickPart(arg as ModuleType, false);
      } else if (!this.busy) {
        if (key === 'resetPlan')
          this.sure({ title: 'Discard this draft?', text: 'The ship stays as it is.', yes: 'Discard' }, () => {
            this.panel = '';
            if (this.editor === e) e.act(key, arg);
          });
        else e.act(key, arg);
      }
    } else if (key === 'relief') {
      state.follow = false;
      this.scene.fit();
      const { cam } = this.scene;
      const home = v.map.zones[v.seat];
      cam.center = { x: home.x, y: home.y };
      cam.scale = clamp(Math.min(cam.wide, cam.high) / (home.radius * 2.6), cam.min, cam.max);
      this.panel = '';
      this.toast('A replacement ship is heading to your starting zone.');
    } else if (key === 'fit') {
      state.follow = false;
      this.scene.fit();
      this.panel = '';
    } else if (key === 'in' || key === 'out') {
      this.scene.zoom(key === 'in' ? 1.6 : 1 / 1.6, state);
    } else if (key === 'center') {
      if (this.positioning && s) {
        this.scene.cam.center = { x: s.x, y: s.y };
        this.scene.cam.scale = (Math.min(this.scene.cam.wide, this.scene.cam.high) * 0.43) / BOT_RANGE;
      } else this.choose(ship);
    } else if (key === 'choose' || key === 'switchShip') {
      // A finger still held on the map must not send its order to the new ship.
      this.pointers.cancel();
      this.choose(+arg);
    } else if (key === 'collapse') this.collapsed = !this.collapsed;
    else if (key === 'reviewFare' && s && +arg === ship && v.colony && !v.result && !e) {
      this.openTransfer('passengers', v.colony.station);
    } else if (key === 'checkWarp' && !v.result && !v.colony && !e) {
      const hull = v.ships[+arg];
      const part = hull?.own && hull.modules[+n];
      if (!part || !isProject(part.type)) return;
      this.pointers.cancel();
      if (+arg !== ship) this.choose(+arg);
      this.pick({ kind: 'ship', id: +arg, module: +n });
    } else if (key === 'checkWork' && !v.result && !e) {
      const hull = v.ships[+arg];
      const link = this.attention.target(+arg, n);
      if (!link || !hull?.own) return;
      this.pointers.cancel();
      if (+arg !== ship) this.choose(+arg);
      if ('room' in link && hull.modules[link.room]) this.pick({ kind: 'ship', id: +arg, module: link.room });
      else if ('job' in link && activeJobs(hull).some(j => j.id === link.job)) {
        this.automation = new Automation(v, +arg, String(link.job));
        this.enter('automation');
      } else if ('good' in link) this.inspect(link.good);
      else if ('people' in link && hull.life) this.panel = 'passengers';
    } else if (key === 'notice') {
      const a = v.feed[+arg];
      if (!a) return;
      const target = noticeTarget(a, v, !!s);
      if (!target) return;
      if (target === 'delivery' && v.colony && s) {
        this.openTransfer('colony', v.colony.station);
        return;
      }
      if (target === 'contract' && a.good) {
        this.enterMarket(a.good, 'book');
        this.market.focus = true;
        return;
      }
      if (target === 'order' && a.good) {
        this.enterMarket(a.good, 'orders');
        this.market.focus = true;
        return;
      }
      if (target === 'site') this.pick({ kind: 'site', id: a.rock! });
      else if (target === 'depot') this.pick({ kind: 'depot', station: a.station! });
      else {
        this.choose(a.ship!);
        if (target === 'module') this.pick({ kind: 'ship', id: a.ship!, module: a.module });
        else this.panel = 'systems';
      }
    } else if (s) {
      switch (key) {
        case 'build':
          this.edit('refit');
          break;
        case 'newShip':
          this.edit('ship');
          break;
        case 'newStation':
          this.edit('station');
          break;
        case 'queueMove':
        case 'move':
          if (key === 'queueMove') state.queue = true;
          this.pointers.cancel();
          this.panel = '';
          this.sheathe();
          this.moving = true;
          this.scene.suspend(state, 'order');
          state.goal = undefined;
          break;
        case 'takeAim':
          this.takeAim(s);
          break;
        case 'followContact':
          if (this.contact?.visible(v, ship)) this.followHull(this.contact.target);
          break;
        case 'queue':
          state.queue = !state.queue;
          break;
        case 'confirm':
          if (this.positioning) this.apply();
          break;
        case 'pop':
          send({ type: 'undoWaypoint', ship });
          break;
        case 'site':
          this.pick({ kind: 'site', id: +arg });
          if (this.site) this.show(s, this.site);
          break;
        case 'depots':
          this.panel = 'depots';
          break;
        case 'depot':
          this.pick({ kind: 'depot', station: +arg });
          this.show(s, v.map.stations[this.station]);
          break;
        case 'lessonMine': {
          const entry = this.nearestOre;
          if (this.mission && entry) send({ type: 'mine', ship, rock: +entry[0], queue: false }, done);
          break;
        }
        case 'lessonFly': {
          if (this.mission?.phase !== 'target' || this.busy) break;
          const spot = firingSpot(v, s);
          if (spot) send({ type: 'move', ship, ...spot, heading: null, queue: false }, done);
          break;
        }
        case 'lessonTarget': {
          const cmd = nextBatch(s);
          if (this.mission && cmd)
            send({ type: 'setRecipe', ship, ...cmd }, () => {
              this.limit = undefined;
              done();
            });
          break;
        }
        case 'mine':
          if (state.focus?.kind === 'site') {
            const rock = this.site;
            const queue = arg === 'first' ? arg : arg === 'last';
            send({ type: 'mine', ship, rock: state.focus.id, queue }, () => {
              // During an attack only Mine now sends it there.
              if (rock && (!queue || (queue === 'first' && !s.combat?.attack)) && ship === this.id) {
                state.follow = false;
                this.scene.frameWork(s, rock);
              }
              done();
            });
          }
          break;
        case 'claim':
          if (state.focus?.kind === 'site') {
            const { id: rock } = state.focus;
            const { site } = this;
            const by = claimer(v, ship, rock);
            send({ type: 'claim', ship: by, rock }, () => {
              // Both are in view, to see the bot go over.
              const sender = v.ships[by];
              if (site && sender?.own) {
                state.follow = false;
                this.scene.frameWork(sender, site, true);
              }
              done();
            });
          }
          break;
        case 'callBack':
          if (state.focus?.kind === 'site') {
            const by = sender(v, state.focus.id);
            if (by) send({ type: 'claim', ship: by.id, rock: null });
          }
          break;
        case 'approach':
          send({ type: 'visitDepot', ship, station: (this.panel === 'transfer' ? this.haul.station : undefined) ?? this.station, queue: arg === 'last' || state.queue }, done);
          break;
        case 'stance':
          send({ type: 'setStance', ship, stance: arg as Stance });
          break;
        case 'aim':
          if (this.contact) {
            this.contact.module = +arg;
            state.focus = { kind: 'ship', id: this.contact.target, module: +arg };
          }
          break;
        case 'attack': {
          const order = this.contact?.review(v, ship).order;
          const focus = this.contact;
          if (order && focus) send(order, () => {
            done();
            if (focus.visible(this.view, this.id)) this.toast('Attacking ' + visibleName(this.view, focus.target));
          });
          break;
        }
        case 'collect':
          send({ type: 'setCollect', ship, on: !s.collect });
          break;
        case 'rescue':
          if (!v.colony || !s.life?.berths || !s.life.free) break;
          if (arg === 'outside' && outside(v)) send({ type: 'rescue', ship, rock: null });
          else if (!arg && state.focus?.kind === 'site' && this.site?.live && this.site.ship)
            send({ type: 'rescue', ship, rock: state.focus.id }, done);
          break;
        case 'transfer':
          if (v.colony) {
            this.openTransfer(arg === 'passengers' ? 'passengers' : arg === 'colony' ? 'colony' : 'goods');
            break;
          }
          this.panel = 'transfer';
          if (!this.haul.pinned || arg === 'depot') {
            this.haul = new Haul();
            this.haul.station = this.place ?? s.near.station ?? this.station;
          }
          break;
        case 'direction':
          this.haul.receive = arg === 'receive';
          if (!this.haul.receive) this.haul.pinned = false;
          break;
        case 'cargoItem':
          this.haul.select(arg as Good);
          break;
        case 'maximum':
          this.haul.edit(this.haul.maximum(v, ship), v, ship);
          break;
        case 'sendTransfer':
          if (this.haul.readyToSend(v, ship)) send(this.haul.command(ship, v), () => { this.haul.pinned = false; });
          break;
        case 'person':
          this.person = +arg;
          this.panel = 'person';
          break;
        case 'passengers':
          this.panel = 'passengers';
          break;
        case 'module':
          this.pick({ kind: 'ship', id: ship, module: +arg });
          break;
        case 'rename':
          this.renameFor = ship;
          this.rename = s.name;
          this.panel = 'rename';
          break;
        case 'nameShip': {
          const order = this.renameOrder();
          if (order) send(order, done);
          break;
        }
        case 'jettison': {
          const [good] = stockKinds(stockAboard(v, ship));
          if (good) {
            this.eject = { good, amount: 1 };
            this.panel = key;
          }
          break;
        }
        case 'releaseCargo': {
          const { good, amount } = this.eject;
          const enough = () => amount > 0 && amount <= (stockAboard(this.view, ship)[good] ?? 0);
          if (enough())
            this.sure(
              {
                title: 'Release ' + amount + ' ' + GOOD_INFO[good].name + '?',
                text: 'It floats into space, and Auto collect turns off.',
                yes: 'Release',
              },
              () =>
                enough()
                  ? send({ type: 'jettison', ship, goods: { [good]: amount } }, done)
                  : this.toast('The cargo has changed. Check the amount.'),
            );
          break;
        }
        case 'shareMaterials':
          send({ type: 'setSharing', ship, on: !!s.privateStock });
          break;
        case 'cancelRefit':
          this.sure(
            {
              title: 'Stop building what is not finished?',
              text: 'Parts that do not fit float beside the hull.',
              yes: 'Stop building',
              no: 'Go on',
            },
            () => send({ type: 'cancelRefit', ship }, done),
          );
          break;
        case 'all':
          this.allowed = [...goodsIn(v.mode)];
          break;
        case 'none':
          this.allowed = [];
          break;
        case 'allow':
          this.allowed = this.allowed.includes(arg as Good)
            ? this.allowed.filter((g) => g !== arg)
            : [...this.allowed, arg as Good];
          break;
        case 'controls':
        case 'cargo':
        case 'bots':
        case 'systems':
        case 'ships':
        case 'route':
        case 'construction':
          this.panel = key;
          break;
        case 'priority':
          if (module !== undefined && (room || s.ghosts[module]))
            send({ type: 'setPriority', ship, module, priority: arg as Priority });
          break;
        default:
          if (module === undefined || !room) break;
          switch (key) {
            case 'power':
              send({ type: 'setActive', ship, module, on: !room.on });
              break;
            case 'fabAuto':
              if (room.fab) send({ type: 'setFabAuto', ship, module, on: !room.fab.auto });
              break;
            case 'setRecipe':
              this.limit = undefined;
              send({
                type: 'setRecipe',
                ship,
                module,
                good: (arg as FabGood) || null,
                // A limit counts units of one good. It stays with that good, and another recipe has none.
                limit: room.fab && room.fab.good === arg ? room.fab.limit : null,
              });
              break;
            case 'limit':
            case 'unlimited':
              if (room.fab)
                send(
                  {
                    type: 'setRecipe',
                    ship,
                    module,
                    good: room.fab.good,
                    limit: key === 'unlimited' ? null : (this.limit ?? room.fab.limit),
                  },
                  () => (this.limit = undefined),
                );
              break;
            case 'first':
              if (room.storage) send({ type: 'setFirst', ship, module, on: !room.storage.first });
              break;
            case 'filter':
              this.allowed = [...(room.storage?.allow ?? goodsIn(v.mode))];
              this.panel = 'filter';
              break;
            case 'setFilter':
              send(
                {
                  type: 'setStorage',
                  ship,
                  module,
                  allow: this.allowed.length === goodsIn(v.mode).length ? null : this.allowed,
                },
                () => (this.panel = 'module'),
              );
              break;
          }
      }
    }
    this.render();
    if (key === 'offer') this.showOffer();
  }
  private showOffer() {
    this.query('.trading-floor').querySelector('.town-line.expanded')?.scrollIntoView({ block: 'nearest' });
  }
  private renameOrder() {
    if (this.panel !== 'rename' || this.id !== this.renameFor) return null;
    return parseCommand({ type: 'rename', ship: this.id, name: this.rename.trim() });
  }
  private panels(): SheetData | undefined {
    const { view: v, ship: s, id, session } = this;
    const { station } = this,
      here = depotAt(v, this.exchangeStation),
      d = v.me.depot,
      count = exchanges(v.map),
      many = count > 1,
      me = v.corps[v.seat];
    const market = !v.practice ? button('exchange', 'Market', 'trade') : '';
    const stop = button('stop', 'Stop', 'stop', 'danger');
    const link = session.link.state;
    const result = v.result;
    if (this.panel === 'menu') {
      const wait = session.pause;
      const hold = holdOf(session, v);
      const solo = session.mode === 'solo';
      return {
        title: 'Flight menu',
        body: `
      ${result ? button('result', 'Match result', 'project', 'go') : wait ? (hold?.resume ? button('resume', 'Resume', 'play', 'go') : `<p>${esc(hold?.title)}</p>`) : ''}
      ${session.lobby.recording ? '<small class="gold">' + disclosure + '</small>' : ''}
      ${solo ? '' : roster(session)}
      ${session.link.problem ? '<p class="coral">' + esc(session.link.problem) + '</p>' : ''}
      ${link === 'lost' || link === 'reconnecting' || link === 'unpaired' ? pairButton('belt-foundry', { again: true }) : ''}
      ${reliefTime(v) ? '<p>Replacement ship due in your starting zone in ' + reliefTime(v) + '.</p>' : ''}
      ${!result && !v.practice ? `${button('draw', me.offersDraw ? 'Withdraw draw' : 'Offer draw')}${button('concede', 'Concede', 'clear', 'danger')}` : ''}
      ${session.mode === 'guest' ? '' : button('debug', session.debugStatus === 'recording' ? 'Debug · Recording' : session.debugStatus === 'failed' ? 'Debug · Storage failed' : session.debugStatus === 'full' ? 'Debug · Log full' : 'Debug', 'inspect')}
      ${button('save', 'Save now', 'save')}<small>${displayTime(v.tick)} played · saved at ${displayTime(session.savedTick)}</small>
      ${session.pending.map((e) => '<small>#' + e.seq + ' · ' + words(e.command.type) + ' · Awaiting host</small>').join('')}`,
        foot: button('exit', 'Save & exit', 'back'),
      };
    }
    if (this.panel === 'race') return v.colony ? guide(v, id) : { title: 'Race to a warp drive', body: project(v) };
    if (this.panel === 'alerts') {
      const now = this.shipList().map(o => this.attention.rows(o.id, o.label)).join('');
      const history = Object.entries(v.feed)
        .reverse()
        .map(([key, n]) => {
          const label = displayTime(n.tick) + ' · ' + noticeText(n, v, this.shipNames);
          return noticeTarget(n, v, !!s)
            ? button('notice:' + key, label, n.order ? 'trade' : n.urgent ? 'alert' : undefined, 'plain')
            : '<p class="notice-history">' + esc(label) + '</p>';
        })
        .join('');
      return { title: 'Alerts', body: (now ? '<h3>Needs attention</h3>' + now +
        (history ? '<h3>Recent events</h3>' : '') : '') + history || 'No alerts.' };
    }
    if (this.panel === 'portfolio') {
      const depots = d.stations.slice(0, count);
      return {
        title: 'Depot account',
        body: `
      <b>${fmt(this.cash)} cr free · ${fmt(v.me.cashHeld / CREDIT)} reserved</b>
      <p>${fmt(usedDepot(d) - d.incoming)}/${fmt(d.capacity)} stored${many ? ' across all depots' : ''} · ${fmt(d.incoming)} incoming</p>${
        many ? depots.map((one, i) => `${button('depot:' + i, stationName(v, i), 'depot', 'plain')}${units(one.stock) ? stocks(one.stock) : '<small>Nothing there.</small>'}`).join('') : stocks(here.stock)
      }
      ${button('market:orders', 'My orders', 'trade')}
      ${d.expansion ? button('expandDepot', 'Add ' + d.expansion.adds + ' capacity · ' + contents(d.expansion.cost) + (many ? ' from ' + stationName(v, this.payer) : '')) : ''}`,
      };
    }
    switch (this.panel) {
      case 'buyMissing':
        if (this.cart) return checkoutPanel(v, this.cart, this.buying);
        break;
      case 'partInfo':
      case 'materials':
        if (this.editor) {
          const t = this.panel === 'partInfo' ? this.info : undefined;
          const buy = purchaseButton(v, id, this.buying, this.editor.plan, t && this.editor.selection(t, this.selectedInfo), t ? undefined : this.editor.purchaseScope);
          return {
            title: t ? MODULES[t].name : 'Construction parts',
            body: this.editor.panel(t, this.selectedInfo),
            foot: buy + (t ? this.editor.chooseButton(t) ?? '' : ''),
            wide: true,
          };
        }
        break;
      case 'capacity':
        if (this.editor) return { title: 'Bots, power and thrust', body: this.editor.capacity(), wide: true };
        break;
      case 'designs':
        if (this.editor) return { title: 'Blueprints', body: this.shelf.html(this.editor, false), wide: true };
        break;
    }
    if (!s) return;
    const warned = (...places: (Point | undefined)[]) => {
      const text = boltWarning(v, s, ...places.filter((p) => p !== undefined));
      return text && `<b class="gold">${text}</b>`;
    };
    const mid = this.moduleId,
      mod = mid !== undefined ? s.modules[mid] : undefined;
    const g = mid !== undefined ? s.ghosts[mid] : undefined;
    switch (this.panel) {
      case 'ships':
        return {
          title: 'Your ships',
          body: this.shipList().map(o => {
            const selected = o.id === id;
            const choose = button('choose:' + o.id, o.label + ' · ' + words(o.s.activity), 'focus', selected ? 'active grow' : '');
            return selected ? `<div class="line ship-choice">${choose}${button('rename', 'Rename')}</div>` +
              this.attention.rows(o.id, o.label, true) : choose;
          }).join(''),
          foot: (this.draftBack ? button('newShip', 'New ship', 'plus') : '') + button('newStation', 'New station', 'plus', 'go'),
        };
      case 'rename': {
        const valid = !!this.renameOrder();
        const hint = this.renameFor !== id ? 'Ship no longer selected.' : !this.rename.trim() ? 'Enter a name.'
          : !valid ? 'Use a name without angle brackets or control characters.' : '';
        return {
          title: 'Rename ship',
          body: `<input aria-label="Name" maxlength="${MAX_NAME}" name="name" autocomplete="off" aria-invalid="${!valid}" value="${esc(this.rename)}">
            ${hint ? `<small role="alert" class="gold">${hint}</small>` : ''}`,
          foot: button('nameShip', 'Save name', 'check', 'go', this.busy || !valid),
        };
      }
      case 'person':
      case 'passengers':
        return passengerSheet(v, id, s, this.panel === 'person' ? this.person : undefined);
      case 'module':
        if (mod && mid !== undefined)
          return { title: MODULES[mod.type].name, body: roomInfo(v, id, mid, mod, this.limit) };
        if (g) return { title: MODULES[g.type].name + ' · Plan', body: ghostInfo(g, v.mode, v, shortageActions(v, id, 'g' + mid)) };
        return { title: 'Room gone', body: 'Choose another room.' };
      case 'filter':
        return {
          title: 'Accept goods',
          body: filterList(this.allowed, v.mode),
          foot: button('setFilter', 'Save filter', 'check', 'go', this.busy),
        };
      case 'systems':
        if (this.urgent.ship !== id || !this.scrollKey.startsWith('systems-')) this.urgent = { ship: id, rooms: stuckRooms(s) };
        return {
          title: 'Systems',
          body: `${this.airlock.panel(v, id)}${systems(s, this.urgent.rooms)}${sharingControl(s)}<button class="row" data-do="paths" aria-pressed="${pathsOn()}"><span>Bot paths</span><b>${pathsOn() ? 'On' : 'Off'}</b></button>`,
          foot: button('construction', 'Construction', 'build'),
        };
      case 'construction':
        return {
          title: 'Construction',
          wide: true,
          body: `
        ${this.airlock.panel(v, id)}
        ${productionControls(s, this.busy)}${shortageActions(v, id, 'build')}
        ${bayAdvice(s)}
        ${siteBill(v, id, s)}
        ${Object.entries(s.ghosts)
          .sort(([, a], [, b]) => (a.build?.rank ?? Infinity) - (b.build?.rank ?? Infinity))
          .map(([k, m]) => button('module:' + k, plannedRoom(m)))
          .join('')}
        ${Object.values(s.modules)
          .filter((m) => m.leaving || m.moveTo)
          .map(
            (m) =>
              '<small>' + MODULES[m.type].name + (m.leaving ? ' · Removing' : ' · Relocating') + '</small>',
          )
          .join('')}`,
          foot:
            purchaseButton(v, id, this.buying) +
            button('build', Object.keys(s.ghosts).length ? 'Edit plan' : 'Build', 'build') +
            (Object.keys(s.ghosts).length || Object.values(s.modules).some((m) => m.leaving || m.moveTo)
              ? button('cancelRefit', 'Cancel pending changes', undefined, 'danger')
              : ''),
        };
      case 'bots':
        return {
          title: s.crew.bots + ' bots',
          body: `<p>${s.crew.staffed}/${s.crew.posts} staffed · ${s.crew.resting} resting</p>${bots(v, id)}`,
        };
      case 'cargo':
        return {
          title: 'Cargo',
          body: `
        <b>${units(s.cargo.stock)} units · ${s.cargo.used}/${s.cargo.slots} stacks</b>
        ${stocks(s.cargo.stock)}
        ${transfers(v)}
        ${Object.entries(s.modules)
          .filter(([, m]) => m.storage)
          .map(([k, m]) => button('module:' + k, shortName(MODULES[m.type]) + ' #' + k, 'cargo'))
          .join('')}
        <p>Reserved · ${contents(s.cargo.held)}<br>Inbound · ${contents(s.cargo.incoming)}</p>
        ${v.practice ? '' : button('jettison', 'Jettison cargo…', undefined, '', !units(stockAboard(v, id)))}`,
          foot: button('transfer', 'Transfer', 'trade', 'go') + button('construction', 'Parts', 'build'),
        };
      case 'jettison': {
        const { good, amount } = this.eject;
        const stock = stockAboard(v, id);
        const free = stock[good] ?? 0;
        const options = goodsIn(v.mode).filter((g) => g === good || stock[g]).map((g) => ({
          value: g,
          label: GOOD_INFO[g].name,
          icon: badge(g),
          note: `<small>${stock[g] ?? 0} free</small>`,
        }));
        return {
          title: 'Jettison cargo',
          body: `<div class="row field"><span>Cargo</span>${pick('discardKind', 'Cargo', options, good)}</div>
            <p>Amount · ${free} available</p>${stepper('discard', 'Amount to release', amount, 1, Math.max(1, free))}
            <p>This ship turns off auto collect. Other ships can pick up the goods.</p>`,
          foot:
            button('cargo', 'Back', 'back') +
            button(
              'releaseCargo',
              'Jettison…',
              undefined,
              'danger',
              this.busy || !Number.isInteger(amount) || amount < 1 || amount > free,
            ),
        };
      }
      case 'transfer':
        return { title: 'Transfer', wide: true, body: this.haul.html(v, id, s), foot: this.haul.foot(v, id, s, this.busy) };
      case 'depots':
        return {
          title: 'Depots',
          body: stops(v, id).map(stop =>
            `<button class="row" data-do="depot:${stop.station}"><span class="line">${icon('depot')}${stop.name}</span><small>${stop.far}</small></button>`
          ).join(''),
          foot: `<small>Distance from ${esc(s.name)} · Tap to view</small>`,
        };
      case 'route': {
        const contact = miningContact(s);
        return {
          title: 'Flight orders',
          body: `
        ${s.combat?.attack ? combatBar(s.combat, v.tick) : ''}
        ${pausedPlan(s)}
        ${warned(...(contact ? s.route.slice(1) : s.route))}
        ${s.route.map((w, i) => {
          if (i === 0 && contact) {
            const target = v.rocks[contact.rock]?.kind === 'wreck' ? 'wreck' : 'asteroid';
            return `<div class="row">1. Mine ${target} #${contact.rock}<small class="${contact.cutting ? 'mint' : 'gold'}">${contact.cutting ? 'In range · cutting' : 'Drill paused'}</small></div>`;
          }
          const target = w.kind === 'attack' && w.target !== null && v.ships[w.target] ? ' · ' + esc(visibleName(v, w.target)!) : '';
          const time = contact && i === 1 ? 'After mining' : displayTime(w.eta);
          return `<div class="row">${i + 1}. ${words(w.kind)}${target}<small>${cells(distance(s, w))} · ${time}</small></div>`;
        }).join('') || (s.combat?.paused ? '' : '<p>No waypoints.</p>')}
        ${stances(s)}`,
          foot: splitAction('Plan route', button('queueMove', 'Add stop', 'plus', 'go', !ready(s)),
            tool('pop', 'Remove last', 'undo', '', !s.route.length || s.combat?.attack?.helm === 'pursue')) + stop,
        };
      }
      case 'site': {
        const rock = this.site;
        const { focus } = this.state;
        if (!rock || focus?.kind !== 'site') return { title: 'Rock gone', body: 'Select another rock.' };
        return {
          title: rock.ship ? 'Wreck of ' + rock.ship.name : words(rock.kind),
          body: `
          <b>${cells(distance(s, rock))} away</b>
          ${warned(rock)}
          ${rescueButton(v, s, focus.id)}
          ${rock.kind === 'wreck' ? wreckBody(v, focus.id, rock) : ores(rock)}
          <p>Solid rock and wreckage stop shots. Drills open gaps, and bots carry loose pieces through an airlock.</p>`,
          foot:
            wreckButton(v, id, focus.id, rock, ready(s)) +
            mineControl(s, rock.kind === 'wreck') + (rock.kind === 'asteroid' && unlocked(s.automation) && Object.values(s.modules).some((m) => MODULES[m.type].drill)
              ? button('automation:mine:' + focus.id, 'Auto mine') : ''),
        };
      }
      case 'depot':
        // Nobody has a depot at the colony, so there is nothing to fetch. What is known of the town is said instead.
        if (v.map.stations[station].colony && v.colony) {
          const { population, healthy, homes, short } = v.colony.town;
          return {
            title: stationName(v, station),
            body: `<b>${s.near.station === station ? 'Within bot range' : cells(distance(s, v.map.stations[station])) + ' away'}</b>
        ${directTrip(v, s, station)}
        <p>${population === 1 ? '1 person lives' : population + ' people live'} there. ${healthy} fed and housed. Homes have ${homes} beds.</p>${short.length ? `<p>Out of ${esc(short.map((g) => GOOD_INFO[g].name.toLowerCase()).join(', '))}.</p>` : ''}`,
            foot: approachControl(s, station) +
              button('transfer:colony', 'Colony', 'trade', s.near.station === station ? 'go' : ''),
          };
        }
        return {
          title: stationName(v, station),
          body: `<div class="row"><b>${s.near.station === station ? 'Within bot range' : cells(distance(s, v.map.stations[station])) + ' away'}</b>${market}</div>
        ${directTrip(v, s, station)}${v.colony ? button('transfer:passengers', 'Passengers · ' + (v.colony.waiting[station]?.count ?? 0) + ' waiting', 'people') : ''}
        <p>${fmt(usedDepot(d) - d.incoming)}/${fmt(d.capacity)} units${many ? ' across all depots' : ''} · ${fmt(d.incoming)} incoming</p>${onTheWay(v, station)}${stocks(here.stock)}`,
          // Only what helps from here stands out.
          foot:
            approachControl(s, station) +
            button('transfer:depot', 'Transfer', 'trade', s.near.station === station ? 'go' : ''),
        };
      case 'neutral': {
        const { focus } = this.state;
        const works = focus?.kind === 'factory' && factoriesOf(v).find((f) => f.id === focus.id);
        if (works) return { title: works.name, body: factoryInfo(v, works) };
        const trip = focus?.kind === 'freighter' && tripsOf(v).find((t) => t.id === focus.id);
        // It has arrived meanwhile.
        return trip ? { title: 'Freighter', body: freighterInfo(v, trip) } : undefined;
      }
      case 'contact':
        if (this.contact) {
          const r = this.contact.review(v, id);
          return {
            title: 'Target module',
            body: warned(v.ships[this.contact.target]) + this.contact.body(v, r.problem),
            foot: splitAction('Contact',
              button('followContact', 'Follow', 'ship', '', !this.contact.visible(v, id)),
              button('attack', 'Attack', 'aim', 'danger', !r.order)),
          };
        }
    }
  }
  /** Two builds from one design can share a name. Keep the same short label in both selectors. */
  private shipList() {
    // newHull assigns the next body ID to both builds and claims. It survives
    // renames, saves and fresh guest projections independently of selection.
    const ships = owned(this.view).sort((a, b) => a.id - b.id);
    const counts = new Map<string, number>();
    for (const { s } of ships) counts.set(s.name, (counts.get(s.name) ?? 0) + 1);
    return ships.map(({ id, s }) => ({ id, s, label: counts.get(s.name)! > 1 ? '#' + id + ' ' + s.name : s.name }));
  }
  /** The selected hull opens the full list, even if the other names overflow. */
  private fleet() {
    const ships = this.shipList();
    const tabs = ships.map(({ id, label }) => {
      const text = esc(label);
      const hint = this.attention.hint(id);
      const title = hint ? text + ' · ' + esc(hint) : text;
      const choice = id === this.id
        ? `class="vessel active" data-do="ships" aria-current="true" aria-label="${title} · Your ships"`
        : `data-do="switchShip:${id}" aria-label="Switch to ${title}"`;
      return `<button data-ship="${id}" title="${title}" ${hint ? 'data-attention ' : ''}${choice}>${ships.length === 1 ? icon('ship') : ''}<span class="cut">${text}</span>${icon('next')}</button>`;
    });
    return `<div class="fleet" role="group" aria-label="Your ships"><div class="ship-tabs">${tabs.join('')}</div></div>`;
  }
  /** Scroll only the strip, and only on selection or resize. A live tick must
   * not pull a player back while they are browsing the rest of the fleet. */
  private revealTab() {
    const tab = this.currentTab;
    const strip = tab?.parentElement;
    if (!tab || !strip?.clientWidth) return;
    const edge = strip.getBoundingClientRect(), item = tab.getBoundingClientRect();
    if (item.left < edge.left) strip.scrollLeft += item.left - edge.left;
    else if (item.right > edge.right) strip.scrollLeft += item.right - edge.right;
  }
  private watchTab() {
    const tab = this.el.querySelector<HTMLElement>('.hud .ship-tabs .vessel') ?? undefined;
    if (tab === this.currentTab) return;
    this.tabResize.disconnect();
    this.currentTab = tab;
    if (tab) {
      this.tabResize.observe(tab.parentElement!);
      this.tabResize.observe(tab);
      this.revealTab();
    }
  }
  private hud(s?: OwnShipView) {
    const v = this.view,
      corp = v.corps[v.seat],
      n = PROJECT.filter((t) => corp.project[t].running).length;
    const count = this.alerts.count(v);
    const issues = this.attention.count;
    const bell = (count ? count + ' alerts' : 'Alerts') +
      (issues ? ' · ' + issues + (issues === 1 ? ' ship needs attention' : ' ships need attention') : '');
    const { pause, phase } = this.session;
    const menu =
      tool('menu', 'Menu', 'menu', 'plain') +
      (phase !== 'playing'
        ? ''
        : pause
          ? button('hold', 'Paused', 'pause', 'warn')
          : tool('pause', 'Pause', 'pause', 'plain'));
    if (v.result) return tool('menu', 'Menu', 'menu', 'plain') +
      (s ? this.fleet() : '') + '<span class="grow"></span>' +
      resourcesButton(v);
    if (this.positioning)
      return `${menu}
      <b>Place ${esc(this.editor!.plan.name)}</b><span class="grow"></span>`;
    return `${menu}
      ${s ? this.fleet() : ''}
      ${this.draftBack && !v.result ? button('draftBack', 'Back to draft', 'back', 'go draft-back')
        : s && (!v.practice || this.mission?.made) ? '<button class="new-ship" aria-label="New Ship" data-do="newShip">' + icon('plus') + '<span>New Ship</span></button>' : ''}
      <span class="grow"></span>
      ${v.colony && s ? passengerHud(s) : ''}
      ${resourcesButton(v)}
      ${v.colony ? deadline(v) : !v.practice ? warpClock(v, n)
        : button('race', n + '/3', 'project', this.mission?.points === 'race' ? 'plain shown' : 'plain')}${tool('alerts', bell, 'bell', count || issues ? 'warn' : 'plain')}
      ${this.busy ? '<span class="link-state" role="img" aria-label="Sending"><i></i></span>' : ''}`;
  }
  private actions(s?: OwnShipView) {
    if (this.view.result) return this.panel === 'menu' ? '' : '<strong>Final map</strong><span class="grow"></span>' +
      button('result', 'Match results', 'back', 'go');
    const eta = reliefTime(this.view);
    const relief = eta && button('relief', (s ? 'Rescue ' : 'Replacement ship in ') + eta, 'ship', 'go');
    if (!s) return relief || button('menu', 'Menu', 'menu');
    const { goal } = this.state;
    const warning = this.positioning && s.launchBlocked ? REASONS.launchSpeed : this.moving && goal ? boltWarning(this.view, s, goal) : '';
    if (this.moving || this.positioning)
      return `
      ${this.moving && this.state.queue ? button('cancel', 'Done', 'check', 'go') : button('cancel', 'Cancel', 'close')}
      <span class="instruction">${warning || (this.positioning ? 'Within ' + BOT_RANGE / CELL + ' cells' + (this.editor?.short ? ' · Parts for the core are out of reach' : this.editor?.missing ? ' · ' + this.editor.missing + ' parts can come later' : '') : this.state.queue ? 'Tap each stop' : 'Tap where to go') + ' · Drag to turn'}</span>
      ${
        this.positioning
          ? button('confirm', this.editor?.missing ? 'Plan here' : 'Build here', 'check', 'hot', !!s.launchBlocked || !this.state.goal || this.busy || !!this.editor?.short || !hasBotBay(this.editor!.pieces))
          : button('queue', 'Queue', 'route', this.state.queue ? 'active' : '') +
            (this.state.queue && s.route.length ? button('pop', 'Undo', 'undo') : '')
      }`;
    if (this.attacking)
      return `
      ${button('cancel', 'Cancel', 'close')}
      <span class="instruction">${esc(rivalsFor(this.view, this.id).problem || 'Tap a room to attack')}</span>
      ${stanceTabs(s)}`;
    if (this.collapsed) return tool('collapse', 'Show ship controls', 'ship');
    return flightControls(s, stranded(this.view, this.id), relief || '', this.view.tick);
  }
  private showWatch() {
    const covered = !!this.floor || (!!this.editor && !this.positioning);
    const { focus, follow } = this.state;
    const ship = follow && focus?.kind === 'ship' && focus.id !== this.id ? visibleName(this.view, focus.id) : this.ship?.name;
    const subject = this.floor === 'automation' ? 'Automation' : this.floor ? 'Resources' : this.editor ? 'Builder · ' + this.editor.plan.name : ship ? 'Viewing ' + ship : 'Map';
    this.watch.show(this.session, this.view, this.warning, covered, subject);
  }
  render() {
    if (this.signal.aborted) return;
    this.showWatch();
    const { ship: s, editor: e, market: m, floor: open, positioning, view: v } = this;
    if (this.colonyLesson && s) {
      const ui = this.colonyLesson.html(v, this.id, s, this.busy, !!this.session.pause);
      paint(this.query('.hud'), ui.hud);
      paint(this.query('.practice'), ui.coach);
      paint(this.query('.tools'), tool('center', 'Center on shuttle', 'focus') + tool('fit', 'Show course', 'map'));
      paint(this.query('.orders'), ui.orders);
      paint(this.query('.holding'), this.session.pause && !this.peeking ? holdCard(this.session, v, false) : '');
      this.draw();
      return;
    }
    const workshop = this.query('.workshop'),
      floor = this.query('.trading-floor');
    const editing = !!e && !positioning && !open && !v.result;
    const colonyTab = open === 'colony' || (open === 'transfer' && this.transfer?.tab === 'colony');
    // Colony handovers settle later. The selected offer shows the amount
    // spendable after earlier buys. Keep total company cash distinct here.
    const money = colonyTab ? 'Cash ' + fmt(v.me.cash / CREDIT) + ' cr' : fmt(this.cash) + ' cr free';
    this.upright.hidden = !s || !!(this.panel || open || e || this.session.pause || v.practice || v.result);
    if (s && !this.upright.hidden) {
      const title = 'Automation · ' + s.name;
      if (this.upright.textContent !== title) this.upright.textContent = title;
    }
    this.query('.flight-ui').hidden = editing || !!open;
    workshop.hidden = !editing;
    floor.hidden = !open;
    const end = this.query('.outcome');
    end.hidden = !this.page || !v.result;
    if (this.page && v.result) paint(end, outcome(v, this.page, this.session.mode !== 'guest', this.busy));
    const coach = this.query('.practice');
    paint(coach, this.mission && s ? this.mission.html(v, s, editing) : '');
    this.query('.console').classList.toggle('training', !!this.mission);
    // Without the bar the map has the whole height.
    this.query('.console').classList.toggle('slim', !v.result && this.collapsed && !this.moving && !this.attacking && !positioning && !editing && !open);
    if (editing) e.refresh(this.view, this.busy);
    else if (open === 'automation' && s && this.automation) paint(floor, this.automation.html(v, s, this.busy));
    else if (open === 'bulk' && this.bulk) paint(floor, this.bulk.html(v, this.busy));
    else if (open)
      // Lessons are about the ship. The market comes with a real match.
      paint(
        floor,
        `<div class="trade-top"><header>${button('leaveMarket', e ? 'Builder' : this.needBack ? 'Plan' : 'Map', 'back')}${v.practice ? '<b>Resources</b>' : tabs('floor', {
            inventory: 'Inventory',
            ...(s && !e && { rates: 'Rates' }),
            ...(v.colony && s && !e && { transfer: 'Transfer' }),
            market: 'Market',
            ...(v.colony && { colony: 'Colony' }),
          }, colonyTab ? 'colony' : open)}<span class="grow"></span>${v.practice ? '' : `<span class="funds">${money}</span>`}</header>${tradeBanner(v, this.tradeNotice, open === 'market' && m.tab === 'ticket' ? this.tradeError : '', open === 'market' && m.tab === 'orders', this.busy || v.tick <= this.pickupChanged, !e)}</div>` +
          (open === 'rates' && s
            ? shipRates(v, s, this.id, owned(v))
            : open === 'colony'
            ? `<section class="manifest-pane"><div class="scroll stack">${settlement(v, false)}</div></section>`
            : open === 'transfer' && s && this.transfer
            ? this.transfer.html(v, s, this.busy)
            : open === 'market'
            ? m.tab === 'cargo' && s && !e ? this.shipSale.html(v, s, this.busy)
            : m.html(instruments(v), this.cash, this.free, m.tab === 'orders' ? orders(v, !e && !!s, this.pickups.forShip(this.id), this.busy || v.tick <= this.pickupChanged) : '', this.busy, this.stops, v, !!s && !e)
            : inventory(v, this.resource, {
                craft: this.craft, opened: this.opened, from: s, map: !e, station: this.exchangeStation,
                shipId: !e && s ? this.id : undefined, busy: this.busy,
              }, this.valuation, this.resourceFilter)),
      );
    else {
      paint(this.query('.hud'), this.hud(s));
      this.watchTab();
      paint(
        this.query('.tools'),
        `${s ? tool('center', 'Center and zoom to ship', 'focus') : ''}${tool('fit', 'Show belt', 'map')}${s ? coverageButton() : ''}${tool('in', 'Zoom in', 'plus')}${tool('out', 'Zoom out', 'minus')}`,
      );
      paint(this.query('.auto-launch'), s && !positioning && !v.result ? automationAction(s) : '');
      const stores = this.query('.stores');
      paint(stores, this.stores.html(this.view, performance.now(), stores.matches(':active')));
      const actions = this.query('.orders');
      const slim = !v.result && this.collapsed && !this.moving && !this.attacking && !positioning;
      actions.classList.toggle('collapsed', slim);
      paint(actions, this.actions(s));
      const walks = !!s && !positioning && pathsOn();
      paint(this.query('.flight-ui .paths-key'), walks ? pathsKey(skinFor(Object.values(s.modules))) : '');
    }
    const panel = this.query('.panels');
    const data = this.panels();
    if (this.partsNotice?.panel !== this.panel) this.partsNotice = undefined;
    if (data && this.partsNotice) data.status = this.partsNotice.text;
    const key = this.panel === 'contact' && this.contact
      ? 'contact-' + this.contact.target + '-' + (this.contact.module ?? '')
      : this.panel + '-' + (this.panel === 'person' ? this.person : this.moduleId ?? '');
    // Storage stacks, workers and alerts above Advanced can change between touch down and release.
    const advanced = this.panel === 'module' && this.scrollKey === key && panel.querySelector('.advanced');
    const restoreAdvanced = advanced ? holdRow(advanced.closest<HTMLElement>('.scroll')!, advanced) : undefined;
    paint(
      panel,
      data
        ? sheet(data, key)
        : '',
    );
    // A sheet over the grid covers all its controls. Keep keyboard and touch on the same surface.
    const closed = workshop.inert && editing && !data;
    workshop.inert = editing && !!data;
    if (closed) this.original?.focus({ preventScroll: true });
    restoreAdvanced?.();
    paint(
      this.query('.holding'),
      this.session.pause && !this.peeking && !this.view.result && !editing && !open ? holdCard(this.session, v, !!data) : '',
    );
    if (data && this.scrollKey !== key) {
      panel.querySelector('.scroll')!.scrollTop = 0;
      if (this.panel === 'ships') panel.querySelector('.ship-choice')?.scrollIntoView({ block: 'nearest' });
      if (this.panel === 'contact') panel.querySelector('button.active')?.scrollIntoView({ block: 'nearest' });
    }
    this.scrollKey = key;
    this.restoreScroll?.();
    this.restoreScroll = undefined;
    const { classList } = this.query('.console');
    classList.toggle('inspecting', !!data && !editing && !open);
    classList.toggle('broad', !!data?.wide);
    classList.toggle('stocktaking', !!open);
    classList.toggle('steering', (this.moving || this.attacking || positioning) && !data);
    refreshChoices(this.el);
    if (this.query('.number-pad[open]')) this.refreshPad?.();
    else this.refreshPad = undefined;
    this.state.steady = this.pointing;
    this.state.beside = !!data;
    this.draw();
  }
}
