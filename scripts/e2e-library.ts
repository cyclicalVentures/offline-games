/** Install while online, take the origin offline and pair independent browsers over WebRTC. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium, webkit, type Page } from 'playwright-core';
import { exchangeCodes, trackChannels, interruptPhone, background } from './wifi-pair';
import { firstBoard, recoverTable, resumeAfterRoll, resumeShared, checkSharedPass } from './catan-recovery';
import { installActionChecks, checkGuestMoves } from './catan-actions';
const actions = process.argv.includes('--actions');
const recovery = process.argv.includes('--recovery');
const site = process.argv.slice(2).find((s) => s.startsWith('http')) ?? 'http://localhost:4173/';
let online = true;
const proxy = createServer(async (req, res) => {
  try {
    if (!online) {
      res.writeHead(503).end();
      return;
    }
    const url = new URL(req.url!.slice(1), site);
    if (url.origin !== new URL(site).origin) throw Error('Bad origin');
    const data = await fetch(url);
    res
      .writeHead(data.status, {
        'Content-Type': data.headers.get('content-type') ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      .end(Buffer.from(await data.arrayBuffer()));
  } catch {
    res.writeHead(502).end();
  }
});
await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + (proxy.address() as { port: number }).port + '/';
const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
const safari = await webkit.launch();
const errors: string[] = [];
const guestApp = (p: Page) => p.frameLocator('iframe');
const partner = process.argv.includes('--external');
const players = Number(process.argv.find((s) => s.startsWith('--phones='))?.slice(9) || 2);
assert.ok(players >= 2 && players <= 4);
const reverse = process.argv.includes('--reverse');
const phones: Page[] = [];
const open = async (p: Page, id: string) => {
  await p.goto(origin);
  await p.getByTestId('open-' + id).click();
};
// Observe the actual game inside each isolated frame. The game chooses
// and shares the dice. The presentation must agree without another packet.
async function checkRoll(group: Page[]) {
  for (const p of group) {
    await guestApp(p)
      .locator('body')
      .evaluate((body) => {
        const capture = { toss: 0, land: 0, dice: '', sum: '', awards: [] as string[], flights: 0 };
        Object.assign(window, { capture });
        new MutationObserver(() => {
          const show = body.querySelector<HTMLElement>('.og-show');
          if (!show) return;
          if (show.dataset.phase === 'toss' && !capture.toss) capture.toss = performance.now();
          if (show.dataset.phase === 'land' && !capture.land) {
            capture.land = performance.now();
            capture.dice = show.dataset.dice ?? '';
            capture.sum = show.querySelector('.og-sum')?.textContent ?? '';
          }
          if (show.dataset.phase === 'payout') {
            capture.flights = show.querySelectorAll('.og-flight').length;
            capture.awards = [...show.querySelectorAll('.og-recipient')].map((row) => {
              const gains = [...row.querySelectorAll<HTMLElement>('.og-gain')].map(
                (el) => el.dataset.resource + el.textContent,
              );
              return row.querySelector('.og-player')?.textContent + ' ' + gains.join(' ');
            });
          }
        }).observe(body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-phase'],
        });
      });
    const iframe = await p.locator('iframe').boundingBox();
    assert.ok(
      iframe && iframe.height + iframe.y <= p.viewportSize()!.height + 1,
      'All game controls must fit on screen',
    );
    assert.ok(await guestApp(p).locator('svg[data-wool] g').count());
  }
  const armed = group.map((p) => guestApp(p).locator('button[data-auto-roll]'));
  assert.equal(
    (await Promise.all(armed.map((b) => b.count()))).reduce((a, b) => a + b),
    1,
    'Only the active player should be counting down',
  );
  for (const p of group)
    assert.equal(await p.locator('[data-role=auto-roll]').getAttribute('aria-pressed'), 'true');
  await Promise.all(
    group.map((p) =>
      guestApp(p)
        .locator('.og-announcement')
        .filter({ hasText: /rolled/ })
        .waitFor({ state: 'attached', timeout: 6000 }),
    ),
  );
  await group[0].waitForTimeout(550);
  const results = await Promise.all(
    group.map((p) =>
      guestApp(p)
        .locator('body')
        .evaluate(
          () =>
            (
              window as unknown as {
                capture: {
                  toss: number;
                  land: number;
                  dice: string;
                  sum: string;
                  awards: string[];
                  flights: number;
                };
              }
            ).capture,
        ),
    ),
  );
  for (const r of results) {
    assert.ok(
      r.toss > 0 && r.land - r.toss >= 970 && r.land - r.toss < 1500,
      'One-second roll in every browser. ' + JSON.stringify(r),
    );
    assert.match(r.dice, /^[1-6],[1-6]$/);
    assert.equal(r.sum, String(r.dice.split(',').reduce((a, b) => a + Number(b), 0)));
    assert.equal(r.dice, results[0].dice);
    assert.deepEqual(r.awards, results[0].awards);
    assert.equal(r.flights, results[0].flights);
    if (r.sum === '7') assert.equal(r.awards.length, 0);
    if (r.awards.length) assert.ok(r.flights >= r.awards.length);
  }
  console.log('All screens agreed on dice', results[0].dice, 'and payouts', results[0].awards);
}
try {
  for (const b of Array.from({ length: players }, (_, i) => (i % 2 ? safari : chrome))) {
    const context = await b.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const p = await context.newPage();
    if (actions) await installActionChecks(p);
    if (recovery || process.argv.includes('--background')) await trackChannels(p);
    phones.push(p);
    p.setDefaultTimeout(18000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error' && process.argv.includes('--inspect'))
        console.log('error', m.text().slice(0, 240));
    });
    p.on('request', (r) => {
      if (!online && r.url().startsWith('https:')) errors.push(r.url());
    });
    await p.goto(origin);
    if (b === safari && process.argv.includes('--camera')) {
      // WebKit's mock camera lets the WebRTC tests exercise the permission
      // state after a live scan, even when the test runner has no mDNS.
      await p.context().grantPermissions(['camera']);
      await p.evaluate(async () => {
        const camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        camera.getTracks().forEach((t) => t.stop());
      });
    }
    await p.waitForFunction(() => !!document.querySelector('app-update[data-offline-ready=true]'));
    if (partner) {
      await p.getByTestId('open-catan-web').click();
      assert.equal(await p.locator('[data-role=install]').count(), 0);
      await p.locator('[data-role=host]').waitFor();
    }
  }
  if (reverse) phones.reverse();
  const [host, guest] = phones;
  online = false;
  for (const key of actions ? ['catan-web'] : partner ? ['four', 'catan-web'] : ['four']) {
    const group = key === 'four' ? phones.slice(0, 2) : phones;
    for (const [i, p] of group.entries()) {
      await open(p, key);
      await p.locator('input[name=name]').fill(['Harper', 'Rowan', 'Sage', 'Riley'][i]);
      await p.locator('[data-role=' + (i ? 'join' : 'host') + ']').click();
      if (i) {
        await host.locator('[data-role=pair],[data-pair]').first().click();
        await exchangeCodes(host, p, !process.argv.includes('--paste'));
        console.log('Paired', key, i + 1);
      }
    }
    if (key === 'four') {
      await host.locator('[data-start]').click();
      for (const p of group) {
        const piece = p.locator('.four-cell').first();
        await piece.waitFor();
        const size = await piece.boundingBox();
        assert.ok(
          size && size.width > 26 && Math.abs(size.height - size.width) <= 1,
          'The disc must be round and visible.',
        );
      }
      for (const [i, col] of [0, 1, 0, 1, 0, 1, 0].entries()) {
        await phones[i % 2].locator('[data-col="' + col + '"]').click();
        await Promise.all(group.map((p) => p.getByText(new RegExp('· ' + (i + 1) + ' moves')).waitFor()));
      }
      for (const p of group) {
        assert.equal(await p.locator('.four-win').count(), 4);
        assert.match(await p.locator('h1').innerText(), /Harper wins/);
      }
      await guest.locator('[data-again]').click();
      await Promise.all(group.map((p) => p.getByText('Game 2 · 0 moves').waitFor()));
      console.log('Four Fathoms matched through a win and rematch with the origin offline.');
    } else {
      const h = guestApp(host);
      if (players === 4) await host.locator('[data-role=pair]').waitFor({ state: 'hidden' });
      for (const p of group.slice(1)) {
        const g = guestApp(p);
        console.log('Waiting for guest', phones.indexOf(p));
        await g.getByRole('button', { name: /^ready$/i }).click();
      }
      if (actions) {
        await checkGuestMoves(host, guest);
        break;
      }
      await h.getByRole('button', { name: /start game/i }).click();
      for (const p of group) {
        await guestApp(p)
          .getByRole('button', { name: /Leave Room/i })
          .waitFor({ state: 'hidden' });
        await p.waitForTimeout(450);
        const body = await guestApp(p).locator('body').innerText();
        assert.match(body, /place a starting settlement|[Ss]etup|settlement/i);
        assert.match(body, /Harper/);
        assert.match(body, /Rowan/);
      }
      console.log(
        'Paired',
        group.length,
        'independent installs, joined, readied and started the external app offline.',
      );
      if (process.argv.includes('--background')) {
        await interruptPhone(guest, 1400);
        await guest.waitForFunction(
          () => document.querySelector('.lib-bar [role=status]')?.textContent === '1 phone paired',
        );
        await guestApp(guest)
          .getByText(/settlement/i)
          .first()
          .waitFor();
        console.log('Guest recovered without another pairing.');
      }
      // Exercise the installed app's existing controls. Confirm each placement
      // reaches every phone, even when a guest was disconnected mid-session.
      const stale = recovery ? await firstBoard(host) : '';
      // Match the current turn banner. A guest who placed first already
      // has "placed starting road" in the game's activity log.
      const road = /turn \([12]\/2\): place a starting road|turn: Initial Road/i;
      let caughtUp = false;
      for (let i = 0; i < group.length * 2; i++) {
        let current: Page | undefined;
        for (const p of group) {
          const text = await guestApp(p).locator('body').innerText();
          if (text.includes('Your turn')) current = p;
        }
        assert.ok(current, 'Expected an active player');
        const active = guestApp(current);
        const missPlacement = recovery && !caughtUp && current === host;
        if (missPlacement) {
          await background(guest, true);
          await host.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
        }
        await active.locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
        if (missPlacement) {
          await active.getByText(road).first().waitFor();
          assert.ok(
            await guestApp(guest)
              .getByText(/turn: Initial Settlement/i)
              .isVisible(),
          );
          assert.equal(await guestApp(guest).getByText(road).count(), 0);
          await background(guest, false);
          await guest.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor();
          caughtUp = true;
          console.log('Guest rejoined during the host turn after missing a settlement placement.');
        }
        await Promise.all(group.map((p) => guestApp(p).getByText(road).first().waitFor({ timeout: 7500 })));
        await active.locator('line[stroke=transparent][style*="pointer"]').first().dispatchEvent('click');
        await Promise.all(
          group.map((p) => guestApp(p).getByText(road).first().waitFor({ state: 'hidden', timeout: 7500 })),
        );
        if (i === 0 && recovery) await recoverTable(host, guest, process.argv.includes('--sound'), stale);
        // While hovering, the app can render a translucent preview piece.
        // The final board has no preview and must agree at every position.
      }
      if (recovery) assert.ok(caughtUp);
      const layouts = await Promise.all(
        group.map((p) =>
          guestApp(p)
            .locator('g.settlement-piece')
            .evaluateAll((ps) => [...new Set(ps.map((piece) => piece.getAttribute('transform')))].sort()),
        ),
      );
      assert.equal(layouts[0].length, group.length * 2);
      for (const positions of layouts) assert.deepEqual(positions, layouts[0]);
      console.log('All', group.length * 4, 'opening placements reached every connected browser.');
      await checkRoll(group);
      if (recovery) await resumeAfterRoll(host, guest);
    }
  }
  if (partner && !actions) {
    await open(host, 'catan-web');
    await host.locator('[data-role=local]').click();
    const shared = guestApp(host);
    await shared.getByRole('button', { name: '6', exact: true }).click();
    await shared.getByRole('button', { name: 'Start Game', exact: true }).click();
    await shared.getByText('Player 6', { exact: true }).first().waitFor();
    console.log('Opened a six-player shared game offline.');
    for (let i = 0; i < 12; i++) {
      await shared.locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
      await shared.locator('line[stroke=transparent][style*="pointer"]').first().dispatchEvent('click');
      const reveal = shared.getByRole('button', { name: /show cards/i });
      if (await reveal.isVisible()) await reveal.click();
    }
    await checkRoll([host]);
    await checkSharedPass(host);
    if (recovery) await resumeShared(host);
  }
  assert.deepEqual(errors, []);
} catch (err) {
  for (const p of phones) {
    if (recovery)
      console.log(await p.evaluate(() => localStorage.getItem('offline-games.wifi.events')).catch(() => ''));
    for (const frame of p.frames())
      console.log(
        (
          await frame
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(0, 470),
      );
  }
  console.log(errors);
  throw err;
} finally {
  proxy.closeAllConnections();
  proxy.close();
  await chrome.close();
  await safari.close();
}
