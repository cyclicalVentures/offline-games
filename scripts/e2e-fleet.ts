/** Exercise the deployed PWA through its normal controls with two independent offline installations. */
import {exchangeCodes} from './wifi-pair';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import { chromium, webkit, type Page } from 'playwright-core';
import { gameCarriers, recoveryFor } from '../src/net/acoustic-channels';
import { connectAudio, type SpeakerBurst } from './virtual-phones';
import { LENGTHS, type Length } from '../src/games/naval/fleet/model';
import { FLEET_RULES, FLEET_GAME_ID } from '../src/games/naval/fleet/orders';
import { fnv1a } from '../src/games/state-hash';
const args = process.argv.slice(2),
  url = args.find((a) => !a.startsWith('--')) ?? 'http://localhost:4173/';
const length = (args.find((a) => a.startsWith('--length='))?.slice(9) ?? 'standard') as Length;
assert.ok(length in LENGTHS);
const wifi = args.includes('--wifi'), audio = args.includes('--audio'),
  count = Number(args.find((a) => a.startsWith('--players='))?.slice(10) ?? 2);
assert.ok([2, 3, 4].includes(count));
const limit = Number(args.find((a) => a.startsWith('--rounds='))?.slice(9) ?? LENGTHS[length].cap);
// Disconnect the origin after installation while retaining the local network for WebRTC.
// WebKit intercepts a routed navigation before its offline service worker can answer.
let offline = false, origin = url;
const gateway = wifi ? createServer(async (req,res) => {
  if (offline) {res.writeHead(503).end(); return;}
  try {
    const target = new URL((req.url ?? '/').slice(1),url);
    if (target.origin !== new URL(url).origin) {res.writeHead(400).end();return;}
    const response = await fetch(target);
    res.writeHead(response.status, {'content-type':response.headers.get('content-type') ?? 'application/octet-stream','cache-control':'no-store'}).end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(502).end();}
}) : undefined;
if(gateway){
  await new Promise<void>(done => gateway.listen(0,'127.0.0.1',done));
  origin = 'http://127.0.0.1:' + (gateway.address() as {port:number}).port + '/';
}
const chrome = await chromium.launch({args:wifi?['--disable-features=WebRtcHideLocalIpsWithMdns']:[]}),
  safari = await webkit.launch(),
  pages: Page[] = [],
  errors: string[] = [];
const wait = { timeout: 180000 },
  click = (p: Page, act: string) =>
    p
      .locator('[data-action="' + act + '"]')
      .first()
      .click(wait);
// Count cycles in the modem's steady lead-in before the preamble. The test
// attenuates whole bursts by their actual acoustic frequency.
function carrierHz(burst: SpeakerBurst) {
  const bytes = Buffer.from(burst.pcm, 'base64');
  const start = Math.round(.05 * burst.rate), end = Math.round(.12 * burst.rate);
  let crossings = 0;
  for (let i = start; i < end; i++) {
    if (bytes.readFloatLE((i - 1) * 4) <= 0 && bytes.readFloatLE(i * 4) > 0) crossings++;
  }
  return crossings * burst.rate / (end - start);
}
async function open(i: number) {
  const context = await (i === 1 ? safari : chrome).newContext({
    viewport: i === 0 ? { width: 320, height: 568 } : { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const p = await context.newPage();
  if (wifi && args.includes('--background')) {
    await p.addInitScript(() => {
      const channels: RTCDataChannel[] = [];
      const original = window.RTCPeerConnection;
      Object.defineProperty(window, 'testChannels', { value: channels });
      window.RTCPeerConnection = class extends original {
        constructor(config?: RTCConfiguration) {
          super(config);
          this.addEventListener('datachannel', e => channels.push(e.channel));
        }
        createDataChannel(label: string, init?: RTCDataChannelInit) {
          const channel = super.createDataChannel(label, init);
          channels.push(channel);
          return channel;
        }
      };
    });
  }
  pages.push(p);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(origin);
  await p.waitForFunction(() => !!document.querySelector('app-update[data-offline-ready=true]'));
  if (!wifi) await context.setOffline(true);
  return p;
}
async function captain(p: Page, i: number) {
  await p.locator('[data-captain-name]').fill(['Harbor', 'Reed', 'Kelp', 'Coral'][i]);
  await p
    .locator('[data-action="pick-hull"][data-id="' + ['gunboat', 'tug', 'trader', 'cutter'][i] + '"]')
    .click();
}
async function chooseLength(p: Page) {
  await p.locator('[data-action="length"][data-id="' + length + '"]').click();
  await click(p, 'choose-captain');
}
async function ready(p: Page) {
  await p.getByTestId('fleet-first-mate').click(wait);
  await p.getByTestId('fleet-ready').click(wait);
}
async function report(p: Page) {
  const skip = p.getByTestId('fleet-replay-skip'),
    next = p.getByTestId('fleet-replay-continue');
  await skip.or(next).first().waitFor(wait);
  if (await skip.isVisible()) await skip.click();
  await next.waitFor(wait);
  const scores = await p.locator('[data-score-slot] b').allTextContents();
  await next.click();
  return scores;
}
try {
  const phones = await Promise.all(Array.from({ length: audio || wifi ? count : 1 }, (_, i) => open(i)));
  offline = true;
  await Promise.all(phones.map(async p => {await p.reload();await p.getByTestId('fleet-version').waitFor();}));
  const version = await phones[0].getByTestId('fleet-version').innerText();
  if (audio || wifi) {
    let weak = false, dropped = 0;
    const carriers = gameCarriers(18500);
    const alternate = carriers[recoveryFor(carriers)!];
    const passes = (burst: SpeakerBurst) => {
      if (!weak || Math.abs(carrierHz(burst) - alternate) < 80) return true;
      dropped++;
      return false;
    };
    const last = !audio ? [] : await Promise.all(phones.map((p, i) => connectAudio(p, i ? [phones[0]] : phones.slice(1), undefined, passes)));
    for (const [i, p] of phones.entries()) {
      await click(p,wifi ? 'new-wifi' : 'new-sound');
      await click(p, i ? 'join-setup' : 'host-setup');
      if (!i) await chooseLength(p);
      await captain(p, i);
      await p.getByTestId(i ? 'fleet-join' : 'fleet-host').click();
      if (i && wifi) {
        await click(phones[0],'wifi-pair'); await exchangeCodes(phones[0],p);
      }
      if (i)
        await phones[0]
          .getByText(['Harbor', 'Reed', 'Kelp', 'Coral'][i], { exact: true })
          .first()
          .waitFor(wait);
    }
    await click(phones[0], 'connections');
    const lobbyPeers = phones[0].locator('[data-connection-slot]');
    assert.equal(await lobbyPeers.count(), count - 1);
    assert.match(await lobbyPeers.first().innerText(), /Reed/);
    await click(phones[0], 'close-sheet');
    await phones[0].getByTestId('fleet-lobby-start').click(wait);
    const revealSeconds: number[] = [];
    for (let r = 1; r <= limit; r++) {
      await Promise.all(phones.map(p => p.getByTestId('fleet-first-mate').click(wait)));
      if (wifi && args.includes('--background') && r <= 2) {
        const away = phones[r % 2];
        await away.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        });
        await away.waitForTimeout(450);
        await away.evaluate(() => {
          const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
          const open = channels.filter(c => c.readyState === 'open');
          if (!open.length) throw Error('Expected an open Wi-Fi channel');
          open.forEach(c => c.close());
        });
        await away.waitForTimeout(r === 1 ? 17500 : 500);
        await away.evaluate(() => {
          Reflect.deleteProperty(document, 'hidden');
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        await away.waitForFunction(() => {
          const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
          return channels.some(c => c.readyState === 'open');
        }, undefined, { timeout: 10000 });
        await away.getByTestId('fleet-ready').waitFor({ timeout: 10000 });
        console.log('Restored the ' + (r === 1 ? 'guest' : 'host') + ' without pairing again.');
      }
      const resume = args.includes('--resume') && r === 2;
      if (audio && args.includes('--resume') && r === 3) {
        const host = phones[0];
        await host.evaluate(() => {
          Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange'));
          Reflect.deleteProperty(document,'hidden');
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await host.getByRole('button',{name:'Resume sound'}).click(wait);
        await host.getByTestId('fleet-ready').waitFor(wait);
      }
      if (resume) {
        assert.equal(phones.length, 2);
        const [host, guest] = phones;
        if(audio){
        await guest.evaluate(() => window.suspendTestSound());
        await guest.getByRole('button', {name:'Resume sound'}).click(wait);
        await guest.getByRole('button', {name:'Resume sound'}).waitFor({state:'hidden'});
        }
        // Close after Ready has saved the guest's exact bytes, before its carrier backoff ends.
        await guest.getByTestId('fleet-ready').click(wait);
        if (args.includes('--guest-reconnect')) {
          await guest.reload();
        } else {
          await Promise.all(phones.map(p => p.reload()));
          await click(host,'resume-host');
        }
        await click(guest,'resume-crew');
        if(wifi){
          await click(host,'menu');await click(host,'connections');await click(host,'wifi-pair');
          await exchangeCodes(host,guest);await click(host,'close-sheet');
        }
        await guest.getByRole('heading',{name:'Waiting for orders'}).waitFor(wait);
        const draft = await host.evaluate(key => JSON.parse(localStorage.getItem(key)!).order, 'last-light.fleet.local.'+FLEET_RULES+'.draft.host');
        assert.equal(draft.turn, r);
        console.log('Restored the guest seat and verified the host draft after Ready.');
      }
      weak = args.includes('--weak-link');
      const start = performance.now();
      await Promise.all((resume ? phones.slice(0,1) : phones).map(p => p.getByTestId('fleet-ready').click(wait)));
      await Promise.all(phones.map(p =>
        p.getByTestId('fleet-replay-skip').or(p.getByTestId('fleet-replay-continue')).first().waitFor(wait)
      ));
      const seconds = (performance.now() - start) / 1000;
      revealSeconds.push(seconds);
      const scores = await Promise.all(phones.map(report));
      const hosted = await phones[0].evaluate(key => JSON.parse(localStorage.getItem(key)!).gameState, 'host.checkpoint.'+FLEET_GAME_ID);
      const hash = fnv1a(new TextEncoder().encode(JSON.stringify(hosted)));
      for (const guest of phones.slice(1)) {
        const saved = await guest.evaluate(key => JSON.parse(localStorage.getItem(key)!), 'last-light.fleet.local.'+FLEET_RULES+'.guest');
        assert.equal(saved.hash, hash, 'Guest checkpoint must match the host after each reveal');
      }
      assert.deepEqual(
        scores,
        phones.map(() => scores[0]),
      );
      if (r === 1 || (args.includes('--resume') && r === 3)) {
        for (const [i, phone] of phones.entries()) {
          await click(phone, 'menu');
          await click(phone, 'connections');
          const contacts = phone.locator('[data-connection-slot]');
          assert.equal(await contacts.count(), i === 0 ? count - 1 : 1);
          for (const row of await contacts.all()) {
            const report = await row.innerText();
            if(wifi) { assert.doesNotMatch(report,/kHz|baud/); continue; }
            assert.match(report, /kHz.*dB SNR/);
            assert.match(report, /baud/);
            if (weak) assert.match(report.split('dB SNR')[0].split('baud').at(-1)!, new RegExp((alternate / 1000).toFixed(1) + ' kHz'));
            assert.match(report, i === 0 ? /Order packet/ : /Update packet/);
            assert.match(report, /bytes/);
            if (i === 0) console.log('Host connection:', report.replaceAll('\n', ' | '));
          }
          await click(phone, 'close-sheet');
        }
      }
      console.log(version, 'round', r, 'matched across', phones.length, 'installations in', seconds.toFixed(2), 'seconds from Ready to reveal.');
      if (hosted.done) { await Promise.all(phones.map(p=>p.locator('.fl-results').waitFor(wait))); break; }
    }
    const ordered = revealSeconds.slice().sort((a, b) => a - b);
    const middle = Math.floor(ordered.length / 2);
    const median = ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
    console.log('Ready to reveal on all phones: median', median.toFixed(2), 's; range', ordered[0].toFixed(2), 'to', ordered.at(-1)!.toFixed(2), 's.');
    if (weak) {
      assert.ok(dropped > 0);
      console.log('Only', alternate, 'Hz reached the receiving microphones.', dropped, 'off-frequency bursts blocked.');
    }
    assert.ok(last.every((read) => read()?.pcm.length));
    if(wifi) console.log('Direct WebRTC data channels exchanged sealed fleet orders.');
    else console.log('Microphone PCM exchanged with the host while all guests were isolated from one another.');
  } else {
    const p = phones[0];
    await p.getByTestId('fleet-local').click();
    await p.locator('[data-action="count"][data-id="' + count + '"]').click();
    await chooseLength(p);
    for (let i = 0; i < count; i++) {
      await captain(p, i);
      await p.getByTestId(i === count - 1 ? 'fleet-local-start' : 'fleet-captain-next').click();
    }
    for (let r = 1; r <= limit; r++) {
      for (let i = 0; i < count; i++) {
        await p.getByTestId('fleet-handoff-open').click(wait);
        if (r === 1 && i === 0) {
          assert.ok(
            await p.evaluate(
              () =>
                document.documentElement.scrollHeight <= innerHeight + 1 &&
                document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            'Orders should fit an iPhone SE viewport',
          );
        }
        if (r === 2 && i === 1 && args.includes('--resume')) {
          await p.getByTestId('fleet-first-mate').click(wait);
          await click(p,'menu'); await click(p,'leave-game'); await click(p,'park-game');
          await p.reload(); await click(p,'resume-local');
          await p.getByTestId('fleet-handoff-open').click(wait);
          await p.getByTestId('fleet-ready').click(wait);
        } else await ready(p);
      }
      await report(p);
      if (await p.locator('.fl-results').isVisible()) break;
    }
    if (limit === LENGTHS[length].cap)
      await p
        .getByRole('heading', { name: /scoreboard|results|home port|admiral|wins|victory|finish/i })
        .first()
        .waitFor();
    await p.goto(new URL('docs/map-study.html', url).href);
    await p.locator('#count2').click();
    assert.equal(await p.locator('#list button').count(), 21);
    for (const [captains, places] of [[3, 31], [4, 41]]) {
      await p.locator('#count' + captains).click();
      assert.equal(await p.locator('#list button').count(), places);
    }
    console.log(version, 'completed local rounds:', limit, 'and reopened the fleet map offline.');
  }
  assert.deepEqual(errors, []);
} catch (error) {
  for (const p of pages)
    console.error(
      p.context().browser()?.browserType().name(),
      (
        await p
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 600),
    );
  throw error;
} finally {
  await Promise.all([chrome.close(), safari.close()]);
  if(gateway)await new Promise(done => gateway.close(done));
}
