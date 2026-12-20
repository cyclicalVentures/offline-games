"""Generate cartoon submarine app icons with PIL."""
import sys
from PIL import Image, ImageDraw

def draw(size, maskable=False):
    s = size
    img = Image.new('RGBA', (s, s), (11, 42, 63, 255))
    d = ImageDraw.Draw(img)
    # water gradient
    for y in range(s):
        t = y / s
        d.line([(0, y), (s, y)], fill=(int(14 + 10 * t), int(70 - 30 * t), int(110 - 40 * t), 255))
    k = 0.78 if maskable else 1.0  # keep inside safe zone for maskable
    cx, cy = s / 2, s * 0.55
    def sc(x, y):
        return (cx + (x - 0.5) * s * k, cy + (y - 0.5) * s * k)
    # sonar rings
    for i, r in enumerate((0.42, 0.32, 0.22)):
        a = 60 + i * 40
        x0, y0 = sc(0.5 - r, 0.5 - r)
        x1, y1 = sc(0.5 + r, 0.5 + r)
        d.ellipse([x0, y0, x1, y1], outline=(94, 255, 196, a), width=max(2, s // 64))
    # hull
    x0, y0 = sc(0.18, 0.42); x1, y1 = sc(0.82, 0.66)
    d.rounded_rectangle([x0, y0, x1, y1], radius=(y1 - y0) / 2, fill=(255, 196, 40, 255), outline=(60, 30, 0, 255), width=max(2, s // 80))
    # tower
    x0, y0 = sc(0.40, 0.30); x1, y1 = sc(0.58, 0.46)
    d.rounded_rectangle([x0, y0, x1, y1], radius=s * 0.03 * k, fill=(255, 176, 32, 255), outline=(60, 30, 0, 255), width=max(2, s // 80))
    # periscope
    x0, y0 = sc(0.52, 0.20); x1, y1 = sc(0.55, 0.31)
    d.rectangle([x0, y0, x1, y1], fill=(60, 30, 0, 255))
    x0, y0 = sc(0.52, 0.20); x1, y1 = sc(0.60, 0.23)
    d.rectangle([x0, y0, x1, y1], fill=(60, 30, 0, 255))
    # portholes
    for px in (0.32, 0.47, 0.62):
        x0, y0 = sc(px - 0.04, 0.50); x1, y1 = sc(px + 0.04, 0.58)
        d.ellipse([x0, y0, x1, y1], fill=(170, 230, 255, 255), outline=(60, 30, 0, 255), width=max(1, s // 100))
    # propeller
    x0, y0 = sc(0.12, 0.47); x1, y1 = sc(0.19, 0.61)
    d.ellipse([x0, y0, x1, y1], fill=(255, 120, 80, 255), outline=(60, 30, 0, 255), width=max(1, s // 100))
    return img

out = sys.argv[1]
draw(192).save(f'{out}/icon-192.png')
draw(512).save(f'{out}/icon-512.png')
draw(512, maskable=True).save(f'{out}/icon-512-maskable.png')
draw(180).convert('RGB').save(f'{out}/apple-touch-icon.png')
print('icons written')
