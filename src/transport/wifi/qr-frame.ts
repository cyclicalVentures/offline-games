import jsQR from 'jsqr';

const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true })!;

function decode(
  source: CanvasImageSource, width: number, height: number, scale: number,
  x = 0, y = 0, smooth = true,
) {
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  // Keep the backing store across frames. Only read the area just drawn.
  if (canvas.width < w) canvas.width = w;
  if (canvas.height < h) canvas.height = h;
  context.imageSmoothingEnabled = smooth;
  context.clearRect(0, 0, w, h);
  context.drawImage(source, x, y, width, height, 0, 0, w, h);
  return jsQR(context.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data;
}

export function decodeFrame(source: CanvasImageSource, width: number, height: number, attempt: number) {
  // One pass per frame. Keep the original wide shot for off-centre or very close codes.
  if (attempt % 3 === 1) return decode(source, width, height, Math.min(1, 1000 / Math.max(width, height)));
  // Sample the square preview at camera resolution, then try a magnified centre for distant phones.
  const zoom = attempt % 3 === 2;
  const side = Math.floor(Math.min(width, height) * (zoom ? 0.55 : 1));
  return decode(source, side, side, Math.min(zoom ? 2 : 1, 1080 / side),
    Math.floor((width - side) / 2), Math.floor((height - side) / 2));
}

export function decodePhoto(image: HTMLImageElement) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const side = Math.max(w, h);
  return decode(image, w, h, Math.min(1, 1900 / side))
    || decode(image, w, h, Math.min(3, 1100 / side), 0, 0, false);
}
