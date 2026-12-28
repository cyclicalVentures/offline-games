import { versionLabel } from '../src/pwa/version.js';
/** Real service workers and HTTP responses. Pass --from=/path/to/an/installed/build to test a previous release. */
import { updateFixture } from './update-fixture';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium, webkit } from 'playwright-core';

const dist = resolve(process.env.PWA_DIST || 'dist');
const before = process.argv.find(a => a.startsWith('--from='))?.slice(7);
const {version} = JSON.parse(await readFile(join(dist,'version.json'),'utf8')) as {version:string};
const next = '99.0.0-b20300101.0001.test';
const fixture = await updateFixture(dist,version,next,false);
const mime: Record<string,string> = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.md':'text/plain','.svg':'image/svg+xml'};
// The older installed shell has no status listener. Its on-foreground update
// check and cache-first navigation are the two behaviors this regression needs.
const oldHtml = `<!doctype html><title>Last Light</title><h1>Last Light</h1><small data-testid="fleet-version">Build 0.2.0</small><script>
navigator.serviceWorker.register('./sw.js').then(reg=>document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') reg.update()}))
</script>`;
const oldWorker = `const c='sonar-link-test-0.2.0';
self.addEventListener('install',e=>e.waitUntil(caches.open(c).then(c=>c.addAll(['./','./index.html']))));
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>e.respondWith(caches.open(c).then(async c=>(await c.match(e.request,{ignoreSearch:true}))||(e.request.mode==='navigate'?await c.match('./index.html'):null)||fetch(e.request))));`;
const wait = {timeout:45000};

for (const engine of [webkit, chromium]) {
  let stage: 'before'|'current'|'next' = 'before', failAsset = true, failCheck = false;
  let serveStaleWorker = false;
  let releaseFailure!: () => void;
  const progressObserved = new Promise<void>(resolve => { releaseFailure = resolve; });
  const failedName = 'update.html';
  let rangeRequests: number[][] = [];
  const requests = new Map<string,number>();
  const server = http.createServer(async(req,res) => {
    try {
      const path = decodeURIComponent(new URL(req.url!,'http://localhost').pathname);
      if (!path.startsWith('/cruise/')) { res.writeHead(404).end(); return; }
      const file = path.slice('/cruise/'.length) || 'index.html';
      requests.set(file,(requests.get(file) ?? 0) + 1);
      if (process.env.PWA_TRACE && (file==='sw.js'||file==='version.json'||file.includes('trace'))) console.log(stage,req.url);
      if (stage !== 'before' && ((failAsset && file === failedName) || (failCheck && file === 'version.json'))) {
        if (file === failedName) await progressObserved;
        res.writeHead(503,{'Cache-Control':'no-store'}).end(); return;
      }
      let data: Buffer|string;
      if (stage === 'before' && !before) {
        if (file !== 'sw.js' && file !== 'index.html') throw new Error('Missing test fixture');
        data = file === 'sw.js' ? oldWorker : oldHtml;
      } else {
        const changed = stage === 'next' && !(serveStaleWorker && file === 'sw.js') && fixture.files.get(file);
        data = changed || await readFile(join(stage === 'before' && before ? before : dist,file));
        if (stage==='next' && file===fixture.target.path) {
          const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range??'');
          if (range) rangeRequests.push([Number(range[1]), Number(range[2])-Number(range[1])+1]);
          else rangeRequests.push([0,data.length]);
        }
        const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range??'');
        if (range) {
          const first=Number(range[1]), last=Number(range[2]);
          res.writeHead(206,{'Content-Type':mime[extname(file)] ?? 'application/octet-stream',
            'Content-Range':'bytes '+first+'-'+last+'/'+data.length, 'Cache-Control':'no-store'}).end(data.subarray(first,last+1));
          return;
        }
      }
      if (stage === 'current' && file.includes('assets/')) await new Promise(r=>setTimeout(r,35));
      res.writeHead(200,{'Content-Type':mime[extname(file)] ?? 'application/octet-stream','Cache-Control':file==='sw.js'||file==='version.json'?'no-store':'no-cache'}).end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:'+(server.address() as {port:number}).port+'/cruise/';
  const profile = await mkdtemp(join(tmpdir(),'last-light-update-'));
  const context = await engine.launchPersistentContext(profile,{isMobile:true,hasTouch:true,viewport:{width:393,height:852}});
  const trace = process.env.PWA_TRACE === '1';
  try {
    const page = await context.newPage(), errors:string[]=[];
    page.on('pageerror',e=>{errors.push(e.message); if(trace)console.log('pageerror',e.message)});
    if(trace) {
      context.on('request',req=>{if(/sw[.]js|version[.]json|update[.]html/.test(req.url()))console.log('request',req.url())});
      page.on('framenavigated',f=>{if(f===page.mainFrame())console.log('navigation',f.url())});
      page.on('console',m=>console.log('console',m.type(),m.text().slice(0,170)));
      await page.addInitScript(()=>navigator.serviceWorker?.addEventListener('message',e=>console.log('worker message',JSON.stringify(e.data))));
    }
    await page.goto(url);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,wait);
    // Modern workers claim the page before saving all the game files.
    // Simulate leaving Wi-Fi only when the installed build says it is ready.
    if (before && await page.locator('meta[name="last-light-build"]').count()) {
      await page.locator('app-update[data-offline-ready=true]').first().waitFor(wait);
    }
    const radio = JSON.stringify({modem:{carrierHz:17500},audio:{volume:0.4}});
    await page.evaluate(settings => {
      localStorage.setItem('player.displayName','Wren');
      localStorage.setItem('radio.settings.v2',settings);
    }, radio);
    if(trace) console.log('old cache before update',await page.evaluate(async()=>Promise.all((await caches.keys()).map(async k=>[k,(await (await caches.open(k)).keys()).length]))));
    await context.setOffline(true);
    await page.reload();
    await page.getByTestId('fleet-version').waitFor(wait);
    // Two tabs can share an old registration. A tab with the inline
    // protocol must not follow its pre-updater sibling into recovery.
    const checkProbe = !before && !process.argv.includes('--via-link') &&
      fixture.files.get('sw.js')?.includes('last-light-capabilities');
    const sibling = checkProbe ? await context.newPage() : undefined;
    if (sibling) {
      await sibling.goto(url+'?inline=1');
      await sibling.evaluate(() => {
        navigator.serviceWorker.addEventListener('message', e => {
          if (e.data?.type !== 'last-light-capabilities') return;
          document.body.dataset.probed = 'yes';
          e.ports[0].postMessage({type:'last-light-inline'});
        });
      });
      await page.bringToFront();
    }
    stage='current';
    // Going online itself launches an update check. Publish the fixture first
    // so its version file and worker both come from the intended release.
    await context.setOffline(false);
    if (process.argv.includes('--via-link')) await page.goto(url+'update.html');
    else await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    const status = (s:string)=>page.locator('app-update[data-phase="'+s+'"]').first();
    assert.match(await status('downloading').innerText(wait),/\d+ of \d+ files/);
    if (sibling) {
      await sibling.locator('body[data-probed=yes]').waitFor(wait);
      assert.equal(sibling.url(),url+'?inline=1');
      await sibling.close();
    }
    releaseFailure();
    await status('failed').waitFor(wait);
    assert.match(await status('failed').innerText(),/update\.html|Couldn’t save a game file/);
    // A failed install must leave a usable offline copy and the downloaded
    // files. A second tab can resume the download while the first stays open.
    const mainRequests=requests.get('index.html')!;
    await page.getByRole('button',{name:'Play offline'}).or(page.getByTestId('open-last-light')).or(page.getByTestId('fleet-local')).first().waitFor(wait);
    const other=await context.newPage();
    await other.goto(url+'update.html');
    await other.locator('app-update[data-phase=failed]').waitFor(wait);
    await other.close();
    await page.bringToFront();
    await page.waitForTimeout(700);
    await status('failed').waitFor(wait);
    failAsset=false;
    await status('failed').getByRole('button',{name:'Retry'}).click();
    await page.getByTestId('fleet-version').filter({hasText:versionLabel(version)}).waitFor(wait);
    await status('current').waitFor(wait);
    assert.match(await status('current').innerText(),/Ready offline/);
    assert.equal(requests.get('index.html'),mainRequests,'A retry should reuse the verified shell');
    assert.equal(await page.evaluate(()=>localStorage.getItem('player.displayName')),'Wren');
    assert.equal(await page.evaluate(()=>localStorage.getItem('radio.settings.v2')),radio);
    await context.setOffline(true);
    await page.goto(url+'?classic=1');
    await page.getByTestId('fleet-local').waitFor(wait);
    await status('offline').waitFor(wait);
    assert.match(await status('offline').innerText(),/ready to play/i);
    await context.setOffline(false);
    failCheck=true;
    await status('current').or(status('failed')).first().waitFor(wait);
    const button=page.locator('app-update button').first();
    await button.click();
    await status('failed').waitFor(wait);
    assert.match(await status('failed').innerText(),/reach the update server/);
    failCheck=false;
    await status('failed').getByRole('button',{name:'Retry'}).click();
    await status('current').waitFor(wait);
    await page.getByTestId('fleet-local').click();
    for (const action of ['fleet-choose-captain','fleet-captain-next','fleet-local-start','fleet-handoff-open'])
      await page.getByTestId(action).click();
    await page.locator('[data-action="menu"]').first().click();
    stage='next';
    serveStaleWorker=true;
    await page.getByRole('button',{name:'Check for updates'}).click();
    await status('failed').waitFor(wait);
    assert.match(await status('failed').innerText(),/still sending the previous build/);
    serveStaleWorker=false;
    await status('failed').getByRole('button',{name:'Retry'}).click();
    await status('ready').waitFor(wait);
    assert.deepEqual(rangeRequests, fixture.ranges);
    console.log(engine.name(),'online update fetched only edited ranges',rangeRequests,'of',fixture.target.size);
    rangeRequests=[];
    assert.match(await status('ready').innerText(),/Update 99\.0\.0 \(2030-01-01 00:01 UTC\) is ready/);
    assert.equal(await page.getByTestId('fleet-version').innerText(),versionLabel(version));
    await status('ready').getByRole('button',{name:'Restart'}).click();
    await page.getByTestId('fleet-handoff-open').waitFor(wait);
    await page.getByTestId('fleet-handoff-open').click();
    await page.locator('[data-action="menu"]').first().click();
    assert.match(await page.getByTestId('fleet-version').innerText(),/^99\.0\.0 \(2030-01-01 00:01 UTC\)$/);
    assert.equal(await page.getByRole('link',{name:/earlier rules|previous fleet/i}).count(),0);
    assert.deepEqual(errors,[]);
    const fresh = await engine.launch();
    try {
      const first = await fresh.newPage();
      await first.goto(url+'update.html');
      await first.locator('app-update[data-phase=current]').waitFor(wait);
      assert.match(await first.getByTestId('fleet-version').innerText(),/^99\.0\.0 \(2030-01-01 00:01 UTC\)$/);
      await first.context().setOffline(true);
      await first.reload();
      await first.getByTestId('open-last-light').waitFor(wait);
      assert.match(await first.locator('app-update[data-phase=offline]').innerText(wait),/ready to play/i);
    } finally { await fresh.close(); }
    console.log(engine.name()+': old install, new install, file progress, retry, offline launch, stale server and in-game restart passed.');
  } catch (error) {
    for (const p of context.pages()) {
      console.error(engine.name(), p.url(),(await p.locator('body').innerText().catch(() => '')).slice(-750),
        await p.evaluate(async()=>({c:navigator.serviceWorker.controller?.scriptURL, cache:await caches.keys(), visible:document.visibilityState, reg:(await navigator.serviceWorker.getRegistration())?.active?.scriptURL})).catch(()=>null));
    }
    console.error('Requests',Object.fromEntries([...requests.entries()].filter(([k])=>!k.includes('assets/'))));
    throw error;
  } finally {releaseFailure();await context.close();await rm(profile,{recursive:true,force:true});server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
}
