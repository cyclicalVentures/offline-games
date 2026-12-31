/** Run with tsx and a directory containing the two pinned files named pinned.js and pinned.css.
 * Only the publisher HTTP responses are supplied locally. The dev install button,
 * hashes, frame, storage and Wi-Fi pairing are the normal library entry points. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, webkit, type Page, type Browser } from 'playwright-core';
import { createServer } from 'vite';
import publisher from '../src/library/publisher.json';
import { guides, scenarios, type Scenario } from '../src/library/scenarios/catalog';
import { exchangeCodes, background, trackChannels, interruptPhone } from './wifi-pair';
import { installActionChecks } from './catan-actions';
import type { Table } from '../src/library/saves';

const files = process.argv[2];
if (!files) throw Error('Pass the directory containing pinned.js and pinned.css.');
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const origin = server.resolvedUrls!.local[0];
const errors: string[] = [];
const browsers: Browser[] = [];
const phones: Page[] = [];
const app = (p: Page) => p.frameLocator('iframe');
const role = (p: Page, id: string) => p.locator('[data-role="' + id + '"]');
const tap = (p: Page, name: string) => app(p).getByRole('button', { name, exact: true }).tap();
async function phone(browser: Browser, width = 390, height = 844) {
  const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  phones.push(p);
  await installActionChecks(p);
  await trackChannels(p);
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await p.route('https://**', async (route) => {
    const file = publisher.files.find((f) => publisher.site + f.name === route.request().url());
    if (!file) return route.abort();
    await route.fulfill({ path: resolve(files, 'pinned.' + file.name.split('.').pop()),
      headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await p.goto(origin);
  await p.getByTestId('open-catan-web').tap();
  await role(p, 'install').tap();
  await role(p, 'local').waitFor();
  assert.equal(await p.locator('[data-role=mode][aria-pressed=true]').innerText(), 'Classic');
  return p;
}

async function exit(p: Page) {
  await role(p, 'leave').tap();
  await role(p, 'choose').tap();
  await role(p, 'local').waitFor();
}
async function launcher(p: Page) {
  const guide = p.locator('[data-scenario-hint]');
  const name = p.locator('input[name=name]');
  await name.fill('River');
  for (const id of [...Object.keys(scenarios) as Scenario[], 'classic' as const]) {
    const classic = id === 'classic';
    const option = p.locator(classic ? '[data-role=mode]:not([data-mode])' : '[data-mode="' + id + '"]');
    await option.tap();
    assert.equal(await p.locator('[data-role=mode][aria-pressed=true]').count(),1);
    assert.equal(await option.getAttribute('aria-pressed'),'true');
    const text = await guide.innerText();
    assert.ok(text.includes(guides[id].hook));
    assert.ok(text.includes((classic ? 10 : scenarios[id].target) + ' points'));
    assert.ok(text.includes('~' + guides[id].time + ' min'));
    assert.ok(text.includes(classic ? '2–4 Wi-Fi' : '3–4 Wi-Fi'));
    assert.ok(text.includes('3–6 shared'));
    assert.equal(await guide.locator('details[open]').count(),0);
    if (id === 'twin-isles') await p.screenshot({path:resolve(files,'guide-' + p.viewportSize()!.width + '.png')});
    await guide.locator('summary').tap();
    assert.ok((await guide.innerText()).includes(guides[id].detail));
    assert.equal(await name.inputValue(),'River');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const bounds = await guide.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= p.viewportSize()!.width);
  }
  await guide.locator('summary').tap();
  console.log('Mode details, target, timing, seats and phone width passed',p.viewportSize()?.width);
}
async function shared(p: Page, count: number, mode = 'twin-isles') {
  const ocean = mode === 'twin-isles' || mode === 'far-shores';
  await p.locator('[data-mode="' + mode + '"]').tap();
  await role(p, 'local').tap();
  await tap(p, String(count));
  await p.screenshot({ path: resolve(files, 'setup-' + count + '.png') });
  await tap(p, 'Start game');
  const frame = app(p);
  const target = frame.locator('.sc-target').first();
  await target.waitFor();
  await p.screenshot({ path: resolve(files, 'board-' + count + '.png') });
  assert.equal(await role(p, 'auto-roll').getAttribute('aria-pressed'), 'true');
  for (let i = 0; i < count * 2; ++i) {
    if (i && i !== count) await tap(p, 'Show Cards');
    await target.tap();
    if (ocean) {
      const ship = frame.getByRole('button', { name: 'Ship', exact: true });
      await ship.waitFor();
      if (await ship.isEnabled()) await ship.tap();
    } else if (mode === 'voyage' && i < count) {
      await frame.locator('[aria-label^="ship "]').first().waitFor();
    } else {
      await frame.locator('[aria-label^="road "]').first().waitFor();
    }
    await target.tap();
    if (i === 0) {
      await exit(p);
      await role(p, 'resume').first().tap();
    }
  }
  await frame.locator('button[data-auto-roll]').waitFor();
  await frame.locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' });
  await frame.locator('.og-show').waitFor({ state: 'detached' });
  if (await frame.locator('.robber-targets').count()) {
    if (mode === 'voyage') await frame.locator('[aria-label^="Pirate "]').last().tap();
    else await frame.locator(ocean ? '[aria-label^="Pirate "]' : '[aria-label^="Robber "]').first().tap();
    if (await frame.locator('[aria-label="Steal from"]').count())
      await frame.locator('[aria-label="Steal from"] button').last().tap();
  }
  await p.screenshot({ path: resolve(files, 'play-' + count + '.png') });
  if (mode === 'knights' && process.argv.includes('--science')) return scienceChecks(p);
  if (mode === 'watch' || mode === 'knights') await cityChecks(p,mode === 'knights');
  else if (mode === 'voyage') await voyageChecks(p, count);
  else if (count === 3 && mode === 'twin-isles') await endChecks(p, true);
  else await tap(p, 'End');
  await tap(p, 'Show Cards');
  if (count > 4 && mode === 'far-shores') {
    const saved = await record(p);
    const g = saved.state!.gameState!;
    assert.equal(g.currentPlayerId, g.turnOrder[3]);
    assert.equal(g.phase,'action');
    await tap(p,'Bank');
    await tap(p,'Done');
    await exit(p);
    await p.locator('[data-save="' + saved.id + '"] [data-role=resume]').tap();
    await frame.getByText('Second turn · Bank only').waitFor();
    await tap(p,'End');
    await tap(p,'Show Cards');
    await frame.locator('button[data-auto-roll]').waitFor();
    assert.equal((await record(p)).state!.gameState!.currentPlayerId,g.turnOrder[1]);
  } else if (count > 4) await tap(p, 'Pass');
  await exit(p);
  assert.equal((await record(p)).scenario, mode);
  console.log('Shared setup, resume, auto roll and end turn', mode, count);
}

async function voyageChecks(p: Page, count: number) {
  const f = app(p);
  assert.equal(await role(p, 'auto-end').isVisible(), false);
  await tap(p, 'Sail');
  await p.screenshot({path:resolve(files,'voyage-' + count + '.png')});
  await f.locator('[aria-label^="Explore "]').first().tap();
  const choices = f.locator('[aria-label^="Choose a resource"] button');
  while (await choices.count()) await choices.first().tap();
  await tap(p,'Sail');
  await f.getByText('Settler · 0 moves', {exact:true}).waitFor();
  const before = await record(p);
  await exit(p);
  await p.locator('[data-save="' + before.id + '"] [data-role=resume]').tap();
  await tap(p,'Sail');
  await f.getByText('Settler · 0 moves', {exact:true}).waitFor();
  assert.deepEqual((await record(p, before.id)).state!.gameState!.edges, before.state!.gameState!.edges);
  await tap(p,'Settle island');
  await f.locator('[aria-label^="Outpost "]').first().tap();
  await f.locator('.sc-seat[aria-current=true][aria-label*=", 5 points,"]').waitFor();
  await tap(p,'End');
}

async function patrolLayout(p:Page, label:string, selector:string) {
  const initial=p.viewportSize()!;
  for (const [width,height] of [[320,640],[390,844],[412,915],[640,320],[844,390],[915,412]]) {
    await p.setViewportSize({width,height});
    const report=await app(p).locator(selector).evaluate(async (area) => {
      await document.fonts.ready;
      const controls=[...area.querySelectorAll('button')].filter((el) => el.offsetWidth);
      const bounds=controls.map((el) => el.getBoundingClientRect());
      const box=area.getBoundingClientRect();
      return {
        overflow:area.scrollWidth > area.clientWidth + 1 || box.x < 0 || box.right > innerWidth+1 ||
          box.bottom>innerHeight+1 || box.y<0,
        clipped:controls.filter((el) => el.scrollWidth > el.clientWidth + 1 ||
          el.getBoundingClientRect().right > box.right+1 || el.getBoundingClientRect().bottom > box.bottom+1)
          .map((el) => el.textContent),
        overlap:bounds.some((a,i) => bounds.slice(i+1).some((b) =>
          Math.min(a.right,b.right)-Math.max(a.x,b.x)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1)),
      };
    });
    await p.screenshot({path:resolve(files,label+'-'+width+'.png')});
    assert.deepEqual(report,{overflow:false,clipped:[],overlap:false},label+' '+width+' '+JSON.stringify(report));
  }
  await p.setViewportSize(initial);
}

async function scienceChecks(p: Page) {
  const f=app(p);
  const controls=f.locator('.sc-cards');
  // Stage only a late-game hand and a seeded event. Every play, target,
  // dismissal and resume goes through the installed game's controls.
  await p.frames().find((fr) => fr.parentFrame() === p.mainFrame())!.evaluate(async () => {
    const store=await window.testStore;
    const board=structuredClone(store.getState().gameState);
    const game=board as unknown as {private:{seed:number;piles:{paper:string[]}};progressStock:{paper:number}};
    const deck=game.private.piles.paper;
    if (deck.length!==18) throw Error('Expected a new Science pile');
    const me=board.players.find((q) => q.id===board.currentPlayerId)!;
    for (const key of ['forecast','exchange','hoist','paving']) me.devCards.push(...deck.splice(deck.indexOf(key),1));
    game.progressStock.paper=deck.length;
    board.phase='roll';
    board.lastDiceRoll=null;
    game.private.seed=1;
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  });
  await f.getByText('Roll or choose both dice').waitFor();
  await p.waitForTimeout(2100);
  assert.equal(await f.locator('[data-auto-roll]').count(),0);
  await tap(p,'Set dice');
  await tap(p,'Red 2');
  await tap(p,'White 4');
  await patrolLayout(p,'set-dice','.sc-panel');
  await tap(p,'Play · 6');
  await f.getByText('Science · 2',{exact:true}).waitFor();
  await f.locator('.og-show').waitFor({state:'detached'});
  await patrolLayout(p,'hand','footer');
  await controls.tap();
  await patrolLayout(p,'progress','.sc-panel');
  await tap(p,'Lift');
  await tap(p,'Science 1 · 0 paper');
  await controls.tap();
  await tap(p,'Swap numbers');
  const first=f.locator('[aria-label^="Swap 3 on tile "]').first();
  const second=f.locator('[aria-label^="Swap 9 on tile "]').first();
  const a=Number((await first.getAttribute('aria-label'))!.split(' ').at(-1));
  const b=Number((await second.getAttribute('aria-label'))!.split(' ').at(-1));
  await first.tap();
  await tap(p,'Cancel');
  await tap(p,'Progress cards · 2');
  await tap(p,'Swap numbers');
  await first.tap();
  await second.tap();
  await tap(p,'Progress cards · 1');
  await tap(p,'Pavers');
  await f.locator('[aria-label^="road "]').first().tap();
  await f.getByText('Free routes · 1 left').waitFor();
  await exit(p);
  const saved=await record(p);
  const board=saved.state!.gameState!;
  assert.deepEqual([a,b].map((i) => (board.hexes[i] as {numberToken:number}).numberToken),[9,3]);
  assert.equal((board as unknown as {progressStock:{paper:number}}).progressStock.paper,18);
  await p.locator('[data-save="' + saved.id + '"] [data-role=resume]').tap();
  await f.getByText('Free routes · 1 left').waitFor();
  await p.screenshot({path:resolve(files,'road-restored.png')});
  await f.locator('[aria-label^="road "]').first().tap();
  await tap(p,'End');
  await tap(p,'Show Cards');
  await f.locator('button[data-auto-roll]').waitFor();
  await exit(p);
  console.log('Science dice, Lift, cancel, number swap, free road restore and Auto roll passed at six phone sizes');
}

async function cityChecks(p: Page, patrol: boolean) {
  const open = () => tap(p,patrol ? 'Knights' : 'Watch · 0');
  const f = app(p);
  assert.equal(await role(p, 'auto-end').isVisible(), false);
  // Supply a known hand in the browser test only, then use the real buttons.
  const frame = p.frames().find((frame) => frame.parentFrame() === p.mainFrame())!;
  await frame.evaluate(async () => {
    const store = await window.testStore;
    const gameState = structuredClone(store.getState().gameState);
    const me = gameState.players.find((q) => q.id === gameState.currentPlayerId)!;
    for (const key of ['wool','ore','wheat','cloth']) {
      ++me.resources[key];
      --gameState.bank[key];
    }
    (store as unknown as { setState(input: object): void }).setState({ gameState });
  });
  for (const action of ['Recruit','Activate','Improve cloth']) {
    const direct=patrol && action!=='Recruit';
    if (direct) {
      await f.locator(action==='Activate' ? '[aria-label^="Rank 1 knight at "]' : '[aria-label^="City at "]').tap();
      await patrolLayout(p,action==='Activate' ? 'knight' : 'city','.sc-panel');
    } else await open();
    if (action === 'Recruit') await p.screenshot({path:resolve(files,'watch.png')});
    if (action === 'Improve cloth') await tap(p,action);
    else {
      await f.getByRole('button',{name:new RegExp('^'+action+' ·')}).tap();
      if (!direct) await f.locator('.sc-target').first().tap();
    }
  }
  await f.getByText('Guard 1/3',{exact:true}).waitFor();
  await exit(p);
  await role(p,'resume').first().tap();
  await f.getByText('Guard 1/3',{exact:true}).waitFor();
  await open();
  await f.getByText(/^Trade 1 ·/).waitFor();
  if (patrol) assert.ok(await f.getByRole('button',{name:'Move knight'}).isDisabled());
  await tap(p,'Done');
  if (patrol) {
    await f.locator('[aria-label^="Rank 1 knight at "]').tap();
    await f.getByText(/Defending now/).waitFor();
    assert.ok(await f.getByRole('button',{name:'Move knight'}).isDisabled());
    await tap(p,'Done');
    // Stage a later turn with two roads meeting at a weaker enemy. Moves,
    // the required out-of-turn reply and both handoffs go through the UI.
    await p.frames().find((fr) => fr.parentFrame() === p.mainFrame())!.evaluate(async () => {
      const store = await window.testStore;
      type Site = {id:number; adjacentEdgeIds:number[]; building?:object; knight?:{rank:number;playerId:string;active:boolean}};
      type Road = {vertexIds:number[];land:number[];road?:{playerId:string}};
      const board = structuredClone(store.getState().gameState) as unknown as
        {vertices:Site[];edges:Road[];currentPlayerId:string;turnOrder:string[]};
      const {vertices,edges,currentPlayerId:me} = board;
      const rival = board.turnOrder.find((id) => id !== me)!;
      const paths = vertices.map((v) => v.adjacentEdgeIds.map((i) => edges[i]).filter((e) =>
        !e.road && e.land.length && e.vertexIds.every((j) => !vertices[j].building && !vertices[j].knight)));
      const to = vertices.find((v) => paths[v.id].length >= 2)!;
      const [a,b] = paths[to.id];
      const from = vertices[a.vertexIds.find((i) => i !== to.id)!];
      a.road = {playerId:me};
      b.road = {playerId:rival};
      from.knight = {playerId:me,rank:2,active:true};
      to.knight = {playerId:rival,rank:1,active:true};
      (store as unknown as {setState(input:object):void}).setState({gameState:board});
    });
    await f.locator('[aria-label^="Rank 2 knight at "]').tap();
    await tap(p,'Move knight');
    assert.equal(await f.locator('[aria-label^="Choose knight "]').count(),0);
    await f.locator('[aria-label^="Displace at "]').first().tap();
    await tap(p,'Show Cards');
    const retreat = f.locator('[aria-label^="Retreat to "]').first();
    await retreat.waitFor();
    const pending = await record(p);
    assert.equal(pending.state!.gameState!.phase,'retreat');
    await exit(p);
    await p.locator('[data-save="' + pending.id + '"] [data-role=resume]').tap();
    await retreat.tap();
    await tap(p,'Show Cards');
    await f.getByRole('button',{name:'End',exact:true}).waitFor();
    const restored = await record(p,pending.id);
    assert.equal(restored.state!.gameState!.phase,'action');
    assert.equal(restored.state!.gameState!.currentPlayerId,pending.state!.gameState!.currentPlayerId);
    assert.equal(restored.revision,pending.revision + 1);
    console.log('Knight activation, displacement, saved retreat and return to the current turn passed');
    await raidChecks(p);
    await marketChecks(p);
  }
  await tap(p,'End');
  if (patrol) {
    const confirm = f.getByRole('button',{name:'Return and end',exact:true});
    assert.ok(await confirm.isDisabled());
    await f.getByRole('button',{name:'Orchard',exact:true}).first().tap();
    await confirm.tap();
    await f.getByRole('button',{name:'Show Cards',exact:true}).waitFor();
    const t=await record(p);
    assert.ok(t.state!.gameState!.players.every((q) => (q as unknown as {devCards:string[]}).devCards.length === 4));
    console.log('Private off-turn card choices and end-of-turn hand limit passed');
  }
}

async function marketChecks(p:Page) {
  const f = app(p);
  await p.frames().find((fr) => fr.parentFrame() === p.mainFrame())!.evaluate(async () => {
    const store = await window.testStore;
    const board = structuredClone(store.getState().gameState);
    for (const player of board.players) {
      if (player.id === board.currentPlayerId) {
        player.resources.paper += 3;
        board.bank.paper -= 3;
        (player as unknown as {levels:{cloth:number}}).levels.cloth = 3;
      } else {
        ++player.resources.wool;
        --board.bank.wool;
      }
    }
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  });
  await tap(p,'Trade');
  await tap(p,'Give paper');
  await tap(p,'Get wood');
  assert.ok(await f.getByRole('button',{name:'Trade with bank'}).isDisabled());
  await tap(p,'Give paper');
  await tap(p,'Trade with bank');
  await tap(p,'Trade');
  await tap(p,'Give paper');
  await tap(p,'Get wool');
  await tap(p,'Offer to players');
  await tap(p,'Show Cards');
  const pending = await record(p);
  await exit(p);
  await p.locator('[data-save="' + pending.id + '"] [data-role=resume]').tap();
  await tap(p,'Accept');
  await tap(p,'Show Cards');
  await f.getByRole('button',{name:'End',exact:true}).waitFor();
  const saved = await record(p,pending.id);
  assert.equal(saved.revision,pending.revision+1);
  assert.equal(saved.state!.gameState!.currentPlayerId,pending.state!.gameState!.currentPlayerId);
  console.log('Trade III, commodity offer and resuming a pending acceptance passed');
}

async function raidChecks(p:Page) {
  const f = app(p);
  // Choose a seeded event in the browser fixture. The real roll triggers a
  // loss, then a tied defense. No synthetic decisions are sent to the host.
  for (const tie of [false,true]) {
    await p.frames().find((fr) => fr.parentFrame() === p.mainFrame())!.evaluate(async (tie) => {
      const store = await window.testStore;
      const board = structuredClone(store.getState().gameState);
      const me = board.players.find((q) => q.id === board.currentPlayerId)!;
      const sites = board.vertices as {building?:{type:string;playerId:string};knight?:{playerId:string;active:boolean;rank:number}}[];
      for (const v of sites) delete v.knight;
      if (!tie) {
        sites.find((v) => v.building?.playerId === me.id && v.building.type === 'settlement')!.building!.type='city';
        ++me.citiesBuilt;
        --me.settlementsBuilt;
      } else {
        // Resume a pre-Science Patrol game with its original progress hands.
        const saved=board as unknown as {progressStock?:object;private:{piles:Record<string,string[]>}};
        delete saved.progressStock;
        saved.private.piles={paper:[],cloth:[],coin:[]};
        for (const q of board.players) {
          sites.find((v) => !v.building && !v.knight)!.knight = {playerId:q.id,active:true,rank:1};
          q.devCards = ['orchard','kiln','rally','iron'];
        }
      }
      Object.assign(board,{fleet:6,phase:'roll',lastDiceRoll:null});
      (board as unknown as {private:{seed:number}}).private.seed = 3;
      (store as unknown as {setState(input:object):void}).setState({gameState:board});
    },tie);
    if (!tie) {
      const choices = f.locator('[aria-label^="Downgrade city "]');
      await choices.first().waitFor();
      assert.equal(await choices.count(),2);
      const before = await record(p);
      assert.equal(before.state!.gameState!.phase,'raid_choice');
      await exit(p);
      await p.locator('[data-save="' + before.id + '"] [data-role=resume]').tap();
      await choices.last().tap();
    } else {
      for (const [i,track] of ['Science','Trade','Politics'].entries()) {
        if (i) await tap(p,'Show Cards');
        await tap(p,track);
        if (i) {
          await f.getByRole('button',{name:'Orchard',exact:true}).first().tap();
          await tap(p,'Return cards');
        }
      }
      await tap(p,'Show Cards');
    }
    await f.getByRole('button',{name:'End',exact:true}).waitFor();
    await f.locator('.og-show').waitFor({state:'detached'});
    const after = await record(p);
    assert.equal(after.state!.gameState!.phase,'action');
    if (tie) {
      const game = after.state!.gameState!;
      assert.ok(game.players.every((q) =>
        (q as unknown as {devCards:string[]}).devCards.length === (q.id === game.currentPlayerId ? 5 : 4)));
    }
  }
  console.log('Mid-raid resume, chosen city and all tied defense handoffs passed');
}

async function endChecks(p: Page, ocean: boolean) {
  const f = app(p);
  const toggle = role(p, 'auto-end');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await toggle.tap();
  await role(p, 'enable-end').tap();
  const keep = f.locator('.og-keep-turn');
  if (ocean && await f.getByText('Move ship', { exact: true }).count()) {
    await p.waitForTimeout(500);
    assert.equal(await keep.isVisible(), false);
  }
  // Only the test page stages the exact empty-hand and ship-already-moved
  // conditions. The game uses the normal store subscription and save pipeline.
  const active = p.frames().find((frame) => frame.parentFrame() === p.mainFrame())!;
  await active.evaluate(async () => {
    const store = await window.testStore;
    const gameState = structuredClone(store.getState().gameState);
    const me = gameState.players.find((q) => q.id === gameState.currentPlayerId)!;
    for (const key in me.resources) {
      gameState.bank[key] += me.resources[key];
      me.resources[key] = 0;
    }
    if ('movedShip' in gameState) gameState.movedShip = true;
    Object.assign(gameState, { phase: 'action', status: 'playing', lastDiceRoll: [2, 3] });
    (store as unknown as { setState(input: object): void }).setState({ gameState });
  });
  await keep.waitFor();
  // Both modes render the publisher's build buttons and mobile footer.
  await f.locator('footer.glass-dark button[title^="Road ("]').waitFor();
  for (const name of ['Settlement','City']) await f.locator('footer button[title^="' + name + ' ("]').waitFor();
  const end = f.locator('footer button[title="End Turn"]');
  assert.ok(await end.isVisible());
  assert.ok(await end.evaluate((node) => node.getBoundingClientRect().right <= innerWidth));
  if (ocean) await f.locator('footer [aria-label="Ship"]').waitFor();
  const before = await record(p);
  await keep.tap();
  await keep.waitFor({ state: 'hidden' });
  const reopen = async () => {
    await exit(p);
    await p.locator('[data-save="' + before.id + '"] [data-role=resume]').tap();
    await keep.waitFor();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    assert.equal((await record(p, before.id)).revision, before.revision);
  };
  await reopen();
  await f.getByRole('button', { name: 'Trade', exact: true }).tap();
  await keep.waitFor({ state: 'hidden' });
  await f.getByText('Bank & Player Trade', { exact: true }).waitFor();
  await p.waitForTimeout(5300);
  await reopen();
  await p.screenshot({ path: resolve(files, 'countdown-' + (ocean ? 'isles' : 'classic') + '.png') });
  await f.getByRole('button', { name: /show cards/i }).waitFor({ timeout: 8000 });
  assert.equal((await record(p, before.id)).revision, before.revision + 1);
  await toggle.tap();
  console.log(ocean ? 'Twin Isles' : 'Classic', 'Keep turn, trade draft, restored countdown and single end passed');
}

async function classic(p: Page) {
  await role(p, 'local').tap();
  await tap(p, '3');
  await tap(p, 'Start Game');
  const f = app(p);
  for (let i = 0; i < 6; ++i) {
    if (i && i !== 3) await tap(p, 'Show Cards');
    await f.locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
    await f.locator('line[stroke=transparent][style*="pointer"]').first().dispatchEvent('click');
  }
  await f.locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' });
  await f.locator('.og-show').waitFor({ state: 'detached' });
  await endChecks(p, false);
  assert.equal((await record(p)).scenario, undefined);
  await exit(p);
}

async function record(p: Page, id?: string): Promise<Table> {
  return p.evaluate((id) => {
    const prefix = 'offline-games.catan.v1.';
    return Object.keys(localStorage).filter((k) => id ? k === prefix + id : k.startsWith(prefix))
      .map((k) => JSON.parse(localStorage.getItem(k)!).table).sort((a,b) => b.saved - a.saved)[0];
  }, id);
}

async function phoneBar(page: Page, label: string) {
  const initial = page.viewportSize()!;
  const header = page.locator('.lib-session .lib-bar');
  await header.locator('[role=status]').filter({hasText:label}).waitFor();
  for (const [width,height] of [[320,640],[360,780],[412,915],[480,940],[640,320],[780,360],[915,412],[940,480]]) {
    await page.setViewportSize({width,height});
    const result = await header.evaluate(async (bar) => {
      await document.fonts.ready;
      const status = bar.querySelector<HTMLElement>('[role=status]')!;
      const text = document.createRange();
      text.selectNodeContents(status);
      const controls = [...bar.querySelectorAll('button:not([hidden]),[role=status]')];
      const bounds = controls.map((b) => b.getBoundingClientRect());
      return {
        lines:new Set([...text.getClientRects()].map((rect) => Math.round(rect.top))).size,
        clipped:status.scrollWidth > status.clientWidth || status.scrollHeight > status.clientHeight,
        overflow:bounds.some((r) => r.x < 0 || r.right > innerWidth + 1),
        overlap:bounds.some((a,i) => bounds.slice(i+1).some((b) =>
          Math.min(a.right,b.right) - Math.max(a.x,b.x) > 1 && Math.min(a.bottom,b.bottom) - Math.max(a.y,b.y) > 1)),
      };
    });
    assert.deepEqual(result,{lines:1,clipped:false,overflow:false,overlap:false},width+'×'+height+' '+JSON.stringify(result));
    if (width === 412 || width === 640)
      await page.screenshot({path:resolve(files,'paired-' + width + '-' + label[0] + '.png')});
  }
  await page.setViewportSize(initial);
}

async function pairedStatus(group: Page[]) {
  await Promise.all(group.map((p,i) => {
    const n = i ? 1 : group.length - 1;
    return p.locator('.lib-bar [role=status]').filter({hasText:n + (n === 1 ? ' phone paired' : ' phones paired')})
      .waitFor({timeout:20000});
  }));
}

async function recover(group:Page[], id:string) {
  const [host,guest] = group;
  const snapshot = () => Promise.all(group.map((p) => record(p,id)));
  const before = await snapshot();
  async function check() {
    await pairedStatus(group);
    const after = await snapshot();
    for (const [i,t] of after.entries()) {
      assert.equal(t.client,before[i].client);
      assert.equal(t.revision,before[i].revision);
      assert.deepEqual(t.bindings,before[i].bindings);
      assert.deepEqual(t.state!.gameState!.edges,before[i].state!.gameState!.edges);
      if (t.scenario) assert.equal('private' in t.state!.gameState!, i === 0);
      assert.deepEqual(t.state!.devCardDeckOrder,before[i].state!.devCardDeckOrder);
      assert.equal(t.pendingAction,undefined);
      assert.equal(await group[i].locator('dialog.ll-pair[open]').count(),0);
      await group[i].locator('iframe:not([inert])').waitFor();
    }
  }
  await background(guest,true);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await background(guest,false);
  await check();
  await interruptPhone(guest,650);
  await check();
  await background(host,true);
  await guest.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
  await background(host,false);
  await check();
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="' + id + '"] [data-role=resume]').tap();
  await check();
  console.log('Foreground, primary channel and returning guest passed without pairing');
}

async function pairedClassic(host: Page, guest: Page) {
  const group = [host, guest];
  for (const [i, p] of group.entries()) {
    await p.locator('input[name=name]').fill(i ? 'Lou' : 'Kay');
    await role(p, i ? 'join' : 'host').tap();
  }
  await role(host,'pair').tap();
  await exchangeCodes(host,guest);
  await app(guest).getByRole('button',{name:/^ready$/i}).tap();
  await app(host).getByRole('button',{name:/start game/i}).tap();
  await Promise.all(group.map((p) => app(p).getByText(/starting settlement|Initial Settlement/i).first().waitFor()));
  const {id} = await record(host);
  if (process.argv.includes('--layout')) await phoneBar(host,'1 phone paired');
  await recover(group,id);
  const original = await record(host,id);
  const active = original.client === original.state!.gameState!.currentPlayerId ? host : guest;
  await app(active).locator('circle[fill=transparent][style*="pointer"]').first().dispatchEvent('click');
  await Promise.all(group.map((p) => app(p).getByText(/starting road|Initial Road/i).first().waitFor()));
  const expected = await Promise.all(group.map((p) => record(p,id)));
  assert.equal(expected[0].revision,original.revision + 1);
  assert.deepEqual(expected[1].state!.devCardDeckOrder,[]);
  await exit(host);
  await host.locator('[data-save="' + id + '"] [data-role=resume]').tap();
  await pairedStatus(group);
  for (const [i,p] of group.entries()) {
    const actual = await record(p,id);
    assert.deepEqual(actual.state!.gameState, expected[i].state!.gameState);
    assert.equal(actual.client, expected[i].client);
    assert.deepEqual(actual.bindings, expected[i].bindings);
  }
  await exit(guest);
  await exit(host);
  await role(host,'host').tap();
  await guest.locator('[data-save="' + id + '"] [data-role=resume]').tap();
  await role(host,'pair').tap();
  await guest.locator('.lib-bar [role=status]').filter({hasText:/same player|Wrong game|saved (seat|host)/i}).waitFor();
  assert.equal(await guest.locator('iframe').count(),0);
  assert.deepEqual((await record(guest,id)).state!.gameState,expected[1].state!.gameState);
  await exit(guest);
  await exit(host);
  await Promise.all(group.map((p) => p.locator('[data-save="' + id + '"] [data-role=resume]').tap()));
  await pairedStatus(group);
  console.log('Classic host return, legal placement, wrong save rejection and correct match passed');
}

async function pairedMarket(group: Page[], id: string) {
  const [host,one,two] = group;
  await app(host).locator('.og-show').waitFor({state:'detached'});
  // Set the host's hand and turn in this browser fixture. The normal offer
  // broadcasts the private views. Only guest controls can settle the trade.
  await host.frames().find((f) => f.parentFrame() === host.mainFrame())!.evaluate(async () => {
    const store = await window.testStore;
    const board = structuredClone(store.getState().gameState);
    for (const p of board.players) {
      const leader = (p as unknown as {isHost:boolean}).isHost;
      if (leader) board.currentPlayerId = p.id;
      for (const k of leader ? ['paper','wood'] : ['coin','brick']) {
        ++p.resources[k];
        --board.bank[k];
      }
    }
    Object.assign(board,{phase:'action',pendingDiscarders:[],gold:[]});
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  });
  await tap(host,'Trade');
  for (const choice of ['Give paper','Give wood','Get coin','Get brick']) await tap(host,choice);
  await tap(host,'Offer to players');
  await Promise.all([one,two].map((p) => app(p).getByRole('button',{name:'Accept',exact:true}).waitFor()));
  const proposed = await record(host,id);
  await tap(one,'Decline');
  await host.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table.revision > revision,
    {id,revision:proposed.revision});
  await two.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table.revision > revision,
    {id,revision:proposed.revision});
  await tap(two,'Accept');
  await Promise.all(group.map((p) => p.waitForFunction(({id,revision}) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table;
    return !t.pendingAction && !t.state.gameState.pendingTradeOffer && t.revision === revision+2;
  },{id,revision:proposed.revision})));
  const tables = await Promise.all(group.map((p) => record(p,id)));
  const before = proposed.state!.gameState!.players;
  for (const [i,t] of tables.entries()) {
    const own = t.state!.gameState!.players.find((q) => q.id === t.client)!;
    const hand = own as unknown as {resources: Record<string,number>};
    const initial = before.find((q) => q.id === t.client) as unknown as typeof hand;
    for (const k of ['wood','paper','brick','coin']) {
      const diff = ['wood','paper'].includes(k) ? i-1 : 1-i;
      assert.equal(hand.resources[k],initial.resources[k] + diff);
    }
    if (i) for (const rival of t.state!.gameState!.players.filter((q) => q.id !== t.client)) {
      const view = rival as unknown as {resources:Record<string,number>;hiddenResourceCount:number};
      assert.ok(Object.values(view.resources).every((n) => n === 0));
      const other = tables[0].state!.gameState!.players.find((q) => q.id === rival.id) as unknown as typeof hand;
      assert.equal(view.hiddenResourceCount,Object.values(other.resources).reduce((n,v) => n+v,0));
    }
  }
  console.log('Mixed offer, decline, guest acceptance and private commodity counts passed');
}

async function pairedPolitics(group:Page[],id:string) {
  const [host,guest,other]=group;
  const client=(await record(guest,id)).client;
  await host.frames().find((fr) => fr.parentFrame() === host.mainFrame())!.evaluate(async (client) => {
    const store=await window.testStore;
    const board=structuredClone(store.getState().gameState);
    const game=board as unknown as {private:{seed:number;piles:{coin:string[];paper:string[]}};
      progressStock:{coin:number;paper:number};edges:{road?:{playerId:string}}[]};
    const {coin,paper}=game.private.piles;
    if(coin.length!==18) throw Error('Expected a new Politics pile');
    const me=board.players.find((q) => (q as unknown as {isHost:boolean}).isHost)!;
    const next=board.players.find((q) => q.id===client)!;
    board.currentPlayerId=me.id;
    board.turnOrder=[me.id,client,...board.turnOrder.filter((id) => id!==me.id && id!==client)];
    me.devCards=paper.splice(paper.indexOf('clinic'),1);
    Object.assign(me,{defenses:1});
    for(const k of ['wood','coin']) { ++me.resources[k]; --board.bank[k]; }
    next.devCards=['intel','defection','gifts'].flatMap((k) => coin.splice(coin.indexOf(k),1));
    Object.assign(game.progressStock,{coin:coin.length,paper:paper.length});
    const site=board.vertices.find((v) => !v.building &&
      v.adjacentEdgeIds.some((i) => game.edges[i].road?.playerId===me.id))!;
    Object.assign(site,{knight:{rank:3,playerId:me.id,active:true}});
    board.phase='action';
    game.private.seed=3;
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  },client);
  const chooseHost=() => app(guest).getByRole('button',{name:/^Kay · \d+ points$/}).tap();
  await tap(host,'End');
  await app(guest).getByRole('button',{name:'End',exact:true}).waitFor();
  await app(guest).locator('.og-show').waitFor({state:'detached'});
  await tap(guest,'Progress cards · 3');
  await tap(guest,'Spyglass');
  await chooseHost();
  await app(guest).getByRole('dialog',{name:'Spyglass · Kay'}).waitFor();
  const pending=await record(host,id);
  await other.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.revision===revision,
    {id,revision:pending.revision});
  const rival=(await record(other,id)).state!.gameState!;
  assert.ok(!JSON.stringify(rival).includes('clinic'));
  assert.equal('inspection' in rival,false);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  assert.equal((await record(guest,id)).revision,pending.revision);
  await guest.screenshot({path:resolve(files,'guest-spy-restored.png')});
  await tap(guest,'Clinic');
  await app(guest).getByRole('dialog',{name:'Spyglass · Kay'}).waitFor({state:'detached'});
  await tap(guest,'Progress cards · 3');
  await tap(guest,'Defection');
  await chooseHost();
  await app(host).locator('[aria-label^="Return knight "]').tap();
  await app(guest).getByRole('button',{name:'Rank 3',exact:true}).waitFor();
  const before=await record(host,id);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  assert.equal((await record(guest,id)).revision,before.revision);
  await tap(guest,'Rank 2');
  await guest.screenshot({path:resolve(files,'guest-enlist-restored.png')});
  await app(guest).locator('[aria-label^="Enlist at "]').first().tap();
  await app(guest).locator('[aria-label^="Rank 2 knight at "]').waitFor();
  await tap(guest,'Progress cards · 2');
  await tap(guest,'Celebration');
  await tap(host,'Add wood');
  await tap(host,'Add coin');
  await tap(host,'Give');
  await app(guest).getByRole('button',{name:'End',exact:true}).waitFor();
  const after=await record(host,id);
  const board=after.state!.gameState!;
  const sites=board.vertices as {knight?:{rank:number;playerId:string;active:boolean}}[];
  assert.deepEqual(sites.flatMap((v) => v.knight ? [v.knight] : []),[{playerId:client,active:true,rank:2}]);
  assert.deepEqual((board.players.find((q) => q.id===client) as unknown as {devCards:string[]}).devCards,['clinic']);
  assert.equal(board.phase,'action');
  assert.equal(board.currentPlayerId,client);
  assert.equal(after.revision,before.revision+3);
  console.log('Private spy after channel loss, host surrender, saved guest rank and gift handoff passed');
}

async function pairedCommerce(group:Page[],id:string) {
  const [host,guest,other]=group;
  const client=(await record(guest,id)).client;
  await host.frames().find((fr) => fr.parentFrame() === host.mainFrame())!.evaluate(async (client) => {
    const store=await window.testStore;
    const board=structuredClone(store.getState().gameState);
    const game=board as unknown as {private:{seed:number;piles:{cloth:string[]}};progressStock:{cloth:number}};
    const deck=game.private.piles.cloth;
    if(deck.length!==18) throw Error('Expected a new Trade pile');
    const me=board.players.find((q) => (q as unknown as {isHost:boolean}).isHost)!;
    const next=board.players.find((q) => q.id===client)!;
    board.currentPlayerId=me.id;
    board.turnOrder=[me.id,client,...board.turnOrder.filter((id) => id!==me.id && id!==client)];
    for(const p of [me,next]) {
      for (const [k,n] of Object.entries(p.resources)) { board.bank[k]+=n; p.resources[k]=0; }
      for(const k of p===me ? ['coin','coin','ore','wood'] : ['wheat','paper','paper']) {
        ++p.resources[k];
        --board.bank[k];
      }
    }
    me.devCards=deck.splice(deck.indexOf('merchant'),1);
    next.devCards=['dues','pier','freight','levy'].flatMap((k) => deck.splice(deck.indexOf(k),1));
    game.progressStock.cloth=deck.length;
    board.phase='action';
    game.private.seed=3;
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  },client);
  await tap(host,'Progress cards · 1');
  await tap(host,'Merchant');
  await app(host).locator('[aria-label^="Merchant on "]:not([aria-label*="desert"])').first().tap();
  await app(guest).locator('[data-merchant]').waitFor();
  await host.screenshot({path:resolve(files,'merchant.png')});
  await tap(host,'End');
  await app(guest).getByRole('button',{name:'End',exact:true}).waitFor();
  await app(guest).locator('.og-show').waitFor({state:'detached'});
  await tap(guest,'Progress cards · 4');
  await tap(guest,'Collect dues');
  await tap(guest,'Kay · 4 points');
  const picking=app(guest).getByRole('dialog',{name:'Collect dues · Kay'});
  await picking.waitFor();
  const pending=await record(host,id);
  await other.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.revision===revision,
    {id,revision:pending.revision});
  const rival=(await record(other,id)).state!.gameState!;
  assert.equal('inspection' in rival,false);
  assert.equal('private' in rival,false);
  assert.ok(!JSON.stringify(rival).includes('freight'));
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await picking.waitFor();
  const restored=await record(guest,id);
  assert.equal(restored.client,client);
  assert.equal(restored.revision,pending.revision);
  assert.ok('inspection' in restored.state!.gameState!);
  await guest.screenshot({path:resolve(files,'guest-dues-restored.png')});
  await picking.getByRole('button',{name:/^coin ·/}).tap();
  await picking.getByRole('button',{name:/^ore ·/}).tap();
  await tap(guest,'Take goods');
  await picking.waitFor({state:'detached'});
  assert.equal('inspection' in (await record(guest,id)).state!.gameState!,false);
  await tap(guest,'Progress cards · 3');
  await tap(guest,'Dock trades');
  await tap(guest,'Kay');
  await tap(guest,'Give wheat');
  await app(host).getByRole('dialog',{name:'Dock exchange'}).waitFor();
  await host.screenshot({path:resolve(files,'dock-reply.png')});
  await tap(host,'Give coin');
  await tap(guest,'Progress cards · 2');
  await tap(guest,'Freight');
  await tap(guest,'paper');
  await app(guest).getByRole('button',{name:'Progress cards · 1'}).waitFor();
  await tap(guest,'Trade');
  for(const label of ['Give paper','Give paper','Get brick','Trade with bank']) await tap(guest,label);
  await guest.waitForFunction(({id,revision}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.revision===revision+6;
  },{id,revision:pending.revision});
  const table=await record(host,id);
  const q=table.state!.gameState!.players.find((p) => p.id===client) as unknown as {resources:Record<string,number>};
  const before=pending.state!.gameState!.players.find((p) => p.id===client) as unknown as typeof q;
  assert.equal(q.resources.paper,before.resources.paper-2);
  assert.equal(q.resources.coin,before.resources.coin+2);
  await tap(guest,'Progress cards · 1');
  await tap(guest,'Resource levy');
  await tap(guest,'wood');
  await app(guest).locator('.sc-cards').waitFor({state:'detached'});
  console.log('Merchant, private inspection after rejoin, dock reply, guest 2:1 rate and levy passed');
}

async function pairedScience(group:Page[],id:string) {
  const [host,guest,other]=group;
  const client=(await record(guest,id)).client;
  await host.frames().find((fr) => fr.parentFrame() === host.mainFrame())!.evaluate(async (client) => {
    const store=await window.testStore;
    const board=structuredClone(store.getState().gameState);
    const game=board as unknown as {private:{seed:number;piles:{paper:string[]}};progressStock:{paper:number}};
    const deck=game.private.piles.paper;
    const me=board.players.find((q) => q.id===board.currentPlayerId)!;
    const next=board.players.find((q) => q.id===client)!;
    board.turnOrder=[me.id,client,...board.turnOrder.filter((id) => id!==me.id && id!==client)];
    for (const key of ['forecast','clinic','quarry','forge']) next.devCards.push(...deck.splice(deck.indexOf(key),1));
    deck.push(...deck.splice(deck.indexOf('harvest'),1));
    (next as unknown as {levels:{paper:number}}).levels.paper=1;
    me.devCards.push(...deck.splice(deck.indexOf('forecast'),1));
    game.progressStock.paper=deck.length;
    board.phase='roll';
    board.lastDiceRoll=null;
    game.private.seed=1;
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
  },client);
  await tap(host,'Set dice');
  await tap(host,'Red 2');
  await tap(host,'White 3');
  await tap(host,'Play · 5');
  const pending=app(guest).getByRole('dialog',{name:/Return 1/});
  await pending.waitFor();
  const snapshot=await record(host,id);
  await other.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.revision===revision,{id,revision:snapshot.revision});
  const view=(await record(other,id)).state!.gameState!;
  assert.equal('private' in view,false);
  assert.ok(!JSON.stringify(view).includes('harvest'));
  assert.ok(!JSON.stringify(view).includes('quarry'));
  assert.equal(await app(other).getByRole('dialog',{name:/Return 1/}).count(),0);
  assert.equal((view.players.find((q) => q.id===client) as unknown as {hiddenDevCardCount:number}).hiddenDevCardCount,5);
  await background(guest,true);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await background(guest,false);
  await pairedStatus(group);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await pending.waitFor();
  assert.equal((await record(guest,id)).revision,snapshot.revision);
  assert.equal(await guest.locator('dialog.ll-pair[open]').count(),0);
  await guest.screenshot({path:resolve(files,'guest-return-restored.png')});
  await tap(guest,'Harvest');
  await tap(guest,'Return cards');
  await tap(host,'End');
  await app(guest).getByText('Roll or choose both dice').waitFor();
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  assert.equal((await record(guest,id)).client,client);
  await tap(guest,'Set dice');
  await tap(guest,'Red 6');
  await tap(guest,'White 5');
  await guest.screenshot({path:resolve(files,'guest-dice-restored.png')});
  await tap(guest,'Play · 11');
  await Promise.all(group.map((p) => p.waitForFunction(({id,revision}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.revision===revision+3;
  },{id,revision:snapshot.revision})));
  const after=(await record(host,id)).state!.gameState! as unknown as
    {lastDiceRoll:number[];private:{piles:{paper:string[]}};players:{id:string;devCards:string[]}[]};
  assert.deepEqual(after.lastDiceRoll,[6,5]);
  assert.deepEqual(after.private.piles.paper.slice(0,2),['forecast','harvest']);
  assert.deepEqual(after.players.find((q) => q.id===client)!.devCards,['clinic','quarry','forge']);
  console.log('Guest-only return, foreground, primary loss, saved seat and host-confirmed chosen dice passed');
}

async function paired(group: Page[], mode = 'twin-isles') {
  const [host, ...guests] = group;
  await host.locator('[data-mode="' + mode + '"]').tap();
  for (const [i, p] of group.entries()) {
    await p.locator('input[name=name]').fill(['Kay', 'Lou', 'Mia', 'Noa'][i]);
    await role(p, i ? 'join' : 'host').tap();
    if (i) {
      await role(host, 'pair').tap();
      await exchangeCodes(host, p);
      await p.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor();
      await tap(p, 'Ready');
    }
  }
  await tap(host, 'Start game');
  await Promise.all(group.map((p) => app(p).locator('.sc-game').waitFor()));
  const { id } = await record(host);
  async function check() {
    const saved = await record(host, id);
    const g = saved.state!.gameState!;
    assert.equal(g.scenario, mode);
    assert.ok('private' in g);
    assert.equal(saved.state!.devCardDeckOrder.length > 0, !['watch','knights','voyage'].includes(mode));
    if (mode === 'voyage') assert.ok((g.private as {chart:object}).chart);
    for (const guest of guests) {
      await guest.waitForFunction(({id, revision}) => {
        const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table;
        return !t.pendingAction && t.revision >= revision;
      }, { id, revision: saved.revision });
      const t = await record(guest, id);
      assert.deepEqual(t.state!.devCardDeckOrder, []);
      const view = t.state!.gameState!;
      assert.ok(!('private' in view));
      for (const k of ['edges', 'vertices', 'hexes', 'phase', 'currentPlayerId', 'log', 'turnOrder'] as const)
        assert.deepEqual(view[k], g[k]);
      for (const player of view.players) {
        if (player.id === t.client) continue;
        assert.ok('hiddenResourceCount' in player);
      }
    }
    return saved;
  }
  let saved = await check();
  if (process.argv.includes('--layout')) {
    await Promise.all([phoneBar(host,'2 phones paired'),phoneBar(guests[0],'1 phone paired')]);
    console.log('Paired host and guest status stays horizontal at 8 mobile sizes');
  }
  if (process.argv.includes('--recover')) await recover(group,id);
  for (let i = 0; i < 4 * group.length; i++) {
    const seats = await Promise.all(group.map((p) => record(p, id)));
    const active = group[seats.findIndex((t) => t.client === saved.state!.gameState!.currentPlayerId)];
    const f = app(active);
    if (i % 2 && (mode === 'twin-isles' || mode === 'far-shores')) {
      const ship = f.getByRole('button', { name: 'Ship', exact: true });
      await ship.waitFor();
      if (await ship.isEnabled()) await ship.tap();
    }
    await f.locator('.sc-target').first().tap();
    await host.waitForFunction(({id, revision}) =>
      JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table.revision > revision,
      { id, revision: saved.revision });
    saved = await check();
    if (i === 2 && !process.argv.includes('--recover')) {
      await background(guests[0], true);
      await host.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
      await background(guests[0], false);
      await host.locator('.lib-bar [role=status]').filter({ hasText: '2 phones paired' }).waitFor();
      assert.equal((await check()).revision, saved.revision);
    }
  }
  await Promise.all(group.map((p) =>
    app(p).locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' })));
  saved = await check();
  assert.ok(Object.keys(saved.receipts ?? {}).length === guests.length);
  if (mode === 'voyage') {
    const seats = await Promise.all(group.map((p) => record(p, id)));
    const active = group[seats.findIndex((t) => t.client === saved.state!.gameState!.currentPlayerId)];
    const frame = app(active);
    await frame.locator('.og-show').waitFor({ state: 'detached' });
    if (await frame.locator('.robber-targets').count())
      await frame.locator('[aria-label^="Pirate "]').last().tap();
    await tap(active,'Sail');
    await frame.locator('[aria-label^="Explore "]').first().tap();
    await host.waitForFunction((id) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table;
      return Object.keys(t.state.gameState.private.chart).length < 6;
    }, id);
    saved = await check();
  }
  for (const p of [...guests, host]) await exit(p);
  // Opening the same save on each phone is enough. This also checks guest-first startup.
  for (const p of [...guests,host])
    await p.locator('[data-save="' + id + '"] [data-role=resume]').tap();
  await pairedStatus(group);
  assert.equal((await check()).revision, saved.revision);
  console.log('Paired scenarios, private views, guest moves, auto roll and automatic saved seats passed');
  if (mode === 'knights') {
    await pairedMarket(group,id);
    if (process.argv.includes('--science')) await pairedScience(group,id);
    if (process.argv.includes('--commerce')) await pairedCommerce(group,id);
    if (process.argv.includes('--politics')) await pairedPolitics(group,id);
    saved = await check();
  }
  if (process.argv.includes('--recover')) {
    // With neither WebRTC path alive, use the shared recovery prompt. Only
    // the lobby link is replaced here. Table admission must stay automatic.
    const guest = guests[0];
    await guest.evaluate(() =>
      (window as unknown as { testChannels: RTCDataChannel[] }).testChannels.forEach((c) => c.close()));
    await Promise.all([host, guest].map((p) => p.locator('[data-mend=code]').tap({timeout:35000})));
    await exchangeCodes(host,guest);
    await pairedStatus(group);
    assert.equal((await check()).revision, saved.revision);
    console.log('Both paths lost, lobby code fallback and automatic seat recovery passed');
  }
}

try {
  const chrome = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  browsers.push(chrome);
  const host = await phone(chrome);
  const knights = process.argv.includes('--knights');
  const watch = knights || process.argv.includes('--watch');
  const voyage = process.argv.includes('--voyage');
  const picker = process.argv.includes('--launcher');
  const shores = process.argv.includes('--shores');
  const two = process.argv.includes('--classic-pair');
  const variants = two || shores || picker || watch || voyage || process.argv.includes('--variants');
  if (!process.argv.includes('--paired') && !variants) {
    await classic(host);
    await shared(host, 3);
  }
  const safari = process.argv.includes('--webkit') ? await webkit.launch() : chrome;
  if (safari !== chrome) browsers.push(safari);
  const guest = await phone(safari, 320, 640);
  if (two) {
    await pairedClassic(host,guest);
  } else if (picker) {
    await Promise.all([launcher(host),launcher(guest)]);
  } else if (shores) {
    await Promise.all([shared(host,3,'far-shores'), shared(guest,6,'far-shores')]);
  } else if (watch || voyage) {
    await host.screenshot({ path: resolve(files, 'modes.png') });
    if (voyage) await Promise.all([shared(host, 3, 'voyage'), shared(guest, 6, 'voyage')]);
    else if (!process.argv.includes('--paired')) await shared(host, 3, knights ? 'knights' : 'watch');
  } else if (variants) {
    await host.screenshot({ path: resolve(files, 'modes.png') });
    await Promise.all([shared(host, 4, 'harbors'), shared(guest, 5, 'friendly')]);
  } else if (!process.argv.includes('--paired')) await shared(guest, 6);
  if (!two && !picker && !process.argv.includes('--shared'))
    await paired([host, guest, await phone(chrome)], shores ? 'far-shores' : knights ? 'knights' : watch ? 'watch' : voyage ? 'voyage' : 'twin-isles');
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(errors);
  for (const [i, p] of phones.entries()) {
    console.log((await p.locator('body').innerText()).slice(0, 450));
    if (await p.locator('iframe').count()) console.log((await app(p).locator('body').innerText()).slice(0, 450));
    await p.screenshot({ path: resolve(files, 'error-' + i + '.png') });
  }
  throw e;
} finally {
  for (const b of browsers) await b.close();
  await server.close();
}
