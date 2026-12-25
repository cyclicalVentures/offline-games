import type { Camera } from './gestures';
import type { Placement } from './draft';
import { good } from './exchange';
import { button, esc, fmt, icon } from './icons';
import { amber, cyan, label, picture, red, xy } from './scene';
import { meter } from './widgets';
import { idOf, type Display, type board, type batches, words } from './presentation';
type Bay = ReturnType<typeof board>;

export function workers(cam: Camera, crew: Bay['crew'], reduced: boolean) {
  return crew
    .map(({ x, y, id, target, charge, carrying }) => {
      const at = cam.project(reduced ? target : { x, y }),
        end = cam.project(target);
      const size = Math.max(14, Math.min(cam.scale * 0.7, 42));
      return `${!reduced && carrying ? `<path d="M${xy(at)}L${xy(end)}" stroke="${charge ? amber : cyan}" stroke-width="3" stroke-linecap="round"/>` : ''}
        <g transform="translate(${xy(at)})" data-worker="${id}">
        ${picture(7, { x: 0, y: 0 }, size)}
        ${carrying ? `<g transform="translate(${size * 0.28} ${size * 0.25}) scale(${Math.max(0.7, size / 30)})">${charge ? '<path fill="#ffdc60" stroke="#081b35" d="M1 -8L-5 1H-1L-2 7 5 -2H1Z"/>' : '<rect x="-4" y="-4" width="8" height="8" fill="#ff9952" stroke="#081b35"/>'}</g>` : ''}
        ${cam.scale >= 48 ? label({ x: 0, y: size * 0.67 }, '#' + id, '#fff', 13) : ''}
        </g>`;
    })
    .join('');
}
export function energyTile(piece: Placement, size: number, buffers: Bay['buffers']) {
  const read = buffers.get(idOf(piece));
  if (piece.glyph === 'reactor') return label({ x: (piece.w * size) / 2, y: size * 0.62 }, 'GEN', cyan, 14);
  if (!read) return '';
  const [local, max] = read;
  const w = size * piece.w,
    h = size * piece.h;
  return `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="5" fill="#05122ae0"/>
    <rect x="4" y="${h * 0.79}" width="${(Math.max(0, w - 8) * local) / Math.max(1, max)}" height="4" fill="${amber}"/>
    ${label({ x: w / 2, y: h * 0.6 }, local + '/' + max, local ? amber : red, Math.min(size * 0.46, 19))}`;
}
export function energyText(read?: number[]) {
  if (!read) return '';
  const [energy, max, idle, active] = read;
  return `<div class="row"><span class="line">${icon('power')} Local charge</span><b>${energy} / ${max}</b></div>
    ${meter(energy, max, 'Local charge')}<small>Incoming ${idle} · Active ${active}/s</small>
    ${energy ? '' : '<p role="alert">Empty buffer. Check worker access and energy priority.</p>'}`;
}
export function logistics(bay: Bay) {
  return `<div class="row"><h3>Energy per second</h3>${button('layer:Power', 'Buffers', 'power')}</div>
    <div class="row"><span>Generated ${bay.generated}</span><span>Delivered ${bay.delivered}</span><span>Used ${bay.demand}</span></div>
    ${meter(bay.delivered, bay.demand, 'Energy delivery')}
    <div class="row"><h3>Worker tasks</h3>${button('layer:Crew', 'Paths', 'bot')}</div>
    ${bay.crew.map((w) => `<div class="line rule"><b>#${w.id}</b> ${esc(w.task)}</div>`).join('')}`;
}
export function recipe(data: Display, recipes: typeof batches, key: string) {
  const product = data.instruments.find((i) => i.id === key)!;
  const batch = recipes[key];
  return `<div class="line">${good(product)}<h3 class="grow">${esc(product.label)}</h3>${button('quote:' + key, 'Market', 'trade')}</div>
    ${
      batch
        ? `<div class="row">Batch of ${batch[1]} · ${batch[2]}s <span>${fmt((batch[1] * 60) / batch[2])}/min ideal</span></div>
      ${button('plan:' + batch[0], 'Plan ' + words(batch[0]), 'build')}
      <p>Requires delivered power, input stock and room for the entire batch.</p>
      <h3>Inputs per batch</h3>
      ${Object.entries(batch[3])
        .map(([id, n]) => {
          const item = data.instruments.find((i) => i.id === id)!;
          return `<button class="row" data-do="recipe:${esc(id)}"><span class="line">${good(item)}${n} ${esc(item.label)}</span><span>Ask ${item.asks[0]?.[0] ?? '—'} ${icon('next')}</span></button>`;
        })
        .join('')}`
        : `<p>Raw deposit. Mine from a revealed asteroid or buy at the exchange.</p>${button('find', 'Find ore', 'mine')}`
    }
    <h3>Used to make</h3><div class="actions">
    ${
      Object.entries(recipes)
        .filter(([, r]) => Object.hasOwn(r[3], key))
        .map(([id]) => button('recipe:' + id, id))
        .join('') || button('race', 'See project requirements', 'project')
    }</div>`;
}
