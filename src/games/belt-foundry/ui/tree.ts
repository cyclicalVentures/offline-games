import { CELL, GROUPS, GROUP_NAMES, MODULES, MODULE_TYPES, TURN, bomOf, type Family, type ModuleGroup, type ModuleType, type View } from '../shared';
import { badge, stamp, stockKinds } from './atlas';
import { esc, icon, tool, type Icon } from './icons';

const icons: Record<ModuleGroup, Icon> = {
  structure: 'layers',
  command: 'ship',
  bots: 'bot',
  power: 'power',
  propulsion: 'move',
  mining: 'mine',
  industry: 'build',
  storage: 'cargo',
  combat: 'shield',
  project: 'project',
};

/** A folder of the parts list. What it holds is worked out from the catalogue. */
interface Folder {
  key: string;
  name: string;
  icon?: Icon;
  folders: Folder[];
  parts: ModuleType[];
}
export const folders: readonly Folder[] = GROUPS.map((group) => {
  const parts = MODULE_TYPES.filter((t) => MODULES[t].group === group);
  const families = [...new Set(parts.flatMap((t) => MODULES[t].family ?? []))] as Family[];
  return {
    key: 'category:' + GROUP_NAMES[group],
    name: GROUP_NAMES[group],
    icon: icons[group],
    folders: families.map((name) => ({
      key: 'family:' + name,
      name,
      folders: [],
      parts: parts.filter((t) => MODULES[t].family === name),
    })),
    parts: parts.filter((t) => !MODULES[t].family),
  };
});
/** The folders to open to see a part, outermost first. */
export function pathTo(t: ModuleType, list = folders): string[] {
  for (const f of list) {
    if (f.parts.includes(t)) return [f.key];
    const inside = pathTo(t, f.folders);
    if (inside.length) return [f.key, ...inside];
  }
  return [];
}

const thumbnails = new Map<ModuleType, string>();
export function thumbnail(t: ModuleType) {
  if (typeof document === 'undefined') return '';
  let url = thumbnails.get(t);
  if (!url) {
    const img = document.createElement('canvas');
    img.width = img.height = 96;
    const { w, h } = MODULES[t],
      a = 94 / Math.max(w, h);
    img.getContext('2d')!.drawImage(stamp(t, a), 48 - (a * w) / 2, 48 - (a * h) / 2, a * w, a * h);
    thumbnails.set(t, (url = img.toDataURL()));
  }
  return `<img width="42" height="42" draggable="false" alt="" src="${url}">`;
}

/** How far a gun reaches and turns, or what a shield covers. In a few characters. */
export function span(t: ModuleType) {
  const { weapon, shield } = MODULES[t];
  if (weapon) return `${weapon.range / CELL} cells · ${Math.round((weapon.arc * 720) / TURN)}°`;
  return shield ? `covers ${shield.radius / CELL} cells` : '';
}

function leaf(t: ModuleType, view: Pick<View, 'project'>, active: boolean) {
  const { name, size, w, h } = MODULES[t];
  const cost = bomOf(t, view.project);
  const goods = stockKinds(cost)
    .map((g) => '<span>' + badge(g) + cost[g] + '</span>')
    .join(' ');
  const reach = span(t);
  return `<div class="partrow"><button type="button" data-part="${t}" data-do="part:${t}" aria-label="${esc(name)}" class="${active ? 'active' : ''}">${thumbnail(t)}<b>${esc(size ?? name)}</b> <small>${w}×${h}</small>${reach ? ` <small class="span">${reach}</small>` : ''}<span class="cost">${goods}</span></button>
      ${tool('partInfo:' + t, 'About ' + name, 'info', 'plain')}</div>`;
}
function branch(f: Folder, view: Pick<View, 'project'>, opened: ReadonlySet<string>, active?: ModuleType): string {
  const open = opened.has(f.key);
  const sizes = f.parts.map((t) => MODULES[t].size).filter(Boolean);
  const inside = open
    ? f.folders.map((k) => branch(k, view, opened, active)).join('') + f.parts.map((t) => leaf(t, view, t === active)).join('')
    : '';
  return `<div class="limb" data-key="${f.key}"><button type="button" class="branch ${open ? 'active' : ''}" data-do="${f.key}" aria-expanded="${open}">${icon('next')}${
    f.icon ? icon(f.icon) : thumbnail(f.parts[0])
  }<span>${f.name}${sizes.length && !open ? `<small>${sizes.join(' · ')}</small>` : ''}</span></button>${open ? `<div class="twigs">${inside}</div>` : ''}</div>`;
}
export const tree = (view: Pick<View, 'project'>, opened: ReadonlySet<string>, active?: ModuleType) =>
  folders.map((f) => branch(f, view, opened, active)).join('');
