/** The fixture only puts two ships in sight. From Resume, use the real host and player controls. */
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright-core';
import { action, observe, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { viewport } from './belt-foundry-viewport';

const server = await site('dev');
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];

async function play(p: Page, mode: 'warp' | 'colony', width: number, height: number, edge: number) {
  const tag = mode + '-' + width;
  await launch(p, origin, errors, true);
  const key = (k: string) => tap(p, k);
  const snap = (name: string) => shot(p, tag + '-' + name);
  const log = () => p.evaluate(() => window.beltTable.applied.map(a => [a.type,a.ok]));
  const state = () => p.evaluate(() => {
    const { combat, route } = window.watchBelt.ship!;
    const plan = (stops: typeof route = []) => stops.map(({kind,x,y,heading,target}) => [kind,x,y,heading,target]);
    return { route: plan(route), paused: plan(combat?.paused?.route), attack: combat?.attack };
  });
  const check = async (name: string, ...keys: string[]) => {
    await snap(name);
    for (const k of keys) {
      const el = p.locator('[data-do="' + k + '"]:visible');
      assert.equal(await el.count(), 1, tag + ' ' + name + ' duplicate or missing ' + k);
      assert(await el.evaluate((b, edge) => {
        const r = b.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= edge && r.right <= innerWidth-edge &&
          r.bottom <= innerHeight-(edge ? 21 : 0) && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }, edge), tag + ' ' + name + ' ' + k);
    }
  };
  const reopen = async () => {
    await key('slots');
    await key('slot:0');
    await p.locator('canvas[data-surface=map]').waitFor({timeout:60000});
    await key('resume');
    await p.locator('.holding .hold').waitFor({state:'hidden'});
    await p.waitForFunction(() => !!window.watchBelt.ship);
  };
  try {
    await key('solo');
    if (mode === 'colony') await key('mode:colony');
    await key('rivals:1');
    await p.locator('[name=seed]').fill('7');
    await key('start');
    await p.locator('canvas[data-surface=map]').waitFor({timeout:60000});
    if (await action(p,'close').isVisible()) await key('close');
    await key('menu'); await key('exit'); await action(p,'slots').waitFor();
    await p.evaluate(async path => (await import(path) as typeof import('../tests/belt-foundry-ui-battle'))
      .saveBattle({shielded:true,guns:['beam'],steer:true}), '/tests/belt-foundry-ui-battle.ts');
    await p.reload();
    await p.locator('.bf .menu-bg').waitFor();
    await observe(p);
    await p.evaluate(path => import(path), '/tests/belt-foundry-ui-table.ts');
    const cdp = p.context().browser()?.browserType() === chromium ? await p.context().newCDPSession(p) : undefined;
    await viewport(p, cdp, width, height, edge);
    await reopen();
    await p.waitForFunction(() => !!window.watchBelt.rival);
    await key('center');
    const move = async (x:number,y:number) => {
      await key('move');
      await p.touchscreen.tap(Math.round(width*x),Math.round(height*y));
      await action(p, 'move').waitFor();
    };
    await move(.28,.54);
    await p.waitForFunction(() => window.watchBelt.ship!.route[0]?.kind === 'move');
    const initial = (await state()).route;
    await key('takeAim');
    await p.waitForFunction(() => !!window.watchBelt.rival && window.watchBelt.rival.px > 13);
    const enemy = await p.evaluate(() => window.watchBelt.rival!);
    const goal = enemy.rooms.find(r => r.type === 'reactor' && r.x>95 && r.x<width-95 && r.y>85 && r.y<height-90);
    assert(goal, 'reactor in reach');
    await p.touchscreen.tap(goal.x,goal.y);
    await action(p,'endAttack').waitFor();
    const chase = await state();
    assert.equal(chase.attack?.helm,'pursue');
    assert.equal(chase.attack?.ship,enemy.id);
    assert.equal(chase.attack?.module,goal.id);
    assert.deepEqual(chase.paused,initial);
    assert(!await action(p,'resumeRoute').isVisible());
    await check('pursuing','move','stop','endAttack');
    await move(.60,.49);
    await action(p,'pursue').waitFor();
    const manual = await state();
    assert.deepEqual(manual.attack,{...chase.attack,helm:'manual'});
    assert.deepEqual(manual.paused,initial);
    assert.equal(manual.route[0][0],'move');
    await check('manual','pursue','endAttack','stop','move');
    await key('stop'); await key('no');
    assert.deepEqual(await state(),manual);
    await key('pursue');
    await p.waitForFunction(() => window.watchBelt.ship!.combat?.attack?.helm === 'pursue');
    await key('endAttack');
    await action(p,'resumeRoute').waitFor();
    assert.equal((await state()).attack,undefined);
    assert.deepEqual((await state()).paused,initial);
    await check('paused','resumeRoute','route');
    await key('route');
    await p.locator('.paused-plan').waitFor();
    await check('plan','resumeRoute','stop');
    await key('close');
    await key('menu'); await key('exit'); await reopen();
    assert.deepEqual((await state()).paused,initial);
    await key('resumeRoute');
    await p.waitForFunction(() => !window.watchBelt.ship!.combat?.paused);
    assert.deepEqual((await state()).route,initial);
    assert.deepEqual(await log(),['move','attack','move','pursue','endAttack','resumeRoute'].map(t=>[t,true]));
    await check('resumed','stop','move');
    console.log(tag, 'PASS', JSON.stringify(await log()), JSON.stringify(initial));
  } catch(e) {
    await snap('error');
    console.error(tag, String(e).slice(0,350), (await p.locator('.bf').innerText()).slice(0,230));
    console.error(JSON.stringify(await log().catch(()=>[])), JSON.stringify(await state().catch(()=>({}))).slice(0,470));
    throw e;
  }
}
try {
  for (const [engine,width,height,edge] of [[webkit,568,320,0],[chromium,740,360,24],[webkit,844,390,47]] as const) {
    if (process.env.WIDTH && width !== +process.env.WIDTH) continue;
    const b = await engine.launch();
    try {
      for (const mode of ['warp','colony'] as const) {
        if (process.env.MODE && mode !== process.env.MODE) continue;
        const page = await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'});
        try { await play(page,mode,width,height,edge); } finally { await page.close(); }
      }
    } finally { await b.close(); }
    if (process.argv.includes('--narrow')) break;
  }
  assert.deepEqual(errors,[]);
} finally { await server.close(); }
