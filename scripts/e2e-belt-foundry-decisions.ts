import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { newMatch } from '../src/games/belt-foundry/core/match';
import { perform } from '../src/games/belt-foundry/core/orders';
import { problems, tallyProblems } from '../src/games/belt-foundry/core/audit';
import type { GameMode } from '../src/games/belt-foundry/shared';
import { along, shipAt, waiting, serve } from '../tests/belt-foundry/colony/people-ships';
import { pass } from '../tests/belt-foundry/colony/fixture';
import { action, tap } from './belt-foundry-input';
import { NAMES, phones } from './belt-foundry-party';
import { shot, site } from './belt-foundry-play';
import { beginWith } from './belt-foundry-trip';
import { viewport } from './belt-foundry-viewport';

const mode: GameMode = process.argv.includes('--colony') ? 'colony' : 'warp';
const state = newMatch({ match: 'attention', mode, seed: 7, minutes: 30,
  players: NAMES.slice(0, 2).map(name => ({ name, human: true })) });
if (state.colony) state.tick = 7200;
const ids = [0, 1].map(seat => {
  const hull = shipAt(state, seat, along(['command', 'quarters', 'automationCore', 'reactor',
    'reactor', 'largeStorage', ...(mode === 'warp' ? ['warpGnc' as const] : ['oxygen' as const, 'cabin' as const])]),
    mode === 'warp' ? {} : { food: 20, water: 20 }, seat);
  hull.name = seat ? 'Northwind' : 'Swift & Sure';
  const ship = hull.id;
  if (state.colony) {
    serve(state, hull);
    waiting(state, 2, seat);
    assert(perform(state, seat, {type:'board', ship, count:2}).ok);
  } else hull.parts.find(m => m.type === 'warpGnc')!.on = false;
  assert(perform(state, seat, { type:'automate', ship, plan:{ kind:'mine', region:0, ore:'iron', to:null }}).ok);
  return ship;
});
pass(state, 200);
assert.deepEqual([...problems(state),...tallyProblems(state)],[]);
const server=await site('dev'), errors:string[]=[];
const seats=await phones(2,errors,['chromium','webkit']);
const [host,guest]=seats.map(s=>s.page);
const both=(run:(p:Page,i:number)=>Promise<void>)=>Promise.all([host,guest].map(run));
try {
  await beginWith(host,guest,server.resolvedUrls!.local[0],state);
  await both(async(p,i)=>{
    const prefix=mode+(i?'-guest':'-host');
    const cdp=i?undefined:await p.context().newCDPSession(p);
    const land=()=>i?viewport(p,cdp,874,402,62):viewport(p,cdp,568,320,0);
    await land();
    if (await action(p,'close').isVisible()) await tap(p,'close');
    const id=ids[i], name=i?'Northwind':'Swift & Sure';
    await p.waitForFunction(()=>!!window.beltTable.state&&!window.beltTable.state.pause);
    const tab=p.locator('.ship-tabs [data-ship="'+id+'"]');
    await p.locator('.ship-tabs [data-ship="'+id+'"][data-attention]').waitFor({timeout:18000});
    assert.match(await tab.getAttribute('title') ?? '', /Needs a working drill/);
    assert.equal(await p.locator('.ship-tabs [data-attention]').count(),1);
    await tab.scrollIntoViewIfNeeded();
    await shot(p,prefix+'-attention');
    const key=(k:string)=>tap(p,k);
    await key('alerts');
    const sheet=p.locator('.sheet');
    const job=sheet.locator('button.check-work',{hasText:'Needs a working drill'});
    await job.waitFor();
    assert((await job.innerText()).includes(name));
    assert.equal(await job.count(),1);
    assert((await job.boundingBox())!.height>=44);
    await shot(p,prefix+'-alerts');
    await job.tap();
    await p.locator('.auto-reading',{hasText:'Needs a working drill'}).waitFor();
    assert.equal(await p.locator('.auto-console header strong').innerText(),name);
    await shot(p,prefix+'-job');
    await viewport(p,cdp,i?402:360,i?874:800,i?62:24);
    await shot(p,prefix+'-portrait');
    await key('auto:pause:1');
    await action(p,'auto:resume:1').waitFor();
    await land();
    await key('leaveMarket');
    if(await action(p,'close').isVisible())await key('close');
    await p.locator('.ship-tabs [data-ship="'+id+'"][data-attention]').waitFor({state:'detached'});
    await key('race');
    const k=mode==='warp'?'checkWarp:':'reviewFare:';
    const jump=sheet.locator('[data-do^="'+k+id+'"]');
    await jump.waitFor();
    await shot(p,prefix+'-standings');
    await jump.scrollIntoViewIfNeeded();
    await shot(p,prefix+'-goal');
    await jump.tap();
    if(mode==='warp')await sheet.locator('h2',{hasText:'Warp GNC'}).waitFor();
    else await p.locator('.manifest-pane').waitFor();
    await shot(p,prefix+'-review');
    console.log(prefix,'2 taps to exact job, 1 pause clears, 2 taps to goal context');
  });
  const calls=await host.evaluate(()=>window.beltTable.applied);
  console.log('Applications',JSON.stringify(calls.map(c=>[c.seat,c.command])));
  assert.equal(calls.length,2);
  assert(calls.every(c=>c.ok && c.command.type==='automationJob' && c.command.action==='pause' && c.command.ship===ids[c.seat]));
  assert.deepEqual(errors,[]);
} catch(e){
  await both(async (p,i)=>{
    await shot(p, mode+'-error-'+i).catch(()=>{});
    console.log(i, (await p.locator('body').innerText().catch(()=> 'closed')).slice(-520));
  });
  throw e;
} finally {
  await Promise.all(seats.map(s=>s.browser.close()));
  await server.close();
}
