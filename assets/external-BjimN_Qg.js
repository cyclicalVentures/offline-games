import{back as e,i as t,linkButtons as n,n as r,pairingHint as i,r as a,readName as o,setupName as s,t as c}from"./library-D_xmxftv.js";import{i as l}from"./pair-CnozWWtO.js";import{t as u}from"./pair-B0HbTvQJ.js";import{t as d}from"./defineProperty-SYR3ehuq.js";import{l as f,o as p}from"./visuals-DFWb2dcw.js";import{i as m,s as h}from"./settings-AUXalaLA.js";var g=12288,_=2097152,v=189;function y(e){let t=new TextEncoder().encode(JSON.stringify(e));if(t.length>_)throw Error(`This table update is too large.`);let n=[];for(let e=0;e<t.length;e+=g){let r=t.subarray(e,e+g),i=new Uint8Array(2+r.length);i[0]=v,i[1]=Number(e+g>=t.length),i.set(r,2),n.push(i)}return n}var b=class{constructor(){d(this,`bytes`,[]),d(this,`length`,0)}read(e){if(!(e instanceof ArrayBuffer))return;let t=new Uint8Array(e);if(t[0]!==v||t.length<3||t.length>12290||t[1]>1)return;if(this.length+=t.length-2,this.length>_)throw Error(`Bad update length.`);if(this.bytes.push(t.subarray(2)),!t[1])return;let n=new Uint8Array(this.length),r=0;for(let e of this.bytes)n.set(e,r),r+=e.length;return this.length=0,this.bytes=[],JSON.parse(new TextDecoder().decode(n))}};function x(e,t){let n=e.channel;if(n?.readyState===`open`){if(n.bufferedAmount>4*_)n.close();else try{for(let e of y(t))n.send(e)}catch{n.close()}}}var S=class{get full(){return this.peers.size>=(this.host?this.maxGuests:1)}get linked(){return[...this.peers].filter(e=>e.ready&&e.peer.stage===`linked`).length}get reconnecting(){return[...this.peers].some(e=>e.peer.stage===`reconnecting`)}constructor(e,t,n){d(this,`host`,void 0),d(this,`validName`,void 0),d(this,`maxGuests`,void 0),d(this,`peers`,new Set),d(this,`lifetime`,new AbortController),d(this,`join`,void 0),d(this,`retry`,0),d(this,`hidden`,!1),d(this,`channel`,``),d(this,`onChannel`,void 0),d(this,`onProblem`,void 0),d(this,`onEvent`,void 0),d(this,`changed`,void 0),this.host=e,this.validName=t,this.maxGuests=n;let{signal:r}=this.lifetime;l(r);let i=t=>{if(this.hidden!==t){this.hidden=t;for(let e of this.peers)e.peer.visibility(t);!t&&!e&&this.request()}};document.addEventListener(`visibilitychange`,()=>i(document.hidden),{signal:r}),window.addEventListener(`pagehide`,e=>e.persisted?i(!0):this.close(),{signal:r}),window.addEventListener(`pageshow`,()=>i(document.hidden),{signal:r})}request(){clearInterval(this.retry);let e=0,t=()=>{for(let t of this.peers)if(!(t.peer.stage!==`linked`||document.hidden)){if(!this.channel&&++e>12){t.peer.close(!0),t.peer.changed(),this.onProblem?.(`Check that both phones chose the same game, then pair again.`);return}x(t,{type:`hello`})}};t(),this.retry=window.setInterval(t,1e3)}receive(e,t){if(t.type===`hello`&&this.host&&this.channel)x(e,{type:`channel`,name:this.channel}),e.ready=!0,this.changed?.();else if(t.type===`channel`&&!this.host&&typeof t.name==`string`&&this.validName(t.name)){if(clearInterval(this.retry),this.channel&&this.channel!==t.name){e.peer.close(!0),e.peer.changed();return}e.ready=!0,this.channel?this.join&&x(e,{type:`event`,data:this.join}):(this.channel=t.name,this.onChannel?.(this.channel)),this.changed?.()}else if(t.type===`event`&&e.ready){let n=t.data;if(this.host){if(n?.from!==`guest`||!n.peerId||typeof n.peerId!=`string`||n.peerId.length>64||e.id&&e.id!==n.peerId)return;let t=n.payload?.clientId;if(t&&(typeof t!=`string`||t.length>64||e.client&&e.client!==t))return;for(let r of this.peers)if(r!==e&&(r.id===n.peerId||t&&r.client===t))return;e.id=n.peerId,t&&(e.client=t)}else if(n?.from!==`host`)return;this.onEvent?.(n)}}publish(e){if(this.host===(e.from===`host`)){!this.host&&e.payload?.type===`JOIN_REQUEST`&&(this.join=e);for(let t of this.peers)!t.ready||this.host&&e.to&&t.id!==e.to||x(t,{type:`event`,data:e})}}async pair(){if(this.full)throw Error(`All connections are in use.`);let e=await u(this.host,this.lifetime.signal);if(this.lifetime.signal.aborted){e.close(!0);return}let t={peer:e};this.peers.add(t);let n=()=>{if(e.stopped||e.stage===`failed`)this.peers.delete(t)&&this.host&&t.id&&this.onEvent?.({from:`guest`,kind:`bye`,peerId:t.id}),this.host||clearInterval(this.retry);else if(e.channel&&e.channel!==t.channel){let r=t.channel=e.channel;r.binaryType=`arraybuffer`,t.ready=!1;let i=new b;r.addEventListener(`message`,a=>{if(!(e.stopped||e.channel!==r))try{let e=i.read(a.data);e&&this.receive(t,e)}catch{e.close(!0),n()}}),this.host||this.request()}this.changed?.()};e.changed=n,n()}close(){this.lifetime.abort(),clearInterval(this.retry),this.changed=void 0,this.onProblem=void 0,this.onEvent=void 0;for(let e of this.peers)e.peer.close(!0);this.peers.clear()}},C=`// Runs inside an opaque-origin frame. The only outside capability it receives
// is a MessagePort. Use the application's existing local-tabs lobby.
window.addEventListener('message', async function connect(event) {
  if (event.source !== parent || event.ports.length !== 1) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const { script, css, name, mode, room, clientId } = event.data;
  const storage = (entries) => {
    const store = new Map(Object.entries(entries));
    return {
      get length() {
        return store.size;
      },
      getItem(key) {
        return store.get(key) ?? null;
      },
      setItem(key, value) {
        store.set(key, String(value));
      },
      removeItem(key) {
        store.delete(key);
      },
      clear() {
        store.clear();
      },
      key(index) {
        return Array.from(store.keys())[index] ?? null;
      },
    };
  };
  const wait = async (read) => {
    for (let i = 0; i < 180; ++i) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw new Error('The local lobby did not open.');
  };
  const click = async (label) => {
    const button = await wait(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled),
    );
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  try {
    const channels = new Set();
    class LocalTabs extends EventTarget {
      constructor(name) {
        super();
        this.name = name;
        channels.add(this);
        port.postMessage({ type: 'open', name });
      }
      postMessage(data) {
        if (channels.has(this)) port.postMessage({ type: 'send', name: this.name, data });
      }
      close() {
        channels.delete(this);
        port.postMessage({ type: 'closed', name: this.name });
      }
    }
    port.onmessage = (e) => {
      for (const tab of channels) {
        if (tab.name !== e.data.name) continue;
        const msg = new MessageEvent('message', { data: e.data.data });
        tab.onmessage?.(msg);
        tab.dispatchEvent(msg);
      }
    };
    Object.defineProperties(window, {
      localStorage: {
        value: storage({ catan_lang: 'en', catan_sound_muted: 'true', catan_online_nickname: name }),
      },
      sessionStorage: { value: storage({ 'catan-web-online-client-id': clientId }) },
      BroadcastChannel: { value: LocalTabs },
      RTCPeerConnection: { value: undefined },
      webkitRTCPeerConnection: { value: undefined },
      AudioContext: { value: undefined },
      webkitAudioContext: { value: undefined },
    });
    const style = document.createElement('style');
    style.textContent = new TextDecoder().decode(css);
    document.head.appendChild(style);
    const moduleUrl = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    try {
      await import(moduleUrl);
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    if (mode === 'local') {
      await click('Hotseat (Local)');
    } else {
      await click('Online');
      await click('Local Tabs');
      if (mode === 'host') await click('Create Room');
      else {
        const input = await wait(() => document.querySelector('input[placeholder="ABC234"]'));
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, room);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(() => !input.form.querySelector('button').disabled);
        input.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }
    await wait(() => document.querySelector('#root button'));
    port.postMessage({ type: 'started' });
  } catch (err) {
    port.postMessage({ type: 'error', text: err.message });
  }
});
`,w=`// Project a rotating cube onto each canvas. Keeping the six faces together
// avoids relying on nested 3D CSS layers in mobile WebKit.
const pips = ['4', '08', '048', '0268', '02468', '023568'];

function renderDie(canvas, value, red, time) {
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / 4;
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const turn = (1 - time) ** 1.55;
  const x = 10.6 * turn,
    y = (red ? 8 : -9) * turn,
    z = (red ? -1.7 : 2.1) * turn;
  const sx = Math.sin(x),
    sy = Math.sin(y),
    sz = Math.sin(z);
  const cx = Math.cos(x),
    cy = Math.cos(y),
    cz = Math.cos(z);
  const axes = [
    [cz * cy, sz * cy, -sy],
    [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
    [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx],
  ];
  // A rotation of the same die for each possible top face. Opposites sum to seven.
  const low = Math.min(value, 7 - value);
  const sides = [(low % 3) + 1, ((low + 1) % 3) + 1];
  if (value > 3) sides.reverse();
  sides.push(value);
  ctx.save();
  ctx.translate(scale * 2, scale * 2);
  ctx.scale(scale, scale);
  for (let i = 0; i < 3; i++) {
    const normal = axes[i],
      u = axes[(i + 1) % 3],
      v = axes[(i + 2) % 3];
    if (Math.abs(normal[2]) < 0.001) continue;
    const facing = Math.sign(normal[2]);
    const face = facing > 0 ? sides[i] : 7 - sides[i];
    ctx.save();
    ctx.transform(u[0], u[1], v[0], v[1], normal[0] * facing, normal[1] * facing);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-1, -1, 2, 2, 0.32);
    else ctx.rect(-1, -1, 2, 2);
    const edge = ctx.createLinearGradient(-0.6, -1, 0.65, 1);
    edge.addColorStop(0, red ? '#ff6a51' : '#fffef0');
    edge.addColorStop(0.68, red ? '#dc2d30' : '#ffe7ad');
    edge.addColorStop(1, red ? '#be191b' : '#e6b86c');
    ctx.fillStyle = edge;
    ctx.fill();
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = red ? '#ff907375' : '#f6c67b9c';
    ctx.stroke();
    ctx.fillStyle = 'rgba(5,16,36,' + 0.23 * (1 - Math.abs(normal[2])) + ')';
    ctx.fill();
    for (const pip of pips[face - 1]) {
      const col = ((Number(pip) % 3) - 1) * 0.566;
      const row = (Math.floor(Number(pip) / 3) - 1) * 0.566;
      const radius = face === 1 ? 0.266 : 0.192;
      ctx.beginPath();
      ctx.arc(col, row - 0.026, radius + 0.014, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#921821' : '#c89459';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(col, row, radius, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#fff9de' : '#17253a';
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function throwDice(pair, dice, reduced) {
  const canvases = dice.map(() => {
    const holder = document.createElement('div');
    holder.className = 'og-die';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    holder.appendChild(canvas);
    pair.appendChild(holder);
    return canvas;
  });
  let frame;
  function draw(t) {
    for (let i = 0; i < 2; i++)
      renderDie(canvases[i], dice[i], i === 0, Math.max(0, (t - i * 0.04) / (1 - i * 0.04)));
  }
  const start = performance.now();
  const spin = () => {
    const t = Math.min(1, (performance.now() - start) / 1000);
    draw(t);
    if (t < 1) frame = requestAnimationFrame(spin);
  };
  if (reduced) draw(1);
  else spin();
  return () => {
    cancelAnimationFrame(frame);
    draw(1);
  };
}
`,T=`// In-frame presentation only. No game scripts, random rolls or extra network events.
const sheep = \`<g fill="none" stroke="none">
  <path d="M6 15v6m8-6v6" stroke="#b8e684" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M6 15v6m8-6v6" stroke="#25324a" stroke-width="1.6" stroke-linecap="round"/>
  <path fill="#fffce1" d="M2 12a4 4 0 0 1 2-6 4 4 0 0 1 6-2 4 4 0 0 1 7 2 6 6 0 0 1 1 9 4 4 0 0 1-6 2 4 4 0 0 1-6 0 4 4 0 0 1-4-5Z"/>
  <path fill="#cedab3" d="M3 13q6 4 12-2l2 5q-2 3-5 1a4 4 0 0 1-6 0q-3 0-3-4"/>
  <path fill="#1e293b" stroke="#d2fa98" stroke-width="1.3" d="M14 7Q9 4 10 8q0 2 3 2l2 4q4 4 6-1l1-4q4-4-2-3-3-3-6 1Z"/>
  <path fill="#fffce1" d="M13 7a3 3 0 0 1 4-4q4-1 4 4-2-1-4 1-2-1-4-1Z"/>
  <circle fill="#fff" cx="17" cy="10" r="1.1"/>
</g>\`;

const icons = {
  wool: sheep,
  wood: '<path fill="#a3693a" d="M10 13h4v10h-4z"/><path fill="#48d2a2" d="M12 1 4 11h4l-6 8h20l-6-8h4Z"/><path fill="#178470" d="M12 1v18h10l-6-8h4Z"/>',
  brick:
    '<path fill="#ffb69a" d="m1 10 13-6 9 4-13 6Z"/><path fill="#db5939" d="M10 14 23 8v7l-13 6Z"/><path fill="#ff8256" d="m1 10 9 4v7l-9-4Z"/>',
  wheat:
    '<path d="m6 22 10-15" fill="none" stroke="#f8ba42" stroke-width="2.4"/><path fill="#ffd568" d="M15 8q-2-6 6-7 0 7-6 7m-2 3Q6 9 11 3q5 4 2 8m0 1q4-6 10-2-4 6-10 2m-4 5q-7-2-3-9 6 4 3 9m0 1q5-6 10-2-3 5-10 2"/>',
  ore: '<path fill="#b6c4db" d="m1 16 6-11 9-2 7 11-6 6H6Z"/><path fill="#eef6ff" d="m1 16 6-11 9-2-6 9Z"/><path fill="#7384a9" d="m10 12 13 2-6 6H6Z"/>',
};
const icon = (resource) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[resource] + '</svg>';

// The pinned Local Tabs client and Hotseat both render the same public board.
// Isolate that version-specific lookup here, inside the opaque frame. Read
// committed props only. A different renderer can still run its normal UI.
function boardState(root) {
  const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$'));
  const current = root[key]?.stateNode?.current;
  if (!current) return;
  const queue = [current];
  for (let i = 0; i < queue.length && i < 300; i++) {
    const node = queue[i];
    const state = node.memoizedProps?.gameState;
    if (state?.players && state?.hexes && Array.isArray(state.log)) return state;
    for (let n = node.child; n; n = n.sibling) queue.push(n);
  }
}

// Only the published roll and distribution describe a payout. Hand changes
// can also be trades or discards, and other players' hands are private.
export function rollEvent(state) {
  const dice = state.lastDiceRoll;
  if (!Array.isArray(dice) || dice.length !== 2 || !dice.every((n) => Number.isInteger(n) && n > 0 && n < 7))
    return;
  const total = dice[0] + dice[1];
  const log = state.log
    .slice()
    .reverse()
    .find((e) => /^rolled a \\d+$/.test(e.text));
  if (!log || log.text !== 'rolled a ' + total) return;
  const players = new Map(
    Object.values(state.players).map(({ id, name, color }) => [id, { id, name, color }]),
  );
  const roller = players.get(log.playerId);
  if (!roller) return;
  const awards = [];
  const hexes = Object.values(state.hexes);
  if (total !== 7)
    for (const item of state.lastDistribution?.resources ?? []) {
      const player = players.get(item.playerId);
      const kind = item.resource === 'grain' ? 'wheat' : item.resource;
      if (!player || !Object.hasOwn(icons, kind) || !Number.isInteger(item.amount) || item.amount <= 0)
        continue;
      const index = hexes.findIndex((h) => h.id === item.hexId);
      if (index < 0 || hexes[index].numberToken !== total || hexes[index].hasRobber) continue;
      awards.push({ index, player, kind, amount: item.amount });
    }
  return { key: log.timestamp + '/' + log.playerId, dice, total, roller, awards };
}

const el = (parent, tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};

function dressWool(root) {
  for (const svg of root.querySelectorAll('svg.lucide-cloud:not([data-wool])')) {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('transform', 'translate(-1.44 -1.44) scale(1.12)');
    group.innerHTML = sheep;
    svg.appendChild(group);
    svg.setAttribute('data-wool', '');
    svg.removeAttribute('aria-hidden');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Wool');
  }
}

function playerName(parent, player) {
  const name = el(parent, 'strong', 'og-player', player.name);
  name.style.setProperty('--seat', player.color);
  return name;
}

function fly(layer, node, target, award, delay) {
  const start = node.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  const x0 = Math.max(18, Math.min(innerWidth - 18, start.left + start.width / 2));
  const y0 = Math.max(18, Math.min(innerHeight - 18, start.top + start.height / 2));
  const dx = end.left + end.width / 2 - x0,
    dy = end.top + end.height / 2 - y0;
  const bend = (dx < 0 ? -1 : 1) * Math.min(54, Math.abs(dy) * 0.16);
  const coin = el(layer, 'span', 'og-flight');
  coin.innerHTML = icon(award.kind);
  coin.dataset.resource = award.kind;
  if (award.amount > 1) el(coin, 'b', '', String(award.amount));
  const keys = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16,
      arch = Math.sin(Math.PI * t);
    const x = x0 + dx * t + bend * arch,
      y = y0 + dy * t - 26 * arch;
    const scale = 0.68 + 0.6 * arch;
    return {
      transform: 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + scale + ')',
      opacity: i === 0 || i === 16 ? 0 : 1,
    };
  });
  coin.animate(keys, { duration: 625, delay, fill: 'both', easing: 'cubic-bezier(.27,.02,.35,1)' });
}

function payouts(layer, board, event, reduced) {
  const row = el(layer, 'div', 'og-receipts');
  const strip = document.querySelector('header button .lucide-package')?.closest('button')?.parentElement;
  const mobile = strip?.getBoundingClientRect();
  const area = board.getBoundingClientRect();
  const top = mobile?.height ? mobile.top - 1 : area.top + 6;
  row.style.top = Math.max(0, top) + 'px';
  row.style.left = area.left + area.width / 2 + 'px';
  row.style.width = area.width - 4 + 'px';
  const people = new Map();
  const destinations = new Map();
  for (const { player, kind, amount } of event.awards) {
    if (!people.has(player.id)) {
      const box = el(row, 'div', 'og-recipient');
      playerName(box, player);
      people.set(player.id, el(box, 'div', 'og-resources'));
    }
    const key = player.id + '/' + kind;
    if (!destinations.has(key)) {
      const gain = el(people.get(player.id), 'span', 'og-gain');
      gain.dataset.resource = kind;
      gain.innerHTML = icon(kind);
      destinations.set(key, { gain, count: el(gain, 'b', ''), amount: 0 });
    }
    const entry = destinations.get(key);
    entry.amount += amount;
    entry.count.textContent = '+' + entry.amount;
  }
  const columns = Math.min(people.size, Math.floor(area.width / 96) || 1, people.size === 4 ? 2 : 3);
  row.style.setProperty('--cols', String(columns));
  const tiles = board.querySelectorAll('.hex-tile');
  const pulses = new Set();
  let last = 0;
  for (const [i, a] of event.awards.entries()) {
    const { gain } = destinations.get(a.player.id + '/' + a.kind);
    const tile = tiles[a.index];
    const delay = Math.min(i * 72, 360);
    const motion = !reduced && tile && layer.animate;
    if (motion) {
      const token = tile.querySelector('text') ?? tile;
      if (!pulses.has(tile)) {
        pulses.add(tile);
        const r = token.getBoundingClientRect();
        const ping = el(layer, 'span', 'og-ping');
        ping.style.left = r.left + r.width / 2 + 'px';
        ping.style.top = r.top + r.height / 2 + 'px';
      }
      fly(layer, token, gain, a, delay);
    }
    const delivery = motion ? delay + 595 : 0;
    last = Math.max(last, delivery);
    gain.style.animationDelay = delivery + 'ms';
  }
  return last;
}

function play(root, board, event, announce, throwDice) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = el(document.body, 'div', 'og-show');
  layer.setAttribute('aria-hidden', 'true');
  const timers = [];
  const after = (ms, fn) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    if (layer.dataset.phase === 'toss') settle();
    timers.forEach(clearTimeout);
    layer.remove();
    delete root.dataset.ogRoll;
  };
  const rect = board.getBoundingClientRect();
  const stage = el(layer, 'div', 'og-stage');
  stage.style.left = rect.left + rect.width / 2 + 'px';
  stage.style.top = rect.top + rect.height / 2 + 'px';
  stage.style.setProperty('--rest', Math.max(0, rect.height / 2 - 48) + 'px');
  const tag = el(stage, 'div', 'og-name');
  playerName(tag, event.roller);
  const verb = el(tag, 'span', '', 'rolls');
  const pair = el(stage, 'div', 'og-pair');
  const settle = throwDice(pair, event.dice, reduced);
  root.dataset.ogRoll = 'toss';
  layer.dataset.phase = 'toss';
  after(reduced ? 0 : 1000, () => {
    settle();
    root.dataset.ogRoll = 'land';
    layer.dataset.phase = 'land';
    layer.dataset.dice = event.dice.join(',');
    verb.textContent = 'rolled';
    el(pair, 'strong', 'og-sum', String(event.total));
    const detail = event.awards.map((a) => a.player.name + ' gets ' + a.amount + ' ' + a.kind).join('. ');
    announce.textContent =
      event.roller.name + ' rolled ' + event.total + '. ' + (detail || 'No resources this roll.');
    if (!event.awards.length) {
      el(stage, 'span', 'og-none', event.total === 7 ? 'The robber moves' : 'No resources this roll');
      after(920, stop);
      return;
    }
    after(reduced ? 0 : 300, () => {
      layer.dataset.phase = 'payout';
      root.dataset.ogRoll = 'payout';
      const last = payouts(layer, board, event, reduced);
      after(last + 1150, () => {
        layer.dataset.phase = 'end';
        after(160, stop);
      });
    });
  });
  return stop;
}

export function watchTable(root, throwDice) {
  const announce = el(document.body, 'div', 'og-announcement');
  announce.setAttribute('role', 'status');
  announce.setAttribute('aria-atomic', 'true');
  let current, last, stop;
  function cancel() {
    stop?.();
    stop = undefined;
  }
  function refresh() {
    dressWool(root);
    const board = root.querySelector('.board-svg-root');
    if (!board) {
      current = last = undefined;
      cancel();
      return;
    }
    const state = boardState(root);
    if (!state || state === current) return;
    if (current && current.currentPlayerId !== state.currentPlayerId) cancel();
    const event = rollEvent(state);
    // A join, resync or remount can arrive with the last turn already in it.
    // The first snapshot is a baseline. Subsequent rolls have a fresh log ID.
    if (current && event && event.key !== last && !document.hidden) {
      cancel();
      stop = play(root, board, event, announce, throwDice);
    }
    if (event) last = event.key;
    current = state;
  }
  const observer = new MutationObserver(refresh);
  observer.observe(root, { childList: true, characterData: true, subtree: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  window.addEventListener('resize', cancel);
  window.addEventListener('pagehide', cancel);
  refresh();
}
`,E=`/* The host app owns its HUD. Keep the result under wraps until the dice land. */
svg[data-wool] > path {
  display: none;
}
svg[data-wool] {
  overflow: visible;
}
#root[data-og-roll='toss'] :is(footer, aside, header > :not(:first-child), .board-dice-ring),
#root[data-og-roll='payout'] header button:has(.lucide-package) {
  visibility: hidden;
}
#root[data-og-roll] .fixed.inset-0.pointer-events-none {
  visibility: hidden;
}
.og-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.og-show {
  position: fixed;
  inset: 0;
  z-index: 200;
  pointer-events: none;
  overflow: hidden;
  font:
    700 15px/1.15 ui-sans-serif,
    system-ui,
    sans-serif;
  color: #fff6d9;
  --size: clamp(42px, min(15.5vw, 10vh), 76px);
  transition: opacity 160ms ease-out;
}
.og-show[data-phase='toss'] {
  pointer-events: auto;
  touch-action: none;
}
.og-show::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse closest-side, #020e1fd9, #04132f94);
  transition: opacity 340ms ease-out;
}
.og-show[data-phase='payout']::before {
  opacity: 0;
}
.og-show[data-phase='end'] {
  opacity: 0;
}
.og-stage {
  position: absolute;
  display: flex;
  align-items: center;
  flex-direction: column;
  transform: translate(-50%, -50%);
  transition: transform 355ms cubic-bezier(0.21, 0.78, 0.25, 1);
}
.og-show:is([data-phase='payout'], [data-phase='end']) .og-stage {
  transform: translate(-50%, calc(-50% + var(--rest))) scale(0.66);
}
.og-name,
.og-none {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  background: #071327f5;
  border-radius: 16px;
  white-space: nowrap;
  color: #f1d49b;
  box-shadow: 0 4px 10px #0004;
}
.og-name {
  margin-bottom: 14px;
  transition: transform 0.2s ease-out;
}
.og-show[data-phase='toss'] .og-name {
  transform: translateY(calc(-1.2 * var(--size)));
}
.og-player {
  display: block;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  color: #fff;
  font-weight: 800;
  max-width: min(58vw, 220px);
}
.og-player:before {
  content: '';
  width: 0.8em;
  height: 0.8em;
  display: inline-block;
  background: var(--seat);
  border: 1px solid #fff9;
  border-radius: 50%;
  margin-right: 5px;
  vertical-align: -0.01em;
}
.og-none {
  margin-top: 17px;
  color: #fff;
}
.og-pair {
  display: flex;
  gap: calc(var(--size) * 0.32);
  align-items: center;
  transform: translateX(0);
  transition: transform 170ms ease-out;
}
.og-show:not([data-phase='toss']) .og-pair {
  transform: translateX(calc(var(--size) * -0.65));
}
.og-sum {
  display: grid;
  place-items: center;
  position: absolute;
  left: calc(100% + var(--size) * 0.3);
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: #102039;
  color: #ffdf87;
  font-size: calc(var(--size) * 0.62);
  font-weight: 900;
  box-shadow:
    inset 0 0 0 2px #ffca61,
    0 4px 10px #0005;
  animation: og-catch 225ms ease-out both;
}
.og-die {
  position: relative;
  width: var(--size);
  height: var(--size);
  --side: 1;
}
.og-die + .og-die {
  --side: -1;
}
.og-die:before {
  content: '';
  position: absolute;
  inset: 83% 8% 2%;
  box-shadow: 0 5px 9px 4px #020617aa;
  border-radius: 50%;
  background: #030a19bb;
  animation: og-shadow 1s linear both;
}
.og-die canvas {
  position: absolute;
  left: -50%;
  top: -50%;
  width: 200%;
  height: 200%;
  max-width: none;
  animation: og-tumble 1s linear both;
}
.og-die:nth-child(2) canvas {
  animation-duration: 960ms;
  animation-delay: 40ms;
}
@keyframes og-tumble {
  0% {
    transform: translate(calc(-40% * var(--side)), -36%) scale(1.04);
    animation-timing-function: ease-in;
  }
  27% {
    transform: translate(calc(-23% * var(--side)), 2%) scale(1);
    animation-timing-function: ease-out;
  }
  44% {
    transform: translate(calc(-17% * var(--side)), -23%) scale(1.1);
    animation-timing-function: ease-in;
  }
  65% {
    transform: translate(calc(-10% * var(--side)), 1%) scale(1);
    animation-timing-function: ease-out;
  }
  77% {
    transform: translate(calc(-7% * var(--side)), -9%) scale(1.05);
    animation-timing-function: ease-in;
  }
  90% {
    transform: translate(0, 0) scale(1);
    animation-timing-function: ease-out;
  }
  100% {
    transform: translate(0, 0) scale(1);
  }
}
@keyframes og-shadow {
  0%,
  44% {
    opacity: 0.24;
    transform: scale(0.56);
  }
  27%,
  65%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  77% {
    opacity: 0.7;
    transform: scale(0.87);
  }
}
.og-receipts {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  position: absolute;
  z-index: 2;
  gap: 4px;
  transform: translateX(-50%);
  max-width: calc(var(--cols) * 176px);
}
.og-recipient {
  min-width: 0;
  text-align: center;
  padding: 6px 3px 5px;
  border-radius: 12px;
  background: #0a172df7;
  box-shadow: 0 4px 11px #030c1a66;
  animation: og-appear 130ms ease-out;
}
.og-recipient .og-player {
  font-size: 13px;
  max-width: none;
}
.og-resources {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}
.og-gain {
  display: flex;
  align-items: center;
  gap: 2px;
  animation: og-catch 240ms ease-out both;
}
.og-gain svg {
  width: 21px;
  height: 21px;
}
.og-gain b {
  color: #ffdf80;
  font-weight: 800;
}
@media (max-width: 365px) {
  .og-resources {
    gap: 2px;
  }
  .og-gain {
    font-size: 13px;
    gap: 1px;
  }
  .og-gain svg {
    width: 18px;
    height: 18px;
  }
  .og-recipient .og-player {
    font-size: 12px;
  }
}
.og-ping,
.og-flight {
  display: grid;
  place-items: center;
  position: absolute;
  top: 0;
  left: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
}
.og-ping {
  border: 3px solid #ffe486;
  animation: og-ping 560ms ease-out forwards;
}
.og-flight {
  z-index: 3;
  box-shadow:
    0 3px 8px #0206177a,
    inset 0 0 0 1.5px #fff1bc;
  background: #0d1a30;
}
.og-flight svg {
  height: 24px;
  width: 24px;
}
.og-flight b {
  position: absolute;
  bottom: -5px;
  right: -5px;
  background: #ffedb5;
  color: #07162e;
  padding: 1px 4px;
  border-radius: 8px;
  font-size: 13px;
}
@keyframes og-ping {
  from {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.6);
  }
  to {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.7);
  }
}
@keyframes og-catch {
  from {
    opacity: 0;
    transform: scale(0.75);
  }
  65% {
    opacity: 1;
    transform: scale(1.14);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes og-appear {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .og-show *,
  .og-show::before {
    transition: none !important;
    animation: none !important;
  }
  .og-show :is(.og-gain, .og-sum) {
    animation: og-appear 160ms ease-out !important;
  }
}
`,D=3,O=e=>/^catan-web-bc-[A-Z0-9]{6}$/.test(e),k=()=>{let e=`library.partner.client`,t=m(e)||`c_`+crypto.randomUUID();return h(e,t),t},A=`<details><summary>About this app</summary>
<p><a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a> is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;async function j(l){document.title=a.title;let u,d,m=!1,h=!1,g=e=>{let t=l.querySelector(`[role=status]`);t&&(t.textContent=e)};function _(){u?.close(),u=void 0,d?.close(),d=void 0,h=!1}let v,y=async(t=``)=>{v?.disconnect(),_();let o=await r(a);l.innerHTML=`<main class="lib-page"><div class="lib-bar">${e}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${o?`<p>Play with 2–4 people on Wi-Fi. Keep the host’s game open until you finish.</p>
      ${s()}${n}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${i}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`:`<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`}
      <div role="status" class="lib-error">${p(t)}</div>${A}
      </section></main>`;let c=l.querySelector(`app-update`);if(c){let e=()=>{c.getAttribute(`data-offline-ready`)===`true`&&(v?.disconnect(),r(a).then(e=>{e?y():l.querySelector(`.lib-error`).textContent=`Catan Web is missing. Update Offline Games from a phone with a newer build.`}))};v=new MutationObserver(e),v.observe(c,{attributes:!0,attributeFilter:[`data-offline-ready`]}),e()}};function b(){let e=l.querySelector(`[data-role=pair]`);if(!u||!e)return;let t=u.linked;e.hidden=u.full||u.host&&!u.channel,g(u.reconnecting?`Reconnecting…`:t?t+(t===1?` phone paired`:` phones paired`):u.host?u.channel?`Waiting for players`:`Opening table…`:`Waiting for the host…`)}async function x(e,n){if(h)return;h=!0;let r=await t(a);if(!h)return;if(!r)throw Error(`Update Offline Games before playing.`);let[i,o]=r,s=new MessageChannel;d=s.port1;let c=document.createElement(`iframe`);c.title=a.title,c.sandbox.add(`allow-scripts`),c.allow=`camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'`,c.referrerPolicy=`no-referrer`;let f=crypto.randomUUID().replaceAll(`-`,``);c.srcdoc=`<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${f}' blob:; form-action 'none'; base-uri 'none'">
      <style>${E}</style></head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script type="module" nonce="${f}">${w}
        ${T}
        watchTable(document.getElementById('root'), throwDice);
      <\/script>
      <script nonce="${f}">${C}<\/script></body></html>`,u&&(u.onEvent=e=>{e.from===`host`&&e.payload?.type===`JOIN_REJECTED`?y(e.payload.reason||`The host declined the connection.`):d?.postMessage({name:u?.channel,data:e})}),d.onmessage=e=>{let t=e.data;t?.type===`started`?(l.querySelector(`[data-loading]`)?.remove(),b()):t?.type===`error`?y(`Could not open the table. `+String(t.text).slice(0,160)):u&&t?.type===`open`&&O(t.name)&&u.host?(u.channel=t.name,b()):u&&t?.type===`send`&&u.channel===t.name?u.publish(t.data):u&&t?.type===`closed`&&u.channel===t.name&&y()},c.addEventListener(`load`,()=>{c.contentWindow?.postMessage({mode:e,script:i,css:o,name:n,clientId:k(),room:u?.channel.slice(-6)},`*`,[s.port2,i,o])},{once:!0}),l.querySelector(`.lib-session`).appendChild(c)}async function j(e,t){_(),l.innerHTML=`<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${f(`back`)} Leave</button><span role="status">Catan Web</span>
      <button hidden class="lib-bright" data-role="pair">Pair a phone</button></div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p>Leave this table? Your game will close on this phone.</p><button data-role="choose">Leave game</button><button data-role="stay">Stay</button></dialog></main>`,e!==`local`&&(u=new S(e===`host`,O,D),u.changed=b,u.onProblem=e=>void y(e),!u.host)?(u.onChannel=()=>void x(e,t).catch(e=>y(e.message)),await u.pair()):await x(e,t)}l.addEventListener(`click`,async e=>{let t=e.target.closest(`button[data-role]`);if(!t||m)return;m=!0;let n=t.dataset.role,r=l.querySelector(`dialog`);try{n===`install`?(t.disabled=!0,g(`Downloading from the publisher…`),await c(a,e=>g(`Saved `+e+` of `+a.files.length+` files.`)),await y()):n===`choose`?await y():n===`leave`?r?.showModal():n===`stay`?r?.close():n===`pair`?await u?.pair():await j(n,n===`local`?``:o(l))}catch(e){let r=e instanceof Error?e.message:`Could not open the game.`;n===`pair`||n===`install`?(t.disabled=!1,g(n===`install`?`Could not install. Connect to the internet and retry. `+r:r)):await y(r)}finally{m=!1}}),window.addEventListener(`pagehide`,e=>{e.persisted||_()}),await y()}export{j as mountExternal};