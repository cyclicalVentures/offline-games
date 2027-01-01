/** Run with tsx, optionally --webkit, --colony. --mining requires the split Mine controls. */
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { action, grid, middle, observe, pieces, reveal, tap } from './belt-foundry-input';
import { launch, shot, site } from './belt-foundry-play';
import { fingers, wait } from './belt-foundry-touch';
import { viewport } from './belt-foundry-viewport';

const engine = process.argv.includes('--webkit') ? webkit : chromium;
const mode = process.argv.includes('--colony') ? 'colony' : 'warp';
const [width, height, edge] = process.argv.includes('--wide') ? [844, 390, 47] :
  engine === webkit ? [568, 320, 0] : [740, 360, 24];
const server = await site('dev');
const browser = await engine.launch();
const p = await browser.newPage({ viewport: {width, height}, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const tag = engine.name() + '-' + mode;
const errors: string[] = [];
const hand = await fingers(p);
const key = (k: string) => tap(p, k);
const snap = (name: string) => shot(p, tag + '-' + name);
const log = () => p.evaluate(() => window.beltTable.applied.map(a => ({ ...a.command, ok: a.ok })));
// Mining continuously updates the intercept coordinates and heading. The rock
// identity and slot are the order. Fixed moves retain their full pose.
const plan = () => p.evaluate(() => window.watchBelt.ship!.route.map(w =>
  w.kind === 'move' ? [w.kind,w.x,w.y,w.heading] : [w.kind,w.target,w.module]));
const wheel = p.locator('.shortcut-wheel');
const cell = (action: string) => p.locator('[data-shortcut="' + action + '"]');
const canvas = async () => p.locator('canvas[data-surface=map]').waitFor({timeout: 60000});
const cdp = engine === chromium ? await p.context().newCDPSession(p) : undefined;
async function watch() {
  await observe(p);
  await p.evaluate(path => import(path), '/tests/belt-foundry-ui-table.ts');
  await viewport(p, cdp, width, height, edge);
}
async function open(k: string) {
  assert.equal(await action(p,k).evaluate(b => getComputedStyle(b).touchAction),'none',k);
  await hand.down(await middle(action(p,k)));
  await wheel.waitFor();
  assert(await wheel.locator('span').evaluateAll((cells, edge) => cells.every(c => {
    const r = c.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.x >= edge && r.right <= innerWidth - edge &&
      r.y >= 44 && r.bottom <= innerHeight - (edge ? 21 : 0);
  }),edge));
}
async function release(k: string) {
  await hand.slide(await middle(cell(k)));
  await p.locator('.selected[data-shortcut="' + k + '"]').waitFor();
  await snap(k.replace(':','-'));
  await hand.up(); // includes the browser's compatibility click if it sends one
  assert.equal(await wheel.count(),0);
}
async function selectRock(exclude: number[]) {
  const { x, y, id } = await p.evaluate(skip => {
    const b = window.watchBelt, s = b.ship!;
    const far = (r: {x:number; y:number}) => Math.hypot(s.x-r.x, s.y-r.y);
    const [id, rock] = Object.entries(b.view.rocks)
      .filter(([k, r]) => r.kind === 'asteroid' && !skip.includes(+k) && r.ores.length)
      .sort(([,a],[,b]) => far(b) - far(a))[0];
    b.lookAtPlace(rock, 4);
    return { ...b.place(rock), id: +id };
  },exclude);
  await p.touchscreen.tap(x,y);
  await action(p,'mine:first').waitFor();
  return id;
}

async function cancellations(origin: string, choice: string) {
  const opening = await plan();
  const commands = await log();
  for (const cancel of ['outside','pointercancel','pinch','blur','reflow']) {
    await open(origin);
    await hand.slide(await middle(cell(choice)));
    await p.locator('.selected[data-shortcut="' + choice + '"]').waitFor();
    if (cancel === 'pointercancel') await hand.lose();
    else {
      if (cancel === 'outside') await hand.slide({x:34, y:65});
      if (cancel === 'pinch') await hand.join({x:140, y:150});
      if (cancel === 'blur') await p.evaluate(() => window.dispatchEvent(new Event('blur')));
      if (cancel === 'reflow') {
        await action(p,origin).evaluate(b => b.style.translate = '-12px');
        await wheel.waitFor({state:'detached'});
        await action(p,origin).evaluate(b => b.style.translate = '');
      }
      await hand.up();
    }
    assert.equal(await wheel.count(),0,cancel);
    assert.deepEqual(await log(),commands,cancel);
    assert.deepEqual(await plan(),opening,cancel);
    assert(await action(p,origin).isVisible());
    console.log(tag, cancel, 'no commands');
  }
}

async function mining() {
  const pilot = Number(await p.locator('.ship-tabs [aria-current=true]').getAttribute('data-ship'));
  const opening = await plan();
  assert.equal(opening[0][0], 'mine');
  const first = await selectRock([Number(opening[0][1])]);
  await cancellations('mine','mine:first');
  await open('mine');
  await release('mine:first');
  await p.waitForFunction(() => window.watchBelt.ship!.route.length >= 2);
  const inserted = await plan();
  assert.deepEqual(inserted[0].slice(0,2), ['mine',first]);
  assert.deepEqual(inserted.slice(1), opening);
  const [order] = await log();
  assert.deepEqual(await log(),[{type:'mine',ship:pilot,rock:first,queue:'first',ok:true}]);
  const last = await selectRock([first,Number(opening[0][1])]);
  await open('mine');
  await release('mine:last');
  await p.waitForFunction(() => window.watchBelt.ship!.route.length >= 3);
  const appended = await plan();
  assert.deepEqual(appended.slice(0,-1),inserted);
  assert.deepEqual(appended.at(-1)!.slice(0,2),['mine',last]);
  assert.deepEqual(await log(),[order,{type:'mine',ship:pilot,rock:last,queue:true,ok:true}]);
  console.log(tag,'first and last',await log(),appended);
  // Touch engines can omit a click after a drag. A real mouse drag in the same
  // browser also exercises the click delivered after lostpointercapture.
  for (const end of ['first','last']) {
    const prior = await log(), route = await plan();
    const rock = await selectRock(end === 'first' ? [first,last] : [Number(route[0][1]),last]);
    const button = await middle(action(p,'mine'));
    await p.evaluate(() => document.body.dataset.events = '');
    await p.mouse.move(button.x, button.y);
    await p.mouse.down();
    await wheel.waitFor();
    const dest = await middle(cell('mine:'+end));
    await p.mouse.move(dest.x,dest.y,{steps:6});
    await p.mouse.up();
    await wait(350);
    const events = await p.evaluate(() => document.body.dataset.events);
    console.log(tag,'captured',end,events);
    assert.match(events!, /lostpointercapture click/);
    assert.deepEqual(await log(),[...prior,{type:'mine',ship:pilot,rock,queue:end === 'first' ? 'first' : true,ok:true}]);
    const result = await plan();
    assert.deepEqual(result.slice(end === 'first' ? 1 : 0, end === 'first' ? undefined : -1),route);
    assert.deepEqual(result.at(end === 'first' ? 0 : -1)!.slice(0,2),['mine',rock]);
  }
}

async function shortcuts() {
  const before = await log();
  const [pilot, other] = await p.locator('.ship-tabs button').evaluateAll(bs => bs.map(b => b.getAttribute('data-ship')!));
  await open('move');
  await hand.slide(await middle(cell('queueMove')));
  await action(p,'switchShip:' + other).press('Enter');
  await hand.up();
  assert.equal(await wheel.count(),0);
  await key('switchShip:' + pilot);
  await open('build');
  await hand.lose();
  await key('alerts'); await key('close');
  await key('move'); await key('cancel');
  await key('transfer'); await key(mode === 'colony' ? 'leaveMarket' : 'close');
  await key('build'); await key('leaveGrid');
  for (const k of ['Enter','Space']) {
    await action(p,'move').press(k);
    await key('cancel');
  }
  assert.deepEqual(await log(),before);
  await open('move');
  await release('queueMove');
  assert.equal(await p.evaluate(() => window.watchBelt.queue),true);
  await p.touchscreen.tap(width*.44,height*.52);
  await p.waitForFunction(() => window.beltTable.applied.at(-1)?.type === 'move');
  const move = (await log()).slice(before.length);
  assert.equal(move.length,1);
  assert(move[0].ok && move[0].type === 'move' && move[0].queue);
  await key('cancel');
  await open('transfer'); await release('cargo'); await key('close');
  await open('build'); await release('build');
  const base = await pieces(p);
  await reveal(p,'category:Structure');
  await key('part:corridor');
  if (await action(p,'outGrid').isVisible()) await key('outGrid');
  else await p.keyboard.press('-');
  const from = () => grid(p,-4,-3), to = () => grid(p,0,-3);
  await hand.drag(await from(),await to());
  assert.deepEqual(await pieces(p),base);
  await hand.rest(await from());
  assert.equal(await wheel.count(),0);
  await hand.join(await to()); await hand.up();
  assert.deepEqual(await pieces(p),base);
  await hand.paint(await from(),await to());
  assert.equal((await pieces(p)).length,base.length+5);
  await snap('paint');
  await key('clearTool'); await key('undo');
  assert.deepEqual(await pieces(p),base);
  await key('leaveGrid');
  assert.deepEqual(await log(),[...before,...move]);
  console.log(tag, 'queued move, tab change, Enter, Space, pan, paint, pinch and undo passed');
}

async function rival() {
  await key('menu'); await key('exit'); await action(p,'slots').waitFor();
  await p.evaluate(async path => (await import(path) as typeof import('../tests/belt-foundry-ui-battle'))
    .saveBattle({shielded:true, guns:['beam']}), '/tests/belt-foundry-ui-battle.ts');
  await p.reload();
  await p.locator('.bf .menu-bg').waitFor();
  await watch();
  await key('slots'); await key('slot:0'); await canvas(); await key('resume');
  await p.waitForFunction(() => !!window.watchBelt.rival && !window.watchBelt.paused);
  const id = await p.evaluate(() => window.watchBelt.rival!.id);
  const picture = () => p.evaluate(id => window.watchBelt.picturedShip(id)!, id);
  const frame = () => p.evaluate(id => window.watchBelt.lookAt(id, 8), id);
  const initial = await plan();
  const queue = await p.evaluate(() => window.watchBelt.queue);
  await frame();
  const {x,y,pilot,follow} = await picture();
  assert(!follow);
  await hand.down({x,y});
  await hand.join({x:x+55,y:y+8}); await hand.up();
  assert.equal(await wheel.count(),0);
  assert.equal(await p.locator('.sheet:visible').count(),0);
  await frame();
  await p.touchscreen.tap(x,y);
  await p.touchscreen.tap(x,y);
  await p.waitForFunction(id => window.watchBelt.picturedShip(id)?.follow && window.watchBelt.focus?.id === id, id);
  await wait(380);
  const focused = await picture();
  assert.equal(focused.pilot,pilot);
  assert(focused.px > 13 && focused.off < 4);
  assert.equal(await p.locator('.sheet:visible').count(),0);
  await snap('double-follow');
  await frame();
  await hand.down({x,y});
  await wheel.waitFor();
  await hand.slide(await middle(cell('followHull')));
  // The selected target changes under the finger without a new input event.
  await p.evaluate(() => window.watchBelt.unfocus());
  await wheel.waitFor({state:'detached'});
  await hand.up();
  assert(!(await picture()).follow);
  await frame();
  await hand.down({x,y});
  await wheel.waitFor();
  await release('inspectHull');
  const contact = p.locator('.sheet footer .split-action[aria-label=Contact]');
  await contact.waitFor();
  assert.deepEqual(await contact.getByRole('button').allInnerTexts(), ['Follow','Attack']);
  assert(await contact.locator('button').evaluateAll(bs => bs.every(b => {
    const r = b.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  })));
  await snap('contact');
  await key('followContact');
  assert((await picture()).follow);
  assert.deepEqual(await log(),[]);
  assert.deepEqual(await plan(),initial);
  assert.equal(await p.evaluate(() => window.watchBelt.queue),queue);
  await key('takeAim');
  await p.waitForFunction(() => window.watchBelt.rival!.px > 13);
  const goal = (await picture()).rooms.find(r => r.type === 'reactor' && r.x>70 && r.x<width-70 && r.y>70 && r.y<height-70);
  assert(goal);
  await p.touchscreen.tap(goal.x,goal.y);
  await p.waitForFunction(() => window.beltTable.applied.length > 0);
  await wait(350);
  assert.deepEqual(await log(),[{type:'attack',ship:pilot,target:id,module:goal.id,ok:true}]);
  console.log(tag, 'double-tap and follow unchanged pilot, route, queue, zero commands. Armed tap',await log());
}

try {
  await launch(p,server.resolvedUrls!.local[0],errors,true);
  await watch();
  await key('solo');
  if (mode === 'colony') await key('mode:colony');
  await key('rivals:1');
  await p.locator('[name=seed]').fill('7');
  await p.evaluate(() => {
    for (const type of ['lostpointercapture','click']) window.addEventListener(type, e => {
      if (e.target instanceof Element && e.target.closest('[data-do="mine"]'))
        document.body.dataset.events = (document.body.dataset.events || '') + ' ' + type;
    },true);
  });
  await key('start'); await canvas();
  if (mode === 'colony') await key('close');
  await p.waitForFunction(() => window.watchBelt.view.tick > 0 && !!window.watchBelt.ship);
  if (process.argv.includes('--mining')) await mining();
  else await cancellations('move','queueMove');
  await shortcuts();
  await rival();
  assert.deepEqual(errors,[]);
  console.log('PASS',tag);
} catch (e) {
  await snap('error');
  console.error(errors,(await p.locator('.bf').innerText()).slice(0,260));
  throw e;
} finally {
  await browser.close(); await server.close();
}
