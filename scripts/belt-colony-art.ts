// BELT_SHOTS=/tmp/belt-art node_modules/.bin/tsx scripts/belt-colony-art.ts
// The isolated page never starts a game, joins a session or installs a worker.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit } from 'playwright-core';
import { createServer } from 'vite';

const dir = process.env.BELT_SHOTS ?? '/tmp/belt-colony-art';
await mkdir(dir, { recursive: true });
const server = await createServer({ configFile: false, appType: 'custom', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>*{margin:0}canvas{display:block;width:100vw;height:100vh;background:#0a1526 url(/src/games/belt-foundry/art/sky.webp) center/cover}</style>
<canvas></canvas>`;
type Demo = typeof import('../tests/belt-foundry/colony/art-scene');
declare global { interface Window { artDemo: Demo } }
const errors: string[] = [];
try {
  for (const [browser, width, height, scenes] of [
    [webkit, 844, 390, ['overview', 'far', 'close', 'empty', 'hall', 'machines', 'lift', 'people', 'growth', 'town', 'harbour']],
    [chromium, 640, 360, ['overview', 'far', 'close', 'hall', 'people', 'growth']],
  ] as const) {
    const engine = await browser.launch();
    try {
      const p = await engine.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true,
        serviceWorkers: 'block', deviceScaleFactor: 2 });
      p.on('pageerror', e => errors.push(e.message));
      p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      await p.route('**/art.html', route => route.fulfill({ contentType: 'text/html', body: html }));
      await p.goto(server.resolvedUrls!.local[0] + 'art.html');
      await p.evaluate(async path => { window.artDemo = await import(path); }, '/tests/belt-foundry/colony/art-scene.ts');
      const label = browser.name() + '-' + width + 'x' + height;
      console.log(label, engine.version(), await p.evaluate(() => window.artDemo.probes()));
      if (process.argv.includes('--checks-only')) {
        assert.deepEqual(errors, []);
        continue;
      }
      for (const name of process.argv.includes('--timing-only') ? [] : scenes) {
        const size = await p.evaluate(name => {
          window.artDemo.scene(name);
          const { width, height } = document.querySelector('canvas')!;
          return [width, height];
        }, name);
        assert.deepEqual(size, [width * 2, height * 2]);
        await p.screenshot({ path: dir + '/' + label + '-' + name + '.png' });
      }
      // Same deck and 23 bots in the control and stress runs. Measure both
      // endpoints of CanvasResolution, independently of which a phone picks.
      for (const [scene, resolution, readback] of [
        ['overview', 2, false], ['control', 2, false], ['stress', 2, false],
        ['control', 1, false], ['stress', 1, false], ['stress', 2, true],
      ] as const) {
        const timing = await p.evaluate(async ({ scene, resolution, readback }) => {
          const times: number[] = [], gaps: number[] = [];
          const c = document.querySelector('canvas')!.getContext('2d')!;
          let last = 0;
          for (let i = 0; i < 125; i++) {
            await new Promise(requestAnimationFrame);
            const t = performance.now();
            window.artDemo.scene(scene, 23 + i / 6, resolution);
            if (readback) c.getImageData(0, 0, 1, 1); // Force rasterization in the final run.
            if (i >= 25) {
              times.push(performance.now() - t);
              gaps.push(t - last);
            }
            last = t;
          }
          times.sort((a, b) => a - b);
          gaps.sort((a, b) => a - b);
          const indexes = [49, 94, 98];
          return {
            renderMs: indexes.map(i => Math.round(times[i] * 10) / 10),
            frameMs: indexes.map(i => Math.round(gaps[i] * 10) / 10),
          };
        }, { scene, resolution, readback });
        console.log(label, scene, resolution + 'x', readback ? 'readback' : 'normal', 'p50,p95,p99', timing);
      }
      assert.deepEqual(errors, []);
    } finally { await engine.close(); }
  }
} finally { await server.close(); }
