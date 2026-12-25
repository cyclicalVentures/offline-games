import atlas from '../art/belt.webp';
import { Camera, clamp, distance, type Point } from './gestures';
import { esc } from './icons';
import { tile } from './tiles';

export const cyan = '#69edff',
  amber = '#ffce57',
  red = '#ff8e85';
export function picture(index: number, at: Point, size: number) {
  return `<svg x="${at.x - size / 2}" y="${at.y - size / 2}" width="${size}" height="${size}" viewBox="${(index % 4) * 256} ${Math.floor(index / 4) * 256} 256 256"><image href="${atlas}" width="1024" height="512"/></svg>`;
}
export const xy = (point: Point) => point.x + ' ' + point.y;
export function circle(at: Point, r: number, color: string, fill = 'none', width = 1, pattern = '') {
  return `<circle cx="${at.x}" cy="${at.y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="${width}" stroke-dasharray="${pattern || 'none'}"/>`;
}
export function label(at: Point, text: string, color = '#fff', size = 15) {
  return `<text x="${at.x}" y="${at.y}" text-anchor="middle" fill="${color}" font-size="${size}" stroke="#071024" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`;
}

/** Drawing instructions, in local cells. Never serialized as ship state. */
export type Block = Point & { glyph: string; w: number; h: number; turn: number };
export function bounds(pieces: Block[]) {
  if (!pieces.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...pieces.map((m) => m.x)),
    y = Math.min(...pieces.map((m) => m.y));
  return {
    x,
    y,
    w: Math.max(...pieces.map((m) => m.x + m.w)) - x,
    h: Math.max(...pieces.map((m) => m.y + m.h)) - y,
  };
}
export const boxCenter = (b: ReturnType<typeof bounds>) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export function hull(pieces: Block[]) {
  const { x, y, w, h } = bounds(pieces);
  const s = 1 / Math.max(w, h);
  return `<g transform="scale(${s}) translate(${-x - w / 2} ${-y - h / 2})">${pieces.map((m) => tile(m.glyph, m.x, m.y, m.w, m.h, m.turn)).join('')}</g>`;
}
export function miniature(pieces: Block[]) {
  return `<svg class="ship-portrait" viewBox="-.55 -.55 1.1 1.1" aria-hidden="true">${hull(pieces)}</svg>`;
}
type Hit = { p: Point; radius: number; key: string };
type Tag = { p: Point; text: string; color: string; weight: number; key: string };
/** Only visible, projected entities enter this renderer or its hit list. */
export class Scene {
  private hits: Hit[] = [];
  private tags: Tag[] = [];
  private obstacles: { p: Point; w: number; h: number }[] = [];
  reserve(p: Point, w: number, h: number) {
    this.obstacles.push({ p, w, h });
  }
  private bg = '';
  private objects = '';
  private paths = '';
  private ghosts = '';
  private detail: number;
  constructor(
    readonly cam: Camera,
    referenceScale: number,
  ) {
    this.detail = clamp(Math.sqrt(cam.scale / referenceScale), 0.52, 2);
  }
  get size() {
    return clamp(Math.min(this.cam.height, this.cam.width) * 0.195, 41, 98) * this.detail;
  }
  pick(p: Point) {
    return this.hits
      .filter((h) => distance(p, h.p) <= h.radius)
      .sort((a, b) => distance(p, a.p) - distance(p, b.p))[0]?.key;
  }
  shade(path: string) {
    if (path) this.bg = '<path fill="#020617" opacity=".65" d="' + path + '"/>' + this.bg;
  }
  stale(at: Point, name: string) {
    const p = this.cam.project(at);
    this.objects +=
      circle(p, 12, '#89a3bf', 'none', 2, '4 3') + label({ x: p.x, y: p.y + 28 }, name, '#b7c5db', 14);
  }
  bot(at: Point, stranded: boolean) {
    const p = this.cam.project(at);
    this.objects += picture(7, p, 21) + (stranded ? label({ x: p.x, y: p.y - 8 }, '!', red) : '');
  }
  zone(center: Point, radius: number, color: string, name: string) {
    const p = this.cam.project(center),
      r = this.cam.scale * radius;
    this.bg +=
      circle(p, r, color + '7a', color + '0b', 1.5, '8 6') + circle(p, r - 3 > 0 ? r - 3 : 0, color + '32');
    if (p.y - r > 17)
      this.tags.push({ p: { x: p.x, y: p.y - r - 3 }, key: '', text: name, color, weight: 0 });
  }
  line(a: Point, b: Point, color: string, animated = false) {
    const path = 'M' + xy(this.cam.project(a)) + 'L' + xy(this.cam.project(b));
    this.paths += `<path d="${path}" stroke="#04132d" stroke-width="5"/><path d="${path}" class="${animated ? 'travel' : ''}" stroke="${color}" stroke-width="2.3" stroke-dasharray="8 5"/>`;
  }
  private register(key: string, p: Point, size: number, name: string, color: string, weight: number) {
    if (p.x < -size || p.y < -size || p.x > this.cam.width + size || p.y > this.cam.height + size)
      return false;
    this.hits.push({ key, p, radius: Math.max(22, size * 0.47) });
    this.reserve(p, size * 0.39, size * 0.39);
    this.tags.push({ p: { x: p.x, y: p.y + size * 0.51 + 11 }, text: name, key, color, weight });
    return true;
  }
  rock(key: string, center: Point, index: number, name: string, selected: boolean, scale = 1, stale = false) {
    const p = this.cam.project(center),
      size = this.size * scale;
    const color = selected ? amber : stale ? '#a2adce' : '#f1f5ff';
    if (!this.register(key, p, size, name, color, selected ? 5 : index === 6 ? 3 : 1)) return;
    if (index > 6) index = 4;
    this.objects += `<g opacity="${stale ? 0.56 : 1}">${selected ? circle(p, size * 0.56, color, '#ffce571c', 2.4) : ''}${picture(index, p, size)}</g>`;
  }
  vessel(
    key: string,
    center: Point,
    angle: number,
    shape: string,
    name: string,
    color: string,
    selected: boolean,
    moving: boolean,
  ) {
    const p = this.cam.project(center),
      size = this.size * 1.28;
    if (!this.register(key, p, size, name, color, selected ? 6 : 4)) return;
    if (selected)
      this.objects +=
        circle(p, size * 0.59, color, color + '1d', 2.5) +
        circle(p, size * 0.66, color + 'cc', 'none', 1.5, '4 8');
    this.objects += `<g transform="translate(${xy(p)}) rotate(${((angle + this.cam.rotation) * 180) / Math.PI}) scale(${size})">
      ${moving ? '<path class="jet" d="M-.25 -.1Q-1 -.03 -1.1 0Q-1 .03 -.25 .1Z" fill="#48daff" opacity=".8"/>' : ''}
      ${shape}
      <path d="M.62 -.09 .77 0 .62 .09Z" fill="${color}" stroke="#05132a" stroke-width=".022"/></g>`;
  }
  ghost(at: Point, angle: number, shape: string, index: number, active = false) {
    const p = this.cam.project(at),
      s = clamp(this.size * (active ? 1.15 : 0.82), 32, 115),
      color = active ? amber : cyan;
    this.reserve(p, s * 0.66, s * 0.74);
    this.ghosts += `<g data-ghost="${index}" transform="translate(${xy(p)})">
    <g transform="rotate(${((angle + this.cam.rotation) * 180) / Math.PI}) scale(${s})">
    <circle r=".55" fill="${color}25" stroke="${color}" stroke-width=".03" stroke-dasharray=".12 .06"/>
    <g opacity=".7">${shape}</g>
    <path d="M.48 0H.87M.69 -.14 .87 0 .69 .14" fill="none" stroke="${color}" stroke-width=".066"/></g>
    <circle cy="${-s * 0.54}" r="11" fill="#102040" stroke="${color}" stroke-width="2"/>
    ${label({ x: 0, y: -s * 0.54 + 5 }, String(index), color)}</g>`;
  }
  markup() {
    const tags = this.tags
      .sort((a, b) => b.weight - a.weight)
      .map(({ p, key, text, color, weight }) => {
        if (!text || (this.detail < 0.76 && weight < 3)) return '';
        const w = text.length * (weight >= 3 ? 4.2 : 3.75) + 5;
        const hit = this.hits.find((h) => h.key === key);
        const positions = hit
          ? [
              p,
              { x: p.x, y: hit.p.y - hit.radius - 5 },
              { x: p.x + hit.radius + w + 2, y: hit.p.y + 5 },
              { x: p.x - hit.radius - w - 2, y: hit.p.y + 5 },
            ]
          : [p];
        const pos = positions.find(
          (q) =>
            q.x - w > 3 &&
            q.x + w < this.cam.width - 3 &&
            q.y > 14 &&
            q.y < this.cam.height - 3 &&
            !this.obstacles.some(
              (o) => Math.abs(o.p.x - q.x) < w + o.w && Math.abs(o.p.y - q.y + 5) < o.h + 8,
            ),
        );
        if (!pos) return '';
        this.reserve({ x: pos.x, y: pos.y - 5 }, w, 10);
        if (key) this.hits.push({ p: { x: pos.x, y: pos.y - 5 }, radius: 22, key });
        return label(pos, text, color, weight >= 3 ? 17 : weight === 0 ? 14 : 15);
      })
      .join('');
    return `<svg aria-hidden="true" width="100%" height="100%">${this.bg}${this.paths}${this.objects}${tags}${this.ghosts}</svg>`;
  }
}
