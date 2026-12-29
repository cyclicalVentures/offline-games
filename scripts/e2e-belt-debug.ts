/**
 * Local synthetic fixture only. The first Chromium process group is killed
 * while the game is running. The second gets only its on-disk profile.
 * No browser shutdown, storage copy or pagehide before the kill.
 */
import assert from 'node:assert/strict';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync, randomBytes, createHash, sign, X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { chromium, webkit, type BrowserContext, type Page } from 'playwright-core';
import { debugSite } from './belt-debug-site';
import { receiver } from './belt-debug-receiver';
import { replayLog } from './belt-debug-replay';
import { decode } from '../src/games/belt-foundry/debug/format';
import type { CDPSession, Locator } from 'playwright-core';
import { shot } from './belt-foundry-play';

const work = mkdtempSync(join(tmpdir(), 'synthetic-belt-'));
const profile = join(work, 'phone'), vault = join(work, 'private'), dir = join(work, 'app');
const key = join(work, 'local.key'), cert = join(work, 'local.crt');
mkdirSync(profile);
mkdirSync(vault, { mode: 0o700 });
mkdirSync(dir);
if (process.env.BELT_SHOTS) mkdirSync(process.env.BELT_SHOTS, { recursive: true });
execFileSync('openssl', ['req','-newkey','rsa:2048','-nodes','-x509','-days','1','-subj','/CN=127.0.0.1',
  '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert], { stdio: 'ignore' });
const pin = createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const token = randomBytes(32).toString('base64url');
const replies: string[] = [], ids: string[] = [];
const files = () => readdirSync(vault).filter(f => f.endsWith('.ndjson.gz'));
let stallNext = false, cancelledId = '';
let useLegacy = false, attempts = 0;
let legacy: ReturnType<typeof receiver>, intake: ReturnType<typeof receiver> | undefined;
// Optional reviewed receiver artifact, used only on loopback with a fresh test vault.
// The default fixture signs synthetic replies without requiring a service checkout.
const receiverPath = process.env.BELT_TEST_RECEIVER;
const tls = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
  assert(!('authorization' in req.headers || 'cookie' in req.headers || 'referer' in req.headers));
  if (req.method === 'OPTIONS') assert(!req.headers['access-control-request-headers']?.includes('authorization'));
  if (req.method === 'POST') attempts++;
  if (useLegacy) return void legacy.handle(req, res);
  if (req.method === 'POST') {
    if (stallNext) {
      stallNext = false;
      cancelledId = String(req.headers['x-bundle-id']);
      req.pause();
      res.on('close', () => req.destroy());
      return;
    }
    ids.push(String(req.headers['x-bundle-id']));
    const finish = res.end.bind(res);
    res.end = ((body: string) => {
      assert.equal(res.statusCode, 200);
      replies.push(body);
      if (replies.length === 1 && !process.argv.includes('--webkit')) {
        assert.equal(files().length, 1);
        res.destroy(); // After durable write and before a single byte of the response.
        return res;
      }
      return finish(body);
    }) as typeof res.end;
  }
  if (intake) return void intake.handle(req, res);
  if (req.method === 'OPTIONS') return void legacy.handle(req, res);
  assert.equal(req.method, 'POST');
  const chunks: Buffer[] = [];
  req.on('data', b => chunks.push(b));
  req.on('end', () => {
    const packed = Buffer.concat(chunks), raw = gunzipSync(packed);
    const id = createHash('sha256').update(raw).digest('hex');
    assert.equal(id, req.headers['x-bundle-id']);
    decode(raw.toString('utf8'));
    const path = join(vault, id + '.ndjson.gz');
    if (files().length) assert.deepEqual(gunzipSync(readFileSync(path)), raw);
    else writeFileSync(path, packed, { flag: 'wx', mode: 0o600 });
    const signature = sign(null, Buffer.from('belt-log-v1:' + id), privateKey).toString('base64url');
    const reply = JSON.stringify({ id, signature });
    res.writeHead(200, { 'Access-Control-Allow-Origin': req.headers.origin!, 'Content-Length': Buffer.byteLength(reply) });
    res.end(reply);
  });
});
await new Promise<void>(r => tls.listen(0, '127.0.0.1', r));
const address = tls.address();
assert(address && typeof address !== 'string');
const service = 'https://127.0.0.1:' + address.port + '/v1/belt/log';
const viewport = { width: 844, height: 390 };
let child: ChildProcess | undefined;
const errors: string[] = [];
let server: Awaited<ReturnType<typeof debugSite>> | undefined;

const touch = new WeakMap<Page, CDPSession>();
async function touchAt(p: Page, x: number, y: number) {
  const dev = touch.get(p)!;
  await dev.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await dev.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await delay(100);
}
async function press(p: Page, l: Locator) {
  if (!touch.has(p)) return l.tap();
  await l.waitFor();
  await l.scrollIntoViewIfNeeded();
  const box = await l.boundingBox();
  assert(box);
  await touchAt(p, box.x + box.width / 2, box.y + box.height / 2);
}
const tap = (p: Page, key: string) => press(p, p.locator('[data-do="' + key + '"]:visible').first());
async function solo(p: Page, seed: number, rivals: number) {
  await tap(p,'solo');
  await tap(p,'rivals:' + rivals);
  await p.locator('[name=seed]').fill(String(seed));
  await tap(p,'start');
  await p.locator('canvas[data-surface=map]').waitFor();
}
async function disconnect(page: Page, offline: boolean) {
  const cd = touch.get(page)!;
  const options = { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  await cd.send('Network.enable');
  await cd.send('Network.emulateNetworkConditions', options);
  await cd.send('Network.overrideNetworkState', options);
}
async function browser() {
  const proc = spawn(chromium.executablePath(), ['--headless','--no-sandbox','--disable-dev-shm-usage',
    '--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-component-update',
    '--disable-session-crashed-bubble','--hide-crash-restore-bubble','--disable-extensions',
    '--ignore-certificate-errors-spki-list=' + pin, '--user-data-dir=' + profile, '--remote-debugging-port=0','about:blank'],
  { stdio: ['ignore','ignore','pipe'], detached: true, env: { ...process.env, TMPDIR: tmpdir() } });
  child = proc;
  let output = '';
  proc.stderr.on('data', data => output += data.toString());
  for (let i = 0; i < 250 && proc.exitCode === null; i++) {
    const ws = /DevTools listening on (ws:\/\/\S+)/.exec(output);
    if (ws) return (await chromium.connectOverCDP(ws[1])).contexts()[0];
    await delay(60);
  }
  throw Error('Could not start Chromium. ' + output.slice(0, 200));
}
function kill() {
  if (child?.pid && child.exitCode === null && child.signalCode === null) process.kill(-child.pid, 'SIGKILL');
  child = undefined;
}
async function phone(ctx: BrowserContext, url: string, offline: boolean, wk = false) {
  if (offline) await ctx.setOffline(true);
  const page = await ctx.newPage();
  page.setDefaultTimeout(14000);
  await page.setViewportSize(viewport);
  if (!wk) {
    const dev = await ctx.newCDPSession(page);
    await dev.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    touch.set(page, dev);
    if (offline) await disconnect(page, true);
  }
  page.on('pageerror', e => errors.push(e.name + ': ' + e.message.slice(0, 160)));
  await page.addInitScript('globalThis.__name = f => f');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    const original = URL.createObjectURL;
    URL.createObjectURL = v => {
      if (v instanceof File && v.name.endsWith('.ndjson.gz')) Object.assign(window, { selectedFile: v });
      return original.call(URL, v);
    };
  });
  const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (offline) {
    assert(r?.fromServiceWorker(), 'offline navigation must come from the installed worker');
    if (!wk) assert.equal(await page.evaluate(() => navigator.onLine), false);
  }
  else await page.locator('app-update[data-offline-ready=true]').first().waitFor({ state: 'attached', timeout: 60000 });
  await press(page, page.getByTestId('open-belt-foundry'));
  await page.locator('.bf .home').waitFor();
  return page;
}

async function stored(page: Page) {
  return page.evaluate(async () => {
    const open = (name: string) => new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(Error('IDB'));
    });
    const read = (t: IDBTransaction, name: string) => new Promise<any[]>((resolve, reject) => {
      const r = t.objectStore(name).getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(Error('IDB'));
    });
    const db = await open('offline-games.belt-foundry');
    const tx = db.transaction(['checkpoints','journal']);
    const [[cp], entries] = await Promise.all([read(tx,'checkpoints'), read(tx,'journal')]);
    db.close();
    const logs = await open('belt-foundry.debug.v1');
    const logTx = logs.transaction(['logs','parts']);
    const [[row], parts] = await Promise.all([read(logTx,'logs'), read(logTx,'parts')]);
    logs.close();
    const events = (parts.join('') as string).trim().split('\n').slice(1).map(line => JSON.parse(line));
    const marker = events.filter(e => e[2] === 'saved').at(-1);
    return {
      count: parts.length, log: row?.tick, confirmed: marker?.[3], checkpoint: cp?.tick,
      save: entries.at(-1)?.tick ?? cp?.tick, sequence: cp?.seats[0].last,
      accepted: events.filter(e => e[2] === 'order' && e[7] === 'ok').map(e => e[4]),
      pending: row?.pending?.id, receipt: row?.receipt?.id, bytes: row?.bytes,
    };
  });
}
async function debugTap(p: Page, what: string) {
  await press(p, p.locator('.bf-debug [data-do="' + what + '"]'));
}
async function openDebug(p: Page) {
  await tap(p, 'debug');
  await p.locator('.bf-debug [role=switch]').waitFor();
  assert.equal(await p.locator('.bf-debug input,.bf-debug [data-do=upload]').count(), 0);
  if (await p.locator('.debug-list button').count()) await debugTap(p, 'select:0');
}
async function exported(p: Page) {
  await debugTap(p, 'export');
  await p.locator('.bf-debug [role=status]').filter({hasText:'Compressed'}).waitFor();
  const bytes = await p.evaluate(async () => [...new Uint8Array(await (window as unknown as { selectedFile: File }).selectedFile.arrayBuffer())]);
  return gunzipSync(Buffer.from(bytes)).toString('utf8');
}
async function checkLayout(p: Page, label: string) {
  const defect = await p.locator('.bf-debug').evaluate(d => [d, ...d.querySelectorAll('.debug-body,section,button,input')].some(el =>
    el.scrollWidth > el.clientWidth + 2 || (el.tagName === 'BUTTON' && el.getBoundingClientRect().height < 42)));
  assert(!defect, label);
  const status = p.locator('.bf-debug [role=status]');
  if (await status.isVisible()) {
    const box = await status.boundingBox();
    const dialog = await p.locator('.bf-debug').boundingBox();
    assert(box && dialog && box.width >= dialog.width - 4 && box.y + box.height <= dialog.y + dialog.height, label + ' status');
  }
  await shot(p, label);
}

try {
  server = await debugSite(dir, service, publicKey.export({ format: 'jwk' }).x);
  const url = server.resolvedUrls!.local[0];
  const config = { directory: vault, origin: new URL(url).origin, tokenHash: createHash('sha256').update(token).digest('hex'),
    signingKey: privateKey, available: () => 2 ** 30 };
  legacy = receiver(config);
  if (receiverPath) intake = (await import(pathToFileURL(receiverPath).href)).receiver(config);
  console.log('Local synthetic PWA ready');
  if (process.argv.includes('--preferences')) {
    const key = 'belt-foundry.debug.enabled.v2';
    const switchIs = (p: Page, on: boolean) =>
      p.locator('.bf-debug [role=switch][aria-checked="' + on + '"]:enabled').waitFor();
    const reopen = async (page: Page, expected: string) => {
      assert.equal(await page.evaluate(k => localStorage.getItem(k), key), expected);
      // Reopen the installed app normally. The separate crash fixture below
      // kills Chromium in the middle of a match without lifecycle callbacks.
      const stopped = new Promise<void>(resolve => child!.once('exit', () => resolve()));
      const tools = await page.context().browser()!.newBrowserCDPSession();
      await tools.send('Browser.close');
      await stopped;
      child = undefined;
      const next = await phone(await browser(), url, false);
      assert.equal(await next.evaluate(k => localStorage.getItem(k), key), expected);
      return next;
    };
    let page = await phone(await browser(), url, false);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
    await openDebug(page);
    await switchIs(page, true);
    await page.locator('.debug-pref').getByText(/on by default/).waitFor();
    await shot(page, 'record-default');
    await debugTap(page, 'close');
    await solo(page, 7, 0);
    await delay(1300);
    await tap(page, 'menu');
    await page.getByText('Debug · Recording', { exact: true }).waitFor();
    await openDebug(page);
    await page.locator('.debug-info').getByText('Recording', { exact: true }).waitFor();
    await debugTap(page, 'record');
    await switchIs(page, false);
    await debugTap(page, 'close');
    await tap(page, 'exit');
    await page.locator('.bf .home').waitFor();
    const before = await stored(page);
    assert(before.bytes > 0);
    page = await reopen(page, 'no');
    await openDebug(page);
    await switchIs(page, false);
    await page.locator('.debug-info').waitFor();
    await shot(page, 'record-off');
    await debugTap(page, 'close');
    await tap(page, 'slots');
    await tap(page, 'slot:0');
    await tap(page, 'resume');
    await delay(1300);
    await tap(page, 'menu');
    await openDebug(page);
    await switchIs(page, false);
    const disabled = await stored(page);
    assert.equal(disabled.count, before.count);
    assert.equal(disabled.bytes, before.bytes);
    assert.equal(disabled.log, before.log);
    await debugTap(page, 'record');
    await switchIs(page, true);
    await debugTap(page, 'close');
    await tap(page, 'exit');
    await page.locator('.bf .home').waitFor();
    page = await reopen(page, 'yes');
    await openDebug(page);
    await switchIs(page, true);
    assert((await stored(page)).bytes > before.bytes);
    assert.equal(ids.length, 0);
    assert.deepEqual(errors, []);
    console.log('Default solo recording, persisted Off through cold reopen and resume, retained saved bytes, explicit On after second reopen, no uploads');
  } else if (process.argv.includes('--webkit')) {
    const wk = await webkit.launch({ headless: true });
    try {
      const context = await wk.newContext({ viewport, hasTouch: true, isMobile: true, serviceWorkers: 'allow',
        ignoreHTTPSErrors: true }); // Only the local test certificate. The app must still verify the receipt.
      const p = await phone(context, url, false, true);
      await openDebug(p);
      assert.equal(await p.locator('.bf-debug [role=switch]').getAttribute('aria-checked'), 'true');
      await debugTap(p, 'close');
      await solo(p, 11, 0);
      await delay(1300);
      await tap(p,'menu');
      await tap(p,'exit');
      // Unlike the Linux kill case, allow the in-game exit to finish here.
      await p.locator('.bf .home').waitFor();
      await openDebug(p);
      await p.locator('.debug-info').getByText('Saved', { exact: true }).waitFor();
      const saved = await stored(p);
      assert(saved.save > 0 && saved.save === saved.confirmed);
      await debugTap(p, 'close');
      await server.close();
      server = undefined;
      await p.close();
      const cold = await phone(context, url, true, true);
      await openDebug(cold);
      const log = await exported(cold);
      assert.equal(decode(log).header.seed, 11);
      const { report } = replayLog(log);
      assert.equal(report.openTail, false);
      assert.equal(report.through, saved.save);
      console.log('WebKit saved and exported through tick', report.through);
      await checkLayout(cold, 'webkit-landscape');
      await cold.setViewportSize({ width: 390, height: 844 });
      await checkLayout(cold, 'webkit-portrait');
      assert.equal(ids.length, 0);
      assert.deepEqual(errors, []);
      console.log('Simulated mobile desktop WebKit offline reopen and export, both orientations');
      await context.setOffline(false);
      await cold.locator('.bf-debug [data-do=upload]:enabled').waitFor();
      assert.equal(attempts, 0);
      await checkLayout(cold, 'webkit-online');
      await debugTap(cold, 'upload');
      await cold.getByText(/Uploaded · Receipt/).waitFor();
      assert.equal(attempts, 1);
      assert.equal((await stored(cold)).receipt, ids[0]);
      assert.equal(await cold.locator('.bf-debug [data-do=upload]').count(), 0);
      assert.deepEqual(files(), [ids[0] + '.ndjson.gz']);
      assert.equal(gunzipSync(readFileSync(join(vault, files()[0]))).toString(), log);
      await checkLayout(cold, 'webkit-receipt');
      assert.deepEqual(errors, []);
      console.log('WebKit explicit tap verified one receipt for the offline export. Local copy retained.');
    } finally { await wk.close(); }
  } else {
    let ctx = await browser();
    let page = await phone(ctx, url, false);
    await openDebug(page);
    assert.equal(await page.locator('.bf-debug [role=switch]').getAttribute('aria-checked'), 'true');
    await debugTap(page, 'close');
    await solo(page, 7, 1);
    await tap(page, 'center');
    await tap(page, 'out');
    await tap(page, 'move');
    await tap(page, 'queue');
    for (const [x, y] of [[560,130], [640,230], [420,300]]) { await touchAt(page, x, y); await delay(400); }
    await page.evaluate(() => {
      for (const e of ['beforeunload','unload','pagehide']) addEventListener(e, () => localStorage.setItem('graceful-exit', e));
    });
    let before = await stored(page);
    for (let i = 0; i < 320 && !(before.confirmed >= 170 && before.save > before.log); i++) {
      await delay(100);
      before = await stored(page);
    }
    assert(before.confirmed >= 170 && before.checkpoint >= 150 && before.save > before.log);
    assert.deepEqual(before.accepted, [1,2,3]);
    assert.equal(before.sequence, 3);
    assert.equal(ids.length, 0);
    console.log('Just before SIGKILL', before);
    kill();
    await server.close();
    server = undefined;
    await delay(600);
    ctx = await browser();
    page = await phone(ctx, url, true);
    assert.equal(await page.evaluate(() => localStorage.getItem('graceful-exit')), null);
    const after = await stored(page);
    console.log('Recovered offline', after);
    assert.equal(after.checkpoint, before.checkpoint);
    assert.equal(after.confirmed, before.confirmed);
    assert.equal(after.log, before.log);
    assert.equal(after.sequence, before.sequence);
    await openDebug(page);
    await page.getByText(/Later events may be missing/).waitFor();
    const prefix = await exported(page);
    const durable = replayLog(prefix).report;
    assert.deepEqual(durable.last, [3, 0]);
    assert.deepEqual(decode(prefix).events.filter(e => e[2] === 'order' && e[7] === 'ok').map(e => e[4]), [1, 2, 3]);
    assert.equal(durable.accepted, 3);
    assert.equal(durable.checkpoint, before.checkpoint);
    assert.equal(durable.through, before.confirmed);
    assert.equal(durable.lastLogTick, before.log);
    assert(durable.openTail);
    const initial = decode(prefix);
    assert(initial.header.names?.[0]);
    for (const tag of ['map','site','spawn','part','ship','device']) assert(initial.events.some(e => e[2] === tag),tag);
    console.log('Before resume, exported durable prefix', durable);
    await debugTap(page, 'close');
    assert.deepEqual(after.accepted, before.accepted);
    assert.equal(after.save, before.save);
    await tap(page, 'slots');
    await tap(page, 'slot:0');
    await page.locator('canvas[data-surface=map]').waitFor();
    await tap(page, 'resume');
    await delay(700);
    await tap(page, 'menu');
    await tap(page, 'exit');
    await page.locator('.bf .home').waitFor();
    await openDebug(page);
    await page.locator('.bf-debug .coral').filter({hasText:'Interrupted'}).waitFor();
    await checkLayout(page, 'offline-landscape');
    const text = await exported(page);
    const replay = replayLog(text);
    assert(text.startsWith(prefix), 'Resume overwrote the committed debug prefix');
    assert.equal(decode(text).events.filter(e => e[2] === 'map').length,1);
    assert.deepEqual(replay.report.last, [3,0]);
    assert.equal(replay.report.accepted, 3);
    assert.deepEqual(replay.report.gaps, [[before.log, before.save]]);
    assert(replay.report.through >= before.save);
    assert(decode(text).events.some(e => e[2] === 'saved' && e[3] === before.confirmed));
    console.log('Replayed export', replay.report);
    assert.equal(ids.length, 0);
    await debugTap(page,'close');
    await page.setViewportSize({ width: 390, height: 844 });
    await press(page, page.locator('.turn-debug'));
    await debugTap(page, 'select:0');
    await page.locator('.bf-debug [data-do=export]').waitFor();
    assert(await page.locator('.bf-debug [data-do=upload]').isDisabled());
    await checkLayout(page, 'offline-portrait');
    await ctx.setOffline(false);
    await disconnect(page, false);
    await page.locator('.bf-debug [data-do=upload]:enabled').waitFor();
    assert.equal(attempts, 0);
    assert.match(await page.locator('.debug-send').innerText(), /IP addresses or hostnames/);
    useLegacy = true;
    await debugTap(page, 'upload');
    await page.getByText(/does not accept this upload/).waitFor();
    const refused = await stored(page);
    assert(refused.pending && !refused.receipt && refused.bytes > 0);
    await checkLayout(page, 'old-server');
    console.log('Token-only server refused the request. Local recording and retry retained.');
    useLegacy = false;
    stallNext = true;
    await debugTap(page, 'upload');
    await page.locator('.debug-upload progress').waitFor();
    await delay(1400);
    assert(cancelledId);
    await checkLayout(page,'sending-portrait');
    await debugTap(page,'cancelUpload');
    await page.getByText(/Upload cancelled/).waitFor();
    assert.equal((await stored(page)).pending, cancelledId);
    assert.equal(files().length,0);
    assert.equal(cancelledId, refused.pending);
    await delay(450);
    assert.equal(ids.length,0);
    await debugTap(page, 'upload');
    await page.getByText(/No verified receipt/).waitFor();
    assert.equal(ids[0], cancelledId);
    console.log('Cancelled pending upload stayed local. Explicit retry preserved the selection.');
    assert.equal(replies.length, 1);
    const dropped = await stored(page);
    assert.equal(dropped.pending, ids[0]);
    assert.equal(dropped.receipt, undefined);
    assert(dropped.bytes > 0);
    await checkLayout(page, 'retry-portrait');
    // Lose all process memory between the failed request and explicit retry.
    kill();
    await delay(600);
    ctx = await browser();
    page = await phone(ctx, url, true);
    const restored = await stored(page);
    assert.equal(restored.pending, ids[0]);
    assert.equal(restored.bytes, dropped.bytes);
    assert.equal(await page.evaluate(value => [localStorage,sessionStorage].some(s =>
      Object.values(s).some(item => String(item).includes(value))), token), false);
    await ctx.setOffline(false);
    await disconnect(page, false);
    // Append a new session after a dropped reply. The retry still addresses
    // the original immutable range even when the recorded match has grown.
    await tap(page, 'slots');
    await tap(page, 'slot:0');
    await page.locator('canvas[data-surface=map]').waitFor();
    await tap(page, 'resume');
    await delay(600);
    await tap(page, 'menu');
    await tap(page, 'exit');
    await openDebug(page);
    assert.equal(ids.length, 1);
    assert.equal(await page.locator('.bf-debug input').count(), 0);
    assert.equal(await page.locator('.bf-debug [data-do=upload]').innerText(), 'Retry upload');
    assert((await stored(page)).bytes > dropped.bytes);
    assert.equal(attempts, 3);
    await page.locator('.debug-send').getByText(/Later play stays/).waitFor();
    await debugTap(page, 'upload');
    await page.getByText(/Uploaded · Receipt/).waitFor();
    assert.deepEqual(ids, [ids[0], ids[0]]);
    assert.deepEqual(replies, [replies[0], replies[0]]);
    const received = await stored(page);
    assert.equal(received.receipt, ids[0]);
    assert.equal(received.pending, undefined);
    assert.deepEqual(files(), [ids[0] + '.ndjson.gz']);
    assert.equal(gunzipSync(readFileSync(join(vault, files()[0]))).toString(), text);
    assert.equal(attempts, 4);
    assert.equal(await page.locator('.bf-debug [data-do=upload]').innerText(), 'Upload updated log');
    assert(!text.includes(token));
    await checkLayout(page, 'receipt-landscape');
    console.log('Exactly one local artifact, two explicit attempts, identical verified receipt');
    await debugTap(page, 'delete');
    await debugTap(page, 'erase');
    await page.getByText('Local log deleted.').waitFor();
    assert.equal((await stored(page)).count, 0);
    assert((await stored(page)).save > 0);
    await debugTap(page, 'close');
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, ...keys) {
        if (this.transaction.db.name === 'belt-foundry.debug.v1') throw new DOMException('Test quota', 'QuotaExceededError');
        return put.call(this, v, ...keys);
      };
    });
    await tap(page, 'slots');
    await tap(page, 'slot:0');
    await tap(page, 'resume');
    await delay(1500);
    await tap(page, 'menu');
    await tap(page, 'debug');
    await page.locator('.bf-debug [role=alert]').waitFor();
    assert((await stored(page)).save > received.save);
    await shot(page, 'quota-landscape');
    console.log('Quota failure visible with ongoing game saves');
    assert.equal(ids.length, 2);
    kill();
    assert.deepEqual(errors, []);
  }
} finally {
  kill();
  await server?.close();
  tls.close();
  rmSync(work, { force: true, recursive: true });
}
