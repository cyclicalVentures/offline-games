/** Run on the signed parent with --baseline, then on the candidate. Only
 * player taps in fresh solo games. No edits to IndexedDB or the host. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { viewport, flaws } from './belt-foundry-viewport';

const baseline = process.argv.includes('--baseline');
const flightOnly = process.argv.includes('--flight');
const builder = process.argv.includes('--builder');
const jobs = process.argv.includes('--jobs');
const freight = process.argv.includes('--freight-draft');
const errors: string[] = [];
const server = await site('dev');

async function session(p: Page, width: number, height: number, notch: number, mode: 'warp' | 'colony') {
  const tag = mode + '-' + width;
  await launch(p, server.resolvedUrls!.local[0], errors);
  if (builder || jobs || freight) await observe(p);
  const cdp = p.context().browser()?.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
  let area = await viewport(p, cdp, width, height, notch);
  const record = async (name: string, primary = '') => {
    await p.waitForTimeout(120);
    await shot(p, tag + '-' + name);
    const issues = await flaws(p, area, primary);
    const unnamed = await p.locator('.bf button:visible:not([inert] *)').evaluateAll(buttons =>
      buttons.filter(b => !b.getAttribute('aria-label') && !b.textContent?.trim()).map(b => b.getAttribute('data-do')));
    if (issues.length || unnamed.length) console.log(tag, name, issues, unnamed);
    if (!baseline) errors.push(...issues.map(m => tag + ' ' + name + ' ' + m), ...unnamed.map(m => tag + ' unnamed ' + m));
    assert.equal(await p.locator('.bf select').count(), 0);
  };
  let taps = 0;
  const key = async (k: string, inside = '') => { await tap(p, k, inside); taps++; };
  const reopen = async () => {
    await key('menu');
    await key('exit');
    await key('slots');
    await key('slot:0');
    await p.locator('canvas[data-surface=map]').waitFor();
    await key('resume');
    await p.locator('.holding .hold').waitFor({ state: 'hidden' });
  };
  const choice = async (name: string, value: string) => {
    if (baseline) {
      await key('pick:' + name);
      await p.locator('.picker [data-value="' + value + '"]').tap();
      taps++;
    } else {
      const k = 'option:' + name + ':' + value;
      await key(k);
      assert.equal(await action(p, k).getAttribute('aria-pressed'), 'true');
    }
  };
  const count = (flow: string) => { console.log(tag, flow, taps); taps = 0; };
  try {
    if (baseline && !flightOnly && !builder && !jobs && !freight) await record('home');
    await key('solo');
    if (mode === 'colony') await key('mode:colony');
    await key('rivals:0');
    await p.locator('[name=seed]').fill('7');
    await key('start');
    await p.locator('canvas[data-surface=map]').waitFor();
    if (mode === 'colony' && await action(p, 'close').isVisible()) await key('close');
    count('home to map');
    if (freight) {
      const colony = mode === 'colony';
      const wire = colony ? 'option:transferGood:wire' : 'cargoItem:wire';
      const amount = colony ? 'transferQty' : 'amount';
      const depot = colony ? 'option:transferWith:station:1' : 'option:peer:depot:1';
      const ids = await p.evaluate(() => Object.fromEntries(Object.entries(window.watchBelt.view.ships)
        .filter(([, h]) => h.own).map(([id, h]) => [h.name, +id])));
      const route = 'planFreight:' + ids.Courier + ':wire';
      const enter = async (name: string, digit: number) => {
        await key('digits:' + name);
        await key('digit:' + digit, '.number-pad');
        await key('acceptDigits');
        assert.equal(await action(p, 'digits:' + name).inputValue(), String(digit));
      };
      const state = () => p.evaluate(() => {
        const v = window.watchBelt.view;
        return { transfers: Object.keys(v.me.transfers), jobs: Object.values(v.ships).flatMap(h =>
          h.own ? (h.automation?.jobs ?? []).map(j => ({ ship: h.name, plan: j.plan })) : []) };
      });
      await key('transfer', '.orders');
      await key(depot);
      await key(wire);
      await enter(amount, 5);
      await record('transfer-draft', baseline ? '' : route);
      const initial = await state();
      assert.deepEqual(initial, { transfers: [], jobs: [] });
      taps = 0;
      if (baseline) {
        await key(colony ? 'leaveMarket' : 'close');
        await key('switchShip:' + ids.Courier);
        await key('automation');
        if (await action(p, 'autoType:freight').getAttribute('aria-pressed') !== 'true') await key('autoType:freight');
        await key('option:autoGood:wire');
        await key('option:autoFrom:s' + ids.Prospector);
        if (await action(p, 'option:autoTo:d1').getAttribute('aria-pressed') !== 'true') await key('option:autoTo:d1');
        await record('freight-settings', 'auto:details');
        await key('auto:details');
        await enter('autoReserve', 9);
        await enter('autoMin', 5);
      } else {
        const group = p.locator('.split-action').filter({ has: action(p, route) });
        assert.deepEqual(await group.locator('button').evaluateAll(btns => btns.map(b => b.getAttribute('data-do'))), ['sendTransfer', route]);
        assert.match(await action(p, route).getAttribute('aria-label') ?? '', /freight.*Courier/i);
        const [primary, attached] = await group.locator('button').evaluateAll(b => b.map(x => x.getBoundingClientRect().width));
        assert.ok(attached >= 44 && primary > attached);
        assert.ok(await action(p, 'sendTransfer').isDisabled());
        await key(route);
      }
      assert.equal(taps, baseline ? 13 : 1);
      count('prepared transfer to equivalent recurring freight review');
      assert.equal(await p.locator('.auto-console header strong').innerText(), 'Courier');
      assert.match(await p.locator('.auto-subject').innerText(), /Wire · Prospector → Depot 2/);
      assert.equal(await action(p, 'digits:autoReserve').inputValue(), '9');
      assert.equal(await action(p, 'digits:autoMin').inputValue(), '5');
      await record('freight-review', 'auto:submit');
      assert.deepEqual(await state(), initial);
      if (!baseline) {
        await key('leaveMarket');
        assert.equal(await action(p, wire).getAttribute('aria-pressed'), 'true');
        assert.equal(await action(p, depot).getAttribute('aria-pressed'), 'true');
        assert.equal(await action(p, 'digits:' + amount).inputValue(), '5');
        assert.deepEqual(await state(), initial);
        await key(route);
      }
      await key('auto:submit');
      await action(p, 'auto:pause:1').waitFor();
      const queued = (await state()).jobs;
      assert.deepEqual(queued, [{ ship: 'Courier', plan: {
        kind: 'freight', good: 'wire', from: { ship: ids.Prospector }, to: { station: 1 }, minStock: 9, minCargo: 5,
      } }]);
      await record('freight-queued', 'auto:pause:1');
      if (!baseline) {
        await key('auto:pause:1');
        await action(p, 'auto:resume:1').waitFor();
        if (width === 568) {
          await key('leaveMarket');
          assert.equal(await p.evaluate(() => window.watchBelt.ship?.name), 'Prospector');
          await key(colony ? 'leaveMarket' : 'close');
          await reopen();
          assert.deepEqual((await state()).jobs, queued);
          if (await action(p, 'switchShip:' + ids.Courier).isVisible()) await key('switchShip:' + ids.Courier);
          await key('automation');
          await record('freight-resumed', 'auto:resume:1');
        }
        await key('auto:cancel:1');
        await key('yes', '.ask');
        await action(p, 'auto:submit').waitFor();
        await key('leaveMarket');
        if (width !== 568) assert.equal(await p.evaluate(() => window.watchBelt.ship?.name), 'Prospector');
        assert.deepEqual((await state()).jobs, []);
      }
      return;
    }
    if (jobs) {
      await key('automation');
      await key('auto:submit');
      await action(p, 'auto:pause:1').waitFor();
      await key('auto:add');
      await key('autoType:freight');
      await record('freight', 'auto:submit');
      await key('auto:submit');
      await action(p, 'auto:pause:2').waitFor();
      await key('leaveMarket');
      taps = 0;
      await key('automation');
      await record('jobs', 'auto:job:2');
      if (baseline) await key('auto:job:2');
      else {
        const group = p.locator('.auto-console .split-action').filter({ has: action(p, 'auto:job:2') });
        assert.deepEqual(await group.locator('button').evaluateAll(b => b.map(x => x.getAttribute('data-do'))),
          ['auto:job:2', 'auto:pause:2', 'auto:cancel:2']);
        assert.match(await action(p, 'auto:pause:2').getAttribute('aria-label') ?? '', /Pause.*Haul Steel/);
      }
      await key('auto:pause:2');
      await action(p, 'auto:resume:2').waitFor();
      count('map to pause second job');
      await key('auto:resume:2');
      await key('auto:pause:2');
      await key('auto:cancel:2');
      await key('no', '.ask');
      await action(p, 'auto:resume:2').waitFor();
      if (!baseline) await key('auto:job:2');
      await record('job-detail', 'auto:resume:2');
      if (!baseline && width === 568) {
        area = await viewport(p, cdp, 320, 568, 0);
        await record('job-upright', 'auto:resume:2');
        await key('auto:up:2');
        await p.locator('.auto-rank', { hasText: 'Priority 1 of 2' }).waitFor();
        await key('auto:down:2');
        await p.locator('.auto-rank', { hasText: 'Priority 2 of 2' }).waitFor();
        area = await viewport(p, cdp, width, height, notch);
        await action(p, 'auto:resume:2').waitFor();
      }
      await key('leaveMarket');
      await reopen();
      taps = 0;
      await key('automation');
      if (baseline) await key('auto:job:2');
      await action(p, 'auto:resume:2').waitFor();
      await record('jobs-restored', 'auto:cancel:2');
      await key('auto:cancel:2');
      await key('yes', '.ask');
      await action(p, 'auto:job:2').waitFor({ state: 'hidden' });
      assert.ok(await action(p, 'auto:job:1').isVisible());
      count('map to remove second job including confirmation');
      return;
    }
    if (builder) {
      const funds = () => p.evaluate(() => window.watchBelt.view.me.cash);
      const cash = await funds();
      await key('build', '.orders');
      await record('refit', 'leaveGrid');
      await key('select');
      if (!baseline) assert.equal(await p.locator('.drydock [data-do=select]').count(), 1);
      await record('group');
      await key('select');
      if (!baseline) {
        await key('category:Industry');
        await key('partInfo:fab1');
        await key('use:fab1');
        await record('placement', 'place');
        assert.equal(await p.locator('.drydock footer .split-action [data-do=rotate]').count(), 1);
        await key('rotate');
        await key('clearTool');
      }
      await key('leaveGrid');
      await key('newShip');
      await key('designs');
      await key('example:miner');
      await record('miner', 'apply');
      taps = 0;
      if (baseline) {
        await key('apply');
        await key('buyMissing');
      } else await key('quoteParts:core');
      const sheet = p.locator('.sheet');
      await sheet.locator('h2', { hasText: 'Placement core' }).waitFor();
      count('miner draft to core quote');
      await record('quote', 'confirmParts');
      await key('close');
      if (baseline) await key('close');
      assert.equal(await funds(), cash);
      assert.equal(await sheet.count(), 0);
      await key('materials');
      await sheet.locator('[data-part=whole]').waitFor();
      await key('partsScope:core');
      await sheet.locator('[data-part=core]').waitFor();
      await record('bill', 'buyMissing');
      await key('close');
      if (!baseline) {
        await key('quoteParts:core');
        await key('pickupParts:1');
        assert.equal(await funds(), cash);
        assert.match(await sheet.locator('[data-good=motor]').innerText(), /4\/4/);
        if (width === 568) {
          await key('confirmParts');
          await sheet.locator('.parts-result').waitFor();
          assert.ok(await funds() < cash);
          assert.equal(await action(p, 'buyMissing').isVisible(), false);
          await record('receipt');
        }
      }
      return;
    }
    if (!baseline && flightOnly) {
      const eye = p.getByRole('button', { name: 'Ranges and sight' });
      assert.equal(await eye.count(), 1);
      assert.equal(await eye.getAttribute('aria-pressed'), 'false');
      for (const actions of [['move', 'route', 'stop'], ['transfer', 'cargo', 'collect']]) {
        const group = p.locator('.orders .split-action').filter({ has: action(p, actions[0]) });
        assert.deepEqual(await group.locator('button').evaluateAll(items =>
          items.map(item => item.getAttribute('data-do'))), actions);
        const [primary, ...attached] = await group.locator('button').evaluateAll(items =>
          items.map(item => item.getBoundingClientRect().width));
        assert.ok(attached.every(width => width >= 44 && width < primary));
      }
      await record('map', 'move');
      await key('route');
      await record('route', 'queueMove');
      await key('queueMove');
      await p.locator('.orders [data-do=queue].active').waitFor();
      await key('cancel');
    }
    if (baseline) await record('map', 'move');
    await key('coverage');
    await key('coverage');
    taps = 0;
    if (baseline) await key('resources', '.hud');
    await key('resource:steel', baseline ? '.inventory' : '.stores');
    await p.locator('.inventory .detail').waitFor();
    count('map to steel detail');
    await record('steel', 'leaveMarket');
    if (flightOnly) {
      await key('leaveMarket');
      await key('systems');
      await record('systems');
      assert.equal(await p.locator('.sheet [data-do=coverage]').count(), 0);
      await key('close');
      await key('cargo', '.orders');
      await record('cargo');
      await key('close');
      await key('transfer', '.orders');
      await record('transfer');
      return;
    }
    await key('leaveMarket');
    taps = 0;
    await key('resources', '.hud');
    if (!baseline) {
      await record('inventory');
      assert.equal(await p.locator('.resource-line .split-action:has([data-do="trade:buy:wire"]) button').count(), 3);
    }
    await key('trade:buy:wire');
    await choice('kind', 'limit');
    count('map to limit buy');
    await record('ticket');
    if (!baseline) {
      await choice('buyTo', 'depot');
      await key('review');
      assert.ok(await action(p, 'submit').isVisible());
      await key('edit');
    }
    await key('market:book');
    await key('leaveMarket');
    await key('transfer', '.orders');
    await record('transfer');
    if (mode === 'colony') {
      taps = 1;
      await choice('transferGood', 'wire');
      count('map to wire transfer');
      await key('floor:colony');
      await key('offer:wafer:bids');
      await record('colony');
      await key('leaveMarket');
    } else {
      if (!baseline) {
        await key('cargoItem:wire');
        assert.equal(await action(p, 'cargoItem:wire').getAttribute('aria-pressed'), 'true');
        await p.locator('[data-options=peer] button', { hasText: 'Courier' }).tap();
        assert.equal(await action(p, 'sendTransfer').isEnabled(), true);
        await record('courier', 'sendTransfer');
        await key('sendTransfer');
        await p.locator('.haul-progress, .haul-complete').first().waitFor();
      }
      await key('close');
    }
    if (!baseline) return;
    await key('build', '.orders');
    await record('builder', 'leaveGrid');
    await key('materials');
    await record('materials');
    await key('close');
    await key('leaveGrid');
    if (await action(p, 'automation').isVisible()) {
      await key('automation');
      await record('automation');
      await key('leaveMarket');
    }
    taps = 0;
    await key('pause', '.hud');
    await record('pause');
    await key('resume');
    count('pause and return');
    await key('menu');
    await key('exit');
    await action(p, 'slots').waitFor();
    taps = 0;
    await key('slots');
    await key('slot:0');
    await p.locator('canvas[data-surface=map]').waitFor();
    await key('resume');
    await p.locator('.holding .hold').waitFor({ state: 'hidden' });
    count('reopen solo');
    await record('resumed');
    await key('menu');
    await key('concede');
    await key('yes');
    await p.locator('.outcome').waitFor();
    await record('result');
    await key('seeMap');
    await record('final', 'result');
  } catch (error) {
    await shot(p, tag + '-failure');
    console.error(tag, (await p.locator('.bf').innerText()).slice(0, 700));
    throw error;
  }
}
try {
  for (const [engine, sizes] of [[webkit, [[844, 390, 47], [568, 320, 0]]], [chromium, [[740, 360, 24]]]] as const) {
    const browser = await engine.launch();
    try {
      for (const [width, height, notch] of sizes) for (const mode of ['warp', 'colony'] as const) {
        if (process.argv.includes('--narrow') && width !== 568) continue;
        const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
        try { await session(p, width, height, notch, mode); } finally { await p.close(); }
      }
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
} finally { await server.close(); }
