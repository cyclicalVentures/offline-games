import{back as e,i as t,linkButtons as n,n as r,pairingHint as i,r as a,readName as o,setupName as s,t as c}from"./library-Dw9l0lw5.js";import{i as l}from"./pair-CnozWWtO.js";import{t as u}from"./pair-CxXeUsJ0.js";import{t as d}from"./defineProperty-SYR3ehuq.js";import{l as f,o as p}from"./visuals-DFWb2dcw.js";import{i as m,s as h}from"./settings-AUXalaLA.js";var g=12288,_=2097152,v=189;function y(e){let t=new TextEncoder().encode(JSON.stringify(e));if(t.length>_)throw Error(`This table update is too large.`);let n=[];for(let e=0;e<t.length;e+=g){let r=t.subarray(e,e+g),i=new Uint8Array(2+r.length);i[0]=v,i[1]=Number(e+g>=t.length),i.set(r,2),n.push(i)}return n}var b=class{constructor(){d(this,`bytes`,[]),d(this,`length`,0)}read(e){if(!(e instanceof ArrayBuffer))return;let t=new Uint8Array(e);if(t[0]!==v||t.length<3||t.length>12290||t[1]>1)return;if(this.length+=t.length-2,this.length>_)throw Error(`Bad update length.`);if(this.bytes.push(t.subarray(2)),!t[1])return;let n=new Uint8Array(this.length),r=0;for(let e of this.bytes)n.set(e,r),r+=e.length;return this.length=0,this.bytes=[],JSON.parse(new TextDecoder().decode(n))}};function x(e,t){let n=e.channel;if(n?.readyState===`open`){if(n.bufferedAmount>4*_)n.close();else try{for(let e of y(t))n.send(e)}catch{n.close()}}}var S=class{get full(){return this.peers.size>=(this.host?this.maxGuests:1)}get linked(){return[...this.peers].filter(e=>e.ready&&e.peer.stage===`linked`).length}get reconnecting(){return[...this.peers].some(e=>e.peer.stage===`reconnecting`)}constructor(e,t,n){d(this,`host`,void 0),d(this,`validName`,void 0),d(this,`maxGuests`,void 0),d(this,`peers`,new Set),d(this,`lifetime`,new AbortController),d(this,`join`,void 0),d(this,`retry`,0),d(this,`hidden`,!1),d(this,`channel`,``),d(this,`onChannel`,void 0),d(this,`onProblem`,void 0),d(this,`onEvent`,void 0),d(this,`changed`,void 0),this.host=e,this.validName=t,this.maxGuests=n;let{signal:r}=this.lifetime;l(r);let i=t=>{if(this.hidden!==t){this.hidden=t;for(let e of this.peers)e.peer.visibility(t);!t&&!e&&this.request()}};document.addEventListener(`visibilitychange`,()=>i(document.hidden),{signal:r}),window.addEventListener(`pagehide`,e=>e.persisted?i(!0):this.close(),{signal:r}),window.addEventListener(`pageshow`,()=>i(document.hidden),{signal:r})}request(){clearInterval(this.retry);let e=0,t=()=>{for(let t of this.peers)if(!(t.peer.stage!==`linked`||document.hidden)){if(!this.channel&&++e>12){t.peer.close(!0),t.peer.changed(),this.onProblem?.(`Check that both phones chose the same game, then pair again.`);return}x(t,{type:`hello`})}};t(),this.retry=window.setInterval(t,1e3)}receive(e,t){if(t.type===`hello`&&this.host&&this.channel)x(e,{type:`channel`,name:this.channel}),e.ready=!0,this.changed?.();else if(t.type===`channel`&&!this.host&&typeof t.name==`string`&&this.validName(t.name)){if(clearInterval(this.retry),this.channel&&this.channel!==t.name){e.peer.close(!0),e.peer.changed();return}e.ready=!0,this.channel?this.join&&x(e,{type:`event`,data:this.join}):(this.channel=t.name,this.onChannel?.(this.channel)),this.changed?.()}else if(t.type===`event`&&e.ready){let n=t.data;if(this.host){if(n?.from!==`guest`||!n.peerId||typeof n.peerId!=`string`||n.peerId.length>64||e.id&&e.id!==n.peerId)return;let t=n.payload?.clientId;if(t&&(typeof t!=`string`||t.length>64||e.client&&e.client!==t))return;for(let r of this.peers)if(r!==e&&(r.id===n.peerId||t&&r.client===t))return;e.id=n.peerId,t&&(e.client=t)}else if(n?.from!==`host`)return;this.onEvent?.(n)}}publish(e){if(this.host===(e.from===`host`)){!this.host&&e.payload?.type===`JOIN_REQUEST`&&(this.join=e);for(let t of this.peers)!t.ready||this.host&&e.to&&t.id!==e.to||x(t,{type:`event`,data:e})}}async pair(){if(this.full)throw Error(`All connections are in use.`);let e=await u(this.host,this.lifetime.signal);if(this.lifetime.signal.aborted){e.close(!0);return}let t={peer:e};this.peers.add(t);let n=()=>{if(e.stopped||e.stage===`failed`)this.peers.delete(t)&&this.host&&t.id&&this.onEvent?.({from:`guest`,kind:`bye`,peerId:t.id}),this.host||clearInterval(this.retry);else if(e.channel&&e.channel!==t.channel){let r=t.channel=e.channel;r.binaryType=`arraybuffer`,t.ready=!1;let i=new b;r.addEventListener(`message`,a=>{if(!(e.stopped||e.channel!==r))try{let e=i.read(a.data);e&&this.receive(t,e)}catch{e.close(!0),n()}}),this.host||this.request()}this.changed?.()};e.changed=n,n()}close(){this.lifetime.abort(),clearInterval(this.retry),this.changed=void 0,this.onProblem=void 0,this.onEvent=void 0;for(let e of this.peers)e.peer.close(!0);this.peers.clear()}},C=`// Runs inside an opaque-origin frame. The only outside capability it receives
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
`,w=3,T=e=>/^catan-web-bc-[A-Z0-9]{6}$/.test(e),E=()=>{let e=`library.partner.client`,t=m(e)||`c_`+crypto.randomUUID();return h(e,t),t},D=`<details><summary>About this app</summary>
<p><a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a> is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;async function O(l){document.title=a.title;let u,d,m=!1,h=!1,g=e=>{let t=l.querySelector(`[role=status]`);t&&(t.textContent=e)};function _(){u?.close(),u=void 0,d?.close(),d=void 0,h=!1}let v,y=async(t=``)=>{v?.disconnect(),_();let o=await r(a);l.innerHTML=`<main class="lib-page"><div class="lib-bar">${e}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${o?`<p>Play with 2–4 people on Wi-Fi. Keep the host’s game open until you finish.</p>
      ${s()}${n}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${i}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`:`<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`}
      <div role="status" class="lib-error">${p(t)}</div>${D}
      </section></main>`;let c=l.querySelector(`app-update`);if(c){let e=()=>{c.getAttribute(`data-offline-ready`)===`true`&&(v?.disconnect(),r(a).then(e=>{e?y():l.querySelector(`.lib-error`).textContent=`Catan Web is missing. Update Offline Games from a phone with a newer build.`}))};v=new MutationObserver(e),v.observe(c,{attributes:!0,attributeFilter:[`data-offline-ready`]}),e()}};function b(){let e=l.querySelector(`[data-role=pair]`);if(!u||!e)return;let t=u.linked;e.hidden=u.full||u.host&&!u.channel,g(u.reconnecting?`Reconnecting…`:t?t+(t===1?` phone paired`:` phones paired`):u.host?u.channel?`Waiting for players`:`Opening table…`:`Waiting for the host…`)}async function x(e,n){if(h)return;h=!0;let r=await t(a);if(!h)return;if(!r)throw Error(`Update Offline Games before playing.`);let[i,o]=r,s=new MessageChannel;d=s.port1;let c=document.createElement(`iframe`);c.title=a.title,c.sandbox.add(`allow-scripts`),c.allow=`camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'`,c.referrerPolicy=`no-referrer`;let f=crypto.randomUUID().replaceAll(`-`,``);c.srcdoc=`<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${f}' blob:; form-action 'none'; base-uri 'none'">
      </head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script nonce="${f}">${C}<\/script></body></html>`,u&&(u.onEvent=e=>{e.from===`host`&&e.payload?.type===`JOIN_REJECTED`?y(e.payload.reason||`The host declined the connection.`):d?.postMessage({name:u?.channel,data:e})}),d.onmessage=e=>{let t=e.data;t?.type===`started`?(l.querySelector(`[data-loading]`)?.remove(),b()):t?.type===`error`?y(`Could not open the table. `+String(t.text).slice(0,160)):u&&t?.type===`open`&&T(t.name)&&u.host?(u.channel=t.name,b()):u&&t?.type===`send`&&u.channel===t.name?u.publish(t.data):u&&t?.type===`closed`&&u.channel===t.name&&y()},c.addEventListener(`load`,()=>{c.contentWindow?.postMessage({mode:e,script:i,css:o,name:n,clientId:E(),room:u?.channel.slice(-6)},`*`,[s.port2,i,o])},{once:!0}),l.querySelector(`.lib-session`).appendChild(c)}async function O(e,t){_(),l.innerHTML=`<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${f(`back`)} Leave</button><span role="status">Catan Web</span>
      <button hidden class="lib-bright" data-role="pair">Pair a phone</button></div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p>Leave this table? Your game will close on this phone.</p><button data-role="choose">Leave game</button><button data-role="stay">Stay</button></dialog></main>`,e!==`local`&&(u=new S(e===`host`,T,w),u.changed=b,u.onProblem=e=>void y(e),!u.host)?(u.onChannel=()=>void x(e,t).catch(e=>y(e.message)),await u.pair()):await x(e,t)}l.addEventListener(`click`,async e=>{let t=e.target.closest(`button[data-role]`);if(!t||m)return;m=!0;let n=t.dataset.role,r=l.querySelector(`dialog`);try{n===`install`?(t.disabled=!0,g(`Downloading from the publisher…`),await c(a,e=>g(`Saved `+e+` of `+a.files.length+` files.`)),await y()):n===`choose`?await y():n===`leave`?r?.showModal():n===`stay`?r?.close():n===`pair`?await u?.pair():await O(n,n===`local`?``:o(l))}catch(e){let r=e instanceof Error?e.message:`Could not open the game.`;n===`pair`||n===`install`?(t.disabled=!1,g(n===`install`?`Could not install. Connect to the internet and retry. `+r:r)):await y(r)}finally{m=!1}}),window.addEventListener(`pagehide`,e=>{e.persisted||_()}),await y()}export{O as mountExternal};