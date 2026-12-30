import type { FleetController } from '../controller';
import { allows } from '../../../../lobby/role';
import {
  CAPTAINS,
  HULLS,
  LENGTHS,
  PATHS,
  ceasefire,
  craneAt,
  allViewers,
  blankVessel,
  type Target,
  ownVessels,
  type Bot,
  type Build,
  type Hull,
  type Length,
  type Order,
  type Path,
  type Report,
  type System,
} from '../model';
import { defaultPlayerName, playerNameError } from '../../../../player';
import { loadPlayerId, loadPlayerName, savePlayerName } from '../../../../settings';
import { colors, escape, symbols, title } from './visuals';
import { handoffScreen, lobbyScreen, newSetup, setupScreen, waitingScreen } from './setup';
import { animateSailingOrders, containCamera, mapScreen, layoutChart, position } from './map';
import { crewGroups, energyRail, panel } from './panels';
import { connectionRows } from './connections';
import { guideCount } from './guide';
import { overlay, results, scoreBar, scoreDrop, statusBar, type Overlay } from './briefing';
import { animateScores, Effects, replayDeck, replaySteps, type ReplayStep } from './replay';
import { mapGestures, type Drop } from './gestures';
import {
  destination,
  canCapture,
  freshSettings,
  origin,
  selectedVessel,
  selectedOrder,
  plotCourse,
  sailingOptions,
  vesselIndex,
  type Panel,
  type Play,
} from './view';
import './fleet.css';

const getPref = (key: string) => {
  try {
    return localStorage.getItem('last-light.fleet.ui.' + key);
  } catch {
    return null;
  }
};
const setPref = (key: string, val: string) => {
  try {
    localStorage.setItem('last-light.fleet.ui.' + key, val);
  } catch {
    /* Play when storage is unavailable. */
  }
};
interface Playback {
  report: Report;
  steps: ReplayStep[];
  at: number;
  done: boolean;
  fast: boolean;
  paused: boolean;
  slot: number;
  shared: boolean;
  playedAt: number;
}
export function mountFleet(root: HTMLElement, controller: FleetController): () => void {
  let setup = newSetup(),
    ui = freshSettings(),
    sheet: Overlay = null,
    confirmSlot: number | null = null,
    battlePage = 0,
    finalPage = 0;
  let draft: Order | null = null,
    instance = '',
    play: Play | null = null,
    replay: Playback | null = null,
    seenReport = controller.game.reports.at(-1),
    timer = 0,
    warningTimer = 0,
    connectionTimer = 0;
  const selections = new Map<number, number | null>();
  let nameError = '';
  let saveError = '';
  let savedPlanning: { draft: Order | null; ui: typeof ui; instance: string } | null = null;
  const soundName = () => loadPlayerName() || defaultPlayerName(loadPlayerId());
  let muted = getPref('muted') === '1',
    destroyed = false,
    showSetupStatus = true,
    lastOverlayFocus: HTMLElement | null = null;
  const fx = new Effects();
  root.classList.add('fl-app');
  root.classList.toggle(
    'fl-installed',
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  // Installed Safari can report a layout viewport taller than its visible content.
  // The visual viewport also changes as the keyboard and browser controls move.
  const viewport = window.visualViewport;
  function fitViewport() {
    if (viewport && viewport.scale !== 1) return;
    const height = viewport?.height || window.innerHeight;
    if (height > 0) root.style.setProperty('--fl-visible-height', height + 'px');
    root.style.setProperty('--fl-visible-top', (viewport?.offsetTop ?? 0) + 'px');
  }
  fitViewport();
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);
  window.addEventListener('resize', fitViewport);
  window.addEventListener('pageshow', fitViewport);
  const options = () => ({
    length: setup.length,
    campaign: setup.campaign,
    hulls: setup.hulls.slice(0, setup.count),
  });
  const panelTo = (p: Panel) => {
    ui.panel = p;
    ui.page = 0;
    ui.warning = '';
    ui.scores = false;
  };
  const resetUnit = (id: number | null) => {
    ui.unit = id;
    ui.place = null;
    ui.aim = false;
    ui.rival = null;
    ui.enemyVessel = null;
    panelTo(id === null ? 'ship' : 'vessel');
  };
  const closeOverlay = () => {
    window.clearInterval(connectionTimer);
    sheet = null;
    confirmSlot = null;
  };
  function openSheet(s: Overlay) {
    if (s === 'leave') saveError = '';
    window.clearInterval(connectionTimer);
    if (s === 'connections' && controller.transport !== 'wifi') {
      connectionTimer = window.setInterval(() => {
        const list = root.querySelector<HTMLElement>('[data-connections]');
        if (list) list.innerHTML = connectionRows(controller.connections, list.dataset.connections === 'host');
      }, 1000);
    }
    if (!sheet)
      lastOverlayFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheet = s;
    ui.scores = false;
    if (s === 'guide') ui.guide = 0;
    if (s === 'battle') battlePage = 0;
  }
  function warn(text: string, site?: number) {
    if (play)
      ui.mark =
        site ?? (ui.rival !== null ? play.state.ships[ui.rival].site : (ui.place ?? destination(play)));
    ui.warning = text;
    clearTimeout(warningTimer);
    warningTimer = window.setTimeout(() => {
      if (ui.warning === text) {
        ui.warning = '';
        draw();
      }
    }, 3500);
    draw();
  }
  function setTutorial(value: number | null) {
    ui.tutorial = value;
    if (value === null) setPref('tutorial', 'seen');
  }
  function advanceTutorial() {
    if (!draft || ui.tutorial === null || !play) return;
    const s = play.state,
      me = s.ships[play.slot],
      bay = s.places[me.home].region;
    const bayPower = s.places[draft.path.at(-1) ?? me.site];
    const power = bayPower.kind === 'power' && bayPower.region === bay;
    if (ui.tutorial === 0 && power) ui.tutorial = 1;
    if (ui.tutorial === 1 && draft.crane === 'capture' && power) ui.tutorial = 2;
    const landing = ownVessels(s, play.slot).find((b) => b.kind === 'landing'),
      path = landing ? draft.vessels[vesselIndex(play, landing.id)]?.path : [];
    if (ui.tutorial === 2 && path?.length && s.places[path.at(-1)!].kind === 'scrapyard') ui.tutorial = 3;
    if (ui.tutorial === 3 && draft.builds.includes('bot')) ui.tutorial = 4;
  }
  function change(update: (o: Order) => void, marker?: number): boolean {
    if (!play || !draft || play.replay) return false;
    const o = structuredClone(draft);
    update(o);
    const preview = controller.game.preview(play.slot, o);
    if (!preview.legal) {
      warn(preview.error, marker);
      return false;
    }
    draft = o;
    controller.saveDraft(instance, o);
    play.draft = o;
    play.preview = preview;
    ui.warning = '';
    advanceTutorial();
    if (preview.warnings.length) warn(preview.warnings[0], marker);
    else draw();
    return true;
  }
  function sail(path: number[]) {
    if (!play) return;
    const current = play, unit = selectedVessel(current);
    const dest = current.state.places[path.at(-1) ?? origin(current)];
    if (!dest) return;
    if (change(o => plotCourse(current, o, path), dest.id)) {
      ui.place = dest.id;
      panelTo(unit ? 'vessel' : 'ship');
      if (play?.preview.warnings.length) warn(play.preview.warnings[0], dest.id);
      else draw();
    }
  }
  function capture() {
    if (!play) return;
    const unit = selectedVessel(play);
    if (!canCapture(play)) {
      const p = play.state.places[destination(play)];
      warn(
        ceasefire(play.state) && p.owner !== null && p.owner !== play.slot
          ? 'Ceasefire. Claim a neutral outpost.'
          : 'Nothing to capture here.',
      );
      return;
    }
    change((o) => {
      if (unit) {
        const vo = o.vessels[vesselIndex(play!, unit.id)];
        vo.capture = !vo.capture;
        if (!vo.capture) delete vo.mine;
      } else {
        o.crane = o.crane !== 'off' ? 'off' : craneAt(play!.state.places[destination(play!)], play!.slot);
        if (o.crane === 'off') delete o.mine;
      }
    });
  }
  function aim(id: number) {
    if (!play) return;
    if (ceasefire(play.state)) {
      warn('Guns free in round ' + (LENGTHS[play.state.length].ceasefire + 1) + '.');
      return;
    }
    ui.unit = null;
    ui.aim = true;
    ui.rival = id;
    ui.enemyVessel = null;
    panelTo('intel');
    draw();
  }
  function goGuns() {
    if (!play) return;
    if (ceasefire(play.state)) {
      warn('Guns free in round ' + (LENGTHS[play.state.length].ceasefire + 1) + '.');
      return;
    }
    ui.unit = null;
    ui.aim = true;
    ui.enemyVessel = null;
    ui.rival = null;
    panelTo('aim');
    draw();
  }
  function chooseTarget(system: System) {
    if (!play || ui.rival === null || !ui.aim) return;
    orderFire({ slot: ui.rival, system });
  }
  function orderFire(target: Target) {
    if (!change(o => { o.fire = target; })) return;
    const warning = play?.preview.warnings[0];
    resetUnit(null);
    if (warning) warn(warning);
    else draw();
  }
  function moveCrew(from: Bot['at'], to: Bot['at']) {
    if (!play || from === to) return;
    const { groups, craft } = crewGroups(play);
    if (!groups.some((g) => g.key === from) || !groups.some((g) => g.key === to)) {
      warn('Move crew between ships and an outpost at the same place.');
      return;
    }
    if (from === 'vessel' || to === 'vessel') {
      if (!craft) return;
      const target = (from === 'vessel' ? to : from) as 'flagship' | 'place',
        sign = to === 'vessel' ? 1 : -1,
        vm = vesselIndex(play, craft.id),
        old = draft!.vessels[vm].transfer;
      if (old && old.with !== target) {
        warn('This landing craft can exchange crew with one place each round.');
        return;
      }
      change((o) => {
        const count = (o.vessels[vm].transfer?.count ?? 0) + sign;
        o.vessels[vm].transfer = count ? { with: target, count } : null;
      });
    } else
      change((o) => {
        o.crew += from === 'flagship' ? 1 : -1;
      });
  }
  function build(item: Build = ui.build) {
    if (!play) return;
    const max = play.state.ships[play.slot].levels.industry === 3 ? 2 : 1;
    ui.build = item;
    if (draft!.builds.length >= max) { warn('Cancel a queued build at your home port first.'); return; }
    change((o) => {
      o.builds.push(item);
    });
  }
  function fit(path: Path, level: number) {
    if (!play) return;
    if (level !== play.state.ships[play.slot].levels[path] + 1) {
      warn('Fit the next level in this path.');
      return;
    }
    change((o) => {
      o.upgrade = o.upgrade === path ? null : path;
    });
  }
  function fix() {
    if (!play) return;
    const k = ui.system,
      id = ui.unit;
    change((o) => {
      if (k)
        o.fixSystems = o.fixSystems.includes(k) ? o.fixSystems.filter((s) => s !== k) : [...o.fixSystems, k];
      else if (id !== null)
        o.fixVessels = o.fixVessels.includes(id)
          ? o.fixVessels.filter((v) => v !== id)
          : [...o.fixVessels, id];
    });
  }
  function lock() {
    if (!play || !draft || play.replay || controller.state.busy) return;
    if (ui.tutorial !== null) setTutorial(null);
    fx.unlock(controller.state.kind === 'local' && !muted);
    selections.set(play.slot, ui.unit);
    void controller.submit(structuredClone(draft));
  }
  function startReplay(report: Report, review = false) {
    clearTimeout(timer);
    const table = controller.state,
      slot = table.seat ?? 0;
    const shared = (table.kind === 'local' && (!review || table.handoff || !play)) || table.seat === null;
    savedPlanning = review ? { draft, ui, instance } : null;
    const mask = shared ? (1 << controller.game.state.ships.length) - 1 : 1 << slot;
    replay = {
      report,
      steps: replaySteps(report, mask),
      at: 0,
      done: false,
      fast: false,
      paused: false,
      slot,
      shared,
      playedAt: -1,
    };
    ui = freshSettings();
    closeOverlay();
    draft = null;
    instance = '';
    armReplay();
  }
  function armReplay() {
    clearTimeout(timer);
    if (!replay || replay.done || replay.paused || sheet || ui.groupSite !== null) return;
    const step = replay.steps[replay.at];
    if (replay.playedAt !== replay.at) {
      fx.play(step.events, replay.shared ? -1 : replay.slot, controller.state.kind === 'local', muted);
      replay.playedAt = replay.at;
    }
    timer = window.setTimeout(
      () => {
        if (!replay || sheet) return;
        if (replay.at + 1 < replay.steps.length) replay.at++;
        else replay.done = true;
        draw();
        armReplay();
      },
      replay.fast ? 620 : step.events[0]?.weapon ? 2400 : step.turn === 5 ? 1600 : 1900,
    );
  }
  function draw() {
    if (destroyed) return;
    const c = controller.state,
      g = controller.game,
      s = g.state,
      oldScores = new Map<string, DOMRect>();
    root
      .querySelectorAll<HTMLElement>('[data-score-slot]')
      .forEach((el) => oldScores.set(el.dataset.scoreSlot!, el.getBoundingClientRect()));
    const focused =
      document.activeElement instanceof Element && root.contains(document.activeElement)
        ? document.activeElement
        : null;
    const focusKey = focused?.closest<HTMLElement>('[data-action]')?.dataset;
    const priorDialog = !!root.querySelector('[role="dialog"]');
    const last = g.reports.at(-1);
    if (last && (c.restored || c.catchingUp || (c.busy && c.seat === null))) seenReport = last;
    if (last && last !== seenReport && !c.busy && !c.catchingUp) {
      seenReport = last;
      startReplay(last);
    }
    let page = '',
      drop = '';
    play = null;
    if (c.kind !== 'setup') setup.transport = controller.transport;
    if (c.kind === 'setup') {
      page = setupScreen(
        setup,
        c,
        c.busy,
        nameError || (showSetupStatus ? c.status : ''),
      );
    } else if (!s.ships.length || c.catchingUp) page = lobbyScreen(c.kind === 'host', c.players, setup, c.busy || c.soundPaused, c.status, controller.wifi);
    else if (replay) {
      const r = replay,
        step = r.steps[r.at],
        localTemplate = g.idle(r.slot);
      const preview = g.preview(r.slot, localTemplate);
      play = {
        game: g,
        state: s,
        slot: r.slot,
        ui,
        draft: localTemplate,
        preview,
        replay: true,
        shared: r.shared,
        frame: step.frame,
        previous: step.previous,
        events: step.events,
      };
      const section = replayDeck(play, r.report, step, r.done, r.fast, r.paused, r.at),
        split = section.indexOf('<section');
      page = `<main class="fl-game fl-replaying">${scoreBar(g, ui.scores, r.shared ? null : r.slot, step.frame)}${section.slice(0, split)}${mapScreen(play)}${section.slice(split)}</main>`;
    } else if (g.done) {
      page = results(g, finalPage);
    } else if (c.kind === 'local' && (c.handoff || c.busy || c.seat === null)) {
      const slot = c.seat ?? 0;
      // The public handoff is painted even during the local room's synchronous reveal callback.
      page = `<main class="fl-interlude">${scoreBar(g, ui.scores)}${handoffScreen(s.ships[slot].name, slot, s.round)}${c.restored ? '<p class="fl-restored">Game resumed from this phone.</p>' : ''}</main>`;
    } else if (c.seat === null || c.locked.includes(c.seat) || c.busy || c.awaitingOrder) {
      page = `<main class="fl-interlude">${scoreBar(g, ui.scores, c.seat)}${waitingScreen(
        c.status,
        c.locked,
        s.ships.map((sh) => sh.name),
        c.kind === 'host',
      )}</main>`;
    } else {
      const slot = c.seat,
        key = s.seed + '-' + s.voyage + '-' + s.round + '-' + slot;
      if (instance !== key || !draft) {
        instance = key;
        draft = controller.readDraft(key, slot);
        ui = freshSettings();
        if (s.round === 1) selections.delete(slot);
        const selected = s.vessels.find(b => b.id === selections.get(slot) && b.slot === slot && !b.damage);
        if (selected) resetUnit(selected.id);
        closeOverlay();
        if (s.round === 1 && s.voyage === 1 && getPref('tutorial') !== 'seen') ui.tutorial = 0;
        if (matchMedia('(max-width:739px)').matches) {
          // Start within arm's reach of the captain's bay; Fit always restores the full archipelago.
          const at = position(s.places[selected?.site ?? s.ships[slot].site]);
          ui.camera = { zoom: s.ships.length === 2 ? 1.58 : 1.8, x: at.x * 0.19 + 12, y: at.y * 0.19 + 12 };
          containCamera(ui.camera);
        }
      }
      play = { game: g, state: s, slot, ui, draft, preview: g.preview(slot, draft), replay: false };
      page = `<main class="fl-game">${scoreBar(g, ui.scores, slot)}${statusBar(play)}${mapScreen(play)}<div class="fl-lower">${panel(play)}${energyRail(play, c.soundPaused)}</div></main>`;
      if (
        !c.soundPaused && c.status &&
        /reconnecting|unconfirmed|retry|missed|pause|error|could not|waiting for reveal|out.of.sync/i.test(c.status)
      )
        page += `<aside class="fl-radio-alert" role="status">${escape(c.status)} ${c.kind === 'crew' ? '<button data-action="update">Request update</button>' : ''}</aside>`;
    }
    if (ui.scores && s.ships.length) {
      const viewer = replay ? (replay.shared ? null : replay.slot) : play?.slot ?? (c.kind === 'local' ? null : c.seat);
      const finished = g.reports.filter(r => r.voyage === (replay?.report.voyage ?? s.voyage) && r !== replay?.report);
      const events = finished.flatMap(r => r.events).concat(replay?.steps.slice(0,replay.at+1).flatMap(step => step.events) ?? []);
      drop = scoreDrop(g,viewer === null ? allViewers(s) : 1 << viewer,events,play?.frame);
    }
    root.innerHTML =
      symbols() +
      page +
      drop +
      overlay(sheet, {
        game: g,
        guidePage: ui.guide,
        play,
        wifi: controller.wifi,
        connections: sheet === 'connections' ? controller.connections : [],
        setup,
        roundPage: battlePage,
        muted,
        kind: c.kind,
        seat: c.seat,
        locked: c.locked,
        confirmSlot,
        saveError,
        shared: replay ? replay.shared : c.handoff || !play,
      }) + (c.soundPaused ? `<aside class="fl-radio-alert fl-sound-paused" role="status">${escape(c.status || 'Sound paused.')} <button data-action="resume-sound">Resume sound</button></aside>` : '');
    if (play) layoutChart(root, play);
    root.style.setProperty('--fl-active-flag', colors[play?.slot ?? 0]);
    animateScores(
      root,
      s.ships.length > 0,
      oldScores,
      replay && !replay.done
        ? replay.steps[replay.at].events.filter((e) => e.kind === 'dock')
        : [],
    );
    if (sheet && !priorDialog) {
      root.querySelector<HTMLElement>('[role="dialog"] button')?.focus({ preventScroll: true });
    } else if (focusKey?.action && document.activeElement === document.body) {
      const match = [...root.querySelectorAll<HTMLElement>('[data-action]')].find(
        (e) =>
          e.dataset.action === focusKey.action &&
          e.dataset.id === focusKey.id &&
          e.dataset.path === focusKey.path &&
          e.dataset.level === focusKey.level,
      );
      match?.focus({ preventScroll: true });
    } else if (!sheet && priorDialog && lastOverlayFocus) {
      const a = lastOverlayFocus.dataset.action;
      root
        .querySelector<HTMLElement>(`[data-action="${CSS.escape(a ?? '')}"]`)
        ?.focus({ preventScroll: true });
      lastOverlayFocus = null;
    }
  }
  function handle(action: string, el: HTMLElement) {
    const state = controller.state,
      g = controller.game,
      s = g.state,
      id = Number(el.dataset.id),
      raw = el.dataset.id ?? '';
    if (play) {
      const group = el.closest<HTMLElement>('[data-group-site]');
      if (group || action === 'map-group' || action === 'close-map-group') {
        const previous = ui.groupSite;
        ui.groupSite = action === 'close-map-group' ? null : Number(group?.dataset.groupSite ?? id);
        draw();
        const focus = ui.groupSite === null
          ? `.fl-chart-svg [data-group-site="${previous}"][tabindex]`
          : play.replay ? '.fl-chart-muster [data-action="close-map-group"]' : '.fl-chart-muster .fl-chart-choice';
        root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
        armReplay();
        return;
      }
      ui.groupSite = null;
      if (!play.replay && action === 'review-edit') {
        closeOverlay();
        const item = el.dataset.edit;
        if (item === 'system-repair' || item === 'vessel-repair') action = item;
        else {
          resetUnit(item === 'vessel' ? id : null);
          if (item === 'build' || item === 'crew' || item === 'refit' || item === 'courses') panelTo(item);
          draw();
          return;
        }
      }
    }
    if (action === 'dismiss' && el !== eventTarget) return;
    if (action === 'close-sheet' || action === 'dismiss') {
      closeOverlay();
      draw();
      armReplay();
      return;
    }
    if (
      action === 'menu' ||
      action === 'guide' ||
      action === 'connections' ||
      action === 'orders' ||
      action === 'accounts' ||
      action === 'battle-report' ||
      action === 'leave-game' ||
      action === 'stand-ins'
    ) {
      openSheet(action === 'battle-report' ? 'battle' : action === 'leave-game' ? 'leave' : action);
      if (action === 'stand-ins') confirmSlot = null;
      clearTimeout(timer);
      draw();
      return;
    }
    if (action === 'mute') {
      muted = !muted;
      setPref('muted', muted ? '1' : '0');
      if (!muted) fx.unlock(state.kind === 'local');
      draw();
      return;
    }
    if (action === 'guide-prev' || action === 'guide-next') {
      ui.guide = Math.max(0, Math.min(guideCount - 1, ui.guide + (action === 'guide-next' ? 1 : -1)));
      draw();
      root.querySelector<HTMLElement>('#fl-guide-heading')?.focus({ preventScroll: true });
      return;
    }
    if (action === 'page-prev' || action === 'page-next') {
      const step = action === 'page-next' ? 1 : -1;
      if (sheet === 'battle') battlePage = Math.max(0, battlePage + step);
      else ui.page = Math.max(0, ui.page + step);
      draw();
      return;
    }
    if (action === 'scores') {
      ui.scores = !ui.scores;
      draw();
      return;
    }
    if (action === 'share-update') { void import('../../../../peer-update/panel').then(m => m.shareUpdate()); return; }
    if (action === 'wifi-pair') { void controller.pairWifi(); return; }
    if (action === 'update') {
      void controller.requestUpdate();
      return;
    }
    if (action === 'stand-in') {
      confirmSlot = id;
      draw();
      return;
    }
    if (action === 'confirm-hold') {
      closeOverlay();
      controller.standIn(id);
      draw();
      return;
    }
    if (action === 'confirm-leave' || action === 'park-game' || action === 'rematch') {
      if (action === 'park-game' && !controller.saveForLater()) {
        saveError = 'This phone could not save the game. Free up storage and try again.';
        draw();
        return;
      }
      const oldNames = s.ships.map((sh) => sh.name),
        hulls = s.ships.map((sh) => sh.hull),
        length = s.length;
      clearTimeout(timer);
      replay = null;
      seenReport = undefined;
      draft = null;
      instance = '';
      ui = freshSettings();
      closeOverlay();
      setup = newSetup();
      finalPage = 0;
      if (action === 'rematch') {
        setup.names = oldNames;
        setup.hulls = hulls;
        setup.count = oldNames.length;
        setup.length = length;
        setup.step = state.kind === 'local' ? 'table' : 'sound';
      }
      if (action === 'rematch') {
        const mode = state.kind,
          who = state.seat ?? 0,
          campaign = s.campaign;
        void controller.restart().then(() => {
          if (destroyed) return;
          if (mode === 'local') controller.local({ length, hulls, campaign }, oldNames, oldNames.length);
          else if (mode === 'host') void controller.host(oldNames[who], hulls[who]);
          else if (mode === 'crew') void controller.join(oldNames[who], hulls[who]);
        });
      } else if (action === 'park-game') void controller.leave();
      else void controller.restart();
      return;
    }
    if (action === 'watch-replay') {
      const last = g.reports.at(-1);
      if (!last) return;
      if (replay) {
        replay.at = 0;
        replay.paused = false;
        replay.done = false;
        replay.playedAt = -1;
        closeOverlay();
      } else startReplay(last, true);
      draw();
      armReplay();
      return;
    }
    if (action === 'result-next' || action === 'result-prev') {
      finalPage = Math.max(0, Math.min(2, finalPage + (action === 'result-next' ? 1 : -1)));
      draw();
      return;
    }
    if (action === 'new-local') {
      setup.mode = 'local';
      setup.step = 'table';
      showSetupStatus = false;
      draw();
      return;
    }
    if (action === 'new-sound' || action === 'new-wifi') {
      controller.transport = setup.transport = action === 'new-wifi' ? 'wifi' : 'sound';
      fx.close();
      setup.step = 'sound';
      draw();
      return;
    }
    if (action === 'host-setup' || action === 'join-setup') {
      if (setup.transport === 'wifi' && !allows(action === 'host-setup', 'last-light')) return;
      setup.mode = action === 'host-setup' ? 'host' : 'crew';
      setup.choosing = 0;
      setup.names[0] = soundName();
      nameError = '';
      setup.step = setup.mode === 'host' ? 'table' : 'captain';
      showSetupStatus = false;
      draw();
      return;
    }
    if (action === 'resume-sound') { void controller.resumeSound(); return; }
    if (action === 'resume-local') { controller.resumeLocal(); return; }
    if (action === 'resume-host' || action === 'resume-crew') {
      showSetupStatus = true;
      if (action === 'resume-host') void controller.resumeHost(soundName());
      else void controller.resumeCrew(soundName());
      return;
    }
    if (action === 'setup-back') {
      if (setup.step === 'captain' && setup.mode === 'local' && setup.choosing > 0) setup.choosing--;
      else
        setup.step =
          setup.step === 'captain'
            ? setup.mode === 'crew'
              ? 'sound'
              : 'table'
            : setup.step === 'table' && setup.mode === 'host'
              ? 'sound'
              : 'cover';
      showSetupStatus = false;
      draw();
      return;
    }
    if (action === 'count') {
      setup.count = id;
      draw();
      return;
    }
    if (action === 'length') {
      setup.length = raw as Length;
      draw();
      return;
    }
    if (action === 'campaign') {
      setup.campaign = !setup.campaign;
      draw();
      return;
    }
    if (action === 'choose-captain') {
      setup.choosing = 0;
      setup.step = 'captain';
      draw();
      return;
    }
    if (action === 'pick-hull' && HULLS.includes(raw as Hull)) {
      setup.hulls[setup.choosing] = raw as Hull;
      draw();
      return;
    }
    if (action === 'captain-next') {
      const n = setup.choosing;
      setup.names[n] = setup.names[n].trim() || (setup.mode === 'local' ? CAPTAINS[n] : soundName());
      showSetupStatus = true;
      if (setup.mode !== 'local') {
        nameError = playerNameError(setup.names[n]);
        if (nameError) {
          draw();
          root.querySelector<HTMLInputElement>('[data-captain-name]')?.focus();
          return;
        }
        savePlayerName(setup.names[n]);
      }
      if (setup.mode === 'local' && n < setup.count - 1) {
        setup.choosing++;
        draw();
      } else if (setup.mode === 'local') {
        controller.local(options(), setup.names, setup.count);
      } else if (setup.mode === 'host') void controller.host(setup.names[0], setup.hulls[0]);
      else void controller.join(setup.names[0], setup.hulls[0]);
      return;
    }
    if (action === 'lobby-start') {
      controller.start(options());
      return;
    }
    if (action === 'open-orders') {
      controller.ready();
      return;
    }
    if (replay && (action === 'pause-replay' || action === 'prev-step' || action === 'next-step')) {
      if (action === 'pause-replay') replay.paused = !replay.paused;
      else {
        replay.paused = true;
        replay.at = Math.max(0, replay.at + (action === 'prev-step' ? -1 : 1));
        if (replay.at === replay.steps.length) {
          replay.at--;
          replay.done = true;
        }
      }
      draw();
      armReplay();
      return;
    }
    if (action === 'faster' && replay) {
      replay.fast = !replay.fast;
      draw();
      armReplay();
      return;
    }
    if (action === 'skip-replay' && replay) {
      clearTimeout(timer);
      replay.at = replay.steps.length - 1;
      replay.done = true;
      draw();
      return;
    }
    if (action === 'continue-replay') {
      clearTimeout(timer);
      replay = null;
      if (savedPlanning) {
        ({ ui, draft, instance } = savedPlanning);
        savedPlanning = null;
      } else ui = freshSettings();
      draw();
      return;
    }
    if (!play) return;
    if (action === 'zoom-in' || action === 'zoom-out' || action === 'map-fit') {
      ui.camera.zoom =
        action === 'map-fit'
          ? 1
          : Math.max(1, Math.min(3.8, ui.camera.zoom * (action === 'zoom-in' ? 1.45 : 1 / 1.45)));
      containCamera(ui.camera);
      draw();
      return;
    }
    if (replay) {
      if (!replay.done) {
        replay.fast = true;
        draw();
        armReplay();
      }
      return;
    }
    if (!draft) return;
    const unit = selectedVessel(play);
    switch (action) {
      case 'close-panel':
        resetUnit(ui.unit);
        break;
      case 'flagship':
      case 'back-to-ship':
        resetUnit(null);
        break;
      case 'map-ship':
        if (id === play.slot) {
          resetUnit(null);
          break;
        }
        ui.rival = id;
        ui.enemyVessel = null;
        panelTo('intel');
        break;
      case 'map-vessel':
      case 'dock': {
        const b = s.vessels.find((b) => b.id === id);
        if (!b || !g.visible(play.slot, b)) return;
        if (b.slot === play.slot) {
          resetUnit(id);
          if (b.damage && b.site !== s.ships[play.slot].home) {
            ui.system = null;
            panelTo('repair');
          }
        } else {
          ui.enemyVessel = id;
          ui.rival = null;
          panelTo('intel');
          if (ui.aim) {
            orderFire({ vessel: id });
            return;
          }
        }
        break;
      }
      case 'place': {
        const path = sailingOptions(play).get(id);
        if (path && id !== destination(play) && !el.hasAttribute('data-group-choice')) {
          sail(path);
          return;
        }
        ui.place = id;
        panelTo('place');
        break;
      }
      case 'inspect':
        ui.place = id;
        panelTo(id === s.ships[play.slot].home ? 'build' : 'place');
        break;
      case 'ghost':
        ui.place = destination(play);
        panelTo('place');
        break;
      case 'home':
        ui.place = s.ships[play.slot].home;
        panelTo('build');
        break;
      case 'courses':
        panelTo('courses');
        break;
      case 'course':
        sail(raw ? raw.split(',').map(Number) : []);
        return;
      case 'capture':
        capture();
        return;
      case 'mine':
        change(o => {
          const order = selectedOrder(play!, o);
          if (order.mine) delete order.mine;
          else order.mine = true;
        });
        return;
      case 'scrap':
        if (unit) {
          const i = vesselIndex(play, unit.id);
          change(o => {
            if (o.vessels[i].scrap) delete o.vessels[i].scrap;
            else {
              o.fixVessels = o.fixVessels.filter(id => id !== unit.id);
              o.vessels[i] = { ...blankVessel(), scrap: true };
            }
          });
        }
        return;
      case 'weapons':
        if (unit)
          change((o) => {
            const vo = o.vessels[vesselIndex(play!, unit.id)];
            vo.weapons = !vo.weapons;
          });
        return;
      case 'refit':
        ui.browse = false;
        ui.level = Math.min(3, s.ships[play.slot].levels[ui.path] + 1);
        panelTo('refit');
        break;
      case 'refit-browse':
        ui.browse = !ui.browse;
        break;
      case 'previous-path':
      case 'next-path': {
        const index =
          (PATHS.indexOf(ui.path) + PATHS.length + (action === 'next-path' ? 1 : -1)) % PATHS.length;
        ui.path = PATHS[index];
        ui.level = Math.min(3, s.ships[play.slot].levels[ui.path] + 1);
        break;
      }
      case 'pick-upgrade':
        ui.path = el.dataset.path as Path;
        ui.level = Number(el.dataset.level);
        break;
      case 'fit':
        fit(ui.path, ui.level);
        return;
      case 'pick-build':
        ui.build = el.dataset.item as Build;
        break;
      case 'build':
        build();
        return;
      case 'cancel-build':
        change((o) => {
          o.builds.splice(id, 1);
        });
        return;
      case 'crew':
        panelTo('crew');
        break;
      case 'crew-from':
        ui.crewFrom = el.dataset.crew as Bot['at'];
        break;
      case 'crew-move':
        moveCrew(el.dataset.from as Bot['at'], el.dataset.to as Bot['at']);
        return;
      case 'next-craft': {
        const { boats, craft } = crewGroups(play);
        ui.unit = boats[(boats.findIndex((b) => b.id === craft?.id) + 1) % boats.length]?.id ?? null;
        break;
      }
      case 'aim-handle':
      case 'guns':
        goGuns();
        return;
      case 'hold-fire':
        ui.aim = false;
        panelTo('ship');
        change((o) => {
          o.fire = null;
        });
        return;
      case 'pick-system':
        chooseTarget(raw as System);
        return;
      case 'target-vessel':
        orderFire({ vessel: id });
        return;
      case 'intel-system': {
        const reading = ui.rival !== null ? g.reading(play.slot, ui.rival) : null;
        if (reading)
          warn(
            title(raw) +
              (raw === 'hold'
                ? ' carries cargo.'
                : reading.ship.damage[raw as System]
                  ? ' down.'
                  : ' ready.'),
          );
        return;
      }
      case 'system-repair':
        ui.system = raw as System;
        ui.unit = null;
        panelTo('repair');
        break;
      case 'vessel-repair':
        ui.unit = id;
        ui.system = null;
        panelTo('repair');
        break;
      case 'fix':
        fix();
        return;
      case 'sonar':
        warn('Sonar covers the marked places.');
        return;
      case 'mate': {
        const suggested = g.suggest(play.slot);
        draft = structuredClone(suggested);
        controller.saveDraft(instance, draft);
        play.draft = draft;
        resetUnit(null);
        advanceTutorial();
        draw();
        if (play) animateSailingOrders(root, play);
        return;
      }
      case 'skip-tutorial':
        setTutorial(null);
        break;
      case 'ready':
        lock();
        return;
    }
    draw();
  }
  const drop: Drop = (source, targetElement, site, path) => {
    if (!play || play.replay) return;
    const target = targetElement?.closest<HTMLElement>('[data-action]'),
      a = target?.dataset.action,
      id = Number(target?.dataset.id);
    switch (source.action) {
      case 'sail': {
        if (site === null) {
          draw();
          return;
        }
        if (site === origin(play)) {
          sail([]);
          return;
        }
        const valid =
          path.at(-1) === site
            ? path
            : sailingOptions(play).get(site) ?? controller.game.routes(play.slot, ui.unit ?? undefined).find(p => p.at(-1) === site);
        if (valid) sail(valid);
        else warn('Choose a connected course.', site);
        return;
      }
      case 'build':
        if (site === play.state.ships[play.slot].home || targetElement?.closest('[data-drop="build"]'))
          build(source.item as Build);
        else draw();
        return;
      case 'refit':
        if (
          targetElement?.closest('[data-drop="refit"],.fl-cutaway') ||
          (a === 'map-ship' && id === play.slot) ||
          site === play.state.ships[play.slot].site
        )
          fit(source.path as Path, Number(source.level));
        else draw();
        return;
      case 'crew': {
        const from = source.crew as Bot['at'],
          container = targetElement?.closest<HTMLElement>('[data-container]')?.dataset.container;
        const { craft, site: sourceSite } = crewGroups(play);
        if (container) moveCrew(from, container as Bot['at']);
        else if ((a === 'map-ship' && id === play.slot) || targetElement?.closest('.fl-cutaway'))
          moveCrew(from, 'flagship');
        else if ((a === 'map-vessel' || a === 'dock') && id === craft?.id) moveCrew(from, 'vessel');
        else if (site === sourceSite) moveCrew(from, 'place');
        else draw();
        return;
      }
      case 'aim': {
        const group = targetElement?.closest<HTMLElement>('[data-group-site]');
        if (group || a === 'map-group') {
          ui.aim = true;
          ui.groupSite = Number(group?.dataset.groupSite ?? id);
          draw();
          return;
        }
        if (a === 'map-ship' && id !== play.slot) aim(id);
        else if (a === 'pick-system' && target) chooseTarget(target.dataset.id as System);
        else if (a === 'map-vessel' && play.state.vessels.some((b) => b.id === id && b.slot !== play!.slot)) {
          ui.aim = true;
          ui.enemyVessel = id;
          ui.rival = null;
          panelTo('intel');
          orderFire({ vessel: id });
        } else {
          ui.aim = false;
          panelTo('ship');
          change((o) => {
            o.fire = null;
          });
        }
        return;
      }
      case 'ready':
        lock();
        return;
    }
  };
  let eventTarget: Element | null = null;
  const gestures = mapGestures(root, {
    play: () => play,
    select: (id) => {
      resetUnit(id);
      draw();
    },
    draw,
    drop,
    aimAt: aim,
  });
  function click(e: MouseEvent) {
    if (e.detail !== 0 && gestures.blocked()) return;
    eventTarget = e.target instanceof Element ? e.target : null;
    const button = eventTarget?.closest<HTMLElement>('[data-action]');
    if (button && !button.hasAttribute('disabled')) handle(button.dataset.action!, button);
    else if (replay && !replay.done && eventTarget?.closest('.fl-chart')) {
      replay.fast = true;
      draw();
      armReplay();
    }
  }
  function input(e: Event) {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.hasAttribute('data-captain-name')) {
      setup.names[setup.choosing] = el.value;
      nameError = '';
    }
  }
  function keyboard(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (sheet) {
        closeOverlay();
        draw();
        armReplay();
      } else if (ui.groupSite !== null) {
        const old = ui.groupSite;
        ui.groupSite = null;
        draw();
        armReplay();
        root.querySelector<HTMLElement>(`.fl-chart-svg [data-group-site="${old}"][tabindex]`)?.focus({preventScroll:true});
      } else if (ui.scores) {
        ui.scores = false;
        draw();
      } else if (play && !play.replay) {
        resetUnit(null);
        draw();
      }
      return;
    }
    const el = e.target instanceof Element ? e.target : null;
    if (sheet && e.key === 'Tab') {
      const targets = [
        ...root.querySelectorAll<HTMLElement>(
          '[role="dialog"] button:not(:disabled),[role="dialog"] a[href]',
        ),
      ];
      if (e.shiftKey && el === targets[0]) {
        e.preventDefault();
        targets.at(-1)?.focus();
      } else if (!e.shiftKey && el === targets.at(-1)) {
        e.preventDefault();
        targets[0]?.focus();
      }
    }
    if ((e.key === 'Enter' || e.key === ' ') && el?.matches('svg [role="button"]')) {
      e.preventDefault();
      handle((el as HTMLElement).dataset.action!, el as HTMLElement);
    }
  }
  root.addEventListener('click', click);
  root.addEventListener('input', input);
  root.addEventListener('keydown', keyboard);
  controller.onChange = draw;
  draw();
  return () => {
    window.clearInterval(connectionTimer);
    destroyed = true;
    clearTimeout(timer);
    clearTimeout(warningTimer);
    controller.onChange = null;
    viewport?.removeEventListener('resize', fitViewport);
    viewport?.removeEventListener('scroll', fitViewport);
    window.removeEventListener('resize', fitViewport);
    window.removeEventListener('pageshow', fitViewport);
    root.style.removeProperty('--fl-visible-height');
    root.style.removeProperty('--fl-visible-top');
    gestures.destroy();
    fx.close();
    root.removeEventListener('click', click);
    root.removeEventListener('input', input);
    root.removeEventListener('keydown', keyboard);
    root.classList.remove('fl-app', 'fl-installed');
    root.replaceChildren();
  };
}
