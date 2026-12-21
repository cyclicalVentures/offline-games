import{C as e,_ as t,b as n,f as r,g as i,v as a}from"./rate-control-BckzaVFb.js";import{n as o,station as s}from"./station-CR8sBLkN.js";function c(e,t){let n=e.getContext(`2d`);if(!n)return;let i=e.width,a=i/2,o=(a-22)/1.5;n.clearRect(0,0,i,i),n.lineWidth=1.5;for(let e of[-1,-.5,0,.5,1]){let t=a+e*o;n.strokeStyle=e===0?`#536e61`:`#bcc8a9`,n.beginPath(),n.moveTo(t,22),n.lineTo(t,i-22),n.moveTo(22,t),n.lineTo(i-22,t),n.stroke()}n.strokeStyle=`#263d37`,n.lineWidth=2;for(let[e,i]of r[t?.mode??`qpsk`]){let t=a+e*o,r=a-i*o;n.beginPath(),n.moveTo(t-13,r),n.lineTo(t-6,r),n.moveTo(t+6,r),n.lineTo(t+13,r),n.moveTo(t,r-13),n.lineTo(t,r-6),n.moveTo(t,r+6),n.lineTo(t,r+13),n.stroke()}if(t){n.save(),n.beginPath(),n.rect(22,22,i-44,i-44),n.clip(),n.fillStyle=t.ok?`#004e48dd`:`#943018dd`;let e=t.constellation;for(let t=0;t<e.length;t+=2)n.beginPath(),n.arc(a+e[t]*o,a-e[t+1]*o,5.5,0,2*Math.PI),n.fill();n.restore()}n.fillStyle=`#243e33`,n.font=`bold 23px system-ui`,n.fillText(`Q`,a+6,24),n.fillText(`I`,i-18,a-4)}var l={queued:`Queued`,turnaround:`Waiting for radio turnaround`,busy:`Channel busy`,backoff:`Checking for a clear channel`,audio:`Preparing audio`,playing:`Transmitting`,sent:`Sent`,failed:`Transmission failed`,cancelled:`Cancelled`},u={[o.Join]:`Join request`,[o.Welcome]:`Welcome`,[o.Receipt]:`Receipt`,[o.RollCall]:`Roll call`,[o.Text]:`Text`,[o.SpeedBlock]:`Speed block`,[o.SpeedRequest]:`Receipt request`,[o.SpeedReport]:`Speed receipt`,[o.TextReceipt]:`Text receipt`},d={queued:`Queue`,turnaround:`Turnaround`,busy:`Busy channel`,backoff:`Channel check`,audio:`Audio setup`};function f(e){return e<1e3?`${Math.round(e)} ms`:`${(e/1e3).toFixed(2)} s`}var p={guide:`<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>`,flag:`<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>`,join:`<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>`,signal:`<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>`,crew:`<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>`,message:`<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>`,log:`<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>`,send:`<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>`,tune:`<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>`,chevron:`<path d="m6 9 6 6 6-6"/>`,close:`<path d="m5 5 14 14M19 5 5 19"/>`,test:`<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>`};function m(e){return`<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p[e]}</svg>`}var h=new TextEncoder,ee=new Intl.DateTimeFormat(void 0,{hour:`numeric`,minute:`2-digit`,second:`2-digit`}),te={sent:`Sent`,received:`Received`,system:`Station`,error:`Error`},g={off:`Mic off`,starting:`Opening mic`,listening:`Listening`,sending:`Transmitting`};function _(e,t){e.textContent!==t&&(e.textContent=t)}function v(e,t,n){let r=document.createElement(e);return r.className=t,r.textContent=n,r}function ne(e){if(e.phase===`off`)return`Host or join a table to start checking nearby phones.`;if(e.phase===`starting`)return`Allow microphone access on this phone.`;if(e.check===`waiting`)return e.role===`host`?`Listening for crew replies…`:`Waiting for the host to reply…`;if(e.check===`timeout`)return`No reply to this check. Match carriers, move the phones closer and try again.`;if(e.check===`confirmed`){let t=e.peers.find(t=>t.id===e.peer);return t?`Two-way check confirmed with ${t.name||t.id}.`:`Two-way check confirmed.`}return e.role===`host`?`Ready for crew. Join this table from the other phones.`:`Check the link to find the host.`}function y(r){r.innerHTML=`
    <div class="station-shell">
      <header class="station-masthead">
        <div class="station-brand">
          <img src="${new URL(new URL(`station-mark-C8iwb2BQ.svg`,import.meta.url).href,``+import.meta.url).href}" class="station-mark" width="52" height="52" alt="">
          <h1>Sonar Link</h1>
        </div>
        <nav class="station-tools" aria-label="Table activities">
          <a class="guide-button" href="./">Play Last Light</a>
          <button class="guide-button" data-ui="open-guide" type="button" aria-haspopup="dialog">
            ${m(`guide`)}<span>Field guide</span>
          </button>
        </nav>
      </header>

      <div class="station-desk">
        <section class="radio-case" aria-labelledby="radio-title">
          <img src="${new URL(new URL(`signal-cutter-kAEtWrfi.jpg`,import.meta.url).href,``+import.meta.url).href}" class="cutter-print" width="1440" height="480" alt="">
          <div class="radio-face">
            <div class="radio-title-line">
              <h2 id="radio-title">Table radio</h2>
              <span class="radio-phase" data-ui="phase" role="status">
                <i class="phase-lamp" aria-hidden="true"></i><span data-ui="phase-text">Mic off</span>
              </span>
            </div>
            <div class="radio-instrument">
              <div class="tuner">
                <label for="station-carrier">Carrier</label>
                <div class="carrier-control">
                  <select id="station-carrier" data-ui="carrier" aria-describedby="carrier-hint"></select>
                  ${m(`chevron`)}
                </div>
              </div>
              <div class="level-dial">
                <span id="station-level-label">Mic input</span>
                <div class="level-meter" data-ui="meter" role="meter" aria-labelledby="station-level-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                  <div class="level-bars" data-ui="bars" aria-hidden="true"></div>
                </div>
              </div>
            </div>
            <p id="carrier-hint" class="carrier-hint">Use the same carrier on every phone.</p>
            <p class="radio-form-error muted-warning" data-ui="muted" hidden>Transmit volume is muted. Raise it in Radio settings to send sound.</p>

            <div data-ui="setup">
              <label class="radio-label" for="station-callsign">Your call sign <span>(optional)</span></label>
              <input class="callsign-input" id="station-callsign" data-ui="name" type="text" autocomplete="off" spellcheck="false" placeholder="Use an automatic name" aria-describedby="station-name-error">
              <p id="station-name-error" data-ui="name-error" class="radio-form-error" hidden></p>
              <p class="radio-instruction">One person hosts. Everyone else joins. Allow microphone access when prompted.</p>
              <div class="radio-actions">
                <button data-ui="host" type="button" class="key key-amber">${m(`flag`)}<span>Host a table</span></button>
                <button data-ui="join" type="button" class="key key-paper">${m(`join`)}<span>Join a table</span></button>
              </div>
            </div>
            <div data-ui="active" hidden>
              <p class="operator-line" data-ui="operator"></p>
              <div class="radio-actions">
                <button data-ui="check" type="button" class="key key-amber">${m(`signal`)}<span data-ui="check-label">Check link</span></button>
                <button data-ui="stop" type="button" class="key key-outline">Stop microphone</button>
              </div>
            </div>
            <p class="radio-alert" data-ui="error" role="alert" hidden></p>
            <details class="radio-settings">
              <summary>${m(`tune`)}<span>Radio settings</span>${m(`chevron`)}</summary>
              <div class="settings-body">
                <label class="range-label" for="station-volume">Transmit volume <output data-ui="volume-value" for="station-volume"></output></label>
                <input data-ui="volume" id="station-volume" type="range" min="0" max="100" step="1" aria-describedby="station-volume-hint">
                <p id="station-volume-hint" data-ui="volume-hint" class="setting-note"></p>
                <dl class="station-specs">
                  <div><dt>Device ID</dt><dd data-ui="device"></dd></div>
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
              ${m(`crew`)}<h2 id="station-roster-title">Table roster</h2>
              <span class="confirmed-count" data-ui="roster-count">0 confirmed</span>
            </div>
            <p class="link-report" data-ui="report" role="status"></p>
            <ul class="crew-list" data-ui="roster" aria-label="Phones confirmed this session" hidden></ul>
          </section>
          <section class="sheet-section" aria-labelledby="station-message-title">
            <div class="sheet-heading">${m(`message`)}<h2 id="station-message-title">Test message</h2></div>
            <form data-ui="message-form">
              <label class="visually-hidden" for="station-message">Test message</label>
              <div class="message-line">
                <input id="station-message" data-ui="draft" type="text" autocomplete="off" placeholder="Write a short message…" aria-describedby="station-message-hint station-message-error">
                <button type="submit" data-ui="send" class="send-key">${m(`send`)}<span>Send</span></button>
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
            <div class="sheet-heading">${m(`signal`)}<h2 id="station-diagnostics-title">Signal diagnostics</h2></div>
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
            <div class="sheet-heading">${m(`send`)}<h2 id="station-speed-title">Link speed test</h2></div>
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
              ${m(`log`)}<h2 id="station-log-title">Radio log</h2>
              <button type="button" data-ui="clear" class="clear-log" aria-label="Clear radio log">Clear</button>
            </div>
            <div class="empty-log" data-ui="empty-log"><p>Link checks and messages will appear here.</p></div>
            <ol class="radio-log" data-ui="entries" aria-label="Radio log, newest first" tabindex="0" hidden></ol>
            <p class="visually-hidden" data-ui="announcement" role="status"></p>
          </section>
          <section class="sheet-section self-test-section" aria-labelledby="station-test-title">
            <div class="sheet-heading">${m(`test`)}<h2 id="station-test-title">Local self-test</h2></div>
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
        <button data-ui="close-guide" type="button" aria-label="Close field guide" class="close-guide" autofocus>${m(`close`)}</button>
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
    </dialog>`;let o=e=>r.querySelector(`[data-ui="${e}"]`);o(`barlow-license`).href=new URL(new URL(`barlow-condensed-license-DnoJEhbG.txt`,import.meta.url).href,``+import.meta.url).href,o(`fugaz-license`).href=new URL(new URL(`fugaz-one-license-CDHNhhbO.txt`,import.meta.url).href,``+import.meta.url).href;let p;try{p=navigator.serviceWorker}catch{}function y(){let e=o(`offline-status`);p?p.controller?_(e,`Offline copy ready on this phone.`):_(e,`Offline copy unconfirmed. Open the app online, then reload to check.`):_(e,`Offline installation is unavailable in this browser or at this address.`),e.dataset.ready=String(!!p?.controller)}p?.addEventListener(`controllerchange`,y),y();let b=o(`carrier`);for(let e of t)b.add(new Option(`${(e/1e3).toFixed(1)} kHz`,String(e)));let x=o(`bars`);for(let e=0;e<12;e++)x.append(document.createElement(`i`));let re=o(`meter`),S=o(`name`),C=o(`draft`),w=o(`send`),T=o(`check`),E=o(`stop`),D=o(`host`),O=o(`join`),k=o(`volume`),A=o(`report`),j=o(`roster`),ie=o(`entries`),ae=o(`clear`),M=o(`guide`),N=o(`constellation`),P=o(`rx-channel`),F=o(`tx-stage`),oe=o(`tx-timing`),se=o(`tx-times`),ce=o(`tx-breakdown`),le=o(`control-timing`),ue=o(`control-stage`),I=o(`speed-peer`),L=o(`speed-start`),R=o(`speed-output`),z,B,V=!1,H,U=-1,W=``,G,K=-1;function de(e){if(e===B)return;B=e;let t=e?.result;c(N,t);let n=t?a[t.mode]:`PSK`;_(o(`scope-caption`),`${n} constellation`),N.dataset.mode=t?.mode??``;let r=t?.ok?`CRC passed`:t?.error===`header`?`Header failed`:t?.error===`coding`?`Compressed data invalid`:`CRC failed`,i=t?t.constellation.length/2:0,s=t?.payloadLen===void 0?``:` · ${t.payloadLen} B payload / ${t.wireBytes??t.payloadLen} B encoded · ${t.coding}`,l=e?.source===`microphone`?`Microphone`:`Silent self-test`,u=o(`frame-report`);u.dataset.source=e?.source??``,u.dataset.outcome=t?t.ok?`passed`:`failed`:``,_(o(`frame-summary`),e?`${l} · ${r}${s} · ${t?.baud} baud · ${i} symbols · ${(e.carrierHz/1e3).toFixed(1)} kHz · ${ee.format(e.time)}`:`Waiting for a microphone frame or a silent self-test.`),N.setAttribute(`aria-label`,e?`${l} ${n} constellation, ${i} equalized symbols, ${r}`:`I and Q symbol plot awaiting a frame`),_(o(`frame-snr`),t?`${t.snrDb.toFixed(1)} dB`:`—`),_(o(`frame-corr`),t?t.corr.toFixed(2):`—`),_(o(`frame-offset`),t?`${t.freqOffsetHz.toFixed(1)} Hz`:`—`),_(o(`frame-drift`),t?`${Math.round(t.timingDriftPpm)} ppm`:`—`)}function et(){let t=z.controlTiming;if(le.hidden=!t,t){let e=t.attempt>1?` · Try ${t.attempt}`:``,n=t.startedAt===null?``:` · ${f(t.startedAt-t.requestedAt)} to playback`;_(ue,`${u[t.signal]}${e} · ${l[t.stage]}${n}`)}let n=z.messageTiming;if(oe.hidden=!n,!n)return;F.dataset.stage=n.stage,_(F,l[n.stage]);let r=n.stage===`failed`||n.stage===`cancelled`,i=r?n.stageSince:performance.now(),a=f((n.startedAt??i)-n.requestedAt),s=n.startedAt===null?`Wait ${a} · Estimated airtime ${f(n.airtimeMs)}`:`${a} to playback · ${f(n.airtimeMs)} airtime`;_(se,s),_(ce,n.startedAt!==null||r?function(e){return Object.keys(d).filter(t=>e.waits[t]>=5).map(t=>`${d[t]} ${f(e.waits[t])}`).join(` · `)}(n):``);let c=z.delivery,p=z.peers.find(e=>Number.parseInt(e.id,16)===c?.peer)?.name??`peer`,m=c?c.stage===`confirmed`?`Confirmed by ${p}`:c.stage===`waiting`?`Awaiting ${p}’s receipt`:c.stage===`unconfirmed`?`Delivery unknown`:c.stage===`failed`?`Transmission stopped`:`Sending to ${p}`:`Compatibility mode`;_(o(`text-delivery`),`${e(n.mode)} · ${m}${c&&c.attempt>1?` · Try ${c.attempt}`:``}`),o(`text-delivery`).dataset.stage=c?.stage??`legacy`}function q(){let e=z.phase===`listening`&&!document.hidden,t=e?s.receiver():null;if(t){let e=t.state===`search`?t.busy?`Channel busy`:`Searching`:`Reading ${t.state}`,n=t.aboveFloorDb===null?`Below measurement floor`:`${t.aboveFloorDb.toFixed(1)} dB vs. noise floor`;_(P,`${e} · ${n} · Peak correlation ${t.peak.toFixed(2)}`)}else _(P,z.phase===`sending`?`Paused during transmission`:g[z.phase]);et();let n=e?s.level():0,r=n>0?Math.min(1,Math.max(0,(20*Math.log10(n)+60)/60)):0,i=Math.round(r*x.childElementCount);U!==i&&(U=i,Array.from(x.children).forEach((e,t)=>e.classList.toggle(`lit`,t<i)),re.setAttribute(`aria-valuenow`,String(Math.round(r*100))))}function J(){z.phase===`listening`&&!document.hidden?H===void 0&&(H=window.setInterval(q,120)):(window.clearInterval(H),H=void 0),q()}function Y(){let e=h.encode(S.value.trim()).length<=16;S.setAttribute(`aria-invalid`,String(!e));let t=o(`name-error`);return t.hidden=e,_(t,e?``:`Shorten your call sign to 16 bytes. Some characters use more than one.`),e}function X(){let e=h.encode(C.value.trim()).length,t=120-e,n=t>=0,r=o(`message-error`);r.hidden=n,C.setAttribute(`aria-invalid`,String(!n)),_(r,n?``:`Shorten the message by ${-t} ${t===-1?`byte`:`bytes`}.`),_(o(`byte-count`),`${e}/120 bytes`),w.disabled=z.phase!==`listening`||z.peers.length===0||z.volume===0||V||!n||e===0||Z(z)}function Z(e){return!!e.speed&&e.speed.endedAt===null}function Q(t){let r=t.speed,a=Z(t);L.disabled=t.phase!==`listening`||!t.peers.length||t.volume===0||a||V||t.check===`waiting`,I.disabled=!t.peers.length||a;let s=t.peers.find(e=>e.id===I.value),c=a&&r?r.mode:s?.mode;if(_(o(`speed-limit`),c?`${c===`legacy`?`Compatibility`:`Auto`} · ${e(c)} ${a?`in test`:`next`} · ${n(c)*i[c]} raw bit/s`:`Automatic · 150–600 baud · 150–1,800 raw bit/s`),o(`speed-limit`).dataset.mode=c??``,R.hidden=!r,R.dataset.stage=r?.stage??``,!r)return;let l=t.peers.find(e=>Number.parseInt(e.id,16)===r.peer)?.name??`the receiving phone`,u,d;if(r.stage===`complete`||r.stage===`partial`){let t=r.confirmed*64,n=r.endedAt-r.startedAt,i=t*1e3/Math.max(1,n);u=`${r.stage===`partial`?`≥ `:``}${Math.round(i*8)} bit/s · ${i.toFixed(1)} B/s`,d=`${l} confirmed ${r.confirmed}/3 blocks (${t} B) in ${f(n)}, including receipts. Profiles ${r.transmissions.map(t=>e(t.mode)).join(` → `)}.`,r.stage===`partial`&&(d+=` The final receipt was missed. Other blocks may have arrived.`)}else r.stage===`sending`?(u=`Sending test blocks`,d=`${r.sent}/3 sent to ${l}.`):r.stage===`block-ack`?(u=`Waiting for block receipt`,d=`${e(r.mode)} · Block ${r.sent}/3 · Try ${r.attempt}`):r.stage===`report`?(u=`Waiting for receipt`,d=`Request ${r.attempt} of 2 · ${l}`):(u=r.stage===`unconfirmed`?`Delivery unknown`:`Test stopped`,d=r.stage===`unconfirmed`?`No receipt from ${l}. Check that both phones have the update and retry.`:`${r.sent}/3 blocks sent.`);_(o(`speed-rate`),u),_(o(`speed-detail`),d)}function tt(e){_(A,ne(e)),A.dataset.check=e.check;let t=JSON.stringify([e.role,e.peers]);if(t===W)return;W=t;let n=I.value;I.replaceChildren(...e.peers.length?e.peers.map(e=>new Option(e.name||e.id,e.id)):[new Option(`Confirm a phone first`,``)]),e.peers.some(e=>e.id===n)&&(I.value=n);let r=o(`roster-count`);r.dataset.confirmed=String(e.peers.length>0),_(r,`${e.peers.length} confirmed`),j.replaceChildren(...e.peers.map(t=>{let n=document.createElement(`li`),r=v(`span`,`peer-name`,t.name||t.id);return r.dir=`auto`,n.append(r,v(`span`,`peer-kind`,e.role===`crew`?`Host`:`Crew`),v(`span`,`peer-id`,t.id)),n})),j.hidden=e.peers.length===0}function nt(e){let t=e.entries[0];if(G===t?.id&&K===e.entries.length)return;let n=K>=0;G=t?.id,K=e.entries.length,ae.disabled=!t,ie.hidden=!t,o(`empty-log`).hidden=!!t,ie.replaceChildren(...e.entries.map(e=>{let t=document.createElement(`li`),n=document.createElement(`time`),r=new Date(e.time);Number.isFinite(r.getTime())&&(n.dateTime=r.toISOString(),n.textContent=ee.format(r));let i=v(`span`,`log-kind`,te[e.kind]),a=v(`p`,`log-text`,e.text);return a.dir=`auto`,t.dataset.kind=e.kind,t.append(i,n,a),t})),t?.kind===`received`&&n&&_(o(`announcement`),`Received. ${t.text}`)}let rt=s.subscribe(function(e){z||(S.value=e.name),z=e;let t=e.phase===`listening`||e.phase===`sending`,n=e.phase===`starting`||e.phase===`sending`;o(`setup`).hidden=e.phase!==`off`,o(`active`).hidden=e.phase===`off`,o(`phase`).dataset.phase=e.phase,_(o(`phase-text`),g[e.phase]);let r=e.role===`host`?`Hosting as ${e.name||e.deviceId}`:`Crew call sign · ${e.name||e.deviceId}`;_(o(`operator`),e.phase===`starting`?`Waiting for microphone permission…`:r),D.disabled=O.disabled=S.disabled=e.phase===`starting`,T.hidden=e.phase===`starting`,T.disabled=e.phase!==`listening`||e.check===`waiting`||e.volume===0||Z(e),_(E,e.phase===`starting`?`Cancel request`:`Stop microphone`),_(o(`check-label`),e.check===`waiting`?`Awaiting reply…`:e.role===`host`?`Check crew links`:`Check host link`),b.value=String(e.carrierHz),b.disabled=n||e.check===`waiting`,k.value=String(Math.round(e.volume*100)),k.disabled=n,_(o(`volume-value`),`${k.value}%`),o(`muted`).hidden=e.volume!==0,_(o(`volume-hint`),e.volume===0?`Transmitter muted. Raise the volume to send sound.`:`Adjust gradually with the phones on the table.`);let i=t?e.peers.length===0?`Confirm a phone before sending.`:`The delivery receipt identifies the phone that heard your message.`:`Host or join a table to send.`;_(o(`message-hint`),i),_(o(`device`),e.deviceId),_(o(`sample-rate`),e.sampleRate?`${e.sampleRate/1e3} kHz`:`Mic off`),_(o(`baud`),e.frame?e.frame.result.baud+` baud received`:`Auto · 150 / 300 / 600 baud`),_(o(`sent`),String(e.sent)),_(o(`received`),String(e.received)),_(o(`failed`),String(e.failed)),function(e){let t=o(`error`);t.hidden=!e,_(t,e||``)}(e.error),X(),tt(e),Q(e),nt(e),de(e.frame),J()});document.addEventListener(`visibilitychange`,J),S.addEventListener(`input`,Y),C.addEventListener(`input`,X),b.addEventListener(`change`,()=>s.configure({carrierHz:Number(b.value)})),k.addEventListener(`input`,()=>s.configure({volume:Number(k.value)/100}));async function it(e){Y()?await s.start(e,S.value.trim())&&(T.disabled?E:T).focus({preventScroll:!0}):S.focus()}D.onclick=()=>{it(`host`)},O.onclick=()=>{it(`crew`)},T.onclick=()=>{s.checkLink()},I.onchange=()=>Q(z),L.onclick=()=>{I.value&&s.testSpeed(I.value)},E.onclick=async()=>{await s.stop(),D.focus({preventScroll:!0})},ae.onclick=()=>s.clearLog(),o(`test`).onclick=()=>{let e=o(`test-result`),t=s.selfTest();e.hidden=!1,e.dataset.passed=String(t),_(e,t?`Passed. This phone decoded its own test signal.`:`Failed. This phone could not decode its own test signal.`)},o(`message-form`).onsubmit=async e=>{if(e.preventDefault(),w.disabled)return;let t=C.value;V=!0,X();try{await s.sendText(t.trim())&&C.value===t&&(C.value=``)}finally{V=!1,X(),Q(z)}};let $=o(`open-guide`);return $.onclick=()=>M.showModal(),o(`close-guide`).onclick=()=>M.close(),M.addEventListener(`close`,()=>$.focus({preventScroll:!0})),()=>{rt(),window.clearInterval(H),document.removeEventListener(`visibilitychange`,J),p?.removeEventListener(`controllerchange`,y),M.open&&M.close(),r.replaceChildren()}}export{y as mountStation};