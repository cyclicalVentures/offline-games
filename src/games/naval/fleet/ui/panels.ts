import { craneLabel } from './view';
import {
  ceasefire,
  crewAt,
  FLAGSHIP_BERTHS,
  HOME_BERTHS,
  rubyYield,
  shoreCapacity,
  siteOwner,
  isOutpost,
  LENGTHS,
  ordinal,
  ownVessels,
  PATHS,
  SYSTEMS,
  VESSELS,
  type Bot,
  type Build,
  type Ship,
  type System,
} from '../model';
import { inRange } from '../map';
import { production, samePath } from '../planning';
import {
  bill,
  buildPrice,
  FLEET,
  systemWorth,
  thrust,
  scrapValue,
  UPGRADES,
  upgradePrice,
  weight,
} from '../upgrades';
import {
  art,
  buildName,
  colors,
  escape,
  flag,
  icon,
  iconButton,
  pathIcons,
  piece,
  placeIcon,
  resource,
  title,
  type Icon,
} from './visuals';
import { activeOrders, canCapture, course, destination, origin, selectedVessel, selectedName,
  sailingOptions, spaces, sailingCost, siteOutput, vesselIndex, type Play } from './view';

const systemNames = { engine: 'Engine', hold: 'Hold', crane: 'Crane', guns: 'Guns', sonar: 'Sonar' };
const caption = (iconName: Icon, titleText: string, end = '') =>
  `<header class="fl-panel-title"><div>${icon(iconName)}<h2>${escape(titleText)}</h2></div>${end || iconButton('close-panel', 'close', 'Back to ship')}</header>`;
export const pager = (page: number, total: number, per: number) =>
  total <= per
    ? ''
    : `<nav class="fl-pager" aria-label="Pages">${iconButton('page-prev', 'back', 'Previous page', page === 0 ? 'disabled' : '')}<span>${page + 1}/${Math.ceil(total / per)}</span>${iconButton('page-next', 'next', 'Next page', page + 1 >= Math.ceil(total / per) ? 'disabled' : '')}</nav>`;
const unitName = (v: Play) => (selectedVessel(v) ? FLEET[selectedVessel(v)!.kind].name : 'Flagship');
const roundsLeft = (v: Play, due: number) => Math.max(1, due - v.state.round + 1);
const turnWords = (n: number) => ordinal(n);
export function shipSystems(v: Play, ship: Ship, intel = false) {
  const slot = ship.slot,
    preview = v.preview,
    own = slot === v.slot && !intel;
  const damage = v.frame?.ships[slot]?.damage ?? ship.damage;
  const crew =
    own && !v.replay
      ? preview.aboard
      : !v.replay && intel
        ? (v.game.reading(v.slot, slot)?.aboard ?? 0)
        : crewAt(v.state, 'flagship', slot).length;
  const full = v.draft.path.length === 2 && !intel && !v.replay,
    disabled = (system: System) =>
      !!damage[system] && (!own || v.replay || !v.draft.fixSystems.includes(system));
  const gunsFree = LENGTHS[v.state.length].ceasefire + 1;
  const rooms = (['hold', 'engine', 'crane', 'guns'] as const)
    .map((system, index) => {
      const down = system !== 'hold' && disabled(system);
      const locked = !intel && !v.replay && system === 'guns' && ceasefire(v.state);
      const active =
        own &&
        !v.replay &&
        (system === 'crane'
          ? v.draft.crane !== 'off'
          : system === 'guns'
            ? !!v.draft.fire
            : system === 'engine'
              ? !!v.draft.path.length
              : false);
      const action = intel
        ? v.ui.aim && system !== 'hold'
          ? 'pick-system'
          : 'intel-system'
        : down
          ? 'system-repair'
          : system === 'hold'
            ? 'crew'
            : system === 'engine'
              ? 'courses'
              : system === 'crane'
                ? 'capture'
                : 'guns';
      const salvage = intel && system !== 'hold' ? bill(systemWorth(ship, system)) : null;
      const verb = own && !v.replay ? ({ hold: 'Bots', engine: 'Sail', crane: craneLabel(v), guns: 'Fire' } as const)[system] : systemNames[system];
      const label = down
        ? `${systemNames[system]} down, ${roundsLeft(v, damage[system as System]!.due)} rounds`
        : locked
          ? `Guns free in round ${gunsFree}`
          : verb;
      return `<button class="fl-room ${down ? 'fl-room-down' : ''} ${active ? 'fl-room-on' : ''} ${locked ? 'fl-room-locked' : ''}" data-action="${action}" data-id="${system}" title="${escape(label)}" aria-label="${escape(label)}" ${v.replay ? 'disabled' : ''}>
      <span class="fl-room-crew" ${own && !v.replay && index < crew ? 'data-crew="flagship"' : ''}>${index < crew ? piece('bot') : '<i aria-label="Empty station"></i>'}</span><span class="fl-room-key">${icon(down ? 'repair' : system)}<b>${verb}</b>${down ? `<small>${roundsLeft(v, damage[system as System]!.due)}</small>` : ''}</span>
      ${salvage !== null && v.ui.aim ? `<small class="fl-salvage">${resource('titanium', salvage)}</small>` : ''}</button>`;
    })
    .join('');
  return `<div data-container="flagship" class="fl-cutaway ${full ? 'fl-full-speed' : ''} ${v.replay ? 'fl-cutaway-replay' : ''}" style="--cutaway:url('${art.cutaway}');--flag:${colors[slot]}">
    <div class="fl-stations">${rooms}</div>
    ${!intel && !v.replay && ceasefire(v.state) ? `<button class="fl-guns-tag" data-action="guns">${icon('lock')} Guns free in round ${gunsFree}</button>` : ''}
    ${ship.levels.sonar ? `<button class="fl-sonar-dome" data-action="${intel ? (v.ui.aim ? 'pick-system' : 'intel-system') : disabled('sonar') ? 'system-repair' : 'sonar'}" data-id="sonar" aria-label="Sonar dome" ${v.replay ? 'disabled' : ''}>${icon(disabled('sonar') ? 'repair' : 'sonar')}${intel && v.ui.aim ? resource('titanium', bill(systemWorth(ship, 'sonar'))) : ''}</button>` : ''}
  </div>`;
}
export function shipPanel(v: Play) {
  const sh = v.state.ships[v.slot],
    w = weight(sh),
    limit = Math.floor(thrust(sh) / 2),
    dest = v.state.places[v.draft.path.at(-1) ?? sh.site];
  const canRefit = v.preview.canRefit;
  const status = v.draft.crane !== 'off'
    ? `${dest.kind === 'lighthouse' ? 'Lamp' : dest.kind === 'home' ? 'Raid' : 'Capture'} ${turnWords(v.preview.captureTurn)}`
    : v.draft.path.length ? spaces(v.draft.path.length) : 'Hold position';
  return `<div class="fl-ship-head"><div>${flag(v.slot)} <h2>${title(sh.hull)}</h2><span>${escape(sh.name)}’s flagship</span></div><button class="fl-mate" data-action="mate" data-testid="fleet-first-mate" aria-label="Ask the first mate" title="Ask the first mate">${piece('bot')}<span>First mate</span></button></div>
    ${shipSystems(v, sh)}<div class="fl-ship-tools"><button data-action="courses">${icon('route')} Course</button><button data-action="crew">${icon('bot')} Bots ${v.preview.aboard}/${FLAGSHIP_BERTHS}</button><button data-action="refit" aria-label="Upgrades${canRefit ? '' : ' at a place you own'}">${icon(canRefit ? 'refit' : 'lock')} Upgrades${v.draft.upgrade ? ' ✓' : ''}</button></div>
    <div class="fl-ship-readout"><span class="${v.ui.warning.includes('Too heavy') ? 'fl-weight-over' : ''}" title="Weight against your full-speed limit">${icon('engine')} ${sh.rubies ? cargoHint(v,sh.rubies) : 'Weight '+w+'/'+limit}</span><span class="${v.preview.turn > 4 ? 'fl-danger' : ''}">${v.draft.crane === 'capture' ? 'Crew '+ordinal(v.preview.turn)+' · defense +'+(v.preview.captureTurn-v.preview.turn)+' · '+escape(status) : escape(status)+' · '+ordinal(v.preview.turn)}</span></div>`;
}
export function energyRail(v: Play, soundPaused = false) {
  const sh = v.state.ships[v.slot],
    pct = Math.min(100, (v.preview.cost / Math.max(sh.energy, 1)) * 100);
  return `<footer class="fl-rail">${v.ui.tutorial === 4 ? `<aside class="fl-ready-tutorial">${icon('hand')} Pull Ready. <button data-action="skip-tutorial">Skip</button></aside>` : ''}<div class="fl-energy ${v.ui.warning.toLowerCase().includes('not enough energy') ? 'fl-energy-over' : ''}" aria-label="Planned energy ${v.preview.cost} of ${sh.energy}"><div>${icon('bolt')} <span>Fleet energy</span><strong>${v.preview.cost}<small> / ${sh.energy}</small></strong></div><div class="fl-gauge"><i style="width:${pct}%"></i></div></div><button class="fl-review-orders" data-action="orders">${icon('book')} Orders${activeOrders(v) ? ' ' + activeOrders(v) : ''}</button><button class="fl-lever" data-action="ready" data-testid="fleet-ready" aria-label="Ready" ${v.preview.legal && !soundPaused ? '' : 'disabled'}><span class="fl-lever-handle"><i></i></span>Ready ${icon('next')}</button></footer>`;
}
export function availablePaths(v: Play) {
  return [...sailingOptions(v).values()];
}
function courses(v: Play) {
  const paths = availablePaths(v),
    selected = course(v),
    from = origin(v),
    per = 4;
  return `${caption('route', unitName(v) + ' course')}<div class="fl-panel-body fl-course-options">${paths
    .slice(v.ui.page * per, (v.ui.page + 1) * per)
    .map((path) => {
      const to = path.at(-1) ?? from,
        active = samePath(selected, path);
      return `<button data-action="course" data-id="${path.join(',')}" aria-pressed="${active}">${icon(path.length ? placeIcon(v.state.places[to].kind) : 'anchor')}<span><b>${path.length ? escape(v.state.places[to].name) : 'Hold position'}</b><small>${path.length === 2 ? '2 spaces via ' + escape(v.state.places[path[0]].name) : path.length ? '1 space' : escape(v.state.places[from].name)}</small></span>${resource('energy', sailingCost(v, path.length))}</button>`;
    })
    .join(
      '',
    )}</div><div class="fl-panel-bottom"><span class="${v.ui.warning.includes('Too heavy') ? 'fl-weight-over' : ''}">${v.ui.warning.includes('Too heavy') ? icon('engine') + ' Weight ' + weight(v.state.ships[v.slot]) + '/' + Math.floor(thrust(v.state.ships[v.slot]) / 2) : icon('route') + ' ' + escape(v.state.places[from].name)}</span>${pager(v.ui.page, paths.length, per)}</div>`;
}
function placePanel(v: Play) {
  const p = v.state.places[v.ui.place ?? destination(v)];
  const owner = siteOwner(v.state, p);
  const captain = owner === null ? 'Neutral' : flag(owner) + escape(v.state.ships[owner].name);
  const info = siteOutput(v, p);
  const path = sailingOptions(v).get(p.id);
  const here = destination(v) === p.id;
  const host = v.state.ships[owner ?? v.slot];
  const kind = { reef:'Ruby reef', lighthouse:'Lighthouse', power:'Power station', scrapyard:'Scrapyard', home:'Home port' }[p.kind];
  const waiting = `${icon('bot')} ${info.count}/${shoreCapacity(p,host)} bots`;
  let details: string;
  if (p.kind === 'home') details = `<b>${waiting} at home</b> · ${host.vault} rubies in the vault`;
  else if (p.kind === 'reef') details = 'Bring a spare bot on your flagship or landing craft. Order it to mine 1 ruby into the ship’s hold.';
  else {
    const output = isOutpost(p) ? resource(info.material, '+' + info.income) : '';
    const mine = p.pile !== null ? resource('rubies', '+' + info.ruby) : '';
    const when = owner === null && !info.taking ? 'After capture' : 'Per round';
    details = `<div class="fl-site-yield">${waiting} <span>${when}</span> ${output}${mine}</div>`;
    if (isOutpost(p)) details += `<p>Each bot outside the mine produces ${info.perBot} ${info.material} per round.</p>`;
    if (p.pile !== null) details += `<p>${p.pile} in the pile. ${info.ruby ? 'A bot is mining here.' : 'Assign a bot to mine ' + rubyYield(p) + (rubyYield(p) === 1 ? ' ruby' : ' rubies') + ' per round.'}</p>`;
  }
  return `${caption(placeIcon(p.kind), p.name)}<div class="fl-inspect-main"><strong>${kind} · ${captain}</strong>${details}</div>
    <div class="fl-panel-buttons">${p.id === v.state.ships[v.slot].home ? '<button data-action="home">Build at home</button>' : ''}
      ${path && !here ? `<button data-action="course" data-id="${path.join(',')}">${icon('route')} ${path.length ? 'Sail ' + spaces(path.length) : 'Hold position'} ${resource('energy',sailingCost(v,path.length))}</button>` : ''}
      ${here && canCapture(v) ? `<button data-action="capture">${icon(p.kind === 'lighthouse' ? 'lamp' : 'flag')}${craneLabel(v)}</button>` : ''}
      ${!path && !here ? '<button data-action="courses">Available courses</button>' : ''}</div>`;
}
function vesselPanel(v: Play) {
  const b = selectedVessel(v);
  if (!b) return shipPanel(v);
  const info = FLEET[b.kind];
  const order = v.draft.vessels[vesselIndex(v, b.id)];
  const damaged = b.damage && !v.draft.fixVessels.includes(b.id);
  const home = b.site === v.state.ships[v.slot].home;
  const price = scrapValue(b.kind);
  const crew = crewAt(v.preview,'vessel',b.id).length;
  const repair = damaged ? `<button data-action="vessel-repair" data-id="${b.id}">Fix now · ${roundsLeft(v,b.damage!.due)} left</button>` : '';
  const weapons = b.kind === 'landing'
    ? `<button data-action="capture" ${canCapture(v) ? '' : 'disabled'} aria-pressed="${order.capture}">${icon(order.capture ? 'check' : 'flag')} Capture</button><button data-action="crew">${icon('bot')} ${crew}/2 bots</button>`
    : `<button data-action="weapons" aria-pressed="${order.weapons}" ${ceasefire(v.state) ? 'disabled' : ''}>${icon(order.weapons ? 'check' : 'guns')} Auto fire ${order.weapons ? 'ON' : 'OFF'}</button>`;
  const description = order.scrap ? 'Your shipyard will take this vessel apart at the end of the round.' :
    damaged ? 'Sunk. Under repair at home.' : b.kind === 'landing' ? info.description :
      ceasefire(v.state) ? 'Guns free in round ' + (LENGTHS[v.state.length].ceasefire + 1) + '.' :
      order.weapons ? (b.kind === 'patrol' ? 'Fires on a vessel here for 10 titanium.' : 'Fires a torpedo here for ' + (v.state.ships[v.slot].levels.submarines >= 2 ? 10 : 20) + ' titanium.') : 'Holding fire this round.';
  return `${caption(b.kind === 'sub' ? 'sub' : 'deck', selectedName(v))}
    <div class="fl-vessel-info">${piece(b.kind)}<div><b>${escape(v.state.places[destination(v)].name)}</b><p>${description}</p>
      <small>${order.path.length ? spaces(order.path.length) : 'Hold position'}${b.rubies ? ' · '+cargoHint(v,b.rubies) : ''}</small></div></div>
    <div class="fl-panel-buttons">${order.scrap ? '' : damaged ? repair : `<button data-action="courses">${icon('route')} Course</button>${weapons}`}</div>
    ${home ? `<button class="fl-scrap" data-action="scrap" aria-pressed="${!!order.scrap}">${order.scrap ? 'Cancel salvage' : 'Salvage vessel'} ${resource('titanium','+' + price)}</button>` : ''}`;
}
function destinationForBot(v: Play) {
  const sh = v.state.ships[v.slot];
  return (v.draft.path.at(-1) ?? sh.site) === sh.home && v.preview.aboard < FLAGSHIP_BERTHS ? 'New bot boards your flagship at home.' : 'New bot waits at '+escape(v.state.places[sh.home].name)+'.';
}
function cargoHint(v: Play,n:number) {
  if (!n) return '';
  return n + ' aboard · ' + (n + v.state.ships[v.slot].vault >= LENGTHS[v.state.length].target ? 'Dock at home to reach the target' : 'Dock at home to unload');
}
function buildPanel(v: Play) {
  const which = v.ui.build,
    items: Build[] = ['bot', ...VESSELS],
    price = buildPrice(which),
    warning = v.game.preview(v.slot, {...v.draft,builds:[...v.draft.builds,which]}).warnings.find(w=>w.startsWith('Spending')),
    max = v.state.ships[v.slot].levels.industry === 3 ? 2 : 1;
  return `${caption('anchor', 'Home port', `<button class="fl-drop-port" data-drop="build" data-action="back-to-ship" title="Drop a build here, or return to your flagship">${icon('anchor')} ${icon('bot')} ${crewAt(v.preview,'place',v.state.ships[v.slot].home).length}/${HOME_BERTHS} waiting ${icon('close')}</button>`)}
    <div class="fl-builds">${items.map((k) => `<button data-action="pick-build" data-item="${k}" aria-pressed="${which === k}">${piece(k)}<b>${buildName(k)}</b><small>${resource('titanium', buildPrice(k).titanium)}${buildPrice(k).rubies ? resource('rubies', 1) : ''}</small></button>`).join('')}</div>
    <p class="fl-detail-line">${warning ?? (which === 'bot' ? destinationForBot(v) : FLEET[which].description)}</p>
    <div class="fl-build-queue">${v.draft.builds.map((item, i) => `<button data-action="cancel-build" data-id="${i}" aria-label="Cancel ${buildName(item)} build">Queued: ${buildName(item)} ${icon('close')}</button>`).join('')}</div>
    <div class="fl-panel-buttons"><button class="fl-buy" data-action="build" ${v.draft.builds.length >= max ? 'disabled' : ''}>Build ${buildName(which).toLowerCase()} · ${price.titanium} titanium${price.rubies ? ' + 1 ruby' : ''}</button>${v.draft.builds.length >= max ? '<small>Cancel a queued build to choose another.</small>' : ''}</div>`;
}
function refitPanel(v: Play) {
  const { path, level } = v.ui,
    sh = v.state.ships[v.slot],
    u = UPGRADES[path][level - 1],
    price = upgradePrice(level),
    owned = sh.levels[path] >= level,
    next = level === sh.levels[path] + 1;
  const locked = !v.preview.canRefit;
  const trial = v.game.preview(v.slot, { ...v.draft, upgrade: path }), enough=trial.legal;
  const warning = next && trial.warnings.find(w=>w.startsWith('Spending'));
  const browse = `<div class="fl-upgrade-browser"><div>${iconButton('previous-path', 'back', 'Previous upgrade path')}<strong>${icon(pathIcons[path])} ${title(path)}</strong>${iconButton('next-path', 'next', 'Next upgrade path')}</div><div class="fl-level-keys">${[1, 2, 3].map((n) => `<button data-action="pick-upgrade" data-path="${path}" data-level="${n}" aria-pressed="${level === n}">Level ${n} ${sh.levels[path] >= n ? icon('check') : ''}</button>`).join('')}</div></div>`;
  return `${caption('refit', 'Upgrades', `<div class="fl-refit-actions"><button data-action="refit-browse" class="fl-browse" aria-pressed="${v.ui.browse}">${icon('layers')} ${v.ui.browse ? 'Overview' : 'Browse'}</button><button class="fl-drop-port" data-drop="refit" data-action="back-to-ship" title="Drop an upgrade on your ship or close upgrades">${piece(sh.hull)} ${title(sh.hull)} ${icon('close')}</button></div>`)}
    ${
      v.ui.browse
        ? browse
        : `<div class="fl-paths">${PATHS.map((k) => {
            const affordable = v.game.preview(v.slot, { ...v.draft, upgrade: k }).legal;
            return `<div class="fl-path"><span>${icon(pathIcons[k])}<b>${title(k)}</b></span>${[3, 2, 1].map((l) => `<button data-action="pick-upgrade" data-path="${k}" data-level="${l}" class="${sh.levels[k] >= l ? 'fl-owned' : sh.levels[k] + 1 === l && affordable ? 'fl-afford' : ''}" aria-label="${escape(UPGRADES[k][l - 1][0])}, ${k} level ${l}" aria-pressed="${k === path && l === level}">${sh.levels[k] >= l ? icon('check') : l}</button>`).join('')}</div>`;
          }).join('')}</div>`
    }
    <div class="fl-refit-detail"><div><b>${u[0]}</b><small>${escape(warning || u[2])} ${u[1] ? '+ ' + u[1] + ' weight.' : 'No extra weight.'}</small></div><button class="fl-buy" data-action="fit" ${!next || !enough ? 'disabled' : ''}>${owned ? 'Installed' : locked ? 'Locked' : v.draft.upgrade === path ? 'Cancel upgrade' : 'Upgrade'}${owned || locked || v.draft.upgrade === path ? '' : resource('titanium', price.titanium) + (price.rubies ? resource('rubies', 1) : '')}</button></div>
    ${locked ? '<small class="fl-detail-line">Finish at a place you own to install an upgrade.</small>' : ''}`;
}
export function crewGroups(v: Play) {
  const sh = v.state.ships[v.slot],
    chosen = selectedVessel(v),
    site = chosen?.kind === 'landing' ? chosen.site : sh.site;
  const boats = ownVessels(v.state, v.slot).filter((b) => b.site === site && b.kind === 'landing');
  const craft = chosen?.kind === 'landing' ? chosen : boats[0];
  const groups: { key: Bot['at']; id: number; label: string }[] = [];
  if (site === sh.site) groups.push({ key: 'flagship', id: v.slot, label: 'Flagship' });
  groups.push({ key: 'place', id: site, label: v.state.places[site].name });
  if (craft) groups.push({ key: 'vessel', id: craft.id, label: 'Landing craft' });
  return { groups, site, craft, boats };
}
function crewPanel(v: Play) {
  const { groups, site, boats, craft } = crewGroups(v),
    planned = v.preview.bots;
  const allowed = siteOwner(v.state, v.state.places[site]) === v.slot;
  const from = groups.find((g) => g.key === v.ui.crewFrom) ?? groups[0],
    bots = planned.filter((b) => b.at === from.key && b.idAt === from.id),
    last = bots.at(-1);
  function timing(to: Bot['at']) {
    const delta = Number(to==='flagship')-Number(from.key==='flagship');
    if (!delta) return '';
    const next = v.preview.turn + Math.max(0,4-v.preview.aboard-delta)-Math.max(0,4-v.preview.aboard);
    if (from.key === 'flagship' && to === 'place' && v.draft.crane === 'capture' && v.preview.aboard+delta >= 1 && next !== v.preview.turn) {
      const finish = v.preview.captureTurn + next - v.preview.turn;
      return ' · Capture '+ordinal(v.preview.captureTurn)+' → '+(finish > 4 ? 'too late' : ordinal(finish));
    }
    if (v.preview.aboard+delta < 1) return ' · Keep one aboard';
    return next === v.preview.turn ? '' : ' · Crew '+ordinal(v.preview.turn)+' → '+(next>4?'too late':ordinal(next));
  }
  return `${caption('bot', 'Crew', boats.length > 1 ? `<button data-action="next-craft">Craft ${boats.findIndex((b) => b.id === craft?.id) + 1}/${boats.length}</button>` : undefined)}
    <div class="fl-crew-groups">${groups
      .map((g) => {
        const list = planned.filter((b) => b.at === g.key && b.idAt === g.id);
        return `<button data-action="crew-from" data-container="${g.key}" data-crew="${g.key}" aria-pressed="${g.key === from.key}"><b>${escape(g.label)}</b><span>${list.length ? list.slice(0,4).map(bot => piece(bot.job === 'rov' ? 'rov' : 'bot')).join('') : icon('bot', 'fl-empty-bot')}</span><small>${list.length}/${g.key === 'flagship' ? FLAGSHIP_BERTHS : g.key === 'vessel' ? 2 : shoreCapacity(v.state.places[site], v.state.ships[v.slot])} bots${list.some(b=>b.job === 'miner') ? ' · Miner' : ''}</small></button>`;
      })
      .join('')}</div>
    <div class="fl-crew-transfer">${
      !allowed
        ? 'Move crew at a place you own.'
        : last
          ? `<span>Move ${escape(last.name)} to</span>${groups
              .filter((g) => g.key !== from.key && !(g.key === 'place' && v.state.places[site].kind === 'lighthouse'))
              .map(
                (g) =>
                  `<button data-action="crew-move" data-from="${from.key}" data-to="${g.key}">${g.key === 'place' && isOutpost(v.state.places[site]) ? 'Shore · +' + production(v.state,v.slot,site) + (v.state.places[site].kind === 'power' ? ' energy' : ' titanium') + '/round' : g.key === 'place' ? 'Shore' : g.label}${timing(g.key)}</button>`,
              )
              .join('')}`
          : 'Pick a group with a bot.'
    }</div>`;
}
function aimList(v: Play) {
  const ships = v.state.ships
    .filter((s) => s.slot !== v.slot)
    .map((s) => ({ id: s.slot, action: 'map-ship', name: s.name, picture: s.hull, site: s.site }));
  const craft = v.state.vessels
    .filter((b) => b.slot !== v.slot && !b.damage && v.game.visible(v.slot, b))
    .map((b) => ({
      id: b.id,
      action: 'map-vessel',
      name: v.state.ships[b.slot].name + ' · ' + FLEET[b.kind].name + ' ' + (b.id % 6 + 1),
      picture: b.kind,
      site: b.site,
    }));
  const all = [...ships, ...craft],
    per = 4;
  return `${caption('target', 'Aim your guns')}<div class="fl-aim-list">${all
    .slice(v.ui.page * per, (v.ui.page + 1) * per)
    .map(
      (i) =>
        `<button data-action="${i.action}" data-id="${i.id}">${piece(i.picture)}<b>${escape(i.name)}</b><small>${escape(v.state.places[i.site].name)}</small></button>`,
    )
    .join(
      '',
    )}</div><div class="fl-panel-bottom"><button data-action="hold-fire">Hold fire</button>${pager(v.ui.page, all.length, per)}</div>`;
}
function intel(v: Play) {
  const target = v.ui.rival;
  if (v.ui.enemyVessel !== null) {
    const b = v.state.vessels.find((b) => b.id === v.ui.enemyVessel && v.game.visible(v.slot, b));
    if (!b) return aimList(v);
    return `${caption('eye', 'Intel')}<div class="fl-vessel-info">${piece(b.kind)}<div><strong>${escape(v.state.ships[b.slot].name)} · ${FLEET[b.kind].name}</strong><p>${escape(v.state.places[b.site].name)}. ${b.damage ? 'Sunk.' : FLEET[b.kind].description}</p></div></div><div class="fl-panel-buttons">${v.ui.aim ? `<button data-action="target-vessel" data-id="${b.id}">${icon('target')} Fire</button>` : ''}<button data-action="back-to-ship">Your flagship</button></div>`;
  }
  if (target === null) return aimList(v);
  const known = v.game.reading(v.slot, target),
    sh = v.state.ships[target],
    close = inRange(v.state, v.state.ships[v.slot].site, sh.site, 1);
  const selected =
    v.draft.fire && 'slot' in v.draft.fire && v.draft.fire.slot === target ? v.draft.fire.system : null;
  if (!known)
    return `${caption('eye', sh.name + '’s flagship')}<div class="fl-vessel-info">${piece(sh.hull)}<div><b>${escape(v.state.places[sh.site].name)}</b><p>Too far away to identify its upgrades.</p></div></div>${
      v.ui.aim
        ? `<div class="fl-panel-buttons">${SYSTEMS.filter((k) => k !== 'sonar')
            .map(
              (k) => `<button data-action="pick-system" data-id="${k}">${icon(k)}${systemNames[k]}</button>`,
            )
            .join('')}</div>`
        : ''
    }`;
  const ship = known.ship,
    returnFire = v.ui.aim && selected !== 'guns' && !ship.damage.guns && ship.titanium >= 10;
  return `${caption(v.ui.aim ? 'target' : 'eye', sh.name + '’s ' + title(sh.hull))}<div class="fl-intel-numbers"><span>${close ? 'In sight' : 'Seen round ' + known.round}</span>${resource('titanium', ship.titanium)}${resource('energy', ship.energy)}${resource('rubies', ship.rubies)}<span>${icon('bot')}${known.aboard}</span></div>
    <div class="fl-intel-ship ${returnFire ? 'fl-return-fire' : ''}">${shipSystems(v, ship, true)}</div>
    <div class="fl-intel-summary">${
      v.ui.aim
        ? `<span>${selected ? 'Aiming at ' + selected + '.' : 'Pick a system.'} ${returnFire ? 'Their guns can return fire.' : ''}</span><button data-action="hold-fire">Hold fire</button>`
        : `<span>${
            PATHS.filter((p) => ship.levels[p] > 0)
              .map((p) => UPGRADES[p][ship.levels[p] - 1][0])
              .join(' · ') || 'No upgrades'
          }</span><span>${Object.keys(ship.damage).length ? 'Systems down · ' + Object.keys(ship.damage).join(', ') : 'Systems ready'}</span>`
    }</div>`;
}
function repair(v: Play) {
  const b = selectedVessel(v),
    s = v.state.ships[v.slot],
    key = v.ui.system,
    damage = key ? s.damage[key] : b?.damage;
  if (!damage) return shipPanel(v);
  const countdown = roundsLeft(v, damage.due),
    ordered = key ? v.draft.fixSystems.includes(key) : b && v.draft.fixVessels.includes(b.id);
  return `${caption('repair', key ? systemNames[key] + ' down' : buildName(b!.kind) + ' sunk')}<div class="fl-repair-scene">${key ? icon(key) : piece(b!.kind)}${piece('bot')} ${icon('repair')}</div><p class="fl-detail-line">Your crew will have it ready in ${countdown} ${countdown === 1 ? 'round' : 'rounds'}. Pay the repair bill to use it this round.</p><div class="fl-panel-buttons"><button class="fl-buy" data-action="fix">${icon('repair')}${ordered ? 'Cancel repair' : 'Fix now'} ${resource('titanium', bill(damage.worth))}</button></div>`;
}
export function panel(v: Play) {
  const render = {
    ship: shipPanel,
    courses,
    place: placePanel,
    vessel: vesselPanel,
    build: buildPanel,
    refit: refitPanel,
    crew: crewPanel,
    aim: aimList,
    intel,
    repair,
  };
  return `<section class="fl-command-panel fl-panel-${v.ui.panel}" aria-label="Fleet orders">${render[v.ui.panel](v)}</section>`;
}
