/** node --import tsx scripts/e2e-qr-camera.ts
 * Two touch browsers, one unsigned production build. Only the camera input is synthetic.
 */
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit, type Page } from 'playwright-core';
import { build, preview } from 'vite';
import { exchangeCodes } from './wifi-pair';

const outDir = await mkdtemp(join(tmpdir(), 'qr-camera-'));
const config = { configFile: false, base: './', logLevel: 'error', build: { outDir, target: 'es2020', assetsInlineLimit: 0 } } as const;
await build(config);
// Load the same frame decoder separately for measurements, outside the app.
await build({ ...config, build: { outDir, emptyOutDir: false, lib: {
  entry: 'src/transport/wifi/qr-frame.ts', formats: ['iife'], name: 'framesUnderTest', fileName: () => 'frames.js',
} } });
const server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
const url = server.resolvedUrls!.local[0];
const errors: string[] = [];
const browsers = [];
try {
  browsers.push(await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-fake-device-for-media-stream'] }));
  browsers.push(await webkit.launch({ executablePath: process.env.WEBKIT || undefined }));
  for (const mode of ['photo', 'video', 'paste']) {
    const pages: Page[] = [];
    for (const [i, browser] of browsers.entries()) {
      const p = await browser.newPage({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
      p.setDefaultTimeout(15000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.route('https://**', (route) => route.abort());
      await p.addInitScript('globalThis.__name = f => f');
      await p.goto(url);
      // As in the lobby tests, WebKit needs its mock capture device to expose a local ICE candidate.
      if (i) {
        await p.context().grantPermissions(['camera']);
        await p.evaluate(async () => {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          stream.getTracks().forEach((t) => t.stop());
        });
      }
      await p.locator('.lib-lobby summary').tap();
      await p.locator(i ? '[data-lobby=join]' : '[data-lobby=host]').tap();
      pages.push(p);
    }
    const [host, guest] = pages;
    if (mode === 'paste') await exchangeCodes(host, guest);
    else {
      const shots = [];
      for (const [i, sender] of pages.entries()) {
        const receiver = pages[1 - i];
        const qr = sender.locator('.ll-pairing canvas');
        await qr.waitFor();
        const code = await sender.locator('.ll-pairing textarea').inputValue();
        const grid = Number(await qr.getAttribute('data-grid'));
        if (mode === 'video') await sender.setViewportSize({ width: 874, height: 402 });
        const box = await qr.boundingBox();
        assert(box && Math.abs(box.width - box.height) < 1 && box.y >= 0);
        const pixels = Math.round(box.width * 3);
        console.log(mode, i ? 'reply' : 'offer', code.length, 'characters,', grid, 'cells incl. border,', pixels, 'device px');
        assert.equal(pixels % grid, 0, 'fractional pixels per module');
        const buffer = await qr.screenshot({ scale: 'device' });
        const png = 'data:image/png;base64,' + buffer.toString('base64');
        shots.push({ png, code });
        if (mode === 'video') await camera(receiver, png, i === 1);
        await receiver.locator('[data-read]').tap();
        if (mode === 'photo') {
          const upload = (bytes: Buffer) => receiver.locator('#qr-file').setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: bytes });
          if (i) {
            await upload(Buffer.from(shots[0].png.split(',')[1], 'base64'));
            await receiver.locator('#reader-error', { hasText: 'host code' }).waitFor();
          }
          await upload(buffer);
        }
        await receiver.locator('#reader').waitFor({ state: 'hidden' }).catch(async () => {
          throw Error('Scanner stayed open. ' + await receiver.locator('#reader').innerText());
        });
        if (mode === 'video') {
          assert(await receiver.evaluate(() => window.testTrack.readyState === 'ended' && window.focusRequested));
        }
      }
      if (mode === 'photo') {
        await host.addScriptTag({ url: '/frames.js' });
        await host.addScriptTag({ path: 'node_modules/jsqr/dist/jsQR.js' });
        for (const shot of shots) console.log('camera fixture', await host.evaluate(measure, shot));
      }
    }
    await Promise.all(pages.map((p) => p.locator('.lib-lobby[data-connected]').waitFor()));
    assert.deepEqual(errors, []);
    console.log(mode, 'paired');
    await Promise.all(pages.map((p) => p.context().close()));
  }
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  await server.close();
}

declare global {
  interface Window {
    framesUnderTest: typeof import('../src/transport/wifi/qr-frame');
    jsQR: typeof import('jsqr').default;
    testTrack: MediaStreamTrack;
    focusRequested: boolean;
  }
}

async function camera(page: Page, png: string, landscape: boolean) {
  await page.evaluate(async ({ png, landscape }) => {
    const qr = new Image();
    qr.src = png;
    await qr.decode();
    const frame = document.createElement('canvas');
    frame.width = landscape ? 1920 : 720;
    frame.height = landscape ? 1080 : 1280;
    const c = frame.getContext('2d')!;
    c.translate(frame.width / 2, frame.height / 2);
    c.rotate(0.08);
    Object.defineProperty(window, 'BarcodeDetector', { value: landscape ? class {
      static async getSupportedFormats() { return ['qr_code']; }
      async detect() { throw Error('Native detector unavailable'); }
    } : undefined });
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.audio !== false || !constraints.video) throw Error('Expected camera only');
      const stream = frame.captureStream(10);
      const track = window.testTrack = stream.getVideoTracks()[0];
      Object.assign(track, {
        getCapabilities: () => ({ focusMode: ['continuous'] }),
        applyConstraints: async (options: { advanced: { focusMode: string }[] }) => {
          window.focusRequested = options.advanced[0].focusMode === 'continuous';
        },
      });
      let count = 0;
      const timer = setInterval(() => {
        if (track.readyState === 'ended') return clearInterval(timer);
        c.fillStyle = '#182736';
        c.fillRect(-1200, -1200, 2400, 2400);
        if (++count > 4) c.drawImage(qr, -170, -170, 340, 340);
      }, 100);
      return stream;
    };
  }, { png, landscape });
}

// Compare the old single pass with one cycle of the reader, on exactly the same pixels.
async function measure({ png, code }: { png: string; code: string }) {
  const qr = new Image();
  qr.src = png;
  await qr.decode();
  const frame = document.createElement('canvas'), old = document.createElement('canvas');
  const c = frame.getContext('2d', { willReadFrequently: true })!;
  const baseline = old.getContext('2d', { willReadFrequently: true })!;
  const results = [];
  for (const [w, h] of [[720, 1280], [1920, 1080]]) {
    frame.width = w;
    frame.height = h;
    const scale = 1000 / Math.max(w, h);
    old.width = Math.round(w * scale);
    old.height = Math.round(h * scale);
    let before = 0, after = 0, total = 0;
    for (const fill of [0.2, 0.26, 0.32, 0.4, 0.55, 0.8]) {
      for (const [degrees, blur, glare, offset] of [[0, 0, 0, 0], [5, 0.8, 0.45, 0], [-9, 1.3, 0.6, 0.03], [88, 1, 0.3, 0.29]]) {
        const side = Math.min(w, h) * fill;
        c.fillStyle = '#182736';
        c.fillRect(0, 0, w, h);
        c.save();
        c.translate(w * (0.5 + offset), h / 2);
        c.rotate(degrees * Math.PI / 180);
        c.imageSmoothingQuality = 'high';
        c.filter = 'blur(' + blur + 'px)';
        c.drawImage(qr, -side / 2, -side / 2, side, side);
        c.filter = 'none';
        const light = c.createRadialGradient(side / 4, 0, 0, side / 4, 0, side / 3);
        light.addColorStop(0, 'rgba(255,255,255,' + glare + ')');
        light.addColorStop(1, 'transparent');
        c.fillStyle = light;
        c.fillRect(-side / 2, -side / 2, side, side);
        c.restore();
        baseline.drawImage(frame, 0, 0, old.width, old.height);
        const data = baseline.getImageData(0, 0, old.width, old.height);
        const original = window.jsQR(data.data, data.width, data.height, { inversionAttempts: 'dontInvert' })?.data;
        const improved = [0, 1, 2].some((pass) => {
          const text = window.framesUnderTest.decodeFrame(frame, w, h, pass);
          if (text !== undefined && text !== code) throw Error('Incorrect QR data');
          return text === code;
        });
        if (original && (original !== code || !improved)) throw Error('Lost a readable QR');
        before += Number(original === code);
        after += Number(improved);
        total++;
      }
    }
    results.push({ w, h, total, before, after });
  }
  return results;
}
