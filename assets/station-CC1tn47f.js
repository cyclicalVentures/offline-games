import{C as e,a as t,b as n,d as r,k as i,l as a,u as o}from"./settings-CeSmYCum.js";import{n as s,station as c}from"./station-Af0cQfkj.js";import{u as l}from"./rate-control-BiG7PcbF.js";function u(e,t){let n=e.getContext(`2d`);if(!n)return;let r=e.width,i=r/2,a=(i-22)/1.5;n.clearRect(0,0,r,r),n.lineWidth=1.5;for(let e of[-1,-.5,0,.5,1]){let t=i+e*a;n.strokeStyle=e===0?`#536e61`:`#bcc8a9`,n.beginPath(),n.moveTo(t,22),n.lineTo(t,r-22),n.moveTo(22,t),n.lineTo(r-22,t),n.stroke()}n.strokeStyle=`#263d37`,n.lineWidth=2;for(let[e,r]of l[t?.mode??`qpsk`]){let t=i+e*a,o=i-r*a;n.beginPath(),n.moveTo(t-13,o),n.lineTo(t-6,o),n.moveTo(t+6,o),n.lineTo(t+13,o),n.moveTo(t,o-13),n.lineTo(t,o-6),n.moveTo(t,o+6),n.lineTo(t,o+13),n.stroke()}if(t){n.save(),n.beginPath(),n.rect(22,22,r-44,r-44),n.clip(),n.fillStyle=t.ok?`#004e48dd`:`#943018dd`;let e=t.constellation;for(let t=0;t<e.length;t+=2)n.beginPath(),n.arc(i+e[t]*a,i-e[t+1]*a,5.5,0,2*Math.PI),n.fill();n.restore()}n.fillStyle=`#243e33`,n.font=`bold 23px system-ui`,n.fillText(`Q`,i+6,24),n.fillText(`I`,r-18,i-4)}var d={queued:`Queued`,turnaround:`Waiting for radio turnaround`,busy:`Channel busy`,backoff:`Checking for a clear channel`,audio:`Preparing audio`,playing:`Transmitting`,sent:`Sent`,failed:`Transmission failed`,cancelled:`Cancelled`},ee={[s.Join]:`Join request`,[s.Welcome]:`Welcome`,[s.Receipt]:`Receipt`,[s.RollCall]:`Roll call`,[s.Text]:`Text`,[s.SpeedBlock]:`Speed block`,[s.SpeedRequest]:`Receipt request`,[s.SpeedReport]:`Speed receipt`,[s.TextReceipt]:`Text receipt`},f={queued:`Queue`,turnaround:`Turnaround`,busy:`Busy channel`,backoff:`Channel check`,audio:`Audio setup`};function p(e){return e<1e3?`${Math.round(e)} ms`:`${(e/1e3).toFixed(2)} s`}var m={guide:`<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>`,flag:`<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>`,join:`<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>`,signal:`<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>`,crew:`<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>`,message:`<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>`,log:`<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>`,send:`<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>`,tune:`<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>`,chevron:`<path d="m6 9 6 6 6-6"/>`,close:`<path d="m5 5 14 14M19 5 5 19"/>`,test:`<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>`};function h(e){return`<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${m[e]}</svg>`}var te=new TextEncoder,g=new Intl.DateTimeFormat(void 0,{hour:`numeric`,minute:`2-digit`,second:`2-digit`}),ne={sent:`Sent`,received:`Received`,system:`Station`,error:`Error`},_={off:`Mic off`,starting:`Opening mic`,listening:`Listening`,sending:`Transmitting`};function v(e,t){e.textContent!==t&&(e.textContent=t)}function y(e,t,n){let r=document.createElement(e);return r.className=t,r.textContent=n,r}function b(e,t){let n=e.peers.find(e=>e.id===t);if(!n)return`the other phone`;let r=e.peers.filter(e=>e.name===n.name);return r.length>1?`${n.name} (${r.indexOf(n)+1})`:n.name}function re(e){return e.phase===`off`?`Host or join a table to start checking nearby phones.`:e.phase===`starting`?`Allow microphone access on this phone.`:e.check===`waiting`?e.role===`host`?`Listening for crew replies…`:`Waiting for the host to reply…`:e.check===`timeout`?`No reply to this check. Match carriers, move the phones closer and try again.`:e.check===`confirmed`?`Two-way check confirmed with ${b(e,e.peer)}.`:e.role===`host`?`Ready for crew. Join this table from the other phones.`:`Check the link to find the host.`}function x(s){s.innerHTML=`
    <div class="station-shell">
      <header class="station-masthead">
        <div class="station-brand">
          <img src="${new URL(new URL(`station-mark-C8iwb2BQ.svg`,import.meta.url).href,``+import.meta.url).href}" class="station-mark" width="52" height="52" alt="">
          <h1>Sonar Link</h1>
        </div>
        <nav class="station-tools" aria-label="Table activities">
          <a class="guide-button" href="${new URLSearchParams(location.search).has(`classic`)?`./?classic=1`:`./`}">Play Last Light</a>
          <button class="guide-button" data-ui="open-guide" type="button" aria-haspopup="dialog">
            ${h(`guide`)}<span>Field guide</span>
          </button>
        </nav>
      </header>

      <div class="station-desk">
        <section class="radio-case" aria-labelledby="radio-title">
          <img src="${new URL(new URL(`signal-cutter-kAEtWrfi.jpg`,import.meta.url).href,``+import.meta.url).href}" class="cutter-print" width="1440" height="480" alt="">
          <div class="radio-face">
            <div class="radio-title-line">
              <h2 id="radio-title">Audio check</h2>
              <span class="radio-phase" data-ui="phase" role="status">
                <i class="phase-lamp" aria-hidden="true"></i><span data-ui="phase-text">Mic off</span>
              </span>
            </div>
            <div class="radio-instrument">
              <div class="tuner">
                <label for="station-carrier">Carrier</label>
                <div class="carrier-control">
                  <select id="station-carrier" data-ui="carrier" aria-describedby="carrier-hint"></select>
                  ${h(`chevron`)}
                </div>
              </div>
              <div class="level-dial">
                <span id="station-level-label">Mic input</span>
                <div class="level-meter" data-ui="meter" role="meter" aria-labelledby="station-level-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                  <div class="level-bars" data-ui="bars" aria-hidden="true"></div>
                </div>
              </div>
            </div>
            <p id="carrier-hint" class="carrier-hint">Match the carrier on every phone. Last Light remembers this phone’s carrier and transmit volume.</p>
            <p class="radio-form-error muted-warning" data-ui="muted" hidden>Transmit volume is muted. Raise it in Radio settings to send sound.</p>

            <div data-ui="setup">
              <label class="radio-label" for="station-name">Name</label>
              <input class="player-name-input" id="station-name" data-ui="name" type="text" autocomplete="nickname" spellcheck="false" placeholder="Use an automatic name" aria-describedby="station-name-error">
              <p id="station-name-error" data-ui="name-error" class="radio-form-error" hidden></p>
              <p class="radio-instruction">One person hosts. Everyone else joins. Allow microphone access when prompted.</p>
              <div class="radio-actions">
                <button data-ui="host" type="button" class="key key-amber">${h(`flag`)}<span>Host a table</span></button>
                <button data-ui="join" type="button" class="key key-paper">${h(`join`)}<span>Join a table</span></button>
              </div>
            </div>
            <div data-ui="active" hidden>
              <p class="operator-line" data-ui="operator"></p>
              <div class="radio-actions">
                <button data-ui="check" type="button" class="key key-amber">${h(`signal`)}<span data-ui="check-label">Check link</span></button>
                <button data-ui="stop" type="button" class="key key-outline">Stop microphone</button>
              </div>
            </div>
            <p class="radio-alert" data-ui="error" role="alert" hidden></p>
            <details class="radio-settings">
              <summary>${h(`tune`)}<span>Radio settings</span>${h(`chevron`)}</summary>
              <div class="settings-body">
                <label class="range-label" for="station-volume">Transmit volume <output data-ui="volume-value" for="station-volume"></output></label>
                <input data-ui="volume" id="station-volume" type="range" min="0" max="100" step="1" aria-describedby="station-volume-hint">
                <p id="station-volume-hint" data-ui="volume-hint" class="setting-note"></p>
                <dl class="station-specs">
                  <div><dt>Sample rate</dt><dd data-ui="sample-rate"></dd></div>
                  <div><dt>Symbol rate</dt><dd data-ui="baud"></dd></div>
                  <div><dt>Sent</dt><dd data-ui="sent"></dd></div>
                  <div><dt>Received</dt><dd data-ui="received"></dd></div>
                  <div><dt>Failed</dt><dd data-ui="failed"></dd></div>
                </dl>
              </div>
            </details>
          </div>
        </section>

        <div class="station-sheet">
          <section class="sheet-section roster-section" aria-labelledby="station-roster-title">
            <div class="sheet-heading">
              ${h(`crew`)}<h2 id="station-roster-title">Table roster</h2>
              <span class="confirmed-count" data-ui="roster-count">0 confirmed</span>
            </div>
            <p class="link-report" data-ui="report" role="status"></p>
            <ul class="crew-list" data-ui="roster" aria-label="Phones confirmed this session" hidden></ul>
          </section>
          <section class="sheet-section" aria-labelledby="station-message-title">
            <div class="sheet-heading">${h(`message`)}<h2 id="station-message-title">Test message</h2></div>
            <form data-ui="message-form">
              <label class="visually-hidden" for="station-message">Test message</label>
              <div class="message-line">
                <input id="station-message" data-ui="draft" type="text" autocomplete="off" placeholder="Write a short message…" aria-describedby="station-message-hint station-message-error">
                <button type="submit" data-ui="send" class="send-key">${h(`send`)}<span>Send</span></button>
              </div>
              <div class="message-help">
                <p id="station-message-hint" data-ui="message-hint"></p>
                <span data-ui="byte-count"></span>
              </div>
              <p id="station-message-error" data-ui="message-error" class="sheet-error" hidden></p>
            </form>
            <div class="tx-timing" data-ui="tx-timing" hidden>
              <strong data-ui="tx-stage" role="status"></strong>
              <p data-ui="tx-times"></p>
              <small data-ui="tx-breakdown"></small>
              <p data-ui="text-delivery" role="status"></p>
            </div>
          </section>
          <section class="sheet-section diagnostics-section" aria-labelledby="station-diagnostics-title">
            <div class="sheet-heading">${h(`signal`)}<h2 id="station-diagnostics-title">Signal diagnostics</h2></div>
            <p class="frame-report" data-ui="frame-report"><strong>Last frame</strong> <span data-ui="frame-summary">Waiting for a microphone frame or a silent self-test.</span></p>
            <div class="scope-layout">
              <figure class="iq-scope">
                <figcaption data-ui="scope-caption">PSK constellation</figcaption>
                <canvas data-ui="constellation" width="400" height="400" role="img" aria-label="I and Q symbol plot awaiting a frame"></canvas>
              </figure>
              <dl class="frame-stats">
                <div><dt>Estimated SNR</dt><dd data-ui="frame-snr">—</dd></div>
                <div><dt>Preamble correlation</dt><dd data-ui="frame-corr">—</dd></div>
                <div><dt>Carrier offset</dt><dd data-ui="frame-offset">—</dd></div>
                <div><dt>Timing drift</dt><dd data-ui="frame-drift">—</dd></div>
              </dl>
            </div>
            <p class="scope-legend">Dots show measured symbols. Crosses mark the ideal positions. Both axes span ±1.5.</p>
            <p class="channel-readout"><strong>Receiver now</strong> <span data-ui="rx-channel">Mic off</span></p>
            <p class="control-readout" data-ui="control-timing" hidden><strong>Link check</strong> <span data-ui="control-stage"></span></p>
          </section>
          <section class="sheet-section speed-section" aria-labelledby="station-speed-title">
            <div class="sheet-heading">${h(`send`)}<h2 id="station-speed-title">Link speed test</h2></div>
            <p class="speed-explainer">Send 3 × 64 bytes. Each receipt tunes the next send.</p>
            <label for="station-speed-peer">Receiving phone</label>
            <div class="speed-actions">
              <select id="station-speed-peer" data-ui="speed-peer"></select>
              <button type="button" data-ui="speed-start" class="test-key">Run speed test</button>
            </div>
            <p class="speed-limit" data-ui="speed-limit"></p>
            <div class="speed-output" data-ui="speed-output" role="status" hidden>
              <strong data-ui="speed-rate"></strong>
              <p data-ui="speed-detail"></p>
            </div>
          </section>
          <section class="sheet-section log-section" aria-labelledby="station-log-title">
            <div class="sheet-heading">
              ${h(`log`)}<h2 id="station-log-title">Radio log</h2>
              <button type="button" data-ui="clear" class="clear-log" aria-label="Clear radio log">Clear</button>
            </div>
            <div class="empty-log" data-ui="empty-log"><p>Link checks and messages will appear here.</p></div>
            <ol class="radio-log" data-ui="entries" aria-label="Radio log, newest first" tabindex="0" hidden></ol>
            <p class="visually-hidden" data-ui="announcement" role="status"></p>
          </section>
          <section class="sheet-section self-test-section" aria-labelledby="station-test-title">
            <div class="sheet-heading">${h(`test`)}<h2 id="station-test-title">Local self-test</h2></div>
            <p>Check this phone’s modem without using the speaker or microphone.</p>
            <button type="button" data-ui="test" class="test-key">Run silent self-test</button>
            <p data-ui="test-result" class="test-result" role="status" hidden></p>
          </section>
        </div>
      </div>
    </div>

    <dialog class="station-guide" data-ui="guide" aria-labelledby="station-guide-title">
      <div class="guide-heading">
        <h2 id="station-guide-title">Field guide</h2>
        <button data-ui="close-guide" type="button" aria-label="Close field guide" class="close-guide" autofocus>${h(`close`)}</button>
      </div>
      <div class="guide-content">
        <h3>Get a table talking</h3>
        <ol>
          <li>Place the phones near each other with their speakers and microphones uncovered. Disconnect headphones and Bluetooth speakers.</li>
          <li>Set each phone to the same carrier. Choose <strong>Host a table</strong> on one phone and <strong>Join a table</strong> on the others. Allow microphone access and keep Sonar Link open.</li>
          <li>Watch the roster for a two-way check. The host lists confirmed crew, and each crew phone lists its host. Take turns sending short test messages.</li>
        </ol>
        <h3>If a phone gets no reply</h3>
        <p>Move the phones closer, check that media volume is on and try another link check. If needed, select a lower carrier on every phone. Some people can hear these tones. Keep the speakers on the table and adjust the volume gradually.</p>
        <p>The input meter responds to room sound. A name in the roster confirms a two-way exchange, even when you can’t hear the tones. Check again after a phone moves. A sent message is logged when this phone finishes playing it. Check the receiving phone’s log for delivery.</p>
        <h3>Install before leaving Wi-Fi</h3>
        <p data-ui="offline-status" class="offline-status" role="status"></p>
        <p>Open Sonar Link online on every phone.</p>
        <dl class="install-steps">
          <div><dt>iPhone · Safari</dt><dd>Open <strong>Share</strong> from the toolbar or page menu. Tap <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.</dd></div>
          <div><dt>Android · Chrome</dt><dd>Open the <strong>More</strong> menu. Choose <strong>Install app</strong> or <strong>Install and create shortcut</strong>, then <strong>Install</strong>. Older versions may show <strong>Add to Home screen</strong>.</dd></div>
        </dl>
        <p>Open the installed app once while online. Then switch to airplane mode, turn Wi-Fi off and reopen it from the home screen on each phone.</p>
        <details class="type-credits"><summary>Typeface licenses</summary><a data-ui="barlow-license" download="Barlow-Condensed-license.txt">Barlow Condensed</a> · <a data-ui="fugaz-license" download="Fugaz-One-license.txt">Fugaz One</a></details>
      </div>
    </dialog>`;let l=e=>s.querySelector(`[data-ui="${e}"]`);l(`barlow-license`).href=new URL(new URL(`barlow-condensed-license-DnoJEhbG.txt`,import.meta.url).href,``+import.meta.url).href,l(`fugaz-license`).href=new URL(new URL(`fugaz-one-license-CDHNhhbO.txt`,import.meta.url).href,``+import.meta.url).href;let m;try{m=navigator.serviceWorker}catch{}function x(){let e=l(`offline-status`);m?m.controller?v(e,`Offline copy ready on this phone.`):v(e,`Offline copy unconfirmed. Open the app online, then reload to check.`):v(e,`Offline installation is unavailable in this browser or at this address.`),e.dataset.ready=String(!!m?.controller)}m?.addEventListener(`controllerchange`,x),x();let S=l(`carrier`);for(let e of o)S.add(new Option(`${(e/1e3).toFixed(1)} kHz`,String(e)));let C=l(`bars`);for(let e=0;e<12;e++)C.append(document.createElement(`i`));let ie=l(`meter`),w=l(`name`),T=l(`draft`),ae=l(`send`),E=l(`check`),D=l(`stop`),O=l(`host`),k=l(`join`),A=l(`volume`),oe=l(`report`),se=l(`roster`),j=l(`entries`),M=l(`clear`),N=l(`guide`),P=l(`constellation`),F=l(`rx-channel`),I=l(`tx-stage`),ce=l(`tx-timing`),le=l(`tx-times`),ue=l(`tx-breakdown`),de=l(`control-timing`),et=l(`control-stage`),L=l(`speed-peer`),R=l(`speed-start`),z=l(`speed-output`),B,V,H=!1,U,W=-1,G=``,K,q=-1;function tt(e){if(e===V)return;V=e;let t=e?.result;u(P,t);let n=t?r[t.mode]:`PSK`;v(l(`scope-caption`),`${n} constellation`),P.dataset.mode=t?.mode??``;let i=t?.ok?`CRC passed`:t?.error===`header`?`Header failed`:t?.error===`coding`?`Compressed data invalid`:`CRC failed`,a=t?t.constellation.length/2:0,o=t?.payloadLen===void 0?``:` · ${t.payloadLen} B payload / ${t.wireBytes??t.payloadLen} B encoded · ${t.coding}`,s=e?.source===`microphone`?`Microphone`:`Silent self-test`,c=l(`frame-report`);c.dataset.source=e?.source??``,c.dataset.outcome=t?t.ok?`passed`:`failed`:``,v(l(`frame-summary`),e?`${s} · ${i}${o} · ${t?.baud} baud · ${a} symbols · ${(e.carrierHz/1e3).toFixed(1)} kHz · ${g.format(e.time)}`:`Waiting for a microphone frame or a silent self-test.`),P.setAttribute(`aria-label`,e?`${s} ${n} constellation, ${a} equalized symbols, ${i}`:`I and Q symbol plot awaiting a frame`),v(l(`frame-snr`),t?`${t.snrDb.toFixed(1)} dB`:`—`),v(l(`frame-corr`),t?t.corr.toFixed(2):`—`),v(l(`frame-offset`),t?`${t.freqOffsetHz.toFixed(1)} Hz`:`—`),v(l(`frame-drift`),t?`${Math.round(t.timingDriftPpm)} ppm`:`—`)}function nt(){let t=B.controlTiming;if(de.hidden=!t,t){let e=t.attempt>1?` · Try ${t.attempt}`:``,n=t.startedAt===null?``:` · ${p(t.startedAt-t.requestedAt)} to playback`;v(et,`${ee[t.signal]}${e} · ${d[t.stage]}${n}`)}let n=B.messageTiming;if(ce.hidden=!n,!n)return;I.dataset.stage=n.stage,v(I,d[n.stage]);let r=n.stage===`failed`||n.stage===`cancelled`,i=r?n.stageSince:performance.now(),a=p((n.startedAt??i)-n.requestedAt),o=n.startedAt===null?`Wait ${a} · Estimated airtime ${p(n.airtimeMs)}`:`${a} to playback · ${p(n.airtimeMs)} airtime`;v(le,o),v(ue,n.startedAt!==null||r?function(e){return Object.keys(f).filter(t=>e.waits[t]>=5).map(t=>`${f[t]} ${p(e.waits[t])}`).join(` · `)}(n):``);let s=B.delivery,c=b(B,s?.peer),u=s?s.stage===`confirmed`?`Confirmed by ${c}`:s.stage===`waiting`?`Awaiting ${c}’s receipt`:s.stage===`unconfirmed`?`Delivery unknown`:s.stage===`failed`?`Transmission stopped`:`Sending to ${c}`:`Compatibility mode`;v(l(`text-delivery`),`${e(n.mode)} · ${u}${s&&s.attempt>1?` · Try ${s.attempt}`:``}`),l(`text-delivery`).dataset.stage=s?.stage??`legacy`}function J(){let e=B.phase===`listening`&&!document.hidden,t=e?c.receiver():null;if(t){let e=t.state===`search`?t.busy?`Channel busy`:`Searching`:`Reading ${t.state}`,n=t.aboveFloorDb===null?`Below measurement floor`:`${t.aboveFloorDb.toFixed(1)} dB vs. noise floor`;v(F,`${e} · ${n} · Peak correlation ${t.peak.toFixed(2)}`)}else v(F,B.phase===`sending`?`Paused during transmission`:_[B.phase]);nt();let n=e?c.level():0,r=n>0?Math.min(1,Math.max(0,(20*Math.log10(n)+60)/60)):0,i=Math.round(r*C.childElementCount);W!==i&&(W=i,Array.from(C.children).forEach((e,t)=>e.classList.toggle(`lit`,t<i)),ie.setAttribute(`aria-valuenow`,String(Math.round(r*100))))}function Y(){B.phase===`listening`&&!document.hidden?U===void 0&&(U=window.setInterval(J,120)):(window.clearInterval(U),U=void 0),J()}function X(){let e=i(w.value),t=!e;w.setAttribute(`aria-invalid`,String(!t));let n=l(`name-error`);return n.hidden=t,v(n,e),t}function Z(){let e=te.encode(T.value.trim()).length,t=120-e,n=t>=0,r=l(`message-error`);r.hidden=n,T.setAttribute(`aria-invalid`,String(!n)),v(r,n?``:`Shorten the message by ${-t} ${t===-1?`byte`:`bytes`}.`),v(l(`byte-count`),`${e}/120 bytes`),ae.disabled=B.phase!==`listening`||B.peers.length===0||B.volume===0||H||!n||e===0||Q(B)}function Q(e){return!!e.speed&&e.speed.endedAt===null}function $(t){let r=t.speed,i=Q(t);R.disabled=t.phase!==`listening`||!t.peers.length||t.volume===0||i||H||t.check===`waiting`,L.disabled=!t.peers.length||i;let o=t.peers.find(e=>e.id===Number(L.value)),s=i&&r?r.mode:o?.mode;if(v(l(`speed-limit`),s?`${s===`legacy`?`Compatibility`:`Auto`} · ${e(s)} ${i?`in test`:`next`} · ${n(s)*a[s]} raw bit/s`:`Automatic · 150–600 baud · 150–1,800 raw bit/s`),l(`speed-limit`).dataset.mode=s??``,z.hidden=!r,z.dataset.stage=r?.stage??``,!r)return;let c=b(t,r.peer),u,d;if(r.stage===`complete`||r.stage===`partial`){let t=r.confirmed*64,n=r.endedAt-r.startedAt,i=t*1e3/Math.max(1,n);u=`${r.stage===`partial`?`≥ `:``}${Math.round(i*8)} bit/s · ${i.toFixed(1)} B/s`,d=`${c} confirmed ${r.confirmed}/3 blocks (${t} B) in ${p(n)}, including receipts. Profiles ${r.transmissions.map(t=>e(t.mode)).join(` → `)}.`,r.stage===`partial`&&(d+=` The final receipt was missed. Other blocks may have arrived.`)}else r.stage===`sending`?(u=`Sending test blocks`,d=`${r.sent}/3 sent to ${c}.`):r.stage===`block-ack`?(u=`Waiting for block receipt`,d=`${e(r.mode)} · Block ${r.sent}/3 · Try ${r.attempt}`):r.stage===`report`?(u=`Waiting for receipt`,d=`Request ${r.attempt} of 2 · ${c}`):(u=r.stage===`unconfirmed`?`Delivery unknown`:`Test stopped`,d=r.stage===`unconfirmed`?`No receipt from ${c}. Check that both phones have the update and retry.`:`${r.sent}/3 blocks sent.`);v(l(`speed-rate`),u),v(l(`speed-detail`),d)}function rt(e){v(oe,re(e)),oe.dataset.check=e.check;let t=JSON.stringify([e.role,e.peers]);if(t===G)return;G=t;let n=L.value;L.replaceChildren(...e.peers.length?e.peers.map(t=>new Option(b(e,t.id),String(t.id))):[new Option(`Confirm a phone first`,``)]),e.peers.some(e=>e.id===Number(n))&&(L.value=n);let r=l(`roster-count`);r.dataset.confirmed=String(e.peers.length>0),v(r,`${e.peers.length} confirmed`),se.replaceChildren(...e.peers.map(t=>{let n=document.createElement(`li`),r=y(`span`,`peer-name`,b(e,t.id));return r.dir=`auto`,n.append(r,y(`span`,`peer-kind`,e.role===`crew`?`Host`:`Crew`)),n})),se.hidden=e.peers.length===0}function it(e){let t=e.entries[0];if(K===t?.id&&q===e.entries.length)return;let n=q>=0;K=t?.id,q=e.entries.length,M.disabled=!t,j.hidden=!t,l(`empty-log`).hidden=!!t,j.replaceChildren(...e.entries.map(e=>{let t=document.createElement(`li`),n=document.createElement(`time`),r=new Date(e.time);Number.isFinite(r.getTime())&&(n.dateTime=r.toISOString(),n.textContent=g.format(r));let i=y(`span`,`log-kind`,ne[e.kind]),a=y(`p`,`log-text`,e.text);return a.dir=`auto`,t.dataset.kind=e.kind,t.append(i,n,a),t})),t?.kind===`received`&&n&&v(l(`announcement`),`Received. ${t.text}`)}let at=c.subscribe(function(e){(!B||e.phase===`off`&&e.name!==B.name&&document.activeElement!==w)&&(w.value=e.name),B=e;let t=e.phase===`listening`||e.phase===`sending`,n=e.phase===`starting`||e.phase===`sending`;l(`setup`).hidden=e.phase!==`off`,l(`active`).hidden=e.phase===`off`,l(`phase`).dataset.phase=e.phase,v(l(`phase-text`),_[e.phase]);let r=e.role===`host`?`Hosting as ${e.name}`:`Joined as ${e.name}`;v(l(`operator`),e.phase===`starting`?`Waiting for microphone permission…`:r),O.disabled=k.disabled=w.disabled=e.phase===`starting`,E.hidden=e.phase===`starting`,E.disabled=e.phase!==`listening`||e.check===`waiting`||e.volume===0||Q(e),v(D,e.phase===`starting`?`Cancel request`:`Stop microphone`),v(l(`check-label`),e.check===`waiting`?`Awaiting reply…`:e.role===`host`?`Check crew links`:`Check host link`),S.value=String(e.carrierHz),S.disabled=n||e.check===`waiting`,A.value=String(Math.round(e.volume*100)),A.disabled=n,v(l(`volume-value`),`${A.value}%`),l(`muted`).hidden=e.volume!==0,v(l(`volume-hint`),e.volume===0?`Transmitter muted. Raise the volume to send sound.`:`Adjust gradually with the phones on the table.`);let i=t?e.peers.length===0?`Confirm a phone before sending.`:`The delivery receipt identifies the phone that heard your message.`:`Host or join a table to send.`;v(l(`message-hint`),i),v(l(`sample-rate`),e.sampleRate?`${e.sampleRate/1e3} kHz`:`Mic off`),v(l(`baud`),e.frame?e.frame.result.baud+` baud received`:`Auto · 150 / 300 / 600 baud`),v(l(`sent`),String(e.sent)),v(l(`received`),String(e.received)),v(l(`failed`),String(e.failed)),function(e){let t=l(`error`);t.hidden=!e,v(t,e||``)}(e.error),Z(),rt(e),$(e),it(e),tt(e.frame),Y()}),ot=()=>c.refreshPreferences();window.addEventListener(`storage`,ot),document.addEventListener(`visibilitychange`,Y),w.addEventListener(`input`,()=>{X()&&t(w.value)}),T.addEventListener(`input`,Z),S.addEventListener(`change`,()=>c.configure({carrierHz:Number(S.value)})),A.addEventListener(`input`,()=>c.configure({volume:Number(A.value)/100}));async function st(e){X()?await c.start(e,w.value.trim())&&(E.disabled?D:E).focus({preventScroll:!0}):w.focus()}O.onclick=()=>{st(`host`)},k.onclick=()=>{st(`crew`)},E.onclick=()=>{c.checkLink()},L.onchange=()=>$(B),R.onclick=()=>{L.value&&c.testSpeed(Number(L.value))},D.onclick=async()=>{await c.stop(),O.focus({preventScroll:!0})},M.onclick=()=>c.clearLog(),l(`test`).onclick=()=>{let e=l(`test-result`),t=c.selfTest();e.hidden=!1,e.dataset.passed=String(t),v(e,t?`Passed. This phone decoded its own test signal.`:`Failed. This phone could not decode its own test signal.`)},l(`message-form`).onsubmit=async e=>{if(e.preventDefault(),ae.disabled)return;let t=T.value;H=!0,Z();try{await c.sendText(t.trim())&&T.value===t&&(T.value=``)}finally{H=!1,Z(),$(B)}};let ct=l(`open-guide`);return ct.onclick=()=>N.showModal(),l(`close-guide`).onclick=()=>N.close(),N.addEventListener(`close`,()=>ct.focus({preventScroll:!0})),()=>{at(),window.removeEventListener(`storage`,ot),window.clearInterval(U),document.removeEventListener(`visibilitychange`,Y),m?.removeEventListener(`controllerchange`,x),N.open&&N.close(),s.replaceChildren()}}export{x as mountStation};