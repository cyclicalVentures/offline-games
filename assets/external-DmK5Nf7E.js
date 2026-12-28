import{back as e,i as t,linkButtons as n,n as r,pairingHint as i,r as a,readName as o,setupName as s,t as c}from"./library-CPZs50BS.js";import{$ as l,E as u,Et as d,T as f,et as p,f as ee,it as m,nt as h,r as g,tt as _}from"./index-eTJOESJs.js";import{t as v}from"./awake-9J9OkqxL.js";import{t as y}from"./state-hash-DCtju4i2.js";import{l as te,o as b}from"./visuals-gVJAdZdj.js";var x=`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`,S=`offline-games.catan.v1.`,C=e=>/^catan-web-bc-[A-Z0-9]{6}$/.test(e),w=e=>typeof e==`string`&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(e),T=e=>typeof e==`string`&&e.startsWith(`c_`)&&w(e.slice(2));function E(e,t,n){return{id:e===`guest`?``:crypto.randomUUID(),role:e,name:t,client:`c_`+crypto.randomUUID(),owner:n,title:``,channel:``,bindings:{},revision:0,saved:0,version:``,package:x}}function D(e){return e.gameState?.players??e.onlineLobby?.players??[]}function O(e,t){let n=Object.keys(e.bindings),r=Object.values(e.bindings);if(e.role===`local`)return;let i=t.filter(t=>!t.isBot&&t.isHost===(e.role===`guest`));if(!/^[a-f0-9]{64}$/.test(e.owner)||new Set(r).size!==r.length||r.includes(e.owner)||n.some(t=>!T(t)||t===e.client)||r.some(e=>!/^[a-f0-9]{64}$/.test(e))||(t.length?i.length!==n.length||i.some(t=>!e.bindings[t.id]):e.role!==`guest`||n.length!==1||!C(e.channel)||e.revision!==0))throw Error(`This saved seat does not match the paired phones.`)}function k(e,t){let n=t.gameState,r=t.onlineLobby,i=D(t);O(e,i);let a=i.map(e=>e.id);if(!Array.isArray(i)||i.length<1||i.length>8||new Set(a).size!==a.length||i.some(e=>typeof e.id!=`string`||typeof e.name!=`string`)||!a.includes(t.localPlayerId)||!Array.isArray(t.devCardDeckOrder)||!Array.isArray(t.chatMessages)||(e.role===`local`?!n||t.onlineRole!==null||![`hotseat`,`solo`].includes(t.gameMode):!r||t.onlineRole!==e.role||t.gameMode!==`online`||e.client!==t.localPlayerId||!C(e.channel)||r.roomCode!==e.channel.slice(-6)||r.players.length!==a.length||r.players.some((e,t)=>e.id!==a[t])||i.filter(e=>e.isHost).length!==1||i.find(t=>t.id===e.client)?.isHost!==(e.role===`host`)||i.some(e=>!e.isBot&&!T(e.id)))||n&&(n.roomCode!==(e.role===`local`?`LOCAL`:r.roomCode)||!a.includes(n.currentPlayerId)||typeof n.phase!=`string`||typeof n.status!=`string`||!Array.isArray(n.hexes)||!n.hexes.length||!n.vertices||!n.edges||!Array.isArray(n.log)||!Array.isArray(n.turnOrder)||n.turnOrder.length!==a.length||!a.every(e=>n.turnOrder.includes(e))||t.devCardDeckOrder.length!==(e.role===`guest`?0:n.devCardDeckCount)))throw Error(`The saved board, deck or player seat is inconsistent.`);if(e.state?.gameState&&(!n||e.state.gameState.players.some((e,t)=>e.id!==a[t])||e.state.gameState.players.length!==a.length))throw Error(`The saved game cannot be replaced with a different roster.`)}function A(e,t){if(!T(t.client)||t.client===e.client)throw Error(`Invalid player identity.`);if(e.role===`guest`){if(!w(t.match)||e.id&&t.match!==e.id)throw Error(`Wrong game. Open the matching save on both phones.`);if(e.id&&e.bindings[t.client]!==t.id)throw Error(`This is not the saved host phone.`);if(t.revision<e.revision)throw Error(`The host has an older save. Check the game on both phones.`)}else{if(t.match&&t.match!==e.id)throw Error(`Wrong game. Open the matching save on both phones.`);if(t.revision>e.revision)throw Error(`This guest has a newer save. Check the host game.`);if(e.bindings[t.client]&&e.bindings[t.client]!==t.id)throw Error(`That seat belongs to another phone.`);if(Object.entries(e.bindings).some(([e,n])=>n===t.id&&e!==t.client))throw Error(`This phone already has a seat. Choose its saved game.`);if(e.state?.gameState&&(!t.match||e.bindings[t.client]!==t.id||!D(e.state).some(e=>e.id===t.client&&!e.isHost&&!e.isBot)))throw Error(`This game has started. Choose your saved seat.`)}}function j(e){return JSON.stringify(e.gameState?[e.gameState,e.devCardDeckOrder]:e.onlineLobby,(e,t)=>e===`isConnected`?void 0:t)}function M(e){let t=e.pendingAction;if(t!==void 0&&(e.role!==`guest`||!e.state?.gameState||!w(t?.id)||!Number.isSafeInteger(t.base)||t.base<1||t.base>e.revision||typeof t.action?.type!=`string`))throw Error(`Invalid pending move.`);if(e.receipts!==void 0&&(e.role!==`host`||!e.state?.gameState||!e.receipts||typeof e.receipts!=`object`||Array.isArray(e.receipts)||Object.entries(e.receipts).some(([t,n])=>!T(t)||!e.bindings[t]||!w(n?.id)||!Number.isSafeInteger(n.base)||n.base<1||n.base>=e.revision)))throw Error(`Invalid saved move receipt.`)}function N(e,t){if(e.role!==`host`||!e.state?.gameState||!T(t.client)||!e.bindings[t.client]||!w(t.id)||!Number.isSafeInteger(t.base)||t.base<1)throw Error(`Invalid move request.`);let n=e.receipts?.[t.client];return n?.id===t.id?n.base===t.base?`repeat`:`stale`:t.base===e.revision?`apply`:`stale`}function P(e,t,n=localStorage){if(e.pendingAction)throw Error(`Still waiting for the host to confirm your move.`);B(e,e.state,e.revision,n,{pendingAction:{id:crypto.randomUUID(),base:e.revision,action:t}})}function ne(e,t,n,r=localStorage){let i=function(e,t){return e.state&&j(t)===j(e.state)?e.revision:e.revision+1}(e,t);if(!n)return B(e,t,i,r);if(N(e,n)!==`apply`||i!==n.base+1)throw Error(`Unexpected board for this move.`);B(e,t,i,r,{receipts:{...e.receipts,[n.client]:{id:n.id,base:n.base}}})}function F(e,t,n,r,i=localStorage){B(e,t,n,i,e.pendingAction&&e.pendingAction.id===r&&n>e.pendingAction.base?{pendingAction:void 0}:{})}var I=e=>y(new TextEncoder().encode(e));function L(e,t=localStorage){let n=w(e)&&t.getItem(S+e);if(!n)throw Error(`This game is no longer saved here.`);let{table:r,check:i}=JSON.parse(n);if(!r||!r.state&&r.role!==`guest`||r.id!==e||![`local`,`host`,`guest`].includes(r.role)||!w(r.version)||!Number.isSafeInteger(r.revision)||r.revision<+!!r.state||typeof r.title!=`string`||typeof r.name!=`string`||!T(r.client)||typeof r.owner!=`string`||typeof r.bindings!=`object`||!r.bindings||Object.entries(r.bindings).some(([e,t])=>!T(e)||typeof t!=`string`||!/^[a-f0-9]{64}$/.test(t))||I(JSON.stringify(r))!==i)throw Error(`This saved game is damaged.`);if(r.package!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`||a.files[0].sha256!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`)throw Error(`This save needs a compatible Catan release.`);return r.state?k(r,r.state):O(r,[]),M(r),r}function R(e=localStorage){return Object.keys(e).filter(e=>e.startsWith(S)).map(t=>{let n=t.slice(23);try{return{id:n,table:L(n,e)}}catch{return{id:n,table:void 0}}}).sort((e,t)=>(t.table?.saved??0)-(e.table?.saved??0))}function z(e,t=localStorage){w(e)&&t.removeItem(S+e)}function B(e,t,n,r=localStorage,i={}){if(t)k(e,t);else{if(e.role!==`guest`||e.state||n!==0)throw Error(`Missing game state.`);O(e,[])}if(e.role===`guest`&&e.state?.gameState&&t&&n===e.revision&&j(t)!==j(e.state))throw Error(`This board conflicts with the saved game. Check the host checkpoint.`);if(!w(e.id)||!Number.isSafeInteger(n)||n<+!!t||n<e.revision)throw Error(`An older game update was refused.`);if(e.version?L(e.id,r).version!==e.version:r.getItem(S+e.id)!==null)throw Error(`This save changed in another window. Reopen it to continue.`);let a=t&&e.role!==`local`?D(t).find(t=>t.id===e.client).name:e.name,o={...e,...i,state:t,name:a,revision:n,saved:Date.now(),version:crypto.randomUUID()};M(o);let s=JSON.stringify(o);try{r.setItem(S+e.id,JSON.stringify({table:o,check:I(s)}))}catch{throw Error(`Could not save. Storage is full or unavailable. Only the previous checkpoint is safe.`)}Object.assign(e,o)}var V=12288,H=2097152,U=189;function re(e){let t=new TextEncoder().encode(JSON.stringify(e));if(t.length>H)throw Error(`This table update is too large.`);let n=[];for(let e=0;e<t.length;e+=V){let r=t.subarray(e,e+V),i=new Uint8Array(2+r.length);i[0]=U,i[1]=Number(e+V>=t.length),i.set(r,2),n.push(i)}return n}var ie=class{constructor(){d(this,`bytes`,[]),d(this,`length`,0)}read(e){if(!(e instanceof ArrayBuffer))return;let t=new Uint8Array(e);if(t[0]!==U||t.length<3||t.length>12290||t[1]>1)return;if(this.length+=t.length-2,this.length>H)throw Error(`Bad update length.`);if(this.bytes.push(t.subarray(2)),!t[1])return;let n=new Uint8Array(this.length),r=0;for(let e of this.bytes)n.set(e,r),r+=e.length;return this.length=0,this.bytes=[],JSON.parse(new TextDecoder().decode(n))}};function W(e){clearInterval(e.retry),clearTimeout(e.timeout),clearTimeout(e.moveTimer),e.actionId=void 0,e.timeout=e.retry=void 0,e.ready=e.joined=e.accepted=!1,e.token=e.pending=void 0}function G(e,t){let n=e.channel;if(n?.readyState===`open`)try{if(n.bufferedAmount>4*H)throw Error(`Table queue full.`);for(let e of re(t))n.send(e)}catch{n.close()}}var K=class{get host(){return this.table.role===`host`}get full(){return[...this.peers].filter(e=>e.peer.stage===`linked`&&!e.peer.remoteAway).length>=(this.host?3:1)}get linked(){return[...this.peers].filter(e=>e.ready&&e.peer.stage===`linked`).length}get reconnecting(){return[...this.peers].some(e=>e.peer.stage===`reconnecting`||e.peer.remoteAway)}get syncing(){return[...this.peers].some(e=>!e.ready)}constructor(e){d(this,`table`,void 0),d(this,`peers`,new Set),d(this,`lifetime`,new AbortController),d(this,`join`,void 0),d(this,`joining`,new Map),d(this,`hidden`,!1),d(this,`moveAttempts`,0),d(this,`onChannel`,void 0),d(this,`onProblem`,void 0),d(this,`onOffline`,void 0),d(this,`onEvent`,void 0),d(this,`changed`,void 0),this.table=e;let{signal:t}=this.lifetime;v(t),p(t,e=>{for(let t of this.peers)t.peer.identity?.id===e&&this.drop(t,`This phone was blocked.`)});let n=e=>{if(this.hidden!==e){this.hidden=e;for(let t of this.peers)e&&W(t),t.peer.visibility(e);this.changed?.()}};document.addEventListener(`visibilitychange`,()=>n(document.hidden),{signal:t}),window.addEventListener(`pagehide`,e=>e.persisted?n(!0):this.close(),{signal:t}),window.addEventListener(`pageshow`,()=>n(document.hidden),{signal:t})}wait(e){clearTimeout(e.timeout),e.timeout=window.setTimeout(()=>{u(`Table synchronization timed out`),this.drop(e,`The game did not confirm your seat. Open the same save and pair again.`)},18e3)}sendMove(e){let t=this.table.pendingAction;!this.host&&t&&e.ready&&e.token&&this.join&&(++this.moveAttempts>3?this.drop(e,`No move confirmation. Your move is saved. Pair again to check the board.`):(G(e,{type:`event`,token:e.token,match:this.table.id,revision:t.base,actionId:t.id,data:{from:`guest`,kind:`msg`,peerId:this.join.peerId,payload:{type:`PLAYER_ACTION`,clientId:this.table.client,action:t.action}}}),clearTimeout(e.moveTimer),e.moveTimer=window.setTimeout(()=>{this.table.pendingAction?.id===t.id&&(u(`Checking unconfirmed move`),W(e),this.refresh(e))},6e3)))}viewSaved(){if(!this.table.pendingAction){for(let e of this.peers)clearTimeout(e.moveTimer);this.moveAttempts=0}this.changed?.()}drop(e,t){this.peers.delete(e)&&(W(e),e.peer.close(),this.host&&e.id&&this.onOffline?.(e.peer.identity.client),this.changed?.(),t&&this.onProblem?.(t))}refresh(e){let t=e.peer;if(this.peers.has(e)){if(t.stopped||t.stage===`failed`)return this.drop(e,t.problem);if(t.channel&&t.channel!==e.channel){W(e);let n=e.channel=t.channel;n.binaryType=`arraybuffer`;let r=new ie;n.addEventListener(`message`,i=>{if(!(t.stopped||t.channel!==n))try{let n=r.read(i.data);n&&!this.hidden&&!t.remoteAway&&t.stage===`linked`&&this.receive(e,n)}catch{u(`Invalid table message`),this.drop(e,`The table update was invalid. Pair again.`)}})}if(this.hidden||t.remoteAway||t.stage!==`linked`)W(e);else if(!e.timeout&&!e.ready){if(this.wait(e),this.host)G(e,{type:`resync`,token:crypto.randomUUID(),match:this.table.id});else{let t={type:`hello`,match:this.table.id,token:e.token=crypto.randomUUID()};G(e,t),e.retry=window.setInterval(()=>G(e,t),750)}}this.changed?.()}}receive(e,t){let{token:n,match:r}=t,i=this.table;if(r!==i.id||!w(n))throw Error();if(t.type===`resync`&&!this.host)e.retry===void 0&&(W(e),this.refresh(e));else if(t.type===`hello`&&this.host)n!==e.token&&(W(e),this.wait(e),e.token=n,this.changed?.()),G(e,{type:`channel`,name:i.channel,match:r,token:n});else if(n===e.token){if(t.type===`channel`&&!this.host){if(!C(t.name)||i.channel&&i.channel!==t.name)throw Error();if(e.retry===void 0)return;if(clearInterval(e.retry),e.retry=void 0,i.channel=t.name,!i.version)try{B(i,void 0,0)}catch(t){this.drop(e,t.message);return}this.join?this.publish(this.join):this.onChannel?.()}else if(t.type===`event`){let r=t.data,a=r.payload;if(this.host){let n=e.peer.identity.client;if(r.from!==`guest`||r.kind!==`msg`||!r.peerId||typeof r.peerId!=`string`||r.peerId.length>64||e.id&&e.id!==r.peerId||a?.clientId!==n)throw Error();if(a.type===`JOIN_REQUEST`){if(e.joined)return;e.id=r.peerId,e.joined=!0,this.joining.set(n,e.peer.identity.id)}else if(!e.ready||![`PLAYER_ACTION`,`CHAT_MESSAGE`,`UPDATE_PROFILE`].includes(a.type??``))return;if(a.type===`PLAYER_ACTION`){if(i.bindings[n]!==e.peer.identity.id||!t.actionId||!w(t.actionId)||!Number.isSafeInteger(t.revision)||t.revision<1||typeof a.action?.type!=`string`)throw Error();if(e.actionId===t.actionId)return;if(e.actionId)throw Error();e.actionId=t.actionId}r.peerId=e.route}else{if(r.from!==`host`||!a||r.to&&r.to!==this.join?.peerId||!Number.isSafeInteger(t.revision)||t.revision<i.revision)throw Error();if(a.type===`JOIN_ACCEPTED`){if(a.playerId!==i.client||a.clientId!==i.client)throw Error();e.joined=!0}else if(a.type!==`JOIN_REJECTED`&&!e.joined)return}this.onEvent?.(r,t.revision,n,t.actionId)}else e.joined&&e.accepted&&t.type===(this.host?`applied`:`confirmed`)&&(this.host&&G(e,{type:`confirmed`,token:n,match:r}),clearTimeout(e.timeout),e.ready=!0,u(`Table seat confirmed`),this.host||this.sendMove(e),this.changed?.())}}current(e){return[...this.peers].some(t=>t.token===e&&t.joined)}applied(e){if(!this.host)for(let t of this.peers)t.token===e&&t.joined&&(t.accepted=!0,G(t,{type:`applied`,token:e,match:this.table.id}))}publish(e){if(this.host===(e.from===`host`)){if(!this.host){if(e.kind!==`msg`||e.payload?.type===`LEAVE_ROOM`)return;if(e.payload?.type===`JOIN_REQUEST`&&(this.join=e),e.payload?.type===`PLAYER_ACTION`){if(!this.table.pendingAction&&e.payload.action){P(this.table,e.payload.action),this.changed?.();for(let e of this.peers)this.sendMove(e)}return}}for(let t of this.peers){let n=t.token;if(!n||(this.host?!t.joined||e.to&&t.route!==e.to:!t.ready&&e!==this.join))continue;let r=t.peer.identity.client;if(this.host&&e.payload?.type===`JOIN_ACCEPTED`){if(e.payload.playerId!==r||e.payload.clientId!==r||!e.to)throw Error(`Wrong player seat.`);if(!this.table.state||!D(this.table.state).some(e=>e.id===r)){t.pending=e;continue}t.accepted=!0}if(this.host&&!t.accepted&&e.payload?.type!==`JOIN_REJECTED`)continue;let i=this.host&&e.to?{...e,to:t.id}:e,a;!this.host&&e===this.join&&Object.assign(i.payload,{name:this.table.name}),this.host&&t.actionId&&e.to===t.route&&(e.payload?.type===`ACTION_ERROR`||e.payload?.type===`GAME_STATE`&&this.table.receipts?.[r]?.id===t.actionId)&&(a=t.actionId,t.actionId=void 0),G(t,{type:`event`,token:n,match:this.table.id,revision:this.table.revision,data:i,actionId:a})}}}bindSeats(e){if(this.host)for(let t of D(e)){let e=this.joining.get(t.id);e&&(this.table.bindings[t.id]=e,this.joining.delete(t.id))}}saved(){for(let e of this.peers)if(e.pending){let t=e.pending;e.pending=void 0,this.publish(t)}}async pair(){if(this.full)throw Error(`All connections are in use.`);let e=this.table,t=t=>{if(A(e,t),!this.host)return;let n=this.joining.get(t.client);if(n&&n!==t.id||[...this.peers].some(({peer:e})=>e.identity?.client===t.client&&e.identity.id!==t.id))throw Error(`That seat belongs to another phone.`)},n=await g(this.host,this.lifetime.signal,{local:{game:`catan-web-v2`,name:e.name,client:e.client,match:e.id,revision:e.revision},check:t,sound:Object.keys(e.bindings).length?t=>t.match===e.id&&e.bindings[t.client]===t.id:void 0});if(this.lifetime.signal.aborted){n.close();return}let r=n.identity;try{t(r)}catch(e){throw n.close(),e}for(let e of this.peers)this.host&&e.peer.identity?.id!==r.id||(W(e),this.peers.delete(e),e.peer.close());this.host||(e.id=r.match,e.bindings[r.client]=r.id,this.moveAttempts=0);let i={peer:n,route:`bc_`+crypto.randomUUID()};this.peers.add(i),n.changed=()=>this.refresh(i),document.hidden&&(this.hidden=!0,n.visibility(!0)),this.refresh(i)}close(e=!1){this.lifetime.abort();for(let t of this.peers)W(t),t.peer.close(e);this.peers.clear()}},q=`// Runs inside an opaque-origin frame. The only outside capability it receives
// is a MessagePort. Use the application's existing local-tabs lobby.
window.addEventListener('message', async function connect(event) {
  if (event.source !== parent || event.ports.length !== 1) return;
  window.removeEventListener('message', connect);
  const port = event.ports[0];
  const { script, css, name, mode, room, clientId, saved } = event.data;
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
    let activeRequest, replayTo;
    let boardVersion = 0,
      connectionOnly = false;
    class LocalTabs extends EventTarget {
      constructor(name) {
        super();
        this.name = room ? 'catan-web-bc-' + room : name;
        channels.add(this);
        port.postMessage({ type: 'open', name: this.name });
      }
      postMessage(data) {
        if (replayTo && data.to !== replayTo) return;
        if (channels.has(this)) port.postMessage({ type: 'send', name: this.name, data });
      }
      close() {
        channels.delete(this);
        port.postMessage({ type: 'closed', name: this.name });
      }
    }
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
    // These two bindings are specific to the pinned, verified release. Keep the
    // store and the live host controller entirely inside the opaque frame.
    const bridge = '\\nexport {Oe as tableStore}; export const tableHost = () => rt;';
    const moduleUrl = URL.createObjectURL(new Blob([script, bridge], { type: 'text/javascript' }));
    let store, host;
    try {
      const pkg = await import(moduleUrl);
      store = pkg.tableStore;
      host = pkg.tableHost;
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    await wait(() => store.getState().previewBoard);
    const snapshot = () => {
      const {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
      } = store.getState();
      return {
        gameState,
        devCardDeckOrder,
        gameMode,
        localPlayerId,
        onlineRole,
        onlineLobby,
        activeHumanPlayerId,
        awaitingDevicePass,
        chatMessages,
        expansion: host()?.manualExpansionMode,
      };
    };
    const save = (flush = false) => {
      const state = snapshot();
      if (state.gameState || state.onlineLobby)
        port.postMessage({ type: 'snapshot', state, flush, request: activeRequest, boardVersion });
      else if (flush) port.postMessage({ type: 'empty' });
    };
    port.onmessage = ({ data: m }) => {
      if (m.type === 'flush') return save(true);
      if (m.type === 'offline' && host()?.lobby) {
        const member = host().lobby.players.find((p) => p.id === m.client && !p.isHost && !p.isBot);
        if (member) {
          const previous = host().clientIdToPeer.get(member.id);
          host().peerToClientId.delete(previous);
          host().clientIdToPeer.delete(member.id);
          host().transport.peers.delete(previous);
          member.isConnected = false;
          connectionOnly = true;
          try {
            host().callbacks.onPlayerConnectionChange(member.id, false);
          } finally {
            connectionOnly = false;
          }
          host().emitLobby();
          const game = store.getState().gameState;
          if (game) host().broadcastGameState(game);
        }
        return;
      }
      for (const tab of channels) {
        if (tab.name !== m.name) continue;
        const msg = new MessageEvent('message', { data: m.data });
        try {
          connectionOnly = m.data.payload?.type === 'JOIN_REQUEST';
          if (mode === 'host' && m.request) {
            // The publisher dispatches synchronously. A replay must only
            // serialize the caller's private view, never invoke the reducer.
            if (m.result === 'repeat') {
              replayTo = m.data.peerId;
              host().broadcastGameState(store.getState().gameState);
              return;
            }
            // Also catch a local move between the parent receiving this
            // command and the frame handling its MessagePort event.
            if (m.result !== 'apply' || m.boardVersion !== boardVersion) {
              host().transport.sendToPeer(m.data.peerId, {
                type: 'ACTION_ERROR',
                actionType: m.data.payload.action.type,
                message: 'The board changed. Check your move and try again.',
              });
              return;
            }
            activeRequest = m.request;
          }
          tab.onmessage?.(msg);
          tab.dispatchEvent(msg);
        } finally {
          activeRequest = replayTo = undefined;
          connectionOnly = false;
        }
        if (mode === 'join' && m.data.payload?.type === 'ACTION_ERROR')
          port.postMessage({ type: 'rejected', token: m.token, actionId: m.actionId });
        if (
          mode === 'join' &&
          ['JOIN_ACCEPTED', 'GAME_STATE', 'LOBBY_STATE'].includes(m.data.payload?.type)
        ) {
          const state = snapshot(),
            p = m.data.payload;
          const matches =
            state.localPlayerId === clientId &&
            (p.type === 'GAME_STATE'
              ? state.gameState === p.state
              : state.onlineLobby === p.lobby &&
                (p.type !== 'JOIN_ACCEPTED' || state.gameState === p.gameState));
          if (!matches)
            return port.postMessage({
              type: 'error',
              text: 'The game did not apply the expected seat or board.',
            });
          // The publisher announces a start/rematch before sending the private
          // board. Never checkpoint the previous board at the new revision.
          if (p.type === 'LOBBY_STATE' && p.lobby.status === 'playing') continue;
          port.postMessage({
            type: 'applied',
            state,
            revision: m.revision,
            actionId: m.actionId,
            token: m.token,
            accepted: p.type === 'JOIN_ACCEPTED',
          });
        }
      }
    };
    if (mode === 'local') {
      if (!saved) await click('Hotseat (Local)');
    } else if (mode === 'host') {
      const result = await store.getState().createOnlineRoom({ hostName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
    } else {
      const result = await store
        .getState()
        .joinOnlineRoom({ roomCode: room, playerName: name, transportKind: 'broadcast' });
      if (!result.valid) throw Error(result.error);
    }
    if (saved && mode !== 'join') {
      const {
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
      } = saved;
      if (mode === 'host') {
        if (gameState) onlineLobby.status = 'playing';
        for (const list of [onlineLobby.players, gameState?.players ?? []])
          for (const p of list) if (!p.isBot && !p.isHost) p.isConnected = false;
        host().lobby = structuredClone(onlineLobby);
        host().manualExpansionMode = !!saved.expansion;
        host().chatHistory = chatMessages.slice();
      }
      store.setState({
        gameState,
        onlineLobby,
        gameMode,
        devCardDeckOrder,
        localPlayerId,
        activeHumanPlayerId,
        awaitingDevicePass,
        onlineRole,
        chatMessages,
        roomCode: room || null,
        isLobby: !gameState,
        previewBoard: onlineLobby?.previewBoard ?? store.getState().previewBoard,
      });
      if (store.getState().gameState !== gameState || store.getState().localPlayerId !== localPlayerId)
        throw Error('Could not restore the saved table.');
    }
    if (mode !== 'join') {
      // Synchronous subscription precedes the publisher's outgoing GAME_STATE.
      store.subscribe((now, prev) => {
        // Join and disconnect callbacks clone the game to mark presence.
        // They do not invalidate a move based on the same board.
        if (!connectionOnly && now.gameState !== prev.gameState) boardVersion++;
        if (prev.gameState && !now.gameState && mode === 'local') return port.postMessage({ type: 'closed' });
        if (
          now.gameState !== prev.gameState ||
          now.onlineLobby !== prev.onlineLobby ||
          now.chatMessages !== prev.chatMessages ||
          now.awaitingDevicePass !== prev.awaitingDevicePass
        )
          save();
      });
      save();
    }
    port.postMessage({ type: 'started' });
  } catch (err) {
    port.postMessage({ type: 'error', text: err.message });
  }
});
`,J=`// Project a rotating cube onto each canvas. Keeping the six faces together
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
`,ae=`// In-frame presentation only. No game scripts, random rolls or extra network events.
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
`,oe=`/* The host app owns its HUD. Keep the result under wraps until the dice land. */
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
`;function Y(e,t,n,r=!1){let i=document.createElement(`dialog`);return i.className=`ll-pair`,i.setAttribute(`aria-labelledby`,`ll-sure-title`),i.innerHTML=`<h2 id="ll-sure-title">${b(e)}</h2>${t}
    <div class="ll-pair-actions"><button data-no>Cancel</button><button data-yes${r?` class="grave"`:``}>${b(n)}</button></div>`,document.body.append(i),i.showModal(),new Promise(e=>{i.onclose=()=>{i.remove(),e(i.returnValue===`yes`?i:void 0)},i.onclick=e=>{let t=e.target.closest(`button`),n=i.getBoundingClientRect(),r=e.clientX<n.left||e.clientX>n.right||e.clientY<n.top||e.clientY>n.bottom;t?i.close(t.hasAttribute(`data-yes`)?`yes`:``):r&&i.close()}})}var X=async(e,t,n)=>!!await Y(e,`<p>${b(t)}</p>`,n,!0);async function se(e,t,n){let r=Y(e,`<input aria-label="${b(e)}" maxlength="${n}" autocomplete="off" enterkeyhint="done" value="${b(t)}">`,`Save`),i=document.body.lastElementChild,a=i.querySelector(`input`);return a.focus(),a.select(),a.onkeydown=e=>{e.key===`Enter`&&!e.isComposing&&i.close(`yes`)},await r&&a.value.trim()}var Z=`<details><summary>About this app</summary>
<p><a target="_blank" rel="noopener noreferrer" href="https://github.com/sergeykrasilnikov1/catan-web">Catan Web</a> is a separate browser app by sergeykrasilnikov1, based on work by Dillen Lim.
<a target="_blank" rel="noopener noreferrer" href="./licenses/catan-web.txt">MIT license</a>.
Offline Games checks the publisher’s files before opening the game. This library connects its local tabs over Wi-Fi.</p></details>`;function ce(){let e;try{e=R()}catch{return`<p>Device storage unavailable. Allow local storage to save games.</p>`}return e.length?`<section class="lib-saves"><h2>Resume game</h2>
   <p>Open the same game number on each phone. The host holds the full board. Each guest keeps their seat.</p>
   ${e.map(({id:e,table:t})=>{let n=`#`+b(e.slice(0,8));return`<article data-save="${b(e)}">${t?`<b>${b(t.title||`Catan`)} · ${n}</b>
       <p>${t.role===`local`?`Shared phone`:t.role===`host`?`Host`:`Guest`}${t.name?` · `+b(t.name):``} · ${t.state?.gameState?b(t.state.gameState.phase.replaceAll(`_`,` `)):t.state?`Lobby`:`Seat pending`}</p>
       <small>${t.state?b(D(t.state).map(e=>e.name).join(`, `)):`Waiting for the host`} · ${new Date(t.saved).toLocaleString()}</small>
       <div><button data-role="resume">Resume</button><button data-role="rename">Rename</button>`:`<b>${n} · Damaged or incompatible save</b><div>`}
       <button data-role="delete">Delete</button></div></article>`}).join(``)}</section>`:``}function Q(){return`<details class="lib-saves"><summary>Remembered phones</summary>
    <p>Pair by QR to remember this browser on a phone. Forgetting blocks its key until you allow pairing again. Saved seats stay locked to the original phone.</p>
    ${_().map(e=>`<article data-phone="${e.id}"><b>${b(e.name)} · ${e.id.slice(0,12)}</b>
      <small>${new Date(e.seen).toLocaleString()}</small><div><button data-role="${e.revoked?`allow`:`forget`}">${e.revoked?`Allow pairing`:`Forget and block`}</button></div></article>`).join(``)||`<p>No phones paired yet.</p>`}
    </details><details><summary>Wi-Fi history · UTC</summary><pre>${b(f().slice().reverse().join(`
`)||`No connections yet.`)}</pre></details>`}async function $(e){let t=e.closest(`[data-phone]`).dataset.phone;if(e.dataset.role===`allow`)m(t);else if(await X(`Forget this phone?`,`It is blocked in all games here until you allow it again.`,`Forget`))h(t);else return;let n=e.closest(`details`),r=document.createElement(`template`);r.innerHTML=Q();let i=r.content.querySelector(`details`);i.open=!0,n.replaceWith(i)}async function le(d){document.title=a.title;let f,p,m=!1,h=!1,g=!1,_=!1,v=!1,y,x=0,S=!1,w=``,T,D=e=>{let t=d.querySelector(`[role=status]`);t&&(t.textContent=e)};function O(e=!1){y=void 0,w=``,clearTimeout(T),f?.close(e),f=void 0,p?.close(),p=void 0,h=g=_=v=!1}let k=!1,A,j=async(t=``)=>{A?.disconnect(),O(!0);let o=await r(a);d.innerHTML=`<main class="lib-page"><div class="lib-bar">${e}</div><section class="lib-card">
      <h1>Catan Web</h1>
      ${o?`<div role="status" class="lib-error">${b(t)}</div>${ce()}<h2>New game</h2><p>Games save automatically on this phone. Play with 2–4 people on Wi-Fi.</p>
      ${s()}${n(`catan-web`)}<button data-role="local">Pass one phone · 3–6 players</button>
      <p>${i}</p><p>The host taps <b>Pair a phone</b> for each guest. Guests tap <b>Ready</b>, then the host taps <b>Start game</b>.</p>`:`<p>Catan Web downloads with Offline Games. Keep this screen open until the update finishes.</p>
             <app-update></app-update><a href="./?share-update=1">Receive an update from another phone</a>`}
      ${o?Q():`<div role="status" class="lib-error">${b(t)}</div>`}${Z}
      </section></main>`;let c=d.querySelector(`app-update`);if(c){let e=()=>{c.getAttribute(`data-offline-ready`)===`true`&&(A?.disconnect(),r(a).then(e=>{e?j():d.querySelector(`.lib-error`).textContent=`Catan Web is missing. Update Offline Games from a phone with a newer build.`}))};A=new MutationObserver(e),A.observe(c,{attributes:!0,attributeFilter:[`data-offline-ready`]}),e()}};function M(){let e=d.querySelector(`[data-role=pair]`);if(!y||!e||v)return;let t=d.querySelector(`iframe`);t&&(t.inert=_||y.role===`guest`&&(!f?.linked||!!y.pendingAction)),e.hidden=_||!f||f.full||f.host&&(!g||!y.state);let n=f?.linked||0;if(_)return D(`Saving…`);if(w)return D(w);if(f?.reconnecting)return D(`Reconnecting…`);if(f?.syncing)return D(`Checking seat…`);if(!g&&h)return D(`Opening table…`);if(n&&y.pendingAction)return D(`Confirming move…`);if(n)return D(n+(n===1?` phone paired`:` phones paired`));if(y.role===`guest`)return D(`Pair with the host`);if(y.state?.gameState)return D((S?`Game restored · #`:`Game saved · #`)+y.id.slice(0,8));D(f?.host?`Waiting for players`:`Shared phone`)}function P(e){u(`Table save or restore failed`),v=!0,_=!1,f?.close();let t=d.querySelector(`iframe`);t&&(t.inert=!0),d.querySelector(`[data-role=pair]`).hidden=!0,D(e instanceof Error?e.message:`The game could not be saved.`)}async function I(e){if(h||y!==e)return;if(h=!0,a.files[0].sha256!==`5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88`)throw Error(`This build needs a compatible Catan release.`);let n=await t(a);if(y!==e)return;if(!n)throw Error(`Update Offline Games before playing.`);let[r,i]=n,o=new MessageChannel;p=o.port1;let s=document.createElement(`iframe`);s.title=a.title,s.sandbox.add(`allow-scripts`),s.allow=`camera 'none'; microphone 'none'; geolocation 'none'; autoplay 'none'`,s.referrerPolicy=`no-referrer`;let c=crypto.randomUUID().replaceAll(`-`,``);s.srcdoc=`<!doctype html><html lang="en" class="bg-slate-900 text-slate-100"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; script-src 'nonce-${c}' blob:; form-action 'none'; base-uri 'none'">
      <style>${oe}</style></head><body class="bg-slate-900 min-h-screen antialiased"><div id="root"></div>
      <script type="module" nonce="${c}">${J}
        ${ae}
        watchTable(document.getElementById('root'), throwDice);
      <\/script>
      <script nonce="${c}">${q}<\/script></body></html>`,p.onmessage=t=>{if(y!==e||p!==o.port1||v)return;let n=t.data;try{if(n?.type===`snapshot`&&e.role!==`guest`)e.role===`local`&&e.state?.gameState?.status===`finished`&&n.state.gameState?.status===`initial_placement`&&Object.assign(e,E(`local`,``,``),{state:void 0}),f?.bindSeats(n.state),ne(e,n.state,n.request),x=n.boardVersion,f?.saved(),_&&n.flush?j():M();else if(n?.type===`applied`&&e.role===`guest`&&f?.current(n.token))F(e,n.state,n.revision,n.actionId),f.viewSaved(),n.accepted&&f.applied(n.token);else if(n?.type===`rejected`&&e.role===`guest`&&f?.current(n.token)&&e.pendingAction&&n.actionId===e.pendingAction.id)B(e,e.state,e.revision,localStorage,{pendingAction:void 0}),f.viewSaved();else if(n?.type===`started`)g=!0,d.querySelector(`[data-loading]`)?.remove(),M();else if(n?.type===`error`)j(`Could not open the table. `+String(n.text).slice(0,160));else if(n?.type===`open`&&f?.host&&C(n.name)){if(e.channel&&e.channel!==n.name)throw Error(`Wrong saved room.`);e.channel=n.name}else f&&n?.type===`send`&&e.channel===n.name?f.publish(n.data):(n?.type===`closed`&&(!f||e.channel===n.name)||_&&n?.type===`empty`)&&j()}catch(e){P(e)}},s.addEventListener(`load`,()=>{y===e&&s.contentWindow?.postMessage({mode:e.role===`guest`?`join`:e.role,script:r,css:i,name:e.name,clientId:e.client,room:e.channel.slice(-6),saved:e.role===`guest`?void 0:e.state},`*`,[o.port2,r,i])},{once:!0}),d.querySelector(`.lib-session`).appendChild(s),M()}async function R(e){if(e.role!==`local`&&e.owner!==(await l()).id)throw Error(`This save belongs to a different phone identity.`);k||(O(),y=e,S=!!e.state?.gameState,d.innerHTML=`<main class="lib-session"><div class="lib-bar">
      <button data-role="leave">${te(`back`)} Exit</button><span role="status">Opening table…</span>
      <button hidden class="lib-bright" data-role="pair">${e.role===`host`?`Pair a phone`:`Pair again`}</button></div>
      <div data-loading>Opening Catan Web…</div>
      <dialog><p></p><button data-role="choose">Save and exit</button><button data-role="stay">Stay</button></dialog></main>`,e.role!==`local`&&(f=new K(e),f.changed=M,f.onProblem=t=>{e===y&&!v&&(w=t,M())},f.onOffline=e=>p?.postMessage({type:`offline`,client:e}),f.onEvent=(t,n,r,i)=>{if(y!==e)return;if(t.from===`host`&&t.payload?.type===`JOIN_REJECTED`){j(t.payload.reason||`The host declined the connection.`);return}let a=e.role===`host`&&t.payload?.type===`PLAYER_ACTION`?{client:t.payload.clientId,base:n,id:i}:void 0;p?.postMessage({name:e.channel,data:t,revision:n,token:r,actionId:i,request:a,boardVersion:x,result:a?N(e,a):void 0})},!f.host)?(f.onChannel=()=>void I(e).catch(t=>{e===y&&j(t.message)}),await f.pair()):await I(e))}return d.addEventListener(`click`,async e=>{let t=e.target.closest(`button[data-role]`);if(!t||m)return;m=!0;let n=t.dataset.role,r=d.querySelector(`dialog`);try{if(n===`install`)t.disabled=!0,D(`Downloading from the publisher…`),await c(a,e=>D(`Saved `+e+` of `+a.files.length+` files.`)),await j();else if(n===`delete`||n===`rename`||n===`resume`){let e=t.closest(`[data-save]`).dataset.save;if(n===`delete`)await X(`Delete this saved game?`,`It is gone from this phone for good, and the others may not be able to go on.`,`Delete`)&&(z(e),await j());else{let t=L(e);if(n===`resume`)await R(t);else{let e=await se(`Name this saved game`,t.title,48);e!==void 0&&(t.title=e,B(t,t.state,t.revision),await j())}}}else n===`forget`||n===`allow`?await $(t):n===`choose`?v||!g||!p||y?.role===`guest`?await j():(_=!0,r?.close(),M(),p.postMessage({type:`flush`}),T=window.setTimeout(()=>{_&&P(Error(`Could not confirm the final save. The previous checkpoint is still here.`))},6e3)):n===`leave`&&r?(r.querySelector(`p`).textContent=v?`The last update was not saved. Exit with only the previous checkpoint?`:y?.role===`guest`&&y.version?`Your seat is saved here. Rejoin the host from Resume game.`:`Return to the game list? Open this save to continue later.`,r.querySelector(`[data-role=choose]`).textContent=v?`Exit anyway`:y?.state?`Save and exit`:`Exit`,r.showModal()):n===`stay`?r?.close():n===`pair`?(w=``,await f?.pair(),M()):n===`local`?await R(E(`local`,``,``)):(n===`join`||n===`host`)&&ee(n===`host`,`catan-web`)&&await R(E(n===`join`?`guest`:`host`,o(d),(await l()).id))}catch(e){let r=e instanceof Error?e.message:`Could not open the game.`;n===`pair`||n===`install`?(t.disabled=!1,D(n===`install`?`Could not install. Connect to the internet and retry. `+r:r)):await j(r)}finally{m=!1}}),await j(),()=>{k=!0,A?.disconnect(),O(!0)}}export{le as mountExternal,$ as phoneAction,Q as remembered};