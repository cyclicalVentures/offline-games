/** Enamel, machined steel and cables, authored in deck coordinates (100 per cell).
 * These paths are rasterized once, never at the simulation frequency. */
type Paint = string | CanvasGradient;
export const navy = '#0a1727',
  shadow = '#142638',
  slate = '#45647b',
  pale = '#cedee1',
  ivory = '#fff5d6',
  orange = '#ff922f',
  gold = '#ffca54',
  turquoise = '#40ddd4',
  ice = '#a9fdff';
/** What bots walk on, in halls and in rooms, and the ground under solid modules. */
export const HALL = '#8ba6b2',
  FLOOR = '#76929f',
  BASE = '#34495b',
  /** Darker than every way to walk along, so that a store reads as one room and its goods stand out. */
  STORE = '#53697a';

export class Shop {
  constructor(readonly c: CanvasRenderingContext2D) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }
  ramp(y: number, h: number, ...colors: string[]) {
    const g = this.c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((a, i) => g.addColorStop(i / (colors.length - 1), a));
    return g;
  }
  fill(path: Path2D, paint: Paint, border = 0, edge = navy) {
    const c = this.c;
    c.fillStyle = paint;
    c.fill(path);
    if (border) {
      c.lineWidth = border;
      c.strokeStyle = edge;
      c.stroke(path);
    }
  }
  rect(x: number, y: number, w: number, h: number, paint: Paint, r = 0, border = 0) {
    const p = new Path2D();
    p.roundRect(x, y, w, h, r);
    this.fill(p, paint, border);
  }
  path(d: string, paint: Paint, border = 0) {
    this.fill(new Path2D(d), paint, border);
  }
  stroke(d: string, paint: string, w = 2) {
    const c = this.c;
    c.strokeStyle = paint;
    c.lineWidth = w;
    c.stroke(new Path2D(d));
  }
  dot(x: number, y: number, r: number, paint: Paint, border = 0) {
    const p = new Path2D();
    p.arc(x, y, r, 0, Math.PI * 2);
    this.fill(p, paint, border);
  }
  at(x: number, y: number, a: number, draw: () => void) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    draw();
    c.restore();
  }
  // A lip catches the light. The dark return at the bottom gives the piece depth.
  plate(x: number, y: number, w: number, h: number, paint: Paint = pale, r = 6, depth = 4) {
    this.rect(x - 1, y + depth, w + 2, h, shadow, r, 3);
    this.rect(x, y, w, h, paint, r, 3);
    const l = Math.min(r, w * 0.29);
    this.rect(x + l, y + 2, w - l * 2, Math.min(3, h * 0.18), '#ffffff9f', 1.5);
    this.rect(x + l, y + h - 4, w - l * 2, 2.6, '#101d344c', 1);
  }
  stud(x: number, y: number, r = 3) {
    this.dot(x, y + 1, r + 1, navy);
    this.dot(x, y, r, '#7e9aaf');
    this.dot(x - 0.5, y - 1, r * 0.5, '#ecfbff');
  }
  conduit(d: string, color = orange, w = 7) {
    const c = this.c;
    this.stroke(d, navy, w + 5);
    this.stroke(d, color, w);
    c.save();
    c.translate(-0.7, -1.5);
    this.stroke(d, '#ffffff85', w * 0.24);
    c.restore();
  }
  grille(x: number, y: number, w: number, h: number, n: number) {
    this.rect(x, y, w, h, navy, 3);
    for (let i = 1; i <= n; i++) {
      const j = x + (w * i) / (n + 1);
      this.rect(j - 1.4, y + 2, 2.8, h - 4, '#7d98a4', 1);
      this.rect(j - 1.4, y + 2, 2.8, h * 0.29, '#c0d3d7', 1);
    }
  }
  stripe(x: number, y: number, w: number, h: number) {
    const c = this.c;
    this.rect(x, y, w, h, gold, 1);
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    for (let i = x - 2 * h; i < x + w; i += h * 1.65) {
      c.fillStyle = shadow;
      c.beginPath();
      c.moveTo(i, y);
      c.lineTo(i + h * 0.8, y);
      c.lineTo(i + h * 1.6, y + h);
      c.lineTo(i + h * 0.8, y + h);
      c.fill();
    }
    c.restore();
  }
  console(x: number, y: number, w: number, h: number, light = turquoise) {
    this.plate(x, y, w, h, slate, 5, 2);
    this.rect(x + 3, y + 3, w - 6, h - 6, navy, 3);
    this.rect(x + 5, y + 5, w * 0.49, h - 10, '#0d495b', 1);
    this.rect(x + 6, y + 6, w * 0.45, 3, light, 1);
    for (let i = 0; i < 3; i++) this.rect(x + 6 + i * 5, y + h - 10, 3, 4, i === 1 ? light : ice);
    for (let j = 0; j < 2; j++) this.dot(x + w - 9, y + 8 + j * (h - 16), 2.4, j ? gold : light);
  }
  gear(x: number, y: number, r: number, color = pale, n = 10) {
    const c = this.c;
    this.at(x, y, 0, () => {
      c.scale(r / 26, r / 26);
      this.dot(0, 0, 26, navy, 3);
      for (let i = 0; i < n; i++)
        this.at(0, 0, (i * 2 * Math.PI) / n, () => this.rect(-4, -26, 8, 11, color, 1));
      this.dot(0, 0, 21, this.ramp(-21, 42, color, color, '#647b8d'));
      this.dot(0, 0, 14, shadow);
      this.dot(0, 0, 9, slate);
      this.stud(0, 0, 4);
      for (let i = 0; i < 6; i++) this.at(0, 0, (i * Math.PI) / 3, () => this.dot(0, -17, 1.7, navy));
    });
  }
  // Ribbed tank or piston, with rolled end caps.
  cylinder(x: number, y: number, w: number, h: number, color = orange) {
    this.rect(x, y, w, h, this.ramp(y, h, '#623531', color, '#fff1b2', color, '#833830'), h * 0.36, 3);
    for (const i of [x + 3, x + w - 10]) this.rect(i, y - 1, 7, h + 2, this.ramp(y, h, pale, slate), 2, 2);
  }
}
