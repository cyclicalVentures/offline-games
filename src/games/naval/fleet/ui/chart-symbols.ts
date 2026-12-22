import type { Hull, PlaceKind, VesselKind } from '../model';
import atlas from './fleet-pieces.webp';
import { art, pieceOrder } from './visuals';

export type ChartPiece = Hull | VesselKind;

// The overview marks have the same profiles and working parts as the painted pieces.
// These shapes have a wide opening or a solid mass that survives a small chart scale.
const landmarks: Record<PlaceKind, string> = {
  home: `<path fill="#f7dda7" d="M3 12h10v9H3zm9-4h9v13h-9z"/><path fill="#ed905e" d="m1 12 7-7 7 7zm9-4 6.5-6L23 8z"/><path d="M7 21v-5h3v5m6-9h2" fill="#195154"/><path d="M1 22h22"/>`,
  scrapyard: `<path d="m4 20 4-15 12-2v3L10 8l4 12h-3L8 12l-1 8z" fill="#e8b166"/><path d="M19 6v6c3 0 3 5 0 5-1.5 0-2.5-1-2.5-2" fill="none" stroke="#ffe2a1" stroke-width="2.2"/><path d="M2 20h20v2H2z" fill="#d89f68"/>`,
  power: `<circle cx="12" cy="12" r="10" fill="#86ceba"/><circle cx="12" cy="12" r="7.1" fill="#295e65" stroke="none"/><path d="m12 12-.8-6.9m.8 6.9 6.4-3m-6.4 3 4.5 5.3m-4.5-5.3-3.7 5.8m3.7-5.8-6.8-1.8" stroke="#9de5cb" stroke-width="2.5"/><circle cx="12" cy="12" r="2.1" fill="#ffe8ae"/>`,
  reef: `<path d="M3 19.5h18l-3 2H6z" fill="#9fd5bf"/><path d="M6.5 19v-6m0 3-3-3m12 6.5v-8m0 5.5 4.5-3m-4.5-.2-2-2" fill="none" stroke="#faa287" stroke-width="2.8"/><path d="m5 5 3-3h6l3 3-6 6z" fill="#ff8395"/><path d="M7 5.5h8" fill="none" stroke="#ffd4bc" stroke-width="1"/>`,
  lighthouse: `<path d="M7 20 9 9h6l2 11z" fill="#ffebbc"/><path d="m8.4 13 7.3-2 .6 3-8.5 2.5z" fill="#e78062" stroke="none"/><path d="M7.5 9h9m-8-1V4h7v4z" fill="#ffd475"/><path d="m7 4 5-3 5 3z" fill="#ea8968"/><path d="M4 21h16v1H4z" fill="#f1d6a0"/>`,
};
const vessels: Record<ChartPiece, string> = {
  gunboat: `<path fill="#e7d1a7" d="M6 11V7h4V4h5v3h5v5z"/><path d="m21 10 7-2" stroke="#f6e0ae" stroke-width="2.4"/><path fill="#84b6c6" d="M1 11h29l-5 7H6z"/><path d="m8 13 1 2m4-2 1 2m4-2 1 2" stroke="#143c42" stroke-width="1.7"/>`,
  cutter: `<path fill="#e6a877" d="m5 6 3 7h5l-3-8z"/><path fill="#ffedc3" d="M11 11V7h7l4 5z"/><path fill="#eac787" d="m1 12 8 1 21-4-6 7-13 2-7-2z"/><circle cx="10" cy="14" r="2.8" fill="#d88c4c"/>`,
  tug: `<path fill="#ffdfa4" d="M4 12V7h9v5zM5 7V4h6v3z"/><path fill="none" stroke="#f4c979" stroke-width="2.6" d="M16 12c2-6 7-10 11-8v4m-2 .5c0 2.5 3.8 2.6 3.8-.6"/><path fill="#e59267" d="m1 11 16 2 13-2-4.5 7h-19z"/>`,
  trader: `<path fill="#f1d6a4" d="M3 12V7h8v5zM4 7V5h5v2z"/><path fill="#e7b367" d="M12 12V7h6v5zm7 0V6h6v6z"/><path fill="#86c7ad" d="M1 12h29l-4 6H6z"/>`,
  landing: `<path fill="#b3c8bd" d="M2 13V5h5v6h15l6-5 2 2-6 9H6z"/><path d="m8 13 12 0" fill="none" stroke="#e3c27d" stroke-width="2"/>`,
  patrol: `<path fill="#ffe2ad" d="m6 12 4-6h5l4 6zm13 0v-3h4v3z"/><path d="m21 9 6-3" stroke="#fce2a9" stroke-width="1.8"/><path fill="#e79a67" d="m1 13 29-3-6 6-15 1z"/>`,
  sub: `<path fill="#7fb0ad" d="M5 10h14c5 0 9 2.4 11 5-2 2.3-5 3-9 3H9l-4-2-3 2V9z"/><path fill="#dabe7f" d="M12 10V6h4V3h4v2h-2v5z"/><circle cx="20.5" cy="14" r="1.3" fill="#f6ca7b" stroke="none"/>`,
  rov: `<path fill="#e6b858" d="M8 7h12l4 4-2 4H8l-3-4z"/><path fill="none" stroke="#efbd72" stroke-width="2.4" d="M17 15v3h6l4-4m-2 3 4 .5M10 7V4h7v3"/><circle cx="9" cy="14" r="3" fill="#879f93"/><circle cx="20" cy="10.5" r="2.5" fill="#fff2b4"/>`,
};
function tile(id: string, url: string, index: number, columns: number, cell: number) {
  const x = (index % columns) * cell,
    y = Math.floor(index / columns) * cell,
    size = columns * cell;
  return `<pattern id="fl-tile-${id}" width="1" height="1" viewBox="${x} ${y} ${cell} ${cell}" preserveAspectRatio="none"><image href="${url}" width="${size}" height="${size}"/></pattern>`;
}
export const chartDefs = `<defs>${pieceOrder.map((k, i) => tile(k, atlas, i, 3, 300)).join('')}${['home', 'scrapyard', 'power', 'lighthouse'].map((k, i) => tile(k, art.sites, i, 2, 320)).join('')}${Object.entries(
  landmarks,
)
  .map(
    ([k, shapes]) =>
      `<symbol id="fl-chart-${k}" viewBox="0 0 24 24" stroke="#193e42" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${shapes}</symbol>`,
  )
  .join('')}${Object.entries(vessels)
  .map(
    ([k, shapes]) =>
      `<symbol id="fl-chart-${k}" viewBox="0 0 32 20" stroke="#173a3e" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${shapes}</symbol>`,
  )
  .join('')}</defs>`;

export const landmarkNames: Record<PlaceKind, string> = {
  home: 'Home port',
  scrapyard: 'Scrapyard',
  power: 'Power station',
  lighthouse: 'Lighthouse',
  reef: 'Ruby reef',
};
export function chartMark(
  kind: ChartPiece | PlaceKind,
  x: number,
  y: number,
  w: number,
  h: number,
  illustrated: boolean,
) {
  return illustrated && kind !== 'reef'
    ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#fl-tile-${kind})" pointer-events="none"/>`
    : `<use href="#fl-chart-${kind}" x="${x}" y="${y}" width="${w}" height="${h}" pointer-events="none"/>`;
}
