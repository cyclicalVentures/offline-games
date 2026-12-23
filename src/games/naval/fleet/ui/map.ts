import { crewAt, isOutpost, ordinal, ownVessels, type Place } from '../model';
import { inRange, isStrait, regionName } from '../map';
import { captureDelay, plan } from '../planning';
import { FLEET } from '../upgrades';
import { colors, escape, icon, iconButton, piece, title } from './visuals';
import { firstIsland, course, craneLabel, destination, selectedVessel, vesselIndex, type Play } from './view';
import {
  cameraBox,
  chartLayout,
  leadUnit,
  plannedArrivals,
  position,
  visibleFleets,
  type ChartLayout,
  type ChartUnit,
  type Point,
} from './chart-layout';
import { chartDefs, chartMark, landmarkNames } from './chart-symbols';
import './chart.css';

export { cameraBox, containCamera, position } from './chart-layout';
const svgIcon = (n: string, x: number, y: number, size: number, color = 'currentColor') =>
  `<use href="#fl-i-${n}" x="${x}" y="${y}" width="${size}" height="${size}" color="${color}" pointer-events="none"/>`;
const liveButton = (v: Play) => (v.replay ? '' : 'role="button" tabindex="0"');
const unitName = (u: ChartUnit) =>
  u.vessel === null ? title(u.kind) + ' flagship' : FLEET[u.kind as keyof typeof FLEET].name;
const nameAt = (v: Play, site: number) => escape(v.state.places[site].name);
const transform = (p: Point, scale: number) => `translate(${p.x / scale} ${p.y / scale})`;
const noMotion = () =>
  typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches;

function regionLayer(v: Play) {
  const { state, frame } = v;
  const groups = new Map<string, Place[]>();
  state.places.forEach((p) => {
    if (p.region && isOutpost(p)) {
      const a = groups.get(p.region) ?? [];
      a.push(p);
      groups.set(p.region, a);
    }
  });
  return [...groups]
    .map(([id, sites]) => {
      const points = sites.map(position),
        cx = points.reduce((s, p) => s + p.x, 0) / points.length,
        cy = points.reduce((s, p) => s + p.y, 0) / points.length;
      points.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
      const owner = frame ? frame.owners[sites[0].id] : sites[0].owner;
      const complete = owner !== null && sites.every((p) => (frame ? frame.owners[p.id] : p.owner) === owner);
      const coords = points.map((p) => [cx + (p.x - cx) * 1.22, cy + (p.y - cy) * 1.22].join(',')).join(' ');
      return `<g class="fl-region"><title>${escape(regionName(id))}</title><polygon points="${coords}" fill="${complete ? colors[owner!] : '#8ad6b6'}" fill-opacity="${complete ? 0.18 : 0.028}" stroke="${complete ? colors[owner!] : '#9dd5b8'}" stroke-opacity="${complete ? 0.9 : 0.32}" stroke-width="${complete ? 1.5 : 0.8}" stroke-linejoin="round" stroke-dasharray="${complete ? 'none' : '3 4'}"/></g>`;
    })
    .join('');
}
function sonarLayer(v: Play) {
  const sh = v.state.ships[v.slot];
  if (v.replay || !sh.levels.sonar) return '';
  const origins = v.state.vessels
    .filter((b) => b.slot === v.slot && b.kind === 'patrol' && !b.damage)
    .map((b) => ({ site: b.site, range: Math.min(2, sh.levels.sonar) }));
  if (!sh.damage.sonar) origins.push({ site: sh.site, range: Math.min(2, sh.levels.sonar) });
  if (sh.levels.sonar === 3)
    v.state.places
      .filter((p) => p.owner === v.slot && isOutpost(p))
      .forEach((p) => origins.push({ site: p.id, range: 1 }));
  const sites = v.state.places.filter((p) => origins.some((s) => inRange(v.state, s.site, p.id, s.range)));
  return `<g class="fl-sonar" aria-label="Sonar coverage">${sites
    .map((p) => {
      const { x, y } = position(p);
      return `<ellipse cx="${x}" cy="${y}" rx="13" ry="6"/>`;
    })
    .join('')}</g>`;
}
function pennant(slot: number, x: number, y: number) {
  return `<g class="fl-chart-pennant" transform="translate(${x} ${y})" pointer-events="none"><path d="M0 12V0h13l-2.2 5.2L13 10H1" fill="${colors[slot]}" stroke="#12383c" stroke-width="1.15" stroke-linejoin="round"/><text x="5.8" y="8.1">${slot + 1}</text></g>`;
}
function rubyBadge(amount: number, x: number, y: number, label: string) {
  return `<g class="fl-ruby-badge" transform="translate(${x} ${y})" pointer-events="none"><title>${label} · ${amount}</title><rect x="-7" y="-6" width="${15+String(amount).length*4}" height="12" rx="4"/>${svgIcon('ruby',-6,-5,10,'#ff8896')}<text x="5" y="3.9">${amount}</text></g>`;
}
function siteLayer(v: Play, l: ChartLayout, p: Place, lessonIsland: number) {
  const i = p.id,
    center = l.centers[i],
    s = l.sizes[i],
    owner = v.frame ? v.frame.owners[i] : p.owner,
    selected = v.ui.place === i || (!v.replay && destination(v) === i),
    color = owner === null ? '#a3d1bc' : colors[owner],
    label = l.labels.get(i),
    pile = v.frame ? v.frame.piles[i] : p.pile,
    keeper = v.frame ? v.frame.keeper : v.state.keeper,
    vault = p.kind === 'home' ? (v.frame?.ships ?? v.state.ships)[owner!].vault : null;
  const crew = !v.replay && l.close && isOutpost(p) ? crewAt(v.state, 'place', i).length : 0;
  const description = `${p.name}, ${landmarkNames[p.kind]}, ${owner === null ? 'neutral' : v.state.ships[owner].name}${vault !== null ? ', vault '+vault : pile !== null ? ', ruby pile '+pile : ''}`;
  const hit = Math.min(22, Math.max(14, s * 0.72));
  return `<g class="fl-site${selected ? ' fl-site-chosen' : ''}" data-action="place" data-id="${i}" ${liveButton(v)} aria-label="${escape(description)}" transform="${transform(center, l.scale)}"><title>${escape(description)}</title><g transform="scale(${1 / l.scale})">
    <circle r="${hit}" fill="transparent"/>${lessonIsland >= 0 && (i===v.state.ships[v.slot].home || i===lessonIsland) ? `<circle r="${s*.68}" fill="none" stroke="#ffe5a0" stroke-width="2" stroke-dasharray="3 3" pointer-events="none"/><text y="${-s*.72}" text-anchor="middle" font-size="9" fill="#fff2bd" stroke="#123438" stroke-width="2.5" paint-order="stroke" pointer-events="none">${i===lessonIsland ? 'Load rubies' : 'Bring home'}</text>` : ''}<g${l.anchored.has(i) ? ' display="none"' : ''}><ellipse cy="${s * 0.21}" rx="${s * 0.54}" ry="${s * 0.27}" fill="${color}" opacity="${owner === null ? '.15' : '.36'}"/>
    ${selected || l.nearby.has(i) ? `<ellipse class="${selected ? 'fl-chart-selected' : 'fl-chart-reachable'}" cy="${s * 0.12}" rx="${s * 0.59}" ry="${s * 0.44}"/>` : ''}
    ${p.kind === 'lighthouse' && keeper !== null ? `<path class="fl-keeper-beam" d="M0 ${-s*.32}l${s*1.35} ${-s*.48}v${s*.41}z" fill="${colors[keeper]}"/>` : ''}
    ${chartMark(p.kind, -s / 2, -s / 2, s, s, l.illustrated)}
    ${owner !== null ? pennant(owner, s * 0.08, -s * 0.54) : ''}
    ${crew ? `<g class="fl-chart-caption" transform="translate(${-s * 0.44} ${s * 0.39})">${svgIcon('bot', -4, -7, 11, '#ffebbd')}<text x="11" y="2">${crew}</text></g>` : ''}
    ${l.close && p.double ? `<text class="fl-chart-multiplier" x="${s * 0.33}" y="${s * 0.43}">×2</text>` : ''}
    </g>${vault !== null || pile !== null ? rubyBadge(vault ?? pile!, s*.33, s*.39, vault !== null ? 'Vault' : 'Ruby pile') : ''}
    ${label ? `<text class="fl-chart-place-label" x="${label.x - center.x}" y="${label.y - center.y + 4}" text-anchor="middle">${escape(p.name)}</text>` : ''}
  </g></g>`;
}
function tether(l: ChartLayout, site: number, end: Point, planned = false) {
  const start = l.centers[site];
  return `<line class="fl-chart-leader${planned ? ' fl-chart-leader-planned' : ''}" x1="${start.x / l.scale}" y1="${start.y / l.scale}" x2="${end.x / l.scale}" y2="${end.y / l.scale}"/>`;
}
function routeLines(v: Play, l: ChartLayout) {
  return [...l.arrivals.values()]
    .flat()
    .map((u) => {
      const points = [u.prior!, ...u.route!]
        .map((id) => position(v.state.places[id]))
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      return u.vessel === v.ui.unit
        ? `<polyline class="fl-course-under" points="${points}"/><polyline class="fl-course-line" points="${points}"/>`
        : `<g class="fl-other-course"><polyline points="${points}"/></g>`;
    })
    .join('');
}
function shipArt(v: Play, lead: ChartUnit, size: number, illustrated: boolean) {
  const tall = illustrated ? size : size * 0.68;
  const hidden = lead.kind === 'sub' || lead.kind === 'rov';
  return `<g class="${lead.sinking ? 'fl-sinking-craft' : ''}"><g opacity="${hidden && lead.slot === v.slot ? '0.84' : '1'}">${chartMark(lead.kind, -size / 2, -tall / 2, size, tall, illustrated)}</g>
    ${lead.damage && !lead.sinking ? svgIcon('repair', size * 0.12, -tall * 0.51, 12, '#ffcc82') : ''}
    ${hidden && lead.slot !== v.slot ? `<ellipse class="fl-ping" rx="${size * 0.5}" ry="${tall * 0.39}"/>` : ''}</g>`;
}
function movement(v: Play, u: ChartUnit, end: Point, l: ChartLayout) {
  if (u.prior === undefined || u.prior === u.site || u.damage || noMotion()) return '';
  const old = position(v.state.places[u.prior]);
  return `<animateTransform attributeName="transform" type="translate" from="${old.x} ${old.y}" to="${end.x / l.scale} ${end.y / l.scale}" dur=".65s" fill="freeze"/>`;
}
function fleetCount(site: number, group: ChartUnit[], x: number) {
  if (group.length < 2) return '';
  const seats = [...new Set(group.map((u) => u.slot))];
  const pennants =
    seats.length > 1
      ? seats
          .map(
            (slot, i) =>
              `<path stroke="${colors[slot]}" stroke-width="2.5" d="M${-6 + (14 * i) / seats.length} 8h${14 / seats.length}"/>`,
          )
          .join('')
      : '';
  return `<g class="fl-chart-count" data-action="map-group" data-id="${site}" data-group-site="${site}" transform="translate(${x} -2)"><rect x="-9" y="-8" width="20" height="17" rx="4"/><text x="1" y="4">${group.length}</text>${pennants}</g>`;
}
function anchoredContact(v: Play, u: ChartUnit, count: number, size: number, selected: boolean) {
  const offset = -size / 2,
    edge = selected ? '#ffe1a1' : colors[u.slot];
  const action = count > 1 ? `data-action="map-group" data-id="${u.site}" data-group-site="${u.site}"` : '';
  return `<rect class="fl-chart-contact" x="${offset}" y="${offset}" width="${size}" height="${size}" rx="3" stroke="${edge}"/>
    <g transform="translate(0 ${size * 0.13})">${shipArt(v, u, size - 2, false)}</g>
    <g class="fl-chart-contact-tab${count > 1 ? ' fl-chart-count' : ''}" ${action}><path d="M${offset + 1} ${offset + 1}h${size - 2}v8H${offset + 1}z" fill="${count > 1 ? '#ffe1a1' : colors[u.slot]}"/><text y="${offset + 8}">${count > 1 ? '×' + count : u.slot + 1}</text></g>`;
}
function tokenLayer(v: Play, l: ChartLayout, site: number, group: ChartUnit[]) {
  const lead = leadUnit(v, group),
    end = l.berths.get(site)!,
    count = group.length,
    w = l.shipSize,
    h = l.illustrated ? w * 0.84 : 22,
    selected = !v.replay && lead.slot === v.slot && lead.vessel === v.ui.unit,
    distant =
      !v.replay &&
      lead.vessel === null &&
      lead.slot !== v.slot &&
      !inRange(v.state, v.state.ships[v.slot].site, site, 1),
    reading = distant ? v.game.reading(v.slot, lead.slot) : null,
    snug = l.anchored.get(site),
    opensList = count > 1 || !!snug;
  const label =
    count > 1
      ? `${count} ships at ${v.state.places[site].name}`
      : `${v.state.ships[lead.slot].name}’s ${unitName(lead)} at ${v.state.places[site].name}`;
  const hint = opensList ? (v.replay ? '. View these ships.' : '. Choose a ship or view the place.') : '';
  const cargo = count === 1 ? lead.rubies : 0;
  const description = escape(label + (cargo ? ', '+cargo+' rubies aboard' : '') + (reading ? '. Intel from round ' + reading.round : '') + hint);
  const action = opensList
    ? `data-group-site="${site}" role="button" tabindex="0" aria-expanded="${v.ui.groupSite === site}"`
    : liveButton(v);
  const trails =
    count > 1 && v.replay
      ? group
          .map((u) => {
            const sail = movement(v, u, end, l);
            return sail
              ? `<g opacity="0" pointer-events="none">${sail}<animate attributeName="opacity" values=".9;.9;0" dur=".65s" fill="freeze"/><g transform="scale(${1 / l.scale})">${shipArt(v, u, w, l.illustrated)}</g></g>`
              : '';
          })
          .join('')
      : '';
  const face = snug
    ? anchoredContact(v, lead, count, snug, selected)
    : `
    <g transform="translate(${count > 1 ? -6 : 0} 0)"><ellipse class="fl-chart-ship-water" cy="${h * 0.29}" rx="${w * 0.46}" ry="${h * 0.16}"/>
      ${selected ? `<path class="fl-chart-unit-selection" d="M${-w * 0.44} ${h * 0.3}q${w * 0.41} ${h * 0.32} ${w * 0.87} 0"/>` : ''}
      ${count > 1 ? `<g transform="translate(${w * .2} ${-h * .13})">${shipArt(v, group.find(u => u !== lead)!, w * .7, l.illustrated)}</g><g transform="translate(${-w * .09} ${h * .12})">${shipArt(v, lead, w * .82, l.illustrated)}</g>` : shipArt(v, lead, w, l.illustrated)}${pennant(lead.slot, -w * 0.46, -h * 0.53)}
      ${l.close && reading ? `<text class="fl-chart-last-reading" x="0" y="${h * 0.49 + 4}" text-anchor="middle">Seen R${reading.round}</text>` : ''}</g>
    ${fleetCount(site, group, w * 0.41)}`;
  return `<g class="fl-token${selected ? ' fl-token-current' : ''}${distant ? ' fl-distant' : ''}" data-action="${lead.vessel === null ? 'map-ship' : 'map-vessel'}" data-id="${lead.vessel ?? lead.slot}" ${action} transform="${transform(end, l.scale)}" aria-label="${description}"><title>${description}</title>${count === 1 ? movement(v, lead, end, l) : ''}
    <g transform="scale(${1 / l.scale})"><rect x="${-end.w / 2}" y="${-end.h / 2}" width="${end.w}" height="${end.h}" fill="transparent" pointer-events="all"/>${face}${cargo ? rubyBadge(cargo,-end.w*.28,end.h*.28,'Aboard') : ''}</g></g>${trails}`;
}
function plannedTurn(v: Play) {
  const unit = selectedVessel(v),
    path = course(v);
  if (!unit) return v.draft.crane !== 'off' ? v.preview.captureTurn : v.preview.turn;
  if (unit.kind === 'landing') {
    const tries = v.draft.vessels[vesselIndex(v, unit.id)].capture;
    return (
      (v.state.ships[v.slot].levels.marines >= 2 ? 2 : 3) +
      (tries ? captureDelay(v.state, v.slot, destination(v), true) : 0)
    );
  }
  if (unit.kind === 'patrol') return 1 + path.length;
  if (unit.kind === 'sub')
    return v.state.ships[v.slot].levels.submarines === 3 ? 1 : 1 + Number(!!path.length);
  return 0;
}
function ghostLayer(v: Play, l: ChartLayout, site: number, group: ChartUnit[]) {
  const lead = leadUnit(v, group),
    at = l.ghosts.get(site)!,
    selected = lead.vessel === v.ui.unit,
    w = selected ? l.shipSize * 0.83 : 22,
    h = w * 0.63,
    action = selected ? 'ghost' : lead.vessel === null ? 'flagship' : 'map-vessel';
  const turn = selected ? plannedTurn(v) : 0;
  const label =
    group.length > 1
      ? `${group.length} planned arrivals at ${v.state.places[site].name}. Choose a ship or view the place.`
      : `Planned ${unitName(lead)} destination ${v.state.places[site].name}`;
  return `<g class="fl-chart-ghost${selected ? ' fl-ghost' : ''}" data-action="${group.length > 1 && !selected ? 'map-group' : action}" data-id="${group.length > 1 && !selected ? site : (lead.vessel ?? v.slot)}" ${group.length > 1 ? `data-group-site="${site}"` : ''} ${group.length === 1 ? `data-ghost-origin="${lead.prior}" data-ghost-dest="${site}"` : ''} role="button" tabindex="0" aria-label="${escape(label)}" transform="${transform(at, l.scale)}"><title>${escape(label)}</title>
  <g transform="scale(${1 / l.scale})"><rect class="fl-chart-planned-berth" x="${-w / 2 - 3}" y="${-h / 2 - 3}" width="${w + 6}" height="${h + 5}" rx="6"/>${chartMark(lead.kind, -w / 2, -h / 2, w, h, false)}
  ${selected || group.length > 1 ? `<g class="fl-chart-eta" transform="translate(0 ${h / 2 + 4})"><rect x="-13" y="-5.5" width="26" height="12" rx="3"/><text y="3.7">${selected ? (turn ? ordinal(turn) : 'Mine') : '×' + group.length}</text></g>` : ''}</g></g>`;
}
function captureMarker(v: Play, l: ChartLayout) {
  if (!l.capture) return '';
  const site = destination(v),
    lamp = v.state.places[site].kind === 'lighthouse',
    unit = selectedVessel(v),
    on = unit ? v.draft.vessels[vesselIndex(v, unit.id)].capture : v.draft.crane !== 'off',
    label = craneLabel(v), w = label === 'Raid the vault' ? 100 : lamp ? 93 : 67;
  return `<g class="fl-capture-marker fl-chart-command" ${liveButton(v)} data-action="capture" aria-pressed="${on}" aria-label="${label} at ${nameAt(v, site)}${on ? ', ordered for ' + ordinal(plannedTurn(v)) : ''}" transform="${transform(l.capture, l.scale)}"><g transform="scale(${1 / l.scale})"><rect x="${-w / 2}" y="-17" width="${w}" height="34" fill="transparent"/><rect class="fl-chart-command-key" x="${-w / 2}" y="-12" width="${w}" height="24" rx="6"/>${svgIcon(on ? 'check' : lamp ? 'lamp' : 'flag', -w / 2 + 6, -7, 14)}<text x="${-w / 2 + 24}" y="4">${label}</text></g></g>`;
}

function instruction(v: Play) {
  const me = v.state.ships[v.slot],
    step = v.ui.tutorial ?? 0;
  const id =
    step === 0
      ? me.home + 2
      : step === 1
        ? (v.draft.path.at(-1) ?? me.home + 2)
        : step === 2
          ? me.home + 3
          : me.home;
  const name = v.state.places[id].name;
  const text =
    step === 0
      ? `Drag your flagship to ${name}, the power station.`
      : step === 1
        ? `Tap Capture at ${name}.`
        : step === 2
          ? `Drag the landing craft from your dock to ${name}.`
          : 'Tap Home port and build a bot.';
  return { id, text };
}
function teachingMarker(v: Play) {
  const t = v.ui.tutorial,
    me = v.state.ships[v.slot];
  if (t === null || t === 4 || v.replay) return '';
  const site =
      t === 0
        ? me.home + 2
        : t === 1
          ? (v.draft.path.at(-1) ?? me.home + 2)
          : t === 2
            ? me.home + 3
            : me.home,
    { x, y } = position(v.state.places[site]);
  return `<g class="fl-teaching-point" transform="translate(${x + 8} ${y - 12})" aria-hidden="true">${svgIcon('hand', -5, -8, 13, '#ffdc95')}</g>`;
}
function effects(v: Play, l: ChartLayout) {
  return (v.events ?? [])
    .map((e) => {
      const target =
        e.site ??
        (e.target !== undefined
          ? v.frame?.ships[e.target]?.site
          : e.slot !== undefined
            ? v.frame?.ships[e.slot]?.site
            : undefined);
      if (target === undefined || !v.state.places[target]) return '';
      const { x, y } = position(v.state.places[target]),
        from = e.from ?? (e.slot !== undefined ? v.frame?.ships[e.slot].site : undefined);
      const a = from !== undefined ? position(v.state.places[from]) : { x: x - 18, y: y + 6 };
      const color = colors[e.slot ?? 0];
      if (['take','load','dock','raid'].includes(e.kind) && e.amount) {
        const berth = (site: number, captain?: number) => {
          const at = l.berths.get(site) ?? l.centers[site];
          const offset = ((captain ?? 0) % 2 ? 6 : -6) / l.scale;
          return { x:at.x/l.scale + offset, y:at.y/l.scale };
        };
        const pile = {x,y}, ship = berth(e.from ?? target, e.slot);
        const start = e.kind === 'take' ? berth(target,e.target) : e.kind === 'dock' ? ship : pile;
        const end = e.kind === 'dock' ? pile : ship;
        const count = Math.min(4,e.amount);
        return Array.from({length:count},(_,i) => {
          const arc = `M${start.x} ${start.y} Q${(start.x+end.x)/2+i*4} ${Math.min(start.y,end.y)-18-i*2} ${end.x} ${end.y}`;
          return noMotion() ? `<g transform="translate(${end.x} ${end.y})">${rubyBadge(e.amount!,0,-10,'Rubies')}</g>` :
            `<g class="fl-ruby-flight">${svgIcon('ruby',-4,-4,8,'#ff8697')}<animateMotion dur=".72s" begin="${i*.085}s" path="${arc}" fill="freeze"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.13;.86;1" dur=".76s" begin="${i*.085}s" fill="freeze"/></g>`;
        }).join('');
      }
      if (e.kind === 'shore') return `<g class="fl-shot fl-shore-flash">${svgIcon('guns',x-13,y-8,16,color)}<path d="M${x} ${y}l6-9-1 7 8-2-8 5 2 6z" fill="#ffdc86"/><circle cx="${x}" cy="${y}" r="8"/></g>`;
      if (['shot', 'return', 'hit', 'armor', 'miss'].includes(e.kind))
        return `<g class="fl-shot"><line x1="${a.x === x ? x - 16 : a.x}" y1="${a.y === y ? y + 8 : a.y}" x2="${x}" y2="${y}" class="${e.weapon === 'torpedo' ? 'fl-torpedo' : ''}"/><circle cx="${x}" cy="${y}" r="8"/></g>`;
      if (e.kind === 'sink')
        return `<g class="fl-sink" transform="translate(${x} ${y})">${svgIcon('wave', -13, -8, 26, '#b7f8ee')}</g>`;
      if (e.kind === 'lamp')
        return `<path class="fl-lamp-beam" d="M${x} ${y - 14}l-92-30v27z" fill="${color}"/>`;
      if (e.kind === 'capture' || e.kind === 'failed')
        return `<g class="fl-float">${svgIcon('flag', x - 6, y - 15, 17, e.kind === 'failed' ? '#ff8c72' : color)}</g>`;
      if (['income', 'mine', 'salvage', 'repair', 'fix', 'spot'].includes(e.kind))
        return `<g class="fl-float"><text class="fl-earned" x="${x}" y="${y - 11}">${e.amount ? '+' + e.amount : e.kind === 'spot' ? 'Ping' : e.kind === 'fix' || e.kind === 'repair' ? 'Fixed' : ''}</text></g>`;
      return '';
    })
    .join('');
}
function mapInner(v: Play, l: ChartLayout) {
  const edges = v.state.edges
    .map(([a, b]) => {
      const p = position(v.state.places[a]),
        q = position(v.state.places[b]);
      return `<line class="${isStrait(a, b) ? 'fl-strait' : 'fl-water-route'}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`;
    })
    .join('');
  const tethers = [...l.berths]
    .map(([site, at]) => tether(l, site, at))
    .concat(
      [...l.ghosts].map(([site, at]) => tether(l, site, at, true)),
      l.capture ? [tether(l, destination(v), l.capture, true)] : [],
    )
    .join('');
  const lessonIsland = !v.replay && v.state.round===2 ? firstIsland(v).id : -1;
  return `${chartDefs}<g pointer-events="none">${regionLayer(v)}${sonarLayer(v)}${edges}${routeLines(v, l)}${tethers}</g>${v.state.places.map((p) => siteLayer(v, l, p, lessonIsland)).join('')}${[...l.fleet].map(([site, units]) => tokenLayer(v, l, site, units)).join('')}${[...l.arrivals].map(([site, units]) => ghostLayer(v, l, site, units)).join('')}${captureMarker(v, l)}<g pointer-events="none">${teachingMarker(v)}${effects(v,l)}</g>`;
}
function picker(v: Play, units: ChartUnit[]) {
  const site = v.ui.groupSite;
  if (site === null || !v.state.places[site]) return '';
  const berthed = units.filter((u) => u.site === site),
    arrivals = plannedArrivals(v, units).filter((u) => u.site === site),
    place = v.state.places[site];
  const bots = v.replay ? [] : plan(v.state, v.slot, v.draft).bots;
  const row = (u: ChartUnit) => {
    const mine = u.slot === v.slot,
      name = unitName(u) + (u.vessel !== null ? ' ' + (u.vessel + 1) : ''),
      stale =
        !v.replay && !mine && u.vessel === null && !inRange(v.state, v.state.ships[v.slot].site, u.site, 1)
          ? v.game.reading(v.slot, u.slot)
          : null;
    const details = [
      v.state.ships[u.slot].name,
      u.damage ? 'Awaiting repair' : '',
      u.kind === 'sub' || u.kind === 'rov' ? (mine ? 'Hidden craft' : 'Sonar contact') : '',
      stale ? `Intel from round ${stale.round}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    let crew = '—';
    if (!v.replay && mine) {
      if (u.vessel === null) crew = v.preview.aboard + '/∞';
      else if (u.kind === 'landing') crew = bots.filter(b => b.at === 'vessel' && b.idAt === u.vessel).length + '/2';
    }
    const body = `${piece(u.kind)}<span class="fl-chart-row-name"><b>${escape(name)}</b><small>${escape(details)}</small></span><span class="fl-port-stat" aria-label="Bots: ${crew}">${crew}</span><span class="fl-port-stat" aria-label="${u.rubies} rubies aboard">${u.rubies}</span>`;
    return v.replay
      ? `<div class="fl-chart-choice">${body}</div>`
      : `<button type="button" class="fl-chart-choice" data-group-choice data-action="${u.vessel === null ? (mine ? 'flagship' : 'map-ship') : 'map-vessel'}" data-id="${u.vessel ?? u.slot}">${body}</button>`;
  };
  return `<div class="fl-chart-picker"><button class="fl-chart-picker-shade" type="button" tabindex="-1" data-action="close-map-group" aria-label="Close ship list"></button><section class="fl-chart-muster" aria-labelledby="fl-map-group-name"><header><div><h2 id="fl-map-group-name">${nameAt(v, site)}</h2><p>${berthed.length} ${berthed.length === 1 ? 'ship' : 'ships'} here${arrivals.length ? ` · ${arrivals.length} ${arrivals.length === 1 ? 'arrival' : 'arrivals'} planned` : ''}</p></div>${iconButton('close-map-group', 'close', 'Close ship list')}</header>
    ${v.replay ? '' : `<button type="button" data-group-choice class="fl-chart-view-place" data-action="place" data-id="${site}">${icon('pin')}<span>View ${landmarkNames[place.kind].toLowerCase()}</span>${icon('next')}</button>`}
    <div class="fl-port-columns" aria-hidden="true"><span>Ship</span><span>${icon('bot')} Bots</span><span>${icon('ruby')} Rubies</span></div><div class="fl-chart-muster-list" tabindex="-1">${berthed.map(row).join('')}${arrivals.length ? `<h3>Planned arrivals</h3>${arrivals.map(row).join('')}` : ''}</div></section></div>`;
}
function mapKey() {
  const entries = (Object.keys(landmarkNames) as (keyof typeof landmarkNames)[]).map(
    (k) =>
      `<li><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#fl-chart-${k}"/></svg>${landmarkNames[k]}</li>`,
  );
  return `<details class="fl-chart-key"><summary title="Map key">Key</summary><div class="fl-chart-key-sheet"><h2>Map key</h2><ul>${entries.join('')}<li><i class="fl-chart-key-count">2</i>Ships together</li><li><i class="fl-chart-key-strait"></i>Gold strait</li><li><i class="fl-chart-key-course"></i>Planned course</li></ul></div></details>`;
}
export function mapScreen(v: Play) {
  const bots = v.replay ? [] : plan(v.state, v.slot, v.draft).bots;
  const crewLabel = (count: number, capacity: string) =>
    `<span class="fl-dock-stat">${icon('bot')}${count}/${capacity}</span>`;
  const box = cameraBox(v.ui.camera),
    fleet = ownVessels(v.state, v.slot),
    t = v.ui.tutorial;
  return `<section class="fl-map" aria-label="The Reaches map"><div class="fl-chart"><svg class="fl-chart-svg" viewBox="${box.x} ${box.y} ${box.size} ${box.size}" aria-label="The Reaches" role="group"></svg>
    ${v.ui.warning && !v.replay ? `<div class="fl-warning" data-map-note="${v.ui.mark ?? destination(v)}" role="status">${icon('pin')}${escape(v.ui.warning)}</div>` : ''}
    ${!v.replay && v.ui.aim ? `<button class="fl-map-mode" data-action="aim-handle" aria-label="Drag the crosshair to a rival ship, or choose a target">${icon('target')} Pick a rival ship</button>` : ''}
    ${!v.replay && t !== null && t < 4 && !v.ui.warning ? `<aside class="fl-tutorial" data-map-note="${instruction(v).id}">${icon('hand')}<span>${escape(instruction(v).text)}</span><button data-action="skip-tutorial" aria-label="Skip tutorial">Skip</button></aside>` : ''}
    <div class="fl-map-tools">${mapKey()}${iconButton('map-fit', 'expand', 'Fit the whole map')}${iconButton('zoom-out', 'minus', 'Zoom out', v.ui.camera.zoom <= 1.001 ? 'disabled' : '')}${iconButton('zoom-in', 'plus', 'Zoom in', v.ui.camera.zoom >= 3.799 ? 'disabled' : '')}</div>
    ${v.ui.groupSite !== null ? picker(v, visibleFleets(v)) : ''}</div>
    ${v.replay ? '' : `<div class="fl-dock"><button class="fl-dock-flag" aria-pressed="${v.ui.unit === null}" data-action="flagship" aria-label="Your flagship, ${v.preview.aboard} bots aboard, unlimited capacity" title="Flagship · no crew limit">${piece(v.state.ships[v.slot].hull)}${crewLabel(v.preview.aboard, '∞')}</button><div class="fl-dock-vessels">${fleet.map((b) => `<button class="fl-dock-piece ${['sub', 'rov'].includes(b.kind) ? 'fl-hidden-craft' : ''}" data-action="dock" data-id="${b.id}" aria-pressed="${v.ui.unit === b.id}" aria-label="${escape(FLEET[b.kind].name)} ${b.id + 1}${b.damage ? ', sunk' : ''}" title="${escape(FLEET[b.kind].name)} ${b.id + 1}">${piece(b.kind)}${b.kind === 'landing' ? crewLabel(bots.filter(bot => bot.at === 'vessel' && bot.idAt === b.id).length, '2') : ''}${b.damage ? icon('repair', 'fl-dock-wrench') : ''}</button>`).join('')}</div><span class="fl-dock-energy" title="Energy shared by all your ships"><small>Fleet energy</small><b>${icon('bolt')}${v.state.ships[v.slot].energy}</b></span><button class="fl-dock-home" data-action="home">${icon('anchor')}<span>Home port</span></button></div>`}
  </section>`;
}
const chartObservers = new WeakMap<HTMLElement, ResizeObserver>();
export function layoutChart(root: HTMLElement, v: Play) {
  const chart = root.querySelector<HTMLElement>('.fl-chart'),
    svg = chart?.querySelector<SVGSVGElement>('.fl-chart-svg');
  if (!chart || !svg) return;
  chartObservers.get(root)?.disconnect();
  const units = visibleFleets(v);
  let w = 0,
    h = 0;
  const draw = () => {
    const width = chart.clientWidth,
      height = chart.clientHeight;
    if (!width || !height || (width === w && height === h)) return;
    w = width;
    h = height;
    const text = document.createElement('canvas').getContext('2d');
    if (text) text.font = '700 12px ' + getComputedStyle(chart).getPropertyValue('--cond');
    const layout = chartLayout(v, w, h, units, text ? (s) => text.measureText(s).width : undefined);
    svg.dataset.chartDetail = layout.illustrated ? 'painted' : 'overview';
    svg.innerHTML = mapInner(v, layout);
    positionNote(root, v);
  };
  draw();
  const observer = new ResizeObserver(() => {
    if (chart.isConnected) draw();
    else observer.disconnect();
  });
  observer.observe(chart);
  chartObservers.set(root, observer);
}

function positionNote(root: HTMLElement, v: Play) {
  const chart = root.querySelector<HTMLElement>('.fl-chart'),
    svg = root.querySelector<SVGSVGElement>('.fl-chart-svg'),
    note = root.querySelector<HTMLElement>('[data-map-note]');
  if (!chart || !svg || !note) return;
  const p = v.state.places[Number(note.dataset.mapNote)],
    matrix = svg.getScreenCTM();
  if (!p || !matrix) return;
  const box = chart.getBoundingClientRect(),
    pos = position(p),
    point = new DOMPoint(pos.x, pos.y).matrixTransform(matrix);
  const anchorX = point.x - box.left,
    anchorY = point.y - box.top;
  const inView = anchorX >= 0 && anchorY >= 0 && anchorX <= box.width && anchorY <= box.height;
  const width = note.offsetWidth,
    height = note.offsetHeight;
  const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
  // Protect the actual bounds of the controls, including the Skip button on short screens.
  const obstacles = [
    ...chart.querySelectorAll('.fl-token,.fl-capture-marker,.fl-ghost,.fl-map-tools > *,.fl-map-mode'),
  ].map((el) => {
    const r = el.getBoundingClientRect();
    return {
      x: r.left - box.left - 3,
      y: r.top - box.top - 3,
      w: r.width + 6,
      h: r.height + 6,
      weight: el.closest('.fl-map-tools,.fl-map-mode') ? 30 : 1,
    };
  });
  obstacles.push({ x: anchorX - 13, y: anchorY - 13, w: 26, h: 26, weight: 2 });
  const xs = [anchorX + 12, anchorX - width - 12, anchorX - width / 2, 5, box.width - width - 5];
  const ys = [
    anchorY - height - 20,
    anchorY + 20,
    4,
    45,
    box.height - height - 4,
    box.height / 2 - height / 2,
  ];
  const choices = ys.flatMap((top) =>
    xs.map((left) => {
      const x = clamp(left, 4, box.width - width - 4),
        y = clamp(top, 3, box.height - height - 3);
      const covered = obstacles.reduce(
        (sum, o) =>
          sum +
          o.weight *
            Math.max(0, Math.min(x + width, o.x + o.w) - Math.max(x, o.x)) *
            Math.max(0, Math.min(y + height, o.y + o.h) - Math.max(y, o.y)),
        0,
      );
      const near = Math.hypot(
        clamp(anchorX, x, x + width) - anchorX,
        clamp(anchorY, y, y + height) - anchorY,
      );
      return { x, y, cost: covered * 10 + near };
    }),
  );
  const best = choices.reduce((a, b) => (b.cost < a.cost ? b : a));
  note.style.left = best.x + 'px';
  note.style.top = best.y + 'px';
  const above = best.y + height / 2 < anchorY;
  const startX = clamp(anchorX, best.x + 7, best.x + width - 7),
    startY = above ? best.y + height : best.y;
  note.style.setProperty('--tip-x', startX - best.x + 'px');
  note.classList.toggle('fl-note-above', above);
  note.classList.toggle('fl-note-below', !above);
  if (!inView) {
    chart.querySelector('.fl-note-leader')?.remove();
    return;
  }
  const targetY = anchorY + (above ? -11 : 7),
    angle = Math.atan2(targetY - startY, anchorX - startX),
    length = Math.hypot(targetY - startY, anchorX - startX);
  let leader = chart.querySelector<HTMLElement>('.fl-note-leader');
  if (!leader) {
    leader = document.createElement('i');
    leader.className = 'fl-note-leader';
    leader.setAttribute('aria-hidden', 'true');
    chart.append(leader);
  }
  leader.style.left = startX + 'px';
  leader.style.top = startY + 'px';
  leader.style.width = length + 'px';
  leader.style.transform = 'rotate(' + angle + 'rad)';
}
export function animateSailingOrders(root: HTMLElement, v: Play) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const ghost of root.querySelectorAll<SVGGElement>('[data-ghost-origin]')) {
    const origin = position(v.state.places[Number(ghost.dataset.ghostOrigin)]),
      dest = position(v.state.places[Number(ghost.dataset.ghostDest)]);
    const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateTransform');
    anim.setAttribute('attributeName', 'transform');
    anim.setAttribute('type', 'translate');
    anim.setAttribute('additive', 'sum');
    anim.setAttribute('from', origin.x - dest.x + ' ' + (origin.y - dest.y));
    anim.setAttribute('to', '0 0');
    anim.setAttribute('dur', '.6s');
    ghost.append(anim);
    anim.beginElement();
  }
}
