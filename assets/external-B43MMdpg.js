import{a as e,back as t,i as n,linkButtons as r,n as i,pairingHint as a,r as o,readName as s,setupName as c,t as l}from"./library-CikvAxOl.js";import{t as u}from"./awake-9J9OkqxL.js";import{t as d}from"./pair-QUfyKNuN.js";import{t as f}from"./defineProperty-SYR3ehuq.js";import{l as p,o as m}from"./visuals-DFWb2dcw.js";import{i as h,s as g}from"./settings-AUXalaLA.js";var _=12288,v=2097152,y=189;function b(e){let t=new TextEncoder().encode(JSON.stringify(e));if(t.length>v)throw Error(`This table update is too large.`);let n=[];for(let e=0;e<t.length;e+=_){let r=t.subarray(e,e+_),i=new Uint8Array(2+r.length);i[0]=y,i[1]=Number(e+_>=t.length),i.set(r,2),n.push(i)}return n}var x=class{constructor(){f(this,`bytes`,[]),f(this,`length`,0)}read(e){if(!(e instanceof ArrayBuffer))return;let t=new Uint8Array(e);if(t[0]!==y||t.length<3||t.length>12290||t[1]>1)return;if(this.length+=t.length-2,this.length>v)throw Error(`Bad update length.`);if(this.bytes.push(t.subarray(2)),!t[1])return;let n=new Uint8Array(this.length),r=0;for(let e of this.bytes)n.set(e,r),r+=e.length;return this.length=0,this.bytes=[],JSON.parse(new TextDecoder().decode(n))}};function S(e,t){let n=e.channel;if(n?.readyState===`open`){if(n.bufferedAmount>4*v)n.close();else try{for(let e of b(t))n.send(e)}catch{n.close()}}}var C=class{get full(){return this.peers.size>=(this.host?this.maxGuests:1)}get linked(){return[...this.peers].filter(e=>e.ready&&e.peer.stage===`linked`).length}get reconnecting(){return[...this.peers].some(e=>e.peer.stage===`reconnecting`)}constructor(e,t,n){f(this,`host`,void 0),f(this,`validName`,void 0),f(this,`maxGuests`,void 0),f(this,`peers`,new Set),f(this,`lifetime`,new AbortController),f(this,`join`,void 0),f(this,`retry`,0),f(this,`hidden`,!1),f(this,`channel`,``),f(this,`onChannel`,void 0),f(this,`onProblem`,void 0),f(this,`onEvent`,void 0),f(this,`changed`,void 0),this.host=e,this.validName=t,this.maxGuests=n;let{signal:r}=this.lifetime;u(r);let i=t=>{if(this.hidden!==t){this.hidden=t;for(let e of this.peers)e.peer.visibility(t);!t&&!e&&this.request()}};document.addEventListener(`visibilitychange`,()=>i(document.hidden),{signal:r}),window.addEventListener(`pagehide`,e=>e.persisted?i(!0):this.close(),{signal:r}),window.addEventListener(`pageshow`,()=>i(document.hidden),{signal:r})}request(){clearInterval(this.retry);let e=0,t=()=>{for(let t of this.peers)if(!(t.peer.stage!==`linked`||document.hidden)){if(!this.channel&&++e>12){t.peer.close(!0),t.peer.changed(),this.onProblem?.(`Check that both phones chose the same game, then pair again.`);return}S(t,{type:`hello`})}};t(),this.retry=window.setInterval(t,1e3)}receive(e,t){if(t.type===`hello`&&this.host&&this.channel)S(e,{type:`channel`,name:this.channel}),e.ready=!0,this.changed?.();else if(t.type===`channel`&&!this.host&&typeof t.name==`string`&&this.validName(t.name)){if(clearInterval(this.retry),this.channel&&this.channel!==t.name){e.peer.close(!0),e.peer.changed();return}e.ready=!0,this.channel?this.join&&S(e,{type:`event`,data:this.join}):(this.channel=t.name,this.onChannel?.(this.channel)),this.changed?.()}else if(t.type===`event`&&e.ready){let n=t.data;if(this.host){if(n?.from!==`guest`||!n.peerId||typeof n.peerId!=`string`||n.peerId.length>64||e.id&&e.id!==n.peerId)return;let t=n.payload?.clientId;if(t&&(typeof t!=`string`||t.length>64||e.client&&e.client!==t))return;for(let r of this.peers)if(r!==e&&(r.id===n.peerId||t&&r.client===t))return;e.id=n.peerId,t&&(e.client=t)}else if(n?.from!==`host`)return;this.onEvent?.(n)}}publish(e){if(this.host===(e.from===`host`)){!this.host&&e.payload?.type===`JOIN_REQUEST`&&(this.join=e);for(let t of this.peers)!t.ready||this.host&&e.to&&t.id!==e.to||S(t,{type:`event`,data:e})}}async pair(){if(this.full)throw Error(`All connections are in use.`);let e=await d(this.host,this.lifetime.signal);if(this.lifetime.signal.aborted){e.close(!0);return}let t={peer:e};this.peers.add(t);let n=()=>{if(e.stopped||e.stage===`failed`)this.peers.delete(t)&&this.host&&t.id&&this.onEvent?.({from:`guest`,kind:`bye`,peerId:t.id}),this.host||clearInterval(this.retry);else if(e.channel&&e.channel!==t.channel){let r=t.channel=e.channel;r.binaryType=`arraybuffer`,t.ready=!1;let i=new x;r.addEventListener(`message`,a=>{if(!(e.stopped||e.channel!==r))try{let e=i.read(a.data);e&&this.receive(t,e)}catch{e.close(!0),n()}}),this.host||this.request()}this.changed?.()};e.changed=n,n()}close(){this.lifetime.abort(),clearInterval(this.retry),this.changed=void 0,this.onProblem=void 0,this.onEvent=void 0;for(let e of this.peers)e.peer.close(!0);this.peers.clear()}},w=`// Runs inside an opaque-origin frame. The only outside capability it receives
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
`,T=3,E=e=>/^catan-web-bc-[A-Z0-9]{6}$/.test(e),D=()=>{let e=`library.partner.client`,t=h(e)||`c_`+crypto.randomUUID();return g(e,t),t},O=`<details><summary>About this app</summary>
<p><a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a> is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web/blob/main/LICENSE">MIT license</a>.
Your phone saves a copy directly from the publisher. This library connects its local tabs over Wi-Fi.</p></details>`;async function k(u){document.title=o.title;let d,f,h=!1,g=!1,_=e=>{let t=u.querySelector(`[role=status]`);t&&(t.textContent=e)};function v(){d?.close(),d=void 0,f?.close(),f=void 0,g=!1}let y=async(e=``)=>{v();let n=await i(o);u.innerHTML=`<main class="lib-page"><div class="lib-bar">${t}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${n?`<p>Play with 2–4 people on Wi-Fi. Keep the host’s game open until you finish.</p>
      ${c()}${r}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${a}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`:`<p>Install Catan Web on each phone before going offline. The download comes directly from the publisher and takes about 750 KB.</p>
      <button data-role="install">${p(`plus`)} Install for offline play</button>`}
      <div role="status" class="lib-error">${m(e)}</div>${O}
      ${n?`<button class="lib-remove" data-role="remove">Remove from this phone</button>`:``}
      </section></main>`};function b(){let e=u.querySelector(`[data-role=pair]`);if(!d||!e)return;let t=d.linked;e.hidden=d.full||d.host&&!d.channel,_(d.reconnecting?`Reconnecting…`:t?t+(t===1?` phone paired`:` phones paired`):d.host?d.channel?`Waiting for players`:`Opening table…`:`Waiting for the host…`)}async function x(e,t){if(g)return;g=!0;let r=await n(o);if(!g)return;if(!r)throw Error(`Install this app again before playing.`);let[i,a]=r,s=new MessageChannel;f=s.port1;let c=document.createElement(`iframe`);c.title=o.title,c.sandbox.add(`allow-scripts`),c.allow=`camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'`,c.referrerPolicy=`no-referrer`;let l=crypto.randomUUID().replaceAll(`-`,``);c.srcdoc=`<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${l}' blob:; form-action 'none'; base-uri 'none'">
      </head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script nonce="${l}">${w}<\/script></body></html>`,d&&(d.onEvent=e=>{e.from===`host`&&e.payload?.type===`JOIN_REJECTED`?y(e.payload.reason||`The host declined the connection.`):f?.postMessage({name:d?.channel,data:e})}),f.onmessage=e=>{let t=e.data;t?.type===`started`?(u.querySelector(`[data-loading]`)?.remove(),b()):t?.type===`error`?y(`Could not open the table. `+String(t.text).slice(0,160)):d&&t?.type===`open`&&E(t.name)&&d.host?(d.channel=t.name,b()):d&&t?.type===`send`&&d.channel===t.name?d.publish(t.data):d&&t?.type===`closed`&&d.channel===t.name&&y()},c.addEventListener(`load`,()=>{c.contentWindow?.postMessage({mode:e,script:i,css:a,name:t,clientId:D(),room:d?.channel.slice(-6)},`*`,[s.port2,i,a])},{once:!0}),u.querySelector(`.lib-session`).appendChild(c)}async function S(e,t){v(),u.innerHTML=`<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${p(`back`)} Leave</button><span role="status">Catan Web</span>
      <button hidden class="lib-bright" data-role="pair">Pair a phone</button></div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p>Leave this table? Your game will close on this phone.</p><button data-role="choose">Leave game</button><button data-role="stay">Stay</button></dialog></main>`,e!==`local`&&(d=new C(e===`host`,E,T),d.changed=b,d.onProblem=e=>void y(e),!d.host)?(d.onChannel=()=>void x(e,t).catch(e=>y(e.message)),await d.pair()):await x(e,t)}u.addEventListener(`click`,async t=>{let n=t.target.closest(`button[data-role]`);if(!n||h)return;h=!0;let r=n.dataset.role,i=u.querySelector(`dialog`);try{r===`install`?(n.disabled=!0,_(`Downloading from the publisher…`),await l(o,e=>_(`Saved `+e+` of `+o.files.length+` files.`)),await y()):r===`remove`?(await e(o),await y()):r===`choose`?await y():r===`leave`?i?.showModal():r===`stay`?i?.close():r===`pair`?await d?.pair():await S(r,r===`local`?``:s(u))}catch(e){let t=e instanceof Error?e.message:`Could not open the game.`;r===`pair`||r===`install`?(n.disabled=!1,_(r===`install`?`Could not install. Connect to the internet and retry. `+t:t)):await y(t)}finally{h=!1}}),window.addEventListener(`pagehide`,e=>{e.persisted||v()}),await y()}export{k as mountExternal};