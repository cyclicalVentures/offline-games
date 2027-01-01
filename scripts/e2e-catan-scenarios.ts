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
const limitedSeats = (id:string) => ['trade-wagons','new-shores','pirate-islands'].includes(id);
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
    const expedition=!classic && expeditionGame(id);
    assert.ok(text.includes(classic || expedition ? '2–4 Wi-Fi' : '3–4 Wi-Fi'));
    const range=id==='land-ho'?'2–4':expedition?'2–6':limitedSeats(id)?'3–4':'3–6';
    assert.ok(text.includes(range+' shared'));
    assert.ok((await role(p,'local').innerText()).includes(range));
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
const lairGames = ['pirate-lairs','fish-catan','explorers-pirates'];
const expeditionGame = (mode:string) => mode==='land-ho' || mode==='spices-catan' || lairGames.includes(mode);
const fishGame = (mode:string) => ['fish-catan','spices-catan','explorers-pirates'].includes(mode);
async function enterTokens(p:Page,seats:number) {
  const f=app(p), input=f.locator('[aria-label="Lair numbers"]');
  const start=f.getByRole('button',{name:'Start game',exact:true});
  await input.waitFor();
  assert.equal(await start.isDisabled(),true);
  await input.fill('7');
  assert.equal(await input.getAttribute('aria-invalid'),'true');
  assert.equal(await start.isDisabled(),true);
  // Synthetic copies of the example reverse. No default game inventory.
  await input.fill(Array(seats>4?8:6).fill(3).join(' '));
  assert.equal(await input.getAttribute('aria-invalid'),'false');
  assert.ok(await input.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
}
const cities = process.argv.includes('--cities');
const patrolMode = cities ? 'cities-knights' : 'knights';
const shipping = (mode:string) => scenarios[mode as Scenario]?.family === 'Seafarers';
// A sorted inventory for exercising the input, not a claim about the printed order.
const testDiscs = [2,3,4,5,6,8,9,10,11,12].flatMap(n=>Array(n===2||n===12?2:3).fill(n));
const traderBoard = (mode:string) => 'traderSetup' in (scenarios[mode as Scenario] ?? {});
async function enterTraderDiscs(p:Page,count:number,mode:string) {
  const f = app(p);
  await f.getByText(/2025 · Variable setup/).first().waitFor();
  const input = f.getByRole('textbox',{name:'Extension disc numbers'});
  const start = f.getByRole('button',{name:'Start game',exact:true});
  if (count<=4 || mode==='barbarian-attack') return assert.equal(await input.count(),0);
  await input.waitFor();
  assert.ok(await start.isDisabled());
  await input.fill([7,...testDiscs.slice(1)].join(' '));
  assert.ok(await start.isDisabled());
  await input.fill(testDiscs.join(' '));
  assert.ok(await start.isEnabled());
  assert.ok(await input.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
  if (mode==='friendly' || mode==='harbors') {
    const second=f.locator('.sc-row').filter({hasText:'Robber on desert'}).getByRole('button',{name:'2',exact:true});
    await second.tap();
    assert.equal(await second.getAttribute('aria-pressed'),'true');
  }
}
async function shared(p: Page, count: number, mode = 'twin-isles', legacy = false) {
  const ocean = shipping(mode);
  const chart = expeditionGame(mode) || ['four-islands','new-shores','fog-islands','through-desert','forgotten-tribe','cloth-trade','new-world','wonders','pirate-islands','fishing','friendly','harbors','merchant-trains','rivers','barbarian-attack','trade-wagons'].includes(mode);
  const label = chart ? (legacy ? 'legacy-' : '') + mode + '-' : '';
  await p.locator('[data-mode="' + mode + '"]').tap();
  if (mode==='trade-wagons') {
    const hint=p.locator('[data-scenario-hint]');
    await hint.getByText(/5–6 pending/).first().waitFor();
    assert.ok((await hint.innerText()).includes('3–4 shared'));
    assert.ok((await role(p,'local').innerText()).includes('3–4'));
  }
  await role(p, 'local').tap();
  if (mode==='trade-wagons') {
    await app(p).getByText(/5–6 pending verification/).waitFor();
    for (const n of [3,4,5,6])
      assert.equal(await app(p).getByRole('button',{name:String(n),exact:true}).isDisabled(),n>4);
    console.log('New cargo games restricted to 3–4, 5–6 marked pending',p.viewportSize()?.width);
  }
  await tap(p, String(count));
  if (traderBoard(mode)) await enterTraderDiscs(p,count,mode);
  if (mode==='pirate-lairs' && count<=4) {
    await tap(p,'Shuffle');
    await tap(p,'Printed');
  }
  if (lairGames.includes(mode)) await enterTokens(p,count);
  if (mode==='cities-knights' && count>4) assert.equal(await app(p).getByRole('button',{name:'Variable'}).count(),0);
  if (mode==='new-shores' || mode==='pirate-islands') for (const size of ['5','6'])
    assert.ok(await app(p).getByRole('button',{name:size,exact:true}).isDisabled());
  if (process.argv.includes('--variable') && count<5 && ocean) {
    await tap(p,'Variable');
    if (mode === 'cloth-trade') await app(p).locator('.sc-row').filter({hasText:'Robber on 12'}).getByRole('button',{name:'2'}).tap();
  }
  if (mode === 'new-world' && process.argv.includes('--adjust-world')) {
    await app(p).getByRole('button',{name:'Adjust tile 0',exact:true}).tap();
    await app(p).getByLabel('Terrain',{exact:true}).selectOption('desert');
    await tap(p,'Done');
  }
  await p.screenshot({ path: resolve(files, label + 'setup-' + count + '.png') });
  await tap(p, 'Start game');
  const frame = app(p);
  const target = frame.locator('.sc-target').first();
  const earlyCard=process.argv.includes('--before-roll') && traderBoard(mode) && mode!=='barbarian-attack';
  if (mode==='land-ho') await frame.locator('[data-vessel]').first().waitFor();
  else await target.waitFor();
  if (mode==='cities-knights') {
    const g=(await record(p)).state!.gameState!;
    const {settings}=g as unknown as {settings:{boardSetup:string;paired:boolean}};
    assert.equal(settings.boardSetup,count>4 ? 'fixed' : 'variable');
    assert.equal(settings.paired,count>4);
    assert.equal(g.hexes.length,count>4?30:19);
    assert.equal((g as unknown as {bank:{paper:number}}).bank.paper,count>4 ? 18 : 12);
    const seats=g.players.map((q) => q.id);
    const first=seats.indexOf(g.currentPlayerId);
    assert.deepEqual(g.turnOrder,seats.slice(first).concat(seats.slice(0,first)));
  }
  if (process.argv.includes('--variable') && count<5 && ocean) {
    const game = (await record(p)).state!.gameState! as unknown as {
      settings:{boardSetup:string},hexes:{numberToken:number,hasRobber:boolean}[]
    };
    assert.equal(game.settings.boardSetup,'variable');
    if (mode === 'cloth-trade') assert.ok(game.hexes.filter((h) => h.numberToken===12)[1].hasRobber);
  }
  if (mode === 'new-world' && process.argv.includes('--adjust-world'))
    assert.equal(((await record(p)).state!.gameState!.hexes[0] as {type:string}).type,'desert');
  if (traderBoard(mode)) {
    const saved=(await record(p)).state!;
    const g=saved.gameState! as unknown as {
      settings:{tradersEdition:number};log:{text:string}[];bank:Record<string,number>;
      hexes:{numberToken:number|null;type:string;hasRobber:boolean}[];
    };
    assert.equal(g.settings.tradersEdition,2025);
    assert.ok(g.log.filter(x=>x.text.endsWith(' for first turn')).length>=count);
    assert.deepEqual(Object.values(g.bank),Array(5).fill(count>4?24:19));
    assert.equal(saved.devCardDeckOrder.length,mode==='barbarian-attack'?26:count>4?34:25);
    if (mode==='barbarian-attack') {
      assert.deepEqual(g.hexes.map(h=>h.numberToken),count>4 ?
        [12,9,3,4,5,10,8,5,11,6,3,null,null,8,10,4,6,null,null,3,8,11,9,6,4,9,10,2,5,11] :
        [3,8,null,9,4,5,10,12,6,10,8,11,4,9,3,5,null,6,2]);
      const castles=frame.locator('[data-castle]');
      assert.deepEqual(await castles.evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('data-castle')))),count>4?[12,17]:[16]);
      for(const castle of await castles.all())
        assert.deepEqual(await castle.locator('[data-loss-die]').allTextContents(),['3','6','5','4','1','2']);
    } else if (count>4) assert.deepEqual([2,1,0,3,7,12,18,23,27,28,29,26,22,17,11,6,5,4,8,13,19,24,25,21,16,10,9,14,20,15]
      .map(i=>g.hexes[i].numberToken).filter(Boolean),testDiscs);
    if (mode==='friendly' || mode==='harbors') {
      const deserts=g.hexes.filter(h=>h.type==='desert');
      assert.equal(deserts.length,count>4?2:1);
      assert.deepEqual(g.hexes.filter(h=>h.hasRobber),[deserts.at(-1)]);
      assert.ok(deserts.every(h=>h.numberToken===null));
    }
    console.log('Variable setup, opening rolls, bank, deck and printed disc checks',mode,count);
  }
  await p.screenshot({ path: resolve(files, label + 'board-' + count + '.png') });
  assert.equal(await role(p, 'auto-roll').getAttribute('aria-pressed'), 'true');
  if (earlyCard) await role(p,'auto-roll').tap();
  if (chart) {
    const original = p.viewportSize()!;
    for (const dimensions of [original,{width:original.height,height:original.width}]) {
      await p.setViewportSize(dimensions);
      const blocked = await frame.locator('main').evaluate(async (element) => {
        await new Promise(requestAnimationFrame);
        const board = element.querySelector('svg')!.getBoundingClientRect();
        const zoom = element.querySelector('.board-zoom-controls')!.getBoundingClientRect();
        const overlap = zoom.top < board.bottom - 1 && zoom.left < board.right - 1;
        const offscreen = board.width < 100 || board.height < 100 || board.left < 0 ||
          board.right > innerWidth || zoom.right > innerWidth || zoom.bottom > innerHeight;
        return {overlap,offscreen};
      });
      assert.deepEqual(blocked,{overlap:false,offscreen:false});
      if (dimensions.width > dimensions.height)
        await p.screenshot({path:resolve(files,label+'landscape-'+count+'.png')});
    }
    await p.setViewportSize(original);
  }
  if (mode === 'new-world') {
    const n = count > 4 ? 11 : 10;
    for (let i=0;i<n;i++) {
      if (i) await tap(p,'Show Cards');
      await frame.locator('[aria-label^="Port at "]').first().tap();
    }
    if ((n-1)%count) await tap(p,'Show Cards');
    await frame.locator('[aria-label^="settlement "]').first().waitFor();
    await p.screenshot({path:resolve(files,label+'ports-'+count+'.png')});
  }
  if (expeditionGame(mode) && mode!=='land-ho') {
    const placements = count===2 ? 8 : count*2;
    for (let i=0;i<placements+count*2;i++) {
      if (count===2 ? [1,2,3,5,6,7,10].includes(i) :
          i<placements ? i && i!==count : (i-placements)%2===0 && i!==placements) await tap(p,'Show Cards');
      if (count===2 && [2,3,6,7].includes(i))
        await frame.getByText(i<4?'Place a neutral harbor':'Place a neutral settlement').waitFor();
      const label = i<placements?'settlement':i%2?'Launch':'road';
      await frame.locator('[aria-label^="'+label+' "]').first().tap();
      if (i===(count===2 ? 2 : placements)) {
        await exit(p);
        await role(p,'resume').first().tap();
      }
    }
    await tap(p,'Show Cards');
  }
  const rounds = expeditionGame(mode) ? 0 : mode === 'cloth-trade' ? 3 : 2;
  for (let i = 0; i < count * rounds; ++i) {
    if (i % count) await tap(p, 'Show Cards');
    const launch = mode === 'fog-islands' && !i ? launchIntoFog(await record(p)) : null;
    if (launch) await frame.locator('[aria-label="settlement '+launch.vertex+'"]').tap();
    else await target.tap();
    if (ocean) {
      const ship = frame.getByRole('button', { name: 'Ship', exact: true });
      await ship.waitFor();
      if (await ship.isEnabled()) await ship.tap();
    } else if (mode === 'voyage' && i < count) {
      await frame.locator('[aria-label^="ship "]').first().waitFor();
    } else {
      await frame.locator('[aria-label^="road "]').first().waitFor();
    }
    if (launch) await frame.locator('[aria-label="ship '+launch.edge+'"]').tap();
    else await target.tap();
    if (mode === 'new-world' && count > 4) {
      while ((await record(p)).state!.gameState!.phase === 'gold') await tap(p,'wood');
    }
    if (mode === 'fog-islands') {
      const state = (await record(p)).state!.gameState!;
      if (launch) assert.ok((state.hexes[launch.tile] as {type:string}).type !== 'fog');
      if (state.phase === 'gold') await tap(p,'wood');
    }
    if (i === 0) {
      if (legacy) {
        // Simulate a saved pre-paired variant on the normal resume path.
        await p.frames().find((f) => f.parentFrame()===p.mainFrame())!.evaluate(async () => {
          const store = await window.testStore;
          const board = structuredClone(store.getState().gameState) as unknown as {settings:{paired?:boolean}};
          delete board.settings.paired;
          Reflect.deleteProperty(board.settings,'tradersEdition');
          (store as unknown as {setState(input:object):void}).setState({gameState:board});
        });
      }
      await exit(p);
      await role(p, 'resume').first().tap();
    }
  }
  if (rounds === 3) await tap(p,'Show Cards');
  if (earlyCard || process.argv.includes('--before-roll') && mode==='new-shores') {
    await p.frames().find((fr) => fr.parentFrame()===p.mainFrame())!.evaluate(async () => {
      const store=await window.testStore;
      const gameState=structuredClone(store.getState().gameState);
      const deck=[...(store.getState() as unknown as {devCardDeckOrder:string[]}).devCardDeckOrder];
      const roller=gameState.players.find((q) => q.id===gameState.currentPlayerId)!;
      roller.devCards.push(...deck.splice(deck.indexOf('road_building'),1));
      Object.assign(gameState,{devCardDeckCount:deck.length});
      (store as unknown as {setState(input:object):void}).setState({gameState,devCardDeckOrder:deck});
    });
    await tap(p,'Dev Cards');
    await frame.getByRole('button',{name:/Road Building/}).first().tap();
    await tap(p,'Build Roads');
    await frame.locator('[aria-label^="road "]').first().tap();
    await frame.getByText('Free routes · 1 left').waitFor();
    const saved=await record(p);
    await exit(p);
    await p.locator('[data-save="'+saved.id+'"] [data-role=resume]').tap();
    await frame.getByText('Free routes · 1 left').waitFor();
    if (earlyCard) await frame.locator('[aria-label^="road "]').first().tap();
    else {
      await tap(p,'Ship');
      await frame.locator('[aria-label^="ship "]').first().tap();
    }
    assert.equal((await record(p)).state!.gameState!.phase,'roll');
    if (earlyCard) await role(p,'auto-roll').tap();
    console.log('Pre-roll card, first route, save, second route and outstanding roll passed',mode,count);
  }
  await frame.locator('button[data-auto-roll]').waitFor();
  if (mode === 'new-world' && count > 4) {
    // A production roll can immediately pass the device for a gold choice.
    await p.waitForFunction((id) =>
      !!JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.lastDiceRoll,(await record(p)).id);
    const reveal = frame.getByRole('button',{name:'Show Cards',exact:true});
    while ((await record(p)).state!.gameState!.phase === 'gold') {
      if (await reveal.count()) await reveal.tap();
      await tap(p,'wood');
    }
    if (await reveal.count()) await reveal.tap();
  } else await frame.locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' });
  await frame.locator('.og-show').waitFor({ state: 'detached' });
  if (await frame.locator('.robber-targets').count()) {
    if (mode === 'voyage') await frame.locator('[aria-label^="Pirate "]').last().tap();
    else await frame.locator(ocean && mode !== 'cloth-trade' && mode !== 'wonders' ? '[aria-label^="Pirate "]' : '[aria-label^="Robber "]').first().tap();
    if (await frame.locator('[aria-label="Steal from"]').count())
      await frame.locator('[aria-label="Steal from"] button').last().tap();
  }
  if (expeditionGame(mode)) {
    assert.equal(await role(p,'auto-end').isVisible(),false);
    if ((await record(p)).state!.gameState!.phase==='move_robber')
      await frame.locator('[aria-label^="Pirate "]').first().tap();
    assert.equal(await frame.locator('[data-harbor]').count(),count);
    assert.equal(await frame.locator('[data-vessel]').count(),count);
    if (count===2) await checkObstacles(p,mode);
    if (mode==='pirate-lairs' && count<=4) {
      const hexes=(await record(p)).state!.gameState!.hexes as {type:string;island:number|null}[];
      assert.deepEqual(hexes.filter(h=>h.island===0).map(h=>h.type),['pasture','forest','field','pasture','hill','mountain',
        'pasture','mountain','forest','field','pasture','forest','mountain','hill','forest']);
    }
    await tap(p,'Trade');
    assert.ok(await frame.locator('[aria-label="Give gold"]').isVisible());
    assert.match(await frame.locator('[aria-label="Give wood"]').innerText(),/3:1/);
    await tap(p,'Done');
    assert.ok(await frame.locator('footer').evaluate((el) => el.scrollWidth<=el.clientWidth));
  }
  if (mode==='trade-wagons') {
    assert.equal(await role(p,'auto-end').isVisible(),false);
    const board=(await record(p)).state!.gameState! as unknown as {
      settings:{cargoEdition:number};hexes:{plaza?:string;numberToken?:number}[];
      edges:{land:number[];bandit?:number;blocked?:boolean}[];
    };
    assert.equal(board.settings.cargoEdition,2025);
    assert.deepEqual(board.hexes.flatMap((h,i)=>h.plaza?[[i,h.plaza]]:[]),
      [[2,'quarry'],[7,'castle'],[18,'glassworks']]);
    assert.deepEqual(board.edges.filter(e=>e.bandit).map(e=>e.land),[[1,5],[8,12],[14,15]]);
    assert.equal(board.edges.filter(e=>e.blocked).length,9);
    assert.equal((await record(p)).state!.devCardDeckOrder.length,25);
    if ((await record(p)).state!.gameState!.phase==='move_robber') {
      await frame.locator('[aria-label^="Choose raider "]').first().tap();
      await frame.locator('[aria-label^="Place raider "]').last().tap();
    }
    assert.equal(await frame.locator('[data-plaza]').count(),3);
    assert.equal(await frame.locator('[data-cart]').count(),count);
    assert.equal(await frame.locator('[data-bandit]').count(),3);
    await tap(p,'Wagon details');
    await frame.getByText(/4 MP · 1 gold per delivery/).waitFor();
    await tap(p,'Done');
  }
  if (mode==='barbarian-attack') {
    const steal = frame.getByRole('dialog',{name:'Seven · Take a card'});
    if (await steal.count()) await steal.locator('button').first().tap();
    assert.equal(await frame.locator('[data-castle]').count(),count>4?2:1);
    assert.equal(await frame.locator('[data-raiders]').count(),2);
    const board = (await record(p)).state!.gameState!;
    assert.equal(board.devCardDeckCount,26);
    for (const q of board.players) {
      const buildings = q as unknown as {settlementsBuilt:number;citiesBuilt:number};
      assert.equal(buildings.settlementsBuilt,1);
      assert.equal(buildings.citiesBuilt,1);
    }
    await tap(p,'Trade');
    await frame.getByText(/2 gold buys one card/).waitFor();
    await tap(p,'Done');
  }
  if (mode === 'rivers') {
    assert.equal(await frame.locator('[data-crossing]').count(),count>4 ? 10 : 7);
    assert.equal(await frame.locator('[data-river]').count(),count>4 ? 10 : 7);
    const original = p.viewportSize()!;
    for (const size of [original,{width:original.height,height:original.width}]) {
      await p.setViewportSize(size);
      const fits = await frame.getByRole('button',{name:'Build bridge'}).evaluate(async (el) => {
        await new Promise(requestAnimationFrame);
        const b = el.getBoundingClientRect();
        return b.left>=0 && b.right<=innerWidth && b.bottom<=innerHeight && b.top>=0 && b.height>=32;
      });
      assert.ok(fits,'Bridge control outside the phone viewport');
      if (size.width>size.height) await p.screenshot({path:resolve(files,label+'controls-'+count+'.png')});
    }
    await p.setViewportSize(original);
    await tap(p,'Trade');
    await frame.getByText(/2 gold buys one card/).waitFor();
    await tap(p,'Done');
  }
  if (mode === 'merchant-trains') {
    const board=(await record(p)).state!.gameState! as unknown as {
      wagons:number;vertices:{spoke?:number}[];edges:{land:number[]}[];
    };
    assert.equal(board.wagons,count>4?33:22);
    assert.deepEqual(await frame.locator('[data-water]').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('data-water')))),
      count>4?[8,21]:[9]);
    assert.deepEqual(board.vertices.flatMap(v=>v.spoke==null?[]:[board.edges[v.spoke].land]),count>4 ?
      [[3,7],[4,9],[13,14],[15,20],[16,22],[25,26]] : [[4,8],[5,10],[13,14]]);
  }
  if (mode === 'fishing') {
    assert.equal(await frame.locator('[data-ground]').count(),count>4 ? 8 : 6);
    assert.equal(await frame.locator('[data-lake]').count(),count>4 ? 2 : 1);
    const g=(await record(p)).state!.gameState! as unknown as {
      grounds:{ids:number[]}[];vertices:{adjacentHexIds:number[]}[];
    };
    assert.deepEqual(g.grounds.map(s=>g.vertices[s.ids[1]].adjacentHexIds),count>4 ?
      [[1,2],[2,6],[11,17],[22,26],[27,28],[23,27],[12,18],[7,12]] :
      [[0,1],[6,11],[11,15],[16,17],[12,16],[0,3]]);
    await tap(p,'Fish actions');
    await frame.getByRole('dialog',{name:/Fish ·/}).waitFor();
    await tap(p,'Done');
  }
  if (mode === 'pirate-islands') {
    assert.equal(await frame.locator('[data-goal]').count(),count*2);
    if (await frame.getByRole('dialog',{name:'Seven · Take a card'}).count()) await tap(p,'Pass');
  }
  if (mode === 'wonders') {
    await tap(p,'Wonders');
    const panel = frame.getByRole('dialog',{name:'Wonders'});
    assert.equal(await panel.locator('[aria-label^="Claim "]').count(),count>4 ? 7 : 5);
    await p.screenshot({path:resolve(files,'wonder-claims-'+count+'.png')});
    await tap(p,'Done');
  }
  await p.screenshot({ path: resolve(files, label + 'play-' + count + '.png') });
  if (mode === patrolMode && count===3 && process.argv.includes('--science')) return scienceChecks(p);
  if (mode === 'watch' || mode === patrolMode && count===3) await cityChecks(p,mode === patrolMode);
  else if (mode === 'voyage') await voyageChecks(p, count);
  else if (count === 3 && mode === 'twin-isles') await endChecks(p, true);
  else if (expeditionGame(mode)) {
    await tap(p,'Sail');
    await frame.locator('[aria-label^="Sail "]').first().waitFor();
    if (fishGame(mode)) {
      await tap(p,'Roll fish');
      await frame.getByText(/Fish [1-6]/).first().waitFor();
      assert.equal(await frame.locator('[data-anchor]').count(),2);
    }
    await exit(p);
    await role(p,'resume').first().tap();
    await frame.locator('[aria-label^="Sail "]').first().waitFor();
    if (fishGame(mode)) assert.equal(await frame.getByRole('button',{name:'Roll fish'}).count(),0);
    await tap(p,'Finish turn');
  } else if (mode==='trade-wagons') {
    await tap(p,'Drive');
    await frame.locator('[aria-label^="Travel "]').first().waitFor();
    await tap(p,'Finish turn');
  } else await tap(p, 'End');
  await tap(p, 'Show Cards');
  if (count > 4 && !legacy && (expeditionGame(mode) || ocean || mode === 'cities-knights' || ['fishing','friendly','harbors','merchant-trains','rivers','barbarian-attack','trade-wagons'].includes(mode)) && mode !== 'twin-isles') {
    const saved = await record(p);
    const g = saved.state!.gameState!;
    assert.equal(g.currentPlayerId, g.turnOrder[3]);
    assert.equal(g.phase,'action');
    await tap(p,'Bank');
    await tap(p,'Done');
    await exit(p);
    await p.locator('[data-save="' + saved.id + '"] [data-role=resume]').tap();
    if (mode === 'pirate-islands') await frame.getByText(/Warships 0/).waitFor();
    else await frame.getByText('Second turn · Bank only').waitFor();
    if (['harbors','friendly'].includes(mode)) {
      await p.screenshot({path:resolve(files,label+'second-turn.png')});
      assert.equal(await frame.getByRole('button',{name:'Trade',exact:true}).count(),0);
    }
    if (expeditionGame(mode)) {
      await tap(p,'Sail');
      await tap(p,'Finish turn');
    } else if (mode==='trade-wagons') {
      await tap(p,'Drive');
      await tap(p,'Finish turn');
    } else await tap(p,'End');
    await tap(p,'Show Cards');
    await frame.locator('button[data-auto-roll]').waitFor();
    assert.equal((await record(p)).state!.gameState!.currentPlayerId,g.turnOrder[1]);
  } else if (count > 4) {
    if (legacy) {
      const old = await record(p);
      assert.equal(old.state!.gameState!.phase,'special_building');
      await exit(p);
      await p.locator('[data-save="'+old.id+'"] [data-role=resume]').tap();
      await frame.getByRole('button',{name:'Pass',exact:true}).waitFor();
      assert.equal((await record(p)).state!.gameState!.phase,'special_building');
      await p.screenshot({path:resolve(files,label+'special-restored.png')});
    }
    await tap(p,'Pass');
  }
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
  await tap(p,cities ? 'Alchemy' : 'Set dice');
  await tap(p,'Red 2');
  await tap(p,'White 4');
  await patrolLayout(p,'set-dice','.sc-panel');
  await tap(p,'Play · 6');
  await f.getByText('Science · 2',{exact:true}).waitFor();
  await f.locator('.og-show').waitFor({state:'detached'});
  await patrolLayout(p,'hand','footer');
  await controls.tap();
  await patrolLayout(p,'progress','.sc-panel');
  await tap(p,cities ? 'Crane' : 'Lift');
  await tap(p,'Science 1 · 0 paper');
  await controls.tap();
  await tap(p,cities ? 'Invention' : 'Swap numbers');
  const first=f.locator('[aria-label^="Swap 3 on tile "]').first();
  const second=f.locator('[aria-label^="Swap 9 on tile "]').first();
  const a=Number((await first.getAttribute('aria-label'))!.split(' ').at(-1));
  const b=Number((await second.getAttribute('aria-label'))!.split(' ').at(-1));
  await first.tap();
  await tap(p,'Cancel');
  await tap(p,'Progress cards · 2');
  await tap(p,cities ? 'Invention' : 'Swap numbers');
  await first.tap();
  await second.tap();
  await tap(p,'Progress cards · 1');
  await tap(p,cities ? 'Road Building' : 'Pavers');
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
    await f.getByRole('button',{name:cities ? 'Merchant' : 'Orchard',exact:true}).first().tap();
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
        const saved=board as unknown as {scenario:string;progressStock?:Record<string,number>;private:{piles:Record<string,string[]>}};
        if (saved.scenario==='knights') {
          // Resume a pre-Science Patrol game with its original progress hands.
          delete saved.progressStock;
          saved.private.piles={paper:[],cloth:[],coin:[]};
        }
        const {paper,cloth,coin}=saved.private.piles;
        for (const q of board.players) {
          sites.find((v) => !v.building && !v.knight)!.knight = {playerId:q.id,active:true,rank:1};
          q.devCards = saved.progressStock ? ['merchant','merchant','levy','intel'].flatMap((card) => {
            const pile = card==='intel' ? coin : cloth;
            return pile.splice(pile.indexOf(card),1);
          }) : ['orchard','kiln','rally','iron'];
        }
        if (saved.progressStock) {
          for (const pile of [paper,coin]) if (['press','charter'].includes(pile.at(-1)!)) pile.unshift(pile.pop()!);
          saved.progressStock={paper:paper.length,cloth:cloth.length,coin:coin.length};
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
          await f.getByRole('button',{name:cities ? 'Merchant' : 'Orchard',exact:true}).first().tap();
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

async function pairedRaid(group:Page[],id:string) {
  const [host,builder,scientist]=group;
  const client=(await record(builder,id)).client;
  const siteId=await host.frames().find((fr) => fr.parentFrame() === host.mainFrame())!.evaluate(async (client) => {
    const store=await window.testStore;
    const board=structuredClone(store.getState().gameState);
    const next=board.players.find((q) => q.id===client)!;
    const other=board.players.find((q) => q.id!==client && q.id!==board.currentPlayerId)!;
    board.turnOrder=[board.currentPlayerId,client,other.id];
    const city=board.vertices.find((v) => v.building?.playerId===client &&
      (v.building as {type?:string}).type==='city')!;
    for (const v of board.vertices) {
      if (next.settlementsBuilt===5) break;
      if (v.building || v.adjacentVertexIds.some((i) => board.vertices[i].building)) continue;
      Object.assign(v,{building:{type:'settlement',playerId:client}});
      ++next.settlementsBuilt;
    }
    if (next.settlementsBuilt!==5) throw Error('Expected all five settlements in use');
    for (const k of ['ore','ore','ore','wheat','wheat']) { ++next.resources[k]; --board.bank[k]; }
    const state=board as unknown as {private:{seed:number;piles:{paper:string[]}};progressStock:{paper:number}};
    const cards=state.private.piles.paper;
    next.devCards=cards.splice(cards.indexOf('clinic'),1);
    state.progressStock.paper=cards.length;
    (other as unknown as {levels:{paper:number}}).levels.paper=3;
    const adjacent=board.vertices.filter((v) => v.building?.playerId===other.id)
      .flatMap((v) => v.adjacentHexIds.map((i) => board.hexes[i].numberToken));
    // Each seed gives a fleet face. Pick a roll with no production for the scientist.
    const seeds=[51,0,27,8,3,null,4,34,5,38,30];
    state.private.seed=seeds.find((n,i) => n!=null && !adjacent.includes(i+2))!;
    Object.assign(board,{fleet:6,attacks:0});
    (store as unknown as {setState(input:object):void}).setState({gameState:board});
    return city.id;
  },client);
  await tap(host,'End');
  await app(builder).locator('[data-auto-roll]').waitFor();
  const choice=app(scientist).getByRole('dialog',{name:/Science III/});
  await choice.waitFor();
  const before=await record(host,id);
  assert.equal(before.state!.gameState!.phase,'gold');
  assert.equal(await app(builder).getByRole('button',{name:'End',exact:true}).count(),0);
  await interruptPhone(scientist,650);
  await pairedStatus(group);
  await choice.waitFor();
  await scientist.screenshot({path:resolve(files,'science-pass-restored.png')});
  await tap(scientist,'Pass');
  const site=app(builder).locator('[data-rebuild="'+siteId+'"]');
  await site.waitFor();
  await app(builder).getByRole('button',{name:'End',exact:true}).waitFor();
  await exit(builder);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await builder.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await site.waitFor();
  await tap(builder,'Progress cards · 1');
  await tap(builder,cities ? 'Medicine' : 'Clinic');
  const discounted=app(builder).locator('[aria-label^="Upgrade settlement "]');
  assert.equal(await discounted.count(),1);
  assert.equal(await discounted.first().getAttribute('aria-label'),'Upgrade settlement '+siteId);
  await tap(builder,'Cancel');
  await app(builder).locator('.sc-build [title^="City ("]').tap();
  const targets=app(builder).locator('[aria-label^="city "]');
  await targets.first().waitFor();
  assert.equal(await targets.count(),1);
  assert.equal(await targets.first().getAttribute('aria-label'),'city '+siteId);
  await builder.screenshot({path:resolve(files,'rebuild-restored.png')});
  await targets.tap();
  await Promise.all(group.map((p) => app(p).locator('[data-rebuild]').waitFor({state:'detached'})));
  const after=await record(host,id);
  assert.equal(after.revision,before.revision+2);
  const owner=after.state!.gameState!.players.find((p) => p.id===client) as unknown as
    {settlementsBuilt:number;citiesBuilt:number;devCards:string[]};
  assert.equal(owner.settlementsBuilt,5);
  assert.equal(owner.citiesBuilt,1);
  assert.deepEqual(owner.devCards,['clinic']);
  console.log('Raid at full supply, optional Science after primary loss and saved guest city priority passed');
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
  await tap(guest,cities ? 'Espionage' : 'Spyglass');
  await chooseHost();
  await app(guest).getByRole('dialog',{name:cities ? 'Espionage · Kay' : 'Spyglass · Kay'}).waitFor();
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
  await tap(guest,cities ? 'Medicine' : 'Clinic');
  await app(guest).getByRole('dialog',{name:cities ? 'Espionage · Kay' : 'Spyglass · Kay'}).waitFor({state:'detached'});
  await tap(guest,'Progress cards · 3');
  await tap(guest,cities ? 'Treason' : 'Defection');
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
  await tap(guest,cities ? 'Wedding' : 'Celebration');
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
  await tap(guest,cities ? 'Guild Dues' : 'Collect dues');
  await tap(guest,'Kay · 4 points');
  const picking=app(guest).getByRole('dialog',{name:cities ? 'Guild Dues · Kay' : 'Collect dues · Kay'});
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
  await tap(guest,cities ? 'Commercial Harbor' : 'Dock trades');
  await tap(guest,'Kay');
  await tap(guest,'Give wheat');
  await app(host).getByRole('dialog',{name:'Dock exchange'}).waitFor();
  await host.screenshot({path:resolve(files,'dock-reply.png')});
  await tap(host,'Give coin');
  await tap(guest,'Progress cards · 2');
  await tap(guest,cities ? 'Merchant Fleet' : 'Freight');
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
  await tap(guest,cities ? 'Resource Monopoly' : 'Resource levy');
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
  await tap(host,cities ? 'Alchemy' : 'Set dice');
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
  await tap(guest,cities ? 'Irrigation' : 'Harvest');
  await tap(guest,'Return cards');
  await tap(host,'End');
  await app(guest).getByText('Roll or choose both dice').waitFor();
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  assert.equal((await record(guest,id)).client,client);
  await tap(guest,cities ? 'Alchemy' : 'Set dice');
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

type SeaBoard = {
  vertices:{id:number; island:number|null; adjacentEdgeIds:number[]; adjacentVertexIds:number[];
    building?:{playerId:string}; village?:{number:number;partners:string[];left:number}}[];
  edges:{id:number; vertexIds:number[]; reward?:string; port?:string; ship?:{playerId:string}; road?:{playerId:string}; frame?:boolean; sea:number[]; land:number[]}[];
  players:{id:string; homeIslands?:number[]; islands:number[]; hasLongestRoad:boolean; route:number}[];
};

// Find a real route from a guest's opening pieces. Leave every ship, site,
// starting island and cost to the game and use the same taps as the player.
function crossing(g:SeaBoard, id:string, kind:'road'|'ship',toEdge?:number|'village') {
  const home = g.players.find((p) => p.id === id)!.homeIslands ?? [0];
  const queue = new Map<number,number[]>();
  for (const v of g.vertices) if (v.building?.playerId === id ||
      v.adjacentEdgeIds.some((i) => g.edges[i][kind]?.playerId === id)) queue.set(v.id,[]);
  for (const [i,path] of queue) {
    const v = g.vertices[i];
    if (v.building && v.building.playerId !== id) continue;
    if (toEdge === 'village' && path.length && v.village?.number === 6 && !v.village.partners.includes(id))
      return {path,site:v.id,island:v.island};
    if (typeof toEdge === 'number' && v.adjacentEdgeIds.includes(toEdge))
      return {path:[...path,toEdge],site:v.id,island:v.island};
    if (toEdge == null && path.length && v.island && v.island > 0 && !home.includes(v.island) && !v.building &&
        !v.adjacentVertexIds.some((j) => g.vertices[j].building))
      return {path,site:v.id,island:v.island};
    for (const k of v.adjacentEdgeIds) {
      const e = g.edges[k];
      if (e.ship || e.road || e.reward || !(kind === 'road' ? e.land.length : e.sea.length || e.frame)) continue;
      const j = e.vertexIds.find((to) => to !== i)!;
      if (!queue.has(j)) queue.set(j,[...path,k]);
    }
  }
  throw Error('No crossing from guest start');
}
async function buildPath(host:Page,guest:Page,id:string,client:string,path:number[],kind:'road'|'ship',budget=path.length) {
  // Stage just the next roller, a non-seven and enough supplies on the host.
  await host.frames().find((f) => f.parentFrame() === host.mainFrame())!.evaluate(async ({client,length,kind}) => {
    const store = await window.testStore;
    const g = structuredClone(store.getState().gameState);
    const player = g.players.find((p) => p.id === client)!;
    const leader = g.players.find((p) => (p as unknown as {isHost:boolean}).isHost)!;
    g.turnOrder = [leader.id,client,...g.turnOrder.filter((i) => i !== leader.id && i !== client)];
    const scenario = (g as typeof g & {scenario:string}).scenario;
    if (scenario==='rivers') { ++leader.resources.wheat; --g.bank.wheat; }
    if (scenario==='merchant-trains') for (const q of g.players) {
      q.resources.wool++;
      q.resources.wheat++;
      g.bank.wool--;
      g.bank.wheat--;
    }
    let testSeed=3;
    if (['land-ho','pirate-lairs','fish-catan','spices-catan','explorers-pirates'].includes(scenario)) {
      const state = g as unknown as {
        private:{zones:Record<string,{tiles:(string|{farm?:string;shoal?:number})[]}>};
        hexes:{type:string;shoal?:number}[];
        edges:{id:number;vertexIds:number[];sea:number[];fog?:number[]}[];
        vertices:{adjacentHexIds:number[];anchor?:boolean}[];
        vessels:{at:number;playerId:string;load:string[]}[];
      };
      // Position the departing ships and reorder only existing tiles.
      // Subsequent turns preserve the actual positions and cargo.
      const near = state.vertices.map((v) => v.adjacentHexIds.some((j) => state.hexes[j].type==='fog'));
      const edge = state.edges.find((e) => e.sea.length===2 && e.vertexIds.some((i) => near[i]))!;
      const start = state.edges.find((e) => e.sea.length===2 && !e.vertexIds.some((i) => near[i]) &&
        e.vertexIds.some((i) => edge.vertexIds.includes(i)))!;
      const s=state.vessels.find((s) => s.playerId===client)!;
      if (s.load.includes('settler')) {
        s.at=start.id;
        if (scenario==='spices-catan' || scenario==='fish-catan') {
          s.at=state.edges.find((e) => e.sea.length===2 && e.vertexIds.some((i) => state.vertices[i].anchor))!.id;
          s.load=scenario==='spices-catan'?['crew']:[];
        } else if (scenario!=='land-ho') {
          s.load=['crew','crew'];
          const partner=state.vessels.find(t=>t.playerId!==client && t.playerId!==leader.id)!;
          partner.at=s.at;
          partner.load=['crew'];
        }
        for (const {tiles} of Object.values(state.private.zones)) {
          const i=scenario==='land-ho'?tiles.indexOf('hill'):
            scenario==='spices-catan'?tiles.findIndex(t=>typeof t==='object'&&t.farm==='swift'):
            scenario==='fish-catan'?tiles.findIndex(t=>typeof t==='object'&&t.shoal):tiles.indexOf('gold');
          if (i<0) throw Error('Missing discovery');
          tiles.push(tiles.splice(i,1)[0]);
        }
      } else if (scenario==='fish-catan') {
        // Two production dice, then the actual shoal number as the third die.
        const n=state.hexes.find(h=>h.shoal)!.shoal!;
        testSeed=[9,4,3,1,10,7][n-1];
      }
    }
    if (scenario==='trade-wagons') {
      const cart = g as unknown as {
        vertices:{id:number;plaza?:string;adjacentEdgeIds:number[]}[];
        edges:{vertexIds:number[];road?:{playerId:string};bandit?:number}[];
        private:{stacks:{castle:string[]}};stock:{castle:number};
      };
      const quarry = cart.vertices.find((v) => v.plaza==='quarry')!;
      const path = cart.edges[quarry.adjacentEdgeIds.find((i) => !cart.edges[i].road)!];
      path.road = {playerId:leader.id};
      const raider = cart.edges.find(e=>e.bandit===1)!;
      delete raider.bandit;
      path.bandit=1;
      (leader as unknown as {roadsBuilt:number}).roadsBuilt++;
      const stack = cart.private.stacks.castle;
      const [load] = stack.splice(stack.indexOf('tools'),1);
      --cart.stock.castle;
      Object.assign(player,{wagon:{at:path.vertexIds.find((i) => i!==quarry.id),level:1,load}});
    }
    const supply = scenario === 'trade-wagons' ? {wood:1,wool:1,wheat:0,brick:0,ore:1} :
      scenario === 'barbarian-attack' ? {wood:0,wool:2,wheat:6,brick:0,ore:5} :
      scenario === 'merchant-trains' ? {wood:0,wool:0,wheat:2,brick:0,ore:3} :
      scenario === 'wonders' ? {wood:4,wool:12,brick:4,wheat:4,ore:6} :
      {wood:length+1,wool:kind === 'ship' ? length+1 : 1,brick:kind === 'road' ? length+1 : 1,wheat:1};
    for (const [key,n] of Object.entries(supply)) {
      player.resources[key] += n;
      g.bank[key] -= n;
    }
    const patrol = (g as typeof g & {patrol?:number[]}).patrol;
    if (patrol) Object.assign(player,{devCards:['knight'],devCardsBoughtThisTurn:[],devCardPlayedThisTurn:false});
    Object.assign(g,{phase:'action',currentPlayerId:leader.id,pendingDiscarders:[],pirate:patrol?.[4] ?? null,
      private:{...(g as unknown as {private:object}).private,seed:patrol ? 27 : scenario==='barbarian-attack' ? 14 : scenario==='trade-wagons' ? 61 : testSeed}});
    const patch:{gameState:typeof g;devCardDeckOrder?:string[]} = {gameState:g};
    if (scenario==='barbarian-attack') {
      const cards = [...(store.getState() as unknown as {devCardDeckOrder:string[]}).devCardDeckOrder];
      const first = cards.splice(cards.indexOf('castle'),1)[0];
      const second = cards.splice(cards.indexOf('castle'),1)[0];
      patch.devCardDeckOrder = [...cards,first,second];
    }
    (store as unknown as {setState(input:object):void}).setState(patch);
  },{client,length:budget,kind});
  const mode = (await record(host,id)).scenario!;
  if (expeditionGame(mode)) {
    await tap(host,'Sail');
    await tap(host,'Finish turn');
    await app(guest).getByRole('button',{name:'Sail',exact:true}).waitFor();
    await app(guest).locator('.og-show').waitFor({state:'detached'});
    return;
  }
  if (mode==='trade-wagons') {
    await tap(host,'Drive');
    await tap(host,'Finish turn');
  } else await tap(host,'End');
  const frame = app(guest);
  if ((await record(host,id)).scenario==='pirate-islands') {
    // The guest could arm a ship before rolling. Explicitly save the
    // knight for the action phase in this battle fixture.
    await frame.getByRole('button',{name:'Arm ship',exact:true}).waitFor();
    await frame.getByRole('button',{name:/^roll$/i}).tap();
  }
  await frame.locator('.sc-build').waitFor();
  await frame.locator('.og-show').waitFor({state:'detached'});
  for (const edge of path) {
    if (kind === 'road') await frame.locator('.sc-build [title^="Road ("]').tap();
    else await tap(guest,'Ship');
    await frame.locator('[aria-label="'+kind+' '+edge+'"]').tap();
    await guest.waitForFunction(({id,edge,client,kind}) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      return !t.pendingAction && t.state.gameState.edges[edge][kind]?.playerId === client;
    },{id,edge,client,kind});
  }
}

async function checkObstacles(p:Page,mode:string) {
  const f=app(p);
  assert.equal(await f.locator('[data-neutral=settlement]').count(),2);
  assert.equal(await f.locator('[data-neutral=harbor]').count(),2);
  assert.equal(await f.locator('[data-neutral=road]').count(),mode==='land-ho'?2:0);
  const g=(await record(p)).state!.gameState!;
  assert.equal(g.players.length,2);
  assert.equal(g.turnOrder.length,2);
  assert.equal((g as unknown as {vessels:object[]}).vessels.length,2);
  assert.equal((g.vertices as {building?:object}[]).filter(v=>v.building).length,4);
}

// No injected game state. Let the first player complete a real turn if
// necessary, then disconnect the guest while that guest is sailing.
async function pairedDuel(group:Page[],id:string,check:()=>Promise<Table>) {
  const [host,guest]=group;
  const {client,scenario:mode}=await record(guest,id);
  for(const p of group) await checkObstacles(p,mode!);
  for(const p of [host,guest]) {
    if (p===host && (await check()).state!.gameState!.currentPlayerId===client) continue;
    const f=app(p);
    await p.waitForFunction((id) => {
      const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      return t.state.gameState.currentPlayerId===t.client && ['action','move_robber'].includes(t.state.gameState.phase);
    },id);
    await f.locator('.og-announcement').filter({hasText:/rolled/}).waitFor({state:'attached'});
    await f.locator('.og-show').waitFor({state:'detached'});
    if ((await record(p,id)).state!.gameState!.phase==='move_robber')
      await f.locator('[aria-label^="Pirate "]').first().tap();
    await tap(p,'Sail');
    if(p===host) await tap(p,'Finish turn');
  }
  const f=app(guest);
  await f.locator('[aria-label^="Explore "]').first().tap();
  await f.locator('[data-discovery]').waitFor();
  const save=await check();
  assert.equal(save.state!.gameState!.currentPlayerId,client);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await f.locator('[data-discovery]').waitFor();
  await checkObstacles(guest,mode!);
  assert.equal((await record(guest,id)).client,client);
  assert.equal((await check()).revision,save.revision);
  await guest.screenshot({path:resolve(files,mode+'-duel-restored.png')});
  await tap(guest,'Finish turn');
  await host.waitForFunction(({id,client}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.currentPlayerId!==client,{id,client});
  console.log(mode,'two phones, neutral blockers, guest discovery, interrupted link, saved rejoin and turn handoff passed');
}

async function pairedExpedition(group:Page[],id:string,check:()=>Promise<Table>) {
  const [host,guest] = group, client=(await record(guest,id)).client;
  const mode=(await record(host,id)).scenario!;
  const spice=mode==='spices-catan', fish=mode==='fish-catan';
  const capture=mode==='pirate-lairs'||mode==='explorers-pirates';
  await buildPath(host,guest,id,client,[],'ship');
  const f=app(guest);
  await tap(guest,'Sail');
  await f.locator('[aria-label^="Explore "]').first().tap();
  const reveal=capture?/Found lair/:fish?/Found shoal/:spice?/Found spice farm/:/Found hill/;
  await f.getByText(reveal).waitFor();
  const save=await check();
  const g=save.state!.gameState! as unknown as {
    vessels:{at:number;mp:number;playerId:string;stopped:boolean}[];
    private:{zones:Record<string,{tiles:string[]}>;lairs?:Record<number,number>;tokens?:number[]};
    discovery:{index:number};
  };
  assert.ok(g.vessels.some((s) => s.playerId===client && s.mp===0 && s.stopped));
  const hidden=mode==='explorers-pirates'?31:spice?25:mode==='land-ho'?15:21;
  assert.equal(Object.values(g.private.zones).reduce((n,z) => n+z.tiles.length,0),hidden);
  if (capture) {
    assert.equal(g.private.lairs![g.discovery.index],3);
    assert.equal(g.private.tokens!.length,5);
  }
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await f.getByText(reveal).waitFor();
  assert.equal((await check()).revision,save.revision);
  await guest.screenshot({path:resolve(files,mode+'-restored.png')});
  if (capture) {
    const partner=group[2], index=g.discovery.index, edge=g.vessels.find(s=>s.playerId===client)!.at;
    const other=(await record(partner,id)).client;
    for (const [n,p] of [guest,guest,partner].entries()) {
      if (p===partner) {
        await tap(guest,'Finish turn');
        await tap(partner,'Sail');
        await app(partner).locator('[aria-label="Sail '+edge+'"]').tap();
      }
      await tap(p,'Send crew');
      await host.waitForFunction(({id,index,n})=>{
        const h=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.hexes[index];
        return h.crew.length===n+1 && h.numberToken==null;
      },{id,index,n});
    }
    await check();
    await partner.screenshot({path:resolve(files,mode+'-three-crew.png')});
    await tap(partner,'Finish turn');
    await Promise.all(group.map(p=>p.waitForFunction(({id,index,client,other})=>{
      const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      const g=t.state.gameState,h=g.hexes[index];
      const marks=g.players.filter((q:{id:string})=>q.id===client||q.id===other)
        .map((q:{marks:{lairs:number}})=>q.marks.lairs).sort();
      return !t.pendingAction && h.numberToken===3 && h.crew.length===2 && marks.join(',')==='1,2' &&
        g.missions.lairs.leader===other && g.captures.length===0;
    },{id,index,client,other})));
    const paid=(await check()).state!.gameState! as unknown as {private:{lairs:object};missions:object};
    assert.deepEqual(paid.private.lairs,{});
    assert.deepEqual(Object.keys(paid.missions).sort(),mode==='pirate-lairs'?['lairs']:['fish','lairs','spice']);
    await guest.screenshot({path:resolve(files,mode+'-captured.png')});
    console.log(mode,'private lair discovery, interrupted rejoin, two contributors, deferred capture, field and hero passed');
    return;
  }
  if (spice || fish) {
    if (spice) {
      await tap(guest,'Join village');
      await tap(guest,'Load spice');
      await f.getByText(/Sail · 0 MP · spice/).waitFor();
      await guest.screenshot({path:resolve(files,mode+'-loaded.png')});
    }
    await tap(guest,'Finish turn');
    await host.waitForFunction(({id,client}) =>
      JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.currentPlayerId!==client,{id,client});
    await buildPath(host,guest,id,client,[],'ship',0);
    await tap(guest,'Sail');
    if (fish) {
      await tap(guest,'Roll fish');
      await tap(guest,'Load fish');
      await f.getByText(/Sail · 4 MP · fish/).waitFor();
      await guest.screenshot({path:resolve(files,mode+'-loaded.png')});
    } else await f.getByText(/Sail · 5 MP · spice/).waitFor();
    const state=(await record(guest,id)).state!.gameState! as unknown as {
      vertices:{anchor?:boolean}[];edges:{vertexIds:number[]}[];
    };
    const move=await f.locator('[aria-label^="Sail "]').evaluateAll((els) =>
      els.map(el=>Number(el.getAttribute('aria-label')!.slice(5))));
    const to=move.find(j=>state.edges[j].vertexIds.some(i=>state.vertices[i].anchor));
    assert.ok(to!=null);
    await f.locator('[aria-label="Sail '+to+'"]').tap();
    const delivery=fish?'fish':'spice';
    await tap(guest,'Deliver '+delivery);
    await Promise.all(group.map(phone=>phone.waitForFunction(({id,client,delivery}) => {
      const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      const state=t.state.gameState;
      return !t.pendingAction && state.missions[delivery].leader===client &&
        state.players.find((p:{id:string})=>p.id===client).missionPoints===2 &&
        !state.vessels.find((s:{playerId:string})=>s.playerId===client).load.length;
    },{id,client,delivery})));
    await check();
    await guest.screenshot({path:resolve(files,mode+'-delivered.png')});
    console.log(delivery,'discovery, rejoin, cargo, sailing, Council delivery and first bonus passed');
    return;
  }
  await tap(guest,'Settle');
  await f.locator('[aria-label^="settle "]').first().tap();
  await host.waitForFunction(({id,client}) => {
    const g=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState;
    return g.players.find((p:{id:string}) => p.id===client).settlementsBuilt===2;
  },{id,client});
  await check();
  for (const p of group) assert.equal(await app(p).locator('[data-vessel]').count(),2);
  await guest.screenshot({path:resolve(files,'land-ho-landed.png')});
  await tap(guest,'Finish turn');
  await host.waitForFunction(({id,client}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.currentPlayerId!==client,{id,client});
  console.log('Host-only expedition stacks, interrupted discovery, saved ship, landing and next player passed');
}

async function pairedCargo(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client,owner = (await record(host,id)).client;
  await buildPath(host,guest,id,client,[],'road');
  const f = app(guest);
  await tap(guest,'Wagon details');
  await tap(guest,'Upgrade wagon');
  await f.getByText('Wagon 2',{exact:true}).waitFor();
  await tap(guest,'Drive');
  const view = (await record(guest,id)).state!.gameState! as unknown as {
    vertices:{id:number;plaza?:string;adjacentEdgeIds:number[]}[];
    edges:{vertexIds:number[];road?:{playerId:string}}[];
    players:{id:string;wagon:{at:number}}[];
  };
  const at = view.players.find((q) => q.id===client)!.wagon.at;
  const quarry = view.vertices.find((v) => v.plaza==='quarry')!;
  const path = quarry.adjacentEdgeIds.find((i) => view.edges[i].vertexIds.includes(at))!;
  // Seed 61 gives 4+5, then a 6. Moving the raider alone cannot charge a toll or deliver.
  await f.locator('[aria-label="Travel '+path+'"]').tap();
  await tap(guest,'Drive off raider');
  await f.getByText(/Rolled 6 · Move the raider away/).waitFor();
  await f.locator('[aria-label^="Place raider "]').first().tap();
  for (const phone of group) await phone.waitForFunction(({id,client,at,path}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    const g=t.state.gameState, p=g.players.find((q:{id:string}) => q.id===client);
    return !t.pendingAction && g.phase==='wagon_move' && !g.edges[path].bandit && g.trip.left===5 &&
      p.coins===5 && p.wagon.at===at && p.wagon.load==='tools' && g.stock.quarry===12;
  },{id,client,at,path});
  await f.locator('[aria-label="Travel '+path+'"]').tap();
  await f.getByText(/Pay 1 gold to/).waitFor();
  await guest.screenshot({path:resolve(files,'trade-wagons-toll.png')});
  await tap(guest,'Move · 1 MP');
  await f.getByRole('button',{name:'Deliver load'}).waitFor();
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await f.getByRole('button',{name:'Deliver load'}).waitFor();
  await guest.screenshot({path:resolve(files,'trade-wagons-restored.png')});
  await tap(guest,'Deliver load');
  for (const phone of group) await phone.waitForFunction(({id,client,owner}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    const g=t.state.gameState, p=g.players.find((q:{id:string}) => q.id===client);
    return !t.pendingAction && g.phase==='wagon_stop' && p.deliveries===1 && p.coins===6 && p.wagon.level===2 &&
      g.players.find((q:{id:string}) => q.id===owner).coins===6 && g.stock.quarry===11 &&
      ['sand','marble'].includes(p.wagon.load);
  },{id,client,owner});
  await guest.screenshot({path:resolve(files,'trade-wagons-delivered.png')});
  await tap(guest,'Finish turn');
  // Take the recovery checkpoint after the next automatic roll has been saved.
  await host.waitForFunction(({id,client}) => {
    const g=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState;
    return g.currentPlayerId!==client && g.phase==='action' && g.lastDiceRoll?.join() === '5,1';
  },{id,client});
  console.log('Wagon upgrade, optional crossing, host toll, restored delivery, one replacement load and next roll passed');
}

async function pairedAttack(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  await buildPath(host,guest,id,client,[],'road');
  const f = app(guest);
  await f.locator('.sc-build [title^="City ("]').tap();
  await f.locator('[aria-label^="city "]').first().tap();
  await f.getByText('Raid rolls · 8 · 5 · 4',{exact:true}).waitFor();
  const board = (await record(guest,id)).state!.gameState! as unknown as {
    edges:{id:number;land:number[];castle?:boolean;vertexIds:number[]}[];
    hexes:{id:number;coastOrder?:number;numberToken:number;raiders:number}[];
  };
  assert.equal(board.hexes.reduce((n,h) => n+(h.raiders ?? 0),0),5);
  const four = board.hexes.find((h) => h.coastOrder && h.numberToken===4)!;
  const first = board.edges.find((e) => e.castle && e.land.includes(four.id))!;
  const next = board.edges.find((e) => e.castle && e!==first && e.vertexIds.some((i) => first.vertexIds.includes(i)))!;
  await guest.screenshot({path:resolve(files,'barbarian-attack-raid.png')});
  for (const edge of [first,next]) {
    await f.locator('.sc-build button').last().tap();
    const place = f.locator('[aria-label="Card site '+edge.id+'"]');
    await place.waitFor();
    if (edge===first) {
      await interruptPhone(guest,650);
      await pairedStatus(group);
      await exit(guest);
      await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
      await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
      await pairedStatus(group);
      await place.waitFor();
      assert.equal((await record(host,id)).state!.devCardDeckOrder.length,25);
      assert.deepEqual((await record(guest,id)).state!.devCardDeckOrder,[]);
      await guest.screenshot({path:resolve(files,'barbarian-attack-card-restored.png')});
    }
    await place.tap();
    await f.locator('[data-guard="'+edge.id+'"]').waitFor();
  }
  await tap(guest,'End');
  await f.getByText('Move each knight off the castle').waitFor();
  const finish = f.getByRole('button',{name:'Resolve battles'});
  assert.ok(await finish.isDisabled());
  for (const e of [first,next]) {
    await f.locator('[aria-label="March knight '+e.id+'"]').tap();
    const targets = await f.locator('[aria-label^="March to "]').evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute('aria-label')!.split(' ').at(-1))));
    const to = board.edges.find((x) => x.land.includes(four.id) && targets.includes(x.id))!;
    await f.locator('[aria-label="March to '+to.id+'"]').tap();
    await f.locator('[data-guard="'+to.id+'"]').waitFor();
  }
  await guest.screenshot({path:resolve(files,'barbarian-attack-knights.png')});
  await finish.tap();
  for (const p of group) await p.waitForFunction(({id,client,tile}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    const g=t.state.gameState;
    return !t.pendingAction && g.currentPlayerId!==client && g.phase!=='roll' && g.lastDiceRoll?.length===2 &&
      !g.hexes[tile].raiders && g.reserve===31 &&
      g.players.find((q:{id:string}) => q.id===client).prisoners===1 && g.devCardDeckCount===24;
  },{id,client,tile:four.id});
  assert.equal((await record(host,id)).state!.devCardDeckOrder.length,24);
  console.log('Guest city, three landings, private deck, interruption mid-card, two knights, liberation, prisoner and next roll passed');
}

async function pairedRivers(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client, owner = (await record(host,id)).client;
  const balance = async (page:Page,seat:string) => {
    const player = (await record(page,id)).state!.gameState!.players.find((p) => p.id===seat)!;
    return (player as unknown as {coins:number}).coins;
  };
  await buildPath(host,guest,id,client,[],'road',1);
  const f = app(guest), start = await balance(guest,client), before = await balance(host,owner);
  assert.ok(start>=1);
  await tap(guest,'Build bridge');
  await f.locator('[aria-label^="Bridge at "]').first().tap();
  for (const p of group) {
    await app(p).locator('[data-bridge="'+client+'"]').waitFor();
    assert.equal(await balance(p,client),start+3);
  }
  await guest.screenshot({path:resolve(files,'rivers-bridge.png')});
  for (const key of ['Trade','Give gold','Give gold','Get wool']) await tap(guest,key);
  await guest.screenshot({path:resolve(files,'rivers-gold.png')});
  await tap(guest,'Trade with bank');
  await guest.waitForFunction((id) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.goldBuys===1;
  },id);
  for (const key of ['Trade','Give gold','Get wheat','Offer to players']) await tap(guest,key);
  await app(host).getByRole('button',{name:'Accept',exact:true}).waitFor();
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await f.getByText('1 gold for 1 wheat',{exact:true}).waitFor();
  await guest.screenshot({path:resolve(files,'rivers-offer-restored.png')});
  await tap(host,'Accept');
  for (const p of group) {
    await p.waitForFunction((id) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      return !t.pendingAction && !t.state.gameState.pendingTradeOffer && t.state.gameState.goldBuys===1;
    },id);
    assert.equal(await balance(p,client),start);
    assert.equal(await balance(p,owner),before+1);
    assert.equal(await app(p).locator('[data-bridge="'+client+'"]').count(),1);
  }
  console.log('Guest bridge, gold purchase, saved coin offer, host acceptance and three balances passed');
}

async function pairedTrains(group:Page[],id:string) {
  const [host,guest,rival] = group;
  const client = (await record(guest,id)).client;
  await buildPath(host,guest,id,client,[],'road');
  const f = app(guest);
  await f.locator('.sc-build [title^="City ("]').tap();
  await f.locator('[aria-label^="city "]').first().tap();
  await f.getByText('End your turn to vote on a wagon · 6',{exact:true}).waitFor();
  await tap(guest,'End');
  for (const p of [guest,rival,host]) {
    await tap(p,p===rival ? 'Bid wheat' : 'Bid wool');
    if (p===host) await p.screenshot({path:resolve(files,'merchant-trains-bids.png')});
    await tap(p,'Bid 1');
  }
  const sites = (p:Page) => app(p).locator('[aria-label^="Wagon at "]');
  await sites(guest).first().waitFor();
  const label = (await sites(guest).first().getAttribute('aria-label'))!;
  const edge = Number(label.split(' ').at(-1));
  await sites(guest).first().tap();
  await sites(rival).first().waitFor();
  await interruptPhone(rival,650);
  await pairedStatus(group);
  await exit(rival);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await rival.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await sites(rival).first().waitFor();
  const vote = (await record(rival,id)).state!.gameState! as unknown as {
    council:{bids:{id:string;edgeId:number;votes:number}[]};
  };
  assert.equal(vote.council.bids.length,3);
  assert.equal(vote.council.bids[0].edgeId,edge);
  await rival.screenshot({path:resolve(files,'merchant-trains-vote-restored.png')});
  await sites(rival).last().tap();
  await app(host).getByRole('button',{name:label,exact:true}).tap();
  for (const phone of group) {
    await app(phone).locator('[data-wagon="'+edge+'"]').waitFor();
    const g = (await record(phone,id)).state!.gameState! as unknown as {wagons:number;council?:object};
    assert.equal(g.wagons,21);
    assert.equal(g.council,undefined);
  }
  await guest.screenshot({path:resolve(files,'merchant-trains-wagon.png')});
  // The new roller can still advance the revision after the wagon appears.
  // Observe that roll on every phone before taking the recovery checkpoint.
  const next=(await record(rival,id)).client;
  await Promise.all(group.map(phone=>phone.waitForFunction(({id,next})=>{
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    const g=t.state.gameState;
    return !t.pendingAction && g.currentPlayerId===next && g.phase!=='roll' && g.lastDiceRoll?.length===2;
  },{id,next})));
  console.log('Guest city, open bids, saved rival vote, 2–1 wagon placement and next roller passed');
}

async function pairedFishing(group:Page[],id:string) {
  const [host,guest,rival] = group;
  const client = (await record(guest,id)).client;
  const f = app(guest);
  // Set a full private token hand at the six ground. The adjacent guest
  // must make a choice before the other guest can continue their turn.
  await host.frames().find((f) => f.parentFrame()===host.mainFrame())!.evaluate(async (client) => {
    const store = await window.testStore;
    const g = structuredClone(store.getState().gameState) as unknown as {
      currentPlayerId:string;players:{id:string;isHost:boolean;fish:number[]}[];
      turnOrder:string[];private:{bag:number[];seed:number};boot:string|null;
    };
    const p = g.players.find((q) => q.id===client)!;
    const leader = g.players.find((q) => q.isHost)!;
    const roller = g.players.find((q) => q!==p && q!==leader)!;
    g.turnOrder = [leader.id,roller.id,p.id];
    g.private.bag.push(...p.fish);
    p.fish = [1,2,2,3,2,3,1];
    for (const k of p.fish) g.private.bag.splice(g.private.bag.indexOf(k),1);
    g.private.bag = g.private.bag.filter((k) => k!==0);
    g.boot = p.id;
    g.private.seed = 3;
    Object.assign(g,{phase:'action',currentPlayerId:leader.id,pendingDiscarders:[]});
    (store as unknown as {setState(input:object):void}).setState({gameState:g});
  },client);
  await tap(host,'End');
  const choice = f.getByRole('dialog',{name:'Replace a token'});
  await choice.waitFor();
  const board = async (phone:Page) => (await record(phone,id)).state!.gameState! as unknown as {
    players:{id:string;fish:number[];fishCount?:number;roadsBuilt:number}[];boot:string;fishDiscard:number[];
  };
  const owner = async (phone:Page) => (await board(phone)).players.find((q) => q.id===client)!;
  assert.equal((await owner(host)).fish.length,7);
  assert.deepEqual((await owner(rival)).fish,[]);
  assert.equal((await owner(rival)).fishCount,7);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await choice.waitFor();
  await guest.screenshot({path:resolve(files,'fishing-choice-restored.png')});
  await tap(guest,'Replace token 1');
  await choice.waitFor({state:'detached'});
  await role(guest,'auto-roll').tap();
  assert.equal(await role(guest,'auto-roll').getAttribute('aria-pressed'),'false');
  await tap(rival,'End');
  await guest.waitForFunction((id) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return t.state.gameState.currentPlayerId===t.client && t.state.gameState.phase==='roll';
  },id);
  await tap(guest,'Fish actions');
  await tap(guest,'Give boot to Kay');
  await tap(guest,'Fish actions');
  await tap(guest,'5 · Build a road');
  await guest.screenshot({path:resolve(files,'fishing-payment.png')});
  await tap(guest,'Place road');
  await f.locator('[aria-label^="Fishing road "]').first().tap();
  await Promise.all(group.map((p) => p.waitForFunction(({id,client}) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.players.find((q:{id:string}) => q.id===client).roadsBuilt===3;
  },{id,client})));
  for (const phone of group) {
    const g = await board(phone);
    assert.equal((await record(phone,id)).state!.gameState!.phase,'roll');
    assert.equal(g.boot,(await record(host,id)).client);
    assert.equal(g.fishDiscard.slice(1).reduce((n,x) => n+x,0),5);
  }
  assert.deepEqual((await owner(rival)).fish,[]);
  assert.deepEqual((await owner(guest)).fish,(await owner(host)).fish);
  await role(guest,'auto-roll').tap();
  await Promise.all(group.map(p=>p.waitForFunction((id)=>{
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.phase!=='roll' && t.state.gameState.lastDiceRoll?.length===2;
  },id)));
  console.log('Saved out-of-turn fishing choice, private draw, boot pass, fish-paid road and subsequent roll synchronized');
}

async function pairedFortress(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  const state = async () => (await record(host,id)).state!.gameState! as unknown as {
    players:{id:string;courses:number[][];line:number[];layers:number}[];patrol:number[];pirate:number;
  };
  const owner = async () => (await state()).players.find((p) => p.id===client)!;
  const course = (await owner()).courses[0];
  const f = app(guest);
  for (let pass=0;pass<2;pass++) {
    // A three and a one advance the fleet one space. The following battle
    // die is one, so the first attack ties and the second breaks a defense.
    const path = course.slice((await owner()).line.length);
    assert.equal(path.length,pass ? 1 : 8);
    await buildPath(host,guest,id,client,path,'ship');
    const board = await state();
    assert.equal(board.pirate,board.patrol[5]);
    await tap(guest,'Arm ship');
    await tap(guest,'Use knight');
    await f.locator('[data-warship="'+course[pass]+'"]').waitFor();
    if (!pass) {
      await interruptPhone(guest,650);
      await pairedStatus(group);
      await exit(guest);
      await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
      await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
      await pairedStatus(group);
      await f.locator('[data-warship="'+course[0]+'"]').waitFor();
      await guest.screenshot({path:resolve(files,'fortress-restored.png')});
    }
    await tap(guest,'Attack');
    await guest.screenshot({path:resolve(files,'fortress-attack-'+(pass+1)+'.png')});
    await tap(guest,'Attack and end');
    await Promise.all(group.map((p) => p.waitForFunction(({id,client,pass}) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      const board = t.state.gameState;
      const player = board.players.find((p:{id:string}) => p.id===client);
      return !t.pendingAction && board.currentPlayerId!==client &&
        player.line.length===(pass ? 9 : 8) && player.layers===(pass ? 2 : 3);
    },{id,client,pass})));
  }
  console.log('Fleet advanced before production, guest resumed armed line, tied, rebuilt and won a fortress battle');
}

async function pairedWonder(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  const f = app(guest);
  await buildPath(host,guest,id,client,[],'road');
  for (let n=1;n<=2;n++) {
    await f.locator('.sc-build [title^="City ("]').tap();
    await f.locator('[aria-label^="city "]').first().tap();
    await guest.waitForFunction(({id,n,client}) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      return !t.pendingAction && t.state.gameState.players.find((p:{id:string}) => p.id===client).citiesBuilt === n;
    },{id,n,client});
  }
  await tap(guest,'Wonders');
  await f.getByRole('button',{name:'Claim Grand Theater'}).tap();
  for (let n=1;n<=4;n++) {
    await tap(guest,'Level '+n);
    await tap(guest,'Build level '+n);
    await Promise.all(group.map((p) => p.waitForFunction(({id,client,n}) => {
      const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
      const board = t.state.gameState;
      const player = board.players.find((p:{id:string}) => p.id===client);
      return !t.pendingAction && player.wonder==='theater' && player.wonderLevel===n &&
        (n===4 ? board.winnerId===client : board.status==='playing');
    },{id,client,n})));
    if (n===2) {
      await exit(guest);
      await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
      await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
      await pairedStatus(group);
      await f.getByRole('button',{name:'Level 3',exact:true}).waitFor();
      await guest.screenshot({path:resolve(files,'wonder-restored.png')});
    }
  }
  for (const p of group) await app(p).getByRole('dialog',{name:'Lou wins'}).waitFor();
  await guest.screenshot({path:resolve(files,'wonder-victory.png')});
  console.log('Guest upgraded two cities, claimed the theater, resumed at level two and won at four on all phones');
}

async function pairedLanding(group:Page[], id:string, mode:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  const first = await record(host,id);
  const board = first.state!.gameState! as unknown as SeaBoard;
  const kind = mode === 'through-desert' ? 'road' : 'ship';
  const {path,site,island} = crossing(board,client,kind);
  if (kind === 'road') assert.equal(island,1);
  const home = board.players.find((p) => p.id === client)!.homeIslands;
  assert.equal(!!home,mode === 'four-islands');
  await buildPath(host,guest,id,client,path,kind);
  const frame = app(guest);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  assert.equal((await record(guest,id)).client,client);
  await frame.locator('.sc-build [title^="Settlement ("]').tap();
  const choice = frame.locator('[aria-label="settlement '+site+'"]');
  await choice.locator('[data-island-bonus]').waitFor();
  await guest.screenshot({path:resolve(files,mode+'-crossing.png')});
  await choice.tap();
  await Promise.all(group.map((p) => p.waitForFunction(({id,site,client}) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.vertices[site].building?.playerId === client;
  },{id,site,client})));
  for (const phone of group) {
    const g = (await record(phone,id)).state!.gameState! as unknown as SeaBoard;
    const player = g.players.find((p) => p.id === client)!;
    assert.deepEqual(player.homeIslands,home);
    assert.deepEqual(player.islands,[island]);
    for (const edge of path) assert.equal(g.edges[edge][kind]?.playerId,client);
    // Depending on turn order the crossing may also complete a five-ship route.
    assert.equal(player.hasLongestRoad,player.route >= 5);
    const total = player.hasLongestRoad ? 7 : 5;
    await app(phone).locator('.sc-seat[aria-label^="Lou, '+total+' points,"]').waitFor();
  }
  await guest.screenshot({path:resolve(files,mode+'-landed.png')});
  console.log(mode,'guest tapped',path.length,kind+'s, recovered primary channel and scored +2 on all screens');
}

async function pairedCloth(group:Page[],id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  const state = async (p:Page) => (await record(p,id)).state!.gameState! as unknown as SeaBoard;
  const cloth = (g:SeaBoard) => (g.players.find((p) => p.id === client)! as unknown as {fabric:number}).fabric;
  const before = await state(host);
  const {path,site} = crossing(before,client,'ship','village');
  const village = before.vertices[site].village!;
  const old = cloth(before);
  await buildPath(host,guest,id,client,path,'ship');
  const joined = await state(guest);
  assert.ok(joined.vertices[site].village!.partners.includes(client));
  assert.equal(joined.vertices[site].village!.left,village.left-1);
  assert.ok(cloth(joined) > old);
  assert.ok(!joined.players.some((p) => p.hasLongestRoad));
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  const badge = app(guest).locator('[data-village="'+site+'"]');
  await badge.waitFor();
  assert.ok((await badge.getAttribute('aria-label'))!.includes('Trading'));
  assert.equal(cloth(await state(guest)),cloth(joined));
  await guest.screenshot({path:resolve(files,'cloth-route-restored.png')});
  // Repeat the seeded six to verify a production payout without adding a ship.
  await buildPath(host,guest,id,client,[],'ship',0);
  await Promise.all(group.map((phone) => phone.waitForFunction(({id,site,left}) => {
    const t=JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.vertices[site].village.left === left;
  },{id,site,left:village.left-2})));
  for (const phone of group) assert.equal(cloth(await state(phone)),cloth(joined)+1);
  await guest.screenshot({path:resolve(files,'cloth-production.png')});
  console.log('Guest village connection, saved closed route, production and cloth pair synchronized');
}

async function pairedTribe(group:Page[],id:string) {
  const [host,guest,other] = group;
  const frame = app(guest);
  const client = (await record(guest,id)).client;
  type Coast = SeaBoard & {private?:{coastalCards:Record<number,string>};phase:string};
  const state = async (p:Page) => (await record(p,id)).state!.gameState! as unknown as Coast;
  const owner = (g:Coast) => g.players.find((p) => p.id === client)! as unknown as
    {devCards:string[];devCardsBoughtThisTurn:number[];hiddenDevCardCount?:number;seaPoints:number;heldPorts:string[]};
  const g = await state(host);
  const sites = g.edges.filter((e) => e.reward);
  assert.equal(sites.length,18);
  assert.equal(Object.keys(g.private!.coastalCards).length,4);
  const [card,port,point] = sites;
  assert.equal(card.reward,'card');
  assert.ok(port.reward && !['card','point'].includes(port.reward));
  assert.equal(point.reward,'point');
  const secret = g.private!.coastalCards[card.id];
  const {path} = crossing(g,client,'ship',card.id);
  await buildPath(host,guest,id,client,[...path,port.id],'ship',path.length+2);
  await frame.locator('[aria-label^="Port at "]').first().waitFor();
  const before = await state(host);
  assert.equal(before.phase,'place_port');
  assert.deepEqual(owner(before).heldPorts,[port.reward]);
  assert.deepEqual(owner(before).devCards,[secret]);
  assert.equal(Object.keys(before.private!.coastalCards).length,3);
  assert.deepEqual(owner(await state(guest)).devCards,[secret]);
  assert.deepEqual(owner(await state(guest)).devCardsBoughtThisTurn,[0]);
  const hidden = await state(other);
  assert.equal(hidden.private,undefined);
  assert.equal(owner(hidden).hiddenDevCardCount,1);
  assert.deepEqual(owner(hidden).devCards,[]);
  assert.equal(await frame.locator('[data-end-turn]').count(),0);
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  const place = frame.locator('[aria-label^="Port at "]').first();
  await place.waitFor();
  assert.equal((await record(guest,id)).client,client);
  const target = Number((await place.getAttribute('aria-label'))!.split(' ').at(-1));
  await guest.screenshot({path:resolve(files,'tribe-port-restored.png')});
  await place.tap();
  await frame.locator('.sc-shipping').waitFor();
  await tap(guest,'Ship');
  await frame.locator('[aria-label="ship '+point.id+'"]').tap();
  await Promise.all(group.map((p) => p.waitForFunction(({id,client}) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    return !t.pendingAction && t.state.gameState.players.some((q:{id:string;seaPoints:number}) =>
      q.id === client && q.seaPoints === 1);
  },{id,client})));
  for (const p of group) {
    const after = await state(p);
    assert.equal(after.edges[target].port,port.reward);
    assert.deepEqual(owner(after).heldPorts,[]);
    for (const e of [card,port,point]) {
      assert.equal(after.edges[e.id].ship?.playerId,client);
      assert.equal(after.edges[e.id].reward,undefined);
    }
  }
  await guest.screenshot({path:resolve(files,'tribe-rewards.png')});
  console.log('Guest shipped to all three markers, private card, saved port placement and 1 point passed');
}

async function pairedLoop(group:Page[], id:string) {
  const [host,guest] = group;
  const client = (await record(guest,id)).client;
  // Complete a single-building loop on an unused coast. The next turn,
  // legal source selection and relocation all run through the normal UI.
  const loop = await host.frames().find((f) => f.parentFrame() === host.mainFrame())!.evaluate(async (client) => {
    const store = await window.testStore;
    const g = structuredClone(store.getState().gameState);
    const sea = g as unknown as SeaBoard;
    for (const tile of g.hexes.filter((t) => t.type === 'sea')) {
      const ring = sea.edges.filter((e) => e.sea.includes(tile.id));
      const sites = g.vertices.filter((v) => v.adjacentHexIds.includes(tile.id));
      if (sites.some((v) => v.building || v.adjacentEdgeIds.some((i) =>
          sea.edges[i].ship || sea.edges[i].road))) continue;
      const v = sites.find((v) => sea.vertices[v.id].island &&
        v.adjacentVertexIds.every((j) => !g.vertices[j].building) &&
        v.adjacentEdgeIds.some((i) => !ring.includes(sea.edges[i]) &&
          (sea.edges[i].sea.length || sea.edges[i].frame)));
      if (!v) continue;
      const to = v.adjacentEdgeIds.find((i) => !ring.includes(sea.edges[i]))!;
      v.building = {playerId:client};
      Object.assign(v.building,{type:'settlement'});
      for (const e of ring) e.ship = {playerId:client};
      const p = g.players.find((q) => q.id === client)!;
      p.settlementsBuilt++;
      Object.assign(p,{shipsBuilt:sea.edges.filter((e) => e.ship?.playerId === client).length});
      Object.assign(g,{currentPlayerId:g.turnOrder[0],phase:'action',private:{seed:3}});
      (store as unknown as {setState(input:object):void}).setState({gameState:g});
      return {ring:ring.map((e) => e.id), ends:ring.filter((e) => e.vertexIds.includes(v.id)).map((e) => e.id), to};
    }
    throw Error('Missing free coast');
  },client);
  await tap(host,'End');
  const f = app(guest);
  await tap(guest,'Move ship');
  const moves = await f.locator('[aria-label^="Move ship "]').evaluateAll((els) =>
    els.map((el) => Number(el.getAttribute('aria-label')!.split(' ').at(-1))));
  assert.equal(loop.ends.length,2);
  assert.deepEqual(loop.ring.filter((i) => moves.includes(i)),loop.ends);
  await guest.screenshot({path:resolve(files,'ship-loop.png')});
  const from = loop.ends[0];
  await f.locator('[aria-label="Move ship '+from+'"]').tap();
  await f.locator('[aria-label="move '+loop.to+'"]').tap();
  await Promise.all(group.map((p) => p.waitForFunction(({id,from,to,client}) => {
    const t = JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table;
    const g = t.state.gameState;
    return !t.pendingAction && g.movedShip && !g.edges[from].ship && g.edges[to].ship?.playerId === client;
  },{id,from,to:loop.to,client})));
  assert.equal(await f.getByRole('button',{name:'Move ship',exact:true}).count(),0);
  console.log('Loop has two legal ends, guest moved one ship and all three devices agreed');
}

function launchIntoFog(saved:Table) {
  const g = saved.state!.gameState! as unknown as SeaBoard & {hexes:{type:string}[]};
  for (const e of g.edges) {
    if (!e.sea.length || e.ship || e.road) continue;
    const vertex = e.vertexIds.find((j) => g.vertices[j].island && !g.vertices[j].building &&
      g.vertices[j].adjacentVertexIds.every((k) => !g.vertices[k].building));
    const tile = e.vertexIds.flatMap((j) => (g.vertices[j] as unknown as {adjacentHexIds:number[]}).adjacentHexIds)
      .find((j) => g.hexes[j].type === 'fog');
    if (vertex != null && tile != null) return {vertex,edge:e.id,tile};
  }
  throw Error('No opening ship reaches fog');
}
async function pairedFog(group:Page[],guest:Page,id:string,tile:number,save:Table) {
  const [host] = group;
  const stock = (t:Table) => (t.state!.gameState! as unknown as
    {private:{fog:{tiles:string[];numbers:number[]}}}).private.fog;
  const before = save.state!.gameState!;
  assert.equal(before.phase,'gold');
  assert.equal((before.hexes[tile] as {type:string}).type,'gold');
  assert.equal(stock(save).tiles.length,11);
  assert.equal(stock(save).numbers.length,9);
  const seat = (await record(guest,id)).client;
  const prompt = app(guest).getByRole('dialog',{name:/Choose a resource/});
  await prompt.waitFor();
  for (const p of group.filter((p) => p !== guest)) {
    assert.equal(await app(p).getByRole('dialog',{name:/Choose a resource/}).count(),0);
  }
  await interruptPhone(guest,650);
  await pairedStatus(group);
  await exit(guest);
  await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
  await guest.locator('[data-save="'+id+'"] [data-role=resume]').tap();
  await pairedStatus(group);
  await prompt.waitFor();
  assert.equal((await record(guest,id)).client,seat);
  assert.equal(await app(guest).locator('[data-auto-roll]').count(),0);
  await guest.screenshot({path:resolve(files,'fog-gold-restored.png')});
  await tap(guest,'wood');
  await host.waitForFunction(({id,revision}) =>
    JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.revision > revision,
    {id,revision:save.revision});
  const result = await record(host,id);
  assert.deepEqual(stock(result),stock(save));
  const wood = (t:Table) => (t.state!.gameState!.players.find((p) => p.id === seat) as unknown as
    {resources:{wood:number}}).resources.wood;
  assert.equal(wood(result),wood(save)+1);
  assert.equal(result.state!.gameState!.phase,'initial_settlement');
  console.log('Private fog stacks, saved guest gold choice, single award and next seat passed');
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
  if (lairGames.includes(mode)) {
    if (mode==='pirate-lairs') await tap(host,'Shuffle');
    await enterTokens(host,group.length);
    for (const p of guests) assert.equal(await app(p).locator('[aria-label="Lair numbers"]').count(),0);
  }
  if (process.argv.includes('--variable') && shipping(mode)) {
    await tap(host,'Variable');
    for (const p of guests) await app(p).locator('button[aria-pressed=true]').filter({hasText:'Variable'}).waitFor();
  }
  await tap(host, 'Start game');
  await Promise.all(group.map((p) => app(p).locator('.sc-game').waitFor()));
  const { id } = await record(host);
  async function check() {
    const saved = await record(host, id);
    const g = saved.state!.gameState!;
    assert.equal(g.scenario, mode);
    assert.ok('private' in g);
    assert.equal(saved.state!.devCardDeckOrder.length > 0, !expeditionGame(mode) && !['watch','knights','cities-knights','voyage'].includes(mode));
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
      if (expeditionGame(mode)) assert.deepEqual((view as {vessels?:object}).vessels,(g as {vessels?:object}).vessels);
      for (const k of ['edges', 'vertices', 'hexes', 'phase', 'currentPlayerId', 'log', 'turnOrder'] as const)
        assert.deepEqual(view[k], g[k]);
      for (const player of view.players) {
        const finished = (g as typeof g & {status:string}).status === 'finished';
        if (player.id === t.client && !finished) continue;
        assert.ok('hiddenResourceCount' in player);
        if (finished) {
          const masked = player as unknown as {resources:Record<string,number>;devCards:string[];finalCardPoints:number};
          assert.deepEqual(masked.devCards,[]);
          assert.ok(Object.values(masked.resources).every((n) => n===0));
          assert.equal(typeof masked.finalCardPoints,'number');
        }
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
  if (mode === 'new-world') {
    const seats = await Promise.all(group.map((p) => record(p,id)));
    for (let i=0;i<10;i++) {
      const g = saved.state!.gameState! as unknown as SeaBoard & {currentPlayerId:string;portDraw:string;private:{portStack:string[]}};
      assert.equal(g.private.portStack.length,9-i);
      const active = group[seats.findIndex((s) => s.client === g.currentPlayerId)];
      if (i>=3 && i<6 && active === guests[0]) {
        await exit(active);
        await host.locator('.lib-bar [role=status]').filter({hasText:'Reconnecting'}).waitFor();
        await active.locator('[data-save="'+id+'"] [data-role=resume]').tap();
        await pairedStatus(group);
        assert.equal((await check()).revision,saved.revision);
        await active.screenshot({path:resolve(files,'new-world-draft-restored.png')});
      }
      const place = app(active).locator('[aria-label^="Port at "]').first();
      const edge = Number((await place.getAttribute('aria-label'))!.slice(8));
      await place.tap();
      await host.waitForFunction(({id,edge,expected}) =>
        JSON.parse(localStorage.getItem('offline-games.catan.v1.'+id)!).table.state.gameState.edges[edge].port === expected,
      {id,edge,expected:g.portDraw});
      saved = await check();
    }
    assert.equal(saved.state!.gameState!.phase,'initial_settlement');
    assert.equal((saved.state!.gameState! as unknown as SeaBoard).edges.filter((e) => e.port).length,10);
    console.log('Guest resumed mid-draft and all ten host-dealt ports matched on three screens');
  }
  let fogStart:ReturnType<typeof launchIntoFog> | undefined;
  let queuedFog = false, checkedFog = false;
  const desert = mode === 'through-desert';
  let pass:number|undefined, crossed = false;
  const extra = group.length===2 && expeditionGame(mode) && mode!=='land-ho' ? 4 : 0;
  for (let i = 0; i < (mode==='land-ho'?0:mode === 'cloth-trade' ? 6 : 4) * group.length+extra; i++) {
    const seats = await Promise.all(group.map((p) => record(p, id)));
    const active = group[seats.findIndex((t) => t.client === saved.state!.gameState!.currentPlayerId)];
    const f = app(active);
    if (mode === 'fog-islands' && !queuedFog && active === host) {
      // Place a real gold tile first before the host's own placement, which
      // broadcasts the new revision before the next guest sends a move.
      await host.frames().find((f) => f.parentFrame() === host.mainFrame())!.evaluate(async () => {
        const store = await window.testStore;
        const g = structuredClone(store.getState().gameState);
        const {tiles} = (g as unknown as {private:{fog:{tiles:string[]}}}).private.fog;
        const i = tiles.indexOf('gold');
        [tiles[i],tiles[tiles.length-1]] = [tiles[tiles.length-1],tiles[i]];
        (store as unknown as {setState(input:object):void}).setState({gameState:g});
      });
      queuedFog = true;
    }
    if (queuedFog && !checkedFog && active !== host && !(i%2)) fogStart = launchIntoFog(saved);
    if (i % 2 && shipping(mode) && !desert && (mode !== 'fog-islands' || fogStart)) {
      const ship = f.getByRole('button', { name: 'Ship', exact: true });
      await ship.waitFor();
      if (await ship.isEnabled()) await ship.tap();
    }
    if (mode==='rivers' && active===guests[0] && i<group.length*2 && !(i%2)) {
      const g = saved.state!.gameState! as unknown as {edges:{crossing?:boolean;vertexIds:number[]}[]};
      const legal = await f.locator('[aria-label^="settlement "]').evaluateAll((els) =>
        els.map((el) => Number(el.getAttribute('aria-label')!.split(' ')[1])));
      const v = g.edges.filter((e) => e.crossing).flatMap((e) => e.vertexIds).find((j) => legal.includes(j))!;
      await f.locator('[aria-label="settlement '+v+'"]').tap();
    } else if (mode==='fishing' && i<group.length*2 && !(i%2)) {
      const board = saved.state!.gameState! as unknown as {vertices:{id:number;ground?:number;adjacentVertexIds:number[]}[]};
      const six = board.vertices.filter((v) => v.ground===6);
      const possible = active===guests[0] ? six : board.vertices.filter((v) =>
        !six.some((s) => v.id===s.id || v.adjacentVertexIds.includes(s.id)));
      const ids = await f.locator('[aria-label^="settlement "]').evaluateAll((els) =>
        els.map((el) => Number(el.getAttribute('aria-label')!.split(' ')[1])));
      const v = possible.find((v) => ids.includes(v.id))!;
      await f.locator('[aria-label="settlement '+v.id+'"]').tap();
    } else if (desert && active === guests[0] && !crossed) {
      // Put this guest's first road between the two desert tiles.
      const state = saved.state!.gameState! as unknown as SeaBoard & {hexes:{type:string}[]};
      if (pass == null) {
        const edge = state.edges.find((e) => e.land.length === 2 &&
          e.land.every((k) => state.hexes[k].type === 'desert') &&
          e.vertexIds.some((j) => state.vertices[j].island === 0))!;
        pass = edge.id;
        const v = edge.vertexIds.find((j) => state.vertices[j].island === 0)!;
        await f.locator('[aria-label="settlement '+v+'"]').tap();
      } else {
        await f.locator('[aria-label="road '+pass+'"]').tap();
        crossed = true;
      }
    } else if (desert || (['forgotten-tribe','cloth-trade'].includes(mode) && active !== guests[0])) await f.locator('.sc-target').last().tap();
    else if (fogStart) await f.locator('[aria-label="'+(i%2 ? 'ship '+fogStart.edge : 'settlement '+fogStart.vertex)+'"]').tap();
    else await f.locator('.sc-target').first().tap();
    await host.waitForFunction(({id, revision}) =>
      JSON.parse(localStorage.getItem('offline-games.catan.v1.' + id)!).table.revision > revision,
      { id, revision: saved.revision });
    saved = await check();
    if (fogStart && i%2) {
      await pairedFog(group,active,id,fogStart.tile,saved);
      saved = await check();
      checkedFog = true;
      fogStart = undefined;
    }
    if (i === 2 && !process.argv.includes('--recover')) {
      await background(guests[0], true);
      await host.locator('.lib-bar [role=status]').filter({ hasText: 'Reconnecting' }).waitFor();
      await background(guests[0], false);
      await pairedStatus(group);
      assert.equal((await check()).revision, saved.revision);
    }
  }
  await Promise.all(group.map((p) =>
    app(p).locator('.og-announcement').filter({ hasText: /rolled/ }).waitFor({ state: 'attached' })));
  saved = await check();
  if (mode!=='land-ho') assert.ok(Object.keys(saved.receipts ?? {}).length === guests.length);
  if (mode === 'fog-islands') assert.ok(checkedFog);
  if (expeditionGame(mode)) return group.length===2 ? pairedDuel(group,id,check) : pairedExpedition(group,id,check);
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
  if (mode === 'new-shores' || mode === 'four-islands' || desert) {
    await pairedLanding(group,id,mode);
    if (process.argv.includes('--loop')) await pairedLoop(group,id);
    saved = await check();
  }
  if (mode==='trade-wagons') {
    await pairedCargo(group,id);
    saved = await check();
  }
  if (mode==='barbarian-attack') {
    await pairedAttack(group,id);
    saved = await check();
  }
  if (mode==='rivers') {
    await pairedRivers(group,id);
    saved = await check();
  }
  if (mode==='merchant-trains') {
    await pairedTrains(group,id);
    saved = await check();
  }
  if (mode==='fishing') {
    await pairedFishing(group,id);
    saved = await check();
  }
  if (mode === 'pirate-islands') {
    await pairedFortress(group,id);
    saved = await check();
  }
  if (mode === 'wonders') {
    await pairedWonder(group,id);
    saved = await check();
  }
  if (mode === 'cloth-trade') {
    await pairedCloth(group,id);
    saved = await check();
  }
  if (mode === 'forgotten-tribe') {
    await pairedTribe(group,id);
    saved = await check();
  }
  if (mode === patrolMode) {
    await pairedMarket(group,id);
    // Each fixture stages its own event from the same post-trade position.
    // A raid can leave the guest on turn with a partially drawn pile.
    const baseline=(await record(host,id)).state!.gameState!;
    for (const [flag,fixture] of Object.entries({raid:pairedRaid,science:pairedScience,commerce:pairedCommerce,politics:pairedPolitics})) {
      if (!process.argv.includes('--'+flag)) continue;
      await host.frames().find((f) => f.parentFrame() === host.mainFrame())!.evaluate(async (gameState) => {
        const store=await window.testStore;
        (store as unknown as {setState(input:object):void}).setState({gameState});
      },baseline);
      await fixture(group,id);
    }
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
  const knights = cities || process.argv.includes('--knights');
  const watch = knights || process.argv.includes('--watch');
  const voyage = process.argv.includes('--voyage');
  const picker = process.argv.includes('--launcher');
  const shores = process.argv.includes('--friendly') ? 'friendly' : process.argv.includes('--harbors') ? 'harbors' :
    process.argv.includes('--spices') ? 'spices-catan' : process.argv.includes('--land-ho') ? 'land-ho' : process.argv.includes('--cargo') ? 'trade-wagons' : process.argv.includes('--attack') ? 'barbarian-attack' : process.argv.includes('--rivers') ? 'rivers' : process.argv.includes('--trains') ? 'merchant-trains' : process.argv.includes('--fishing') ? 'fishing' : process.argv.includes('--fleet') ? 'pirate-islands' : process.argv.includes('--wonders') ? 'wonders' : process.argv.includes('--world') ? 'new-world' : process.argv.includes('--cloth') ? 'cloth-trade' : process.argv.includes('--tribe') ? 'forgotten-tribe' : process.argv.includes('--desert') ? 'through-desert' : process.argv.includes('--fog') ? 'fog-islands' : process.argv.includes('--shores') ? 'far-shores' : process.argv.includes('--islands') ?
    'four-islands' : process.argv.includes('--new-shores') ? 'new-shores' : null;
  const two = process.argv.includes('--classic-pair');
  const duels = process.argv.includes('--duels');
  const runMissions = process.argv.includes('--missions');
  const variants = runMissions || duels || two || shores || picker || watch || voyage || process.argv.includes('--variants');
  if (!process.argv.includes('--paired') && !variants) {
    await classic(host);
    await shared(host, 3);
  }
  const safari = process.argv.includes('--webkit') ? await webkit.launch() : chrome;
  if (safari !== chrome) browsers.push(safari);
  const guest = await phone(safari, 320, 640);
  if (runMissions) {
    const selection=lairGames.filter(key=>process.argv.includes('--'+key));
    if (!selection.length) await Promise.all([launcher(host),launcher(guest)]);
    for (const [i,key] of (selection.length ? selection : lairGames).entries()) {
      const first=i?await phone(chrome):host, second=i?await phone(safari,320,640):guest;
      if (!process.argv.includes('--paired')) await Promise.all([shared(first,3,key),shared(second,6,key)]);
      if (!process.argv.includes('--shared')) await paired([first,second,await phone(chrome)],key);
      for(const p of phones.splice(0)) await p.close();
    }
  } else if (duels) {
    await Promise.all([launcher(host),launcher(guest)]);
    await Promise.all([shared(host,2,'land-ho'),shared(guest,2,'spices-catan')]);
    await paired([host,guest],'land-ho');
    await paired([await phone(chrome),await phone(safari,320,640)],'spices-catan');
  } else if (two) {
    await pairedClassic(host,guest);
  } else if (picker) {
    await Promise.all([launcher(host),launcher(guest)]);
  } else if (shores) {
    if (!process.argv.includes('--paired'))
      await Promise.all([shared(host,3,shores), shared(guest,limitedSeats(shores)||shores==='land-ho'?4:6,shores)]);
    if (!process.argv.includes('--paired') && traderBoard(shores))
      await Promise.all([shared(host,4,shores),shared(guest,5,shores)]);
  } else if (watch || voyage) {
    await host.screenshot({ path: resolve(files, 'modes.png') });
    if (voyage) await Promise.all([shared(host, 3, 'voyage'), shared(guest, 6, 'voyage')]);
    else if (cities && !process.argv.includes('--paired')) await Promise.all([shared(host,3,patrolMode),shared(guest,6,patrolMode)]);
    else if (!process.argv.includes('--paired')) await shared(host, 3, knights ? patrolMode : 'watch');
  } else if (variants) {
    await host.screenshot({ path: resolve(files, 'modes.png') });
    if (process.argv.includes('--land-pairs')) {
      await Promise.all([shared(host,6,'harbors'),shared(guest,5,'friendly')]);
      await Promise.all([shared(host,5,'harbors',true),shared(guest,6,'friendly',true)]);
    } else await Promise.all([shared(host, 4, 'harbors'), shared(guest, 5, 'friendly')]);
  } else if (!process.argv.includes('--paired')) await shared(guest, 6);
  if (!runMissions && !duels && !two && !picker && !process.argv.includes('--shared'))
    await paired([host, guest, await phone(chrome)], shores ?? (knights ? patrolMode : watch ? 'watch' : voyage ? 'voyage' : 'twin-isles'));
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
