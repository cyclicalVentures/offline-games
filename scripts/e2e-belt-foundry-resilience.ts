/** Real Wi-Fi lobby, two browsers. Inject faults at the host's Belt line, never in shared transport.
 * Run with tsx scripts/e2e-belt-foundry-resilience.ts [--colony]. --measure also logs old behavior.
 */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { home, joinLobby, key, openBelt, phones, seen, tap, watch } from './belt-foundry-party';
import { site } from './belt-foundry-play';
import { trackChannels } from './wifi-pair';
import type { Line } from '../src/games/belt-foundry/net/device';

type Fault = 'route' | 'upstream' | 'views' | 'receipt' | 'positions' | 'clear';
type Change = { at: number; reason: string; count: number | null; tick: number };
declare global {
  interface Window {
    beltNumbers: number[];
    beltFault: {
      set(fault: Fault): void;
      events: Change[];
      lost: number;
      late: number;
    };
  }
}
async function observeCountdown(page: Page) {
  await page.evaluate(() => {
    window.beltNumbers = [];
    let last = 0;
    const root = document.querySelector('.bf')!;
    new MutationObserver(() => {
      const digit = Number(root.querySelector('.hold .count')?.textContent ?? 0);
      if (digit && last !== digit) window.beltNumbers.push(digit);
      last = digit;
    }).observe(root, { subtree: true, childList: true, characterData: true });
  });
}
async function instrument(host: Page) {
  await host.evaluate(async ([hostPath, wirePath]) => {
    const { HostSession } = await import(hostPath);
    const { decode } = await import(wirePath);
    const { start } = HostSession.prototype;
    HostSession.prototype.start = async function () {
      await start.call(this);
      const line: Line & { up: boolean; follow(): void } = this.chairs[0].remote.line;
      let fault: Fault = 'clear';
      const probe = window.beltFault = {
        events: [] as Change[], lost: 0, late: 0,
        set(mode: Fault) {
          const old = fault;
          fault = mode;
          if (mode === 'route') {
            line.up = false;
            line.changed();
          } else if (old === 'route') line.follow();
        },
      };
      this.subscribe((change: string) => {
        if (change === 'pause') probe.events.push({
          at: Date.now(), tick: this.authority.state.tick, reason: this.pause?.reason ?? '',
          count: this.pause?.resumesIn ?? null,
        });
      });
      const receive = line.receive;
      const send = line.send.bind(line);
      const sendFast = line.sendFast.bind(line);
      line.receive = (bytes, fast) => {
        if (fault === 'upstream' || fault === 'route') probe.lost++;
        else receive(bytes, fast);
      };
      line.send = (bytes) => {
        if (fault === 'views' || fault === 'receipt') {
          const type = decode(bytes).value?.t;
          if (type === (fault === 'views' ? 'view' : 'receipt')) {
            probe.lost++;
            if (fault === 'receipt') fault = 'clear';
            return;
          }
        }
        send(bytes);
      };
      let n = 0;
      line.sendFast = (bytes) => {
        if (fault !== 'positions') return sendFast(bytes);
        if (++n % 3 === 0) probe.lost++;
        else if (n % 3 === 1) {
          probe.late++;
          setTimeout(() => sendFast(bytes), 250);
        } else sendFast(bytes);
      };
    };
  }, ['/src/games/belt-foundry/net/host.ts', '/src/games/belt-foundry/net/wire.ts']);
}

const measure = process.argv.includes('--measure');
const errors: string[] = [];
const server = await site('dev');
const seats = await phones(2, errors, ['chromium', 'webkit']);
const [host, guest] = seats.map((s) => s.page);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const read = (p: Page) => p.evaluate(() => window.beltTable.state);
const set = (mode: Fault) => host.evaluate((mode) => window.beltFault.set(mode), mode);
const watchTime = () => host.evaluate(() => {
  const { events, lost, late } = window.beltFault;
  return { events, lost, late, tick: window.beltTable.real().tick, at: Date.now() };
});
async function running(after: number, limit = 6500) {
  const end = Date.now() + limit;
  do {
    const [h, g] = await Promise.all([read(host), read(guest)]);
    if (h && g && !h.pause && !g.pause && h.link === 'connected' && g.link === 'connected' &&
        g.tick > after && h.tick > after && Math.abs(h.tick - g.tick) < 6) return true;
    await wait(50);
  } while (Date.now() < end);
  return false;
}
async function trial(fault: Fault | 'guest stopped' | 'host stopped' | 'manual', duration: number) {
  const start = await watchTime();
  if (fault === 'manual') {
    await tap(host, 'pause');
    await key(host, 'resume').waitFor();
    await wait(duration);
    await tap(host, 'resume');
  } else if (fault === 'guest stopped' || fault === 'host stopped') {
    const onHost = fault === 'host stopped';
    const seat = seats[onHost ? 0 : 1];
    seat.stop(true);
    try {
      if (onHost) {
        await wait(500);
        const first = (await read(guest))!.tick;
        await wait(duration - 500);
        assert.equal((await read(guest))!.tick, first, 'guests cannot advance without a host');
      } else await wait(duration);
    } finally {
      seat.stop(false);
    }
  } else {
    await set(fault);
    await wait(duration);
    await set('clear');
  }
  const end = await watchTime();
  const back = await running(end.tick);
  const after = await watchTime();
  const events = after.events.slice(start.events.length);
  const pauses = events.filter((e) => e.reason && !e.count);
  const countdowns = events.filter((e) => e.count === 3000).length;
  console.log({ fault, duration, hostTicks: end.tick - start.tick, lost: end.lost - start.lost,
    late: end.late - start.late, pauses: pauses.length, atMs: pauses.length ? pauses[0].at - start.at : null,
    countdowns, recoveryMs: back ? after.at - end.at : null });
  if (!back && measure) {
    await set('route');
    await wait(250);
    await set('clear');
    assert(await running(end.tick), 'could not recover the comparison room');
  } else {
    assert(back, 'guest did not converge');
    if (!measure) {
      const deliberate = fault === 'manual' || duration > 5000;
      assert.equal(pauses.length, Number(deliberate));
      assert.equal(countdowns, Number(deliberate));
      if (fault === 'positions') assert(after.late > start.late && after.lost > start.lost);
    }
  }
}

/** Actually close the original ordered RTC channel. The normal Wi-Fi backup has to take over. */
async function failover() {
  await host.waitForFunction(() => (localStorage.getItem('offline-games.wifi.events') ?? '').includes('Backup verified'));
  const start = await watchTime();
  await host.evaluate(() => {
    const channels = (window as unknown as { testChannels: RTCDataChannel[] }).testChannels;
    const ordered = channels.filter((c) => c.readyState === 'open' && c.label === 'decklink');
    if (ordered.length < 2) throw Error('Missing primary or backup channel');
    ordered[0].close();
  });
  await host.waitForFunction(() => (localStorage.getItem('offline-games.wifi.events') ?? '').includes('Switched to backup'));
  const switchAt = await watchTime();
  assert(await running(switchAt.tick), 'did not recover on the backup channel');
  const after = await watchTime();
  const events = after.events.slice(start.events.length);
  console.log('primary closed', { switchMs: switchAt.at - start.at, recoveryMs: after.at - start.at, events });
  if (!measure) assert.deepEqual(events, []);
}

try {
  const origin = server.resolvedUrls!.local[0];
  for (const s of seats) {
    await trackChannels(s.page);
    await home(s.page, origin, s.name);
  }
  await joinLobby(host, [guest]);
  for (const p of [host, guest]) {
    await openBelt(p, p === host ? 'host' : 'guest');
    await watch(p);
    await key(p, 'ready').waitFor();
  }
  await instrument(host);
  if (process.argv.includes('--colony')) await tap(host, 'mode:colony');
  await tap(host, 'rivals:0');
  await tap(host, 'ready');
  await tap(guest, 'ready');
  await tap(host, 'start');
  assert(await running(0, 20000));
  await observeCountdown(host);
  await observeCountdown(guest);
  console.log('Chromium host, WebKit guest', await host.evaluate(() => window.beltTable.view.mode));
  for (const ms of [400, 1300, 4200]) await trial('route', ms);
  await trial('upstream', 3400);
  await trial('views', 3900);
  await trial('positions', 1600);
  await trial('guest stopped', 3200);
  await trial('host stopped', 2700);
  await trial('route', 6200);
  await trial('manual', 800);
  await set('receipt');
  const start = Date.now();
  const order = guest.evaluate(() => window.beltTable.order({ type: 'rename', ship: window.beltTable.ship, name: 'Kept' }));
  const receipt = await Promise.race([order, wait(4000)]);
  if (!receipt && measure) {
    await set('route');
    await wait(250);
    await set('clear');
    assert(await running((await read(host))!.tick));
  }
  assert(receipt || measure, 'lost receipt did not recover');
  const answer = await order;
  const ms = Date.now() - start;
  assert(answer.ok);
  const replay = await guest.evaluate(() => window.beltTable.repeat(4));
  await wait(500);
  const copies = await host.evaluate((id) => window.beltTable.applied.filter((a) => a.id === id).length, answer.id);
  assert.equal(copies, 1);
  assert.equal((await read(guest))?.pending, 0);
  assert.equal((await read(guest))?.ship, 'Kept');
  console.log('lost receipt', { automaticMs: receipt ? ms : null, replay, copies });
  await failover();
  const numbers = await Promise.all([host, guest].map((p) => p.evaluate(() => window.beltNumbers)));
  console.log('visible countdowns', JSON.stringify(numbers));
  if (!measure) {
    // Exactly the long disconnect and the manual pause on each screen.
    for (const screen of numbers) assert.deepEqual(screen, [3, 2, 1, 3, 2, 1]);
  }
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(await Promise.all([host, guest].map(seen)), errors);
  throw error;
} finally {
  await Promise.all(seats.map((s) => s.browser.close()));
  await server.close();
}
