import{_ as e,f as t,g as n,y as r}from"./rate-control-CXZa2p2B.js";import{n as i,station as a}from"./station-DOsOwkFj.js";function o(e,n){let r=e.getContext(`2d`);if(!r)return;let i=e.width,a=i/2,o=(a-22)/1.5;r.clearRect(0,0,i,i),r.lineWidth=1.5;for(let e of[-1,-.5,0,.5,1]){let t=a+e*o;r.strokeStyle=e===0?`#536e61`:`#bcc8a9`,r.beginPath(),r.moveTo(t,22),r.lineTo(t,i-22),r.moveTo(22,t),r.lineTo(i-22,t),r.stroke()}r.strokeStyle=`#263d37`,r.lineWidth=2;for(let[e,i]of t[n?.mode??`qpsk`]){let t=a+e*o,n=a-i*o;r.beginPath(),r.moveTo(t-13,n),r.lineTo(t-6,n),r.moveTo(t+6,n),r.lineTo(t+13,n),r.moveTo(t,n-13),r.lineTo(t,n-6),r.moveTo(t,n+6),r.lineTo(t,n+13),r.stroke()}if(n){r.save(),r.beginPath(),r.rect(22,22,i-44,i-44),r.clip(),r.fillStyle=n.ok?`#004e48dd`:`#943018dd`;let e=n.constellation;for(let t=0;t<e.length;t+=2)r.beginPath(),r.arc(a+e[t]*o,a-e[t+1]*o,5.5,0,2*Math.PI),r.fill();r.restore()}r.fillStyle=`#243e33`,r.font=`bold 23px system-ui`,r.fillText(`Q`,a+6,24),r.fillText(`I`,i-18,a-4)}var s={queued:`Queued`,turnaround:`Waiting for radio turnaround`,busy:`Channel busy`,backoff:`Checking for a clear channel`,audio:`Preparing audio`,playing:`Transmitting`,sent:`Sent`,failed:`Transmission failed`,cancelled:`Cancelled`},c={[i.Join]:`Join request`,[i.Welcome]:`Welcome`,[i.Receipt]:`Receipt`,[i.RollCall]:`Roll call`,[i.Text]:`Text`,[i.SpeedBlock]:`Speed block`,[i.SpeedRequest]:`Receipt request`,[i.SpeedReport]:`Speed receipt`,[i.TextReceipt]:`Text receipt`},l={queued:`Queue`,turnaround:`Turnaround`,busy:`Busy channel`,backoff:`Channel check`,audio:`Audio setup`};function u(e){return e<1e3?`${Math.round(e)} ms`:`${(e/1e3).toFixed(2)} s`}var d={guide:`<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>`,flag:`<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>`,join:`<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>`,signal:`<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>`,crew:`<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>`,message:`<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>`,log:`<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>`,send:`<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>`,tune:`<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>`,chevron:`<path d="m6 9 6 6 6-6"/>`,close:`<path d="m5 5 14 14M19 5 5 19"/>`,test:`<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>`};function f(e){return`<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d[e]}</svg>`}var p=new TextEncoder,m=new Intl.DateTimeFormat(void 0,{hour:`numeric`,minute:`2-digit`,second:`2-digit`}),ee={sent:`Sent`,received:`Received`,system:`Station`,error:`Error`},h={off:`Mic off`,starting:`Opening mic`,listening:`Listening`,sending:`Transmitting`};function g(e,t){e.textContent!==t&&(e.textContent=t)}function _(e,t,n){let r=document.createElement(e);return r.className=t,r.textContent=n,r}function te(e){if(e.phase===`off`)return`Host or join a table to start checking nearby phones.`;if(e.phase===`starting`)return`Allow microphone access on this phone.`;if(e.check===`waiting`)return e.role===`host`?`Listening for crew replies…`:`Waiting for the host to reply…`;if(e.check===`timeout`)return`No reply to this check. Match carriers, move the phones closer and try again.`;if(e.check===`confirmed`){let t=e.peers.find(t=>t.id===e.peer);return t?`Two-way check confirmed with ${t.name||t.id}.`:`Two-way check confirmed.`}return e.role===`host`?`Ready for crew. Join this table from the other phones.`:`Check the link to find the host.`}function v(t){t.innerHTML=`
    <div class="station-shell">
      <header class="station-masthead">
        <div class="station-brand">
          <img src="${new URL(new URL(`station-mark-C8iwb2BQ.svg`,import.meta.url).href,``+import.meta.url).href}" class="station-mark" width="52" height="52" alt="">
          <h1>Sonar Link</h1>
        </div>
        <nav class="station-tools" aria-label="Table activities">
          <a class="guide-button" href="?play=opening">Play Opening Watch</a>
          <button class="guide-button" data-ui="open-guide" type="button" aria-haspopup="dialog">
            ${f(`guide`)}<span>Field guide</span>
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
                  ${f(`chevron`)}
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
                <button data-ui="host" type="button" class="key key-amber">${f(`flag`)}<span>Host a table</span></button>
                <button data-ui="join" type="button" class="key key-paper">${f(`join`)}<span>Join a table</span></button>
              </div>
            </div>
            <div data-ui="active" hidden>
              <p class="operator-line" data-ui="operator"></p>
              <div class="radio-actions">
                <button data-ui="check" type="button" class="key key-amber">${f(`signal`)}<span data-ui="check-label">Check link</span></button>
                <button data-ui="stop" type="button" class="key key-outline">Stop microphone</button>
              </div>
            </div>
            <p class="radio-alert" data-ui="error" role="alert" hidden></p>
            <details class="radio-settings">
              <summary>${f(`tune`)}<span>Radio settings</span>${f(`chevron`)}</summary>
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
              ${f(`crew`)}<h2 id="station-roster-title">Table roster</h2>
              <span class="confirmed-count" data-ui="roster-count">0 confirmed</span>
            </div>
            <p class="link-report" data-ui="report" role="status"></p>
            <ul class="crew-list" data-ui="roster" aria-label="Phones confirmed this session" hidden></ul>
          </section>
          <section class="sheet-section" aria-labelledby="station-message-title">
            <div class="sheet-heading">${f(`message`)}<h2 id="station-message-title">Test message</h2></div>
            <form data-ui="message-form">
              <label class="visually-hidden" for="station-message">Test message</label>
              <div class="message-line">
                <input id="station-message" data-ui="draft" type="text" autocomplete="off" placeholder="Write a short message…" aria-describedby="station-message-hint station-message-error">
                <button type="submit" data-ui="send" class="send-key">${f(`send`)}<span>Send</span></button>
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
            <div class="sheet-heading">${f(`signal`)}<h2 id="station-diagnostics-title">Signal diagnostics</h2></div>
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
            <div class="sheet-heading">${f(`send`)}<h2 id="station-speed-title">Link speed test</h2></div>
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
              ${f(`log`)}<h2 id="station-log-title">Radio log</h2>
              <button type="button" data-ui="clear" class="clear-log" aria-label="Clear radio log">Clear</button>
            </div>
            <div class="empty-log" data-ui="empty-log"><p>Link checks and messages will appear here.</p></div>
            <ol class="radio-log" data-ui="entries" aria-label="Radio log, newest first" tabindex="0" hidden></ol>
            <p class="visually-hidden" data-ui="announcement" role="status"></p>
          </section>
          <section class="sheet-section self-test-section" aria-labelledby="station-test-title">
            <div class="sheet-heading">${f(`test`)}<h2 id="station-test-title">Local self-test</h2></div>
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
        <button data-ui="close-guide" type="button" aria-label="Close field guide" class="close-guide" autofocus>${f(`close`)}</button>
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
    </dialog>`;let i=e=>t.querySelector(`[data-ui="${e}"]`);i(`barlow-license`).href=new URL(new URL(`barlow-condensed-license-DnoJEhbG.txt`,import.meta.url).href,``+import.meta.url).href,i(`fugaz-license`).href=new URL(new URL(`fugaz-one-license-CDHNhhbO.txt`,import.meta.url).href,``+import.meta.url).href;let d;try{d=navigator.serviceWorker}catch{}function v(){let e=i(`offline-status`);d?d.controller?g(e,`Offline copy ready on this phone.`):g(e,`Offline copy unconfirmed. Open the app online, then reload to check.`):g(e,`Offline installation is unavailable in this browser or at this address.`),e.dataset.ready=String(!!d?.controller)}d?.addEventListener(`controllerchange`,v),v();let y=i(`carrier`);for(let t of e)y.add(new Option(`${(t/1e3).toFixed(1)} kHz`,String(t)));let b=i(`bars`);for(let e=0;e<12;e++)b.append(document.createElement(`i`));let ne=i(`meter`),x=i(`name`),S=i(`draft`),C=i(`send`),w=i(`check`),T=i(`stop`),E=i(`host`),D=i(`join`),O=i(`volume`),k=i(`report`),A=i(`roster`),j=i(`entries`),M=i(`clear`),N=i(`guide`),P=i(`constellation`),F=i(`rx-channel`),I=i(`tx-stage`),re=i(`tx-timing`),ie=i(`tx-times`),ae=i(`tx-breakdown`),oe=i(`control-timing`),se=i(`control-stage`),L=i(`speed-peer`),R=i(`speed-start`),z=i(`speed-output`),B,V,H=!1,U,W=-1,G=``,K,q=-1;function ce(e){if(e===V)return;V=e;let t=e?.result;o(P,t);let n=t?r[t.mode]:`PSK`;g(i(`scope-caption`),`${n} constellation`),P.dataset.mode=t?.mode??``;let a=t?.ok?`CRC passed`:t?.error===`header`?`Header failed`:`CRC failed`,s=t?t.constellation.length/2:0,c=t?.payloadLen===void 0?``:` · ${t.payloadLen} B`,l=e?.source===`microphone`?`Microphone`:`Silent self-test`,u=i(`frame-report`);u.dataset.source=e?.source??``,u.dataset.outcome=t?t.ok?`passed`:`failed`:``,g(i(`frame-summary`),e?`${l} · ${a}${c} · ${s} symbols · ${(e.carrierHz/1e3).toFixed(1)} kHz · ${m.format(e.time)}`:`Waiting for a microphone frame or a silent self-test.`),P.setAttribute(`aria-label`,e?`${l} ${n} constellation, ${s} equalized symbols, ${a}`:`I and Q symbol plot awaiting a frame`),g(i(`frame-snr`),t?`${t.snrDb.toFixed(1)} dB`:`—`),g(i(`frame-corr`),t?t.corr.toFixed(2):`—`),g(i(`frame-offset`),t?`${t.freqOffsetHz.toFixed(1)} Hz`:`—`),g(i(`frame-drift`),t?`${Math.round(t.timingDriftPpm)} ppm`:`—`)}function le(){let e=B.controlTiming;if(oe.hidden=!e,e){let t=e.attempt>1?` · Try ${e.attempt}`:``,n=e.startedAt===null?``:` · ${u(e.startedAt-e.requestedAt)} to playback`;g(se,`${c[e.signal]}${t} · ${s[e.stage]}${n}`)}let t=B.messageTiming;if(re.hidden=!t,!t)return;I.dataset.stage=t.stage,g(I,s[t.stage]);let n=t.stage===`failed`||t.stage===`cancelled`,a=n?t.stageSince:performance.now(),o=u((t.startedAt??a)-t.requestedAt),d=t.startedAt===null?`Wait ${o} · Estimated airtime ${u(t.airtimeMs)}`:`${o} to playback · ${u(t.airtimeMs)} airtime`;g(ie,d),g(ae,t.startedAt!==null||n?function(e){return Object.keys(l).filter(t=>e.waits[t]>=5).map(t=>`${l[t]} ${u(e.waits[t])}`).join(` · `)}(t):``);let f=B.delivery,p=B.peers.find(e=>Number.parseInt(e.id,16)===f?.peer)?.name??`peer`,m=f?f.stage===`confirmed`?`Confirmed by ${p}`:f.stage===`waiting`?`Awaiting ${p}’s receipt`:f.stage===`unconfirmed`?`Delivery unknown`:f.stage===`failed`?`Transmission stopped`:`Sending to ${p}`:`Compatibility mode`;g(i(`text-delivery`),`${r[t.mode]} · ${m}${f&&f.attempt>1?` · Try ${f.attempt}`:``}`),i(`text-delivery`).dataset.stage=f?.stage??`legacy`}function J(){let e=B.phase===`listening`&&!document.hidden,t=e?a.receiver():null;if(t){let e=t.state===`search`?t.busy?`Channel busy`:`Searching`:`Reading ${t.state}`,n=t.aboveFloorDb===null?`Below measurement floor`:`${t.aboveFloorDb.toFixed(1)} dB vs. noise floor`;g(F,`${e} · ${n} · Peak correlation ${t.peak.toFixed(2)}`)}else g(F,B.phase===`sending`?`Paused during transmission`:h[B.phase]);le();let n=e?a.level():0,r=n>0?Math.min(1,Math.max(0,(20*Math.log10(n)+60)/60)):0,i=Math.round(r*b.childElementCount);W!==i&&(W=i,Array.from(b.children).forEach((e,t)=>e.classList.toggle(`lit`,t<i)),ne.setAttribute(`aria-valuenow`,String(Math.round(r*100))))}function Y(){B.phase===`listening`&&!document.hidden?U===void 0&&(U=window.setInterval(J,120)):(window.clearInterval(U),U=void 0),J()}function X(){let e=p.encode(x.value.trim()).length<=16;x.setAttribute(`aria-invalid`,String(!e));let t=i(`name-error`);return t.hidden=e,g(t,e?``:`Shorten your call sign to 16 bytes. Some characters use more than one.`),e}function Z(){let e=p.encode(S.value.trim()).length,t=120-e,n=t>=0,r=i(`message-error`);r.hidden=n,S.setAttribute(`aria-invalid`,String(!n)),g(r,n?``:`Shorten the message by ${-t} ${t===-1?`byte`:`bytes`}.`),g(i(`byte-count`),`${e}/120 bytes`),C.disabled=B.phase!==`listening`||B.peers.length===0||B.volume===0||H||!n||e===0||Q(B)}function Q(e){return!!e.speed&&e.speed.endedAt===null}function $(e){let t=e.speed,a=Q(e);R.disabled=e.phase!==`listening`||!e.peers.length||e.volume===0||a||H||e.check===`waiting`,L.disabled=!e.peers.length||a;let o=e.peers.find(e=>e.id===L.value),s=a&&t?t.mode:o?.mode;if(g(i(`speed-limit`),s?`${s===`legacy`?`Compatibility`:`Auto`} · ${r[s]} ${a?`in test`:`next`} · ${e.baud*n[s]} raw bit/s`:`Automatic rate · 300–900 raw bit/s`),i(`speed-limit`).dataset.mode=s??``,z.hidden=!t,z.dataset.stage=t?.stage??``,!t)return;let c=e.peers.find(e=>Number.parseInt(e.id,16)===t.peer)?.name??`the receiving phone`,l,d;if(t.stage===`complete`||t.stage===`partial`){let e=t.confirmed*64,n=t.endedAt-t.startedAt,i=e*1e3/Math.max(1,n);l=`${t.stage===`partial`?`≥ `:``}${Math.round(i*8)} bit/s · ${i.toFixed(1)} B/s`,d=`${c} confirmed ${t.confirmed}/3 blocks (${e} B) in ${u(n)}, including receipts. Payload modes ${t.transmissions.map(e=>r[e.mode]).join(` → `)}.`,t.stage===`partial`&&(d+=` The final receipt was missed. Other blocks may have arrived.`)}else t.stage===`sending`?(l=`Sending test blocks`,d=`${t.sent}/3 sent to ${c}.`):t.stage===`block-ack`?(l=`Waiting for block receipt`,d=`${r[t.mode]} · Block ${t.sent}/3 · Try ${t.attempt}`):t.stage===`report`?(l=`Waiting for receipt`,d=`Request ${t.attempt} of 2 · ${c}`):(l=t.stage===`unconfirmed`?`Delivery unknown`:`Test stopped`,d=t.stage===`unconfirmed`?`No receipt from ${c}. Check that both phones have the update and retry.`:`${t.sent}/3 blocks sent.`);g(i(`speed-rate`),l),g(i(`speed-detail`),d)}function ue(e){g(k,te(e)),k.dataset.check=e.check;let t=JSON.stringify([e.role,e.peers]);if(t===G)return;G=t;let n=L.value;L.replaceChildren(...e.peers.length?e.peers.map(e=>new Option(e.name||e.id,e.id)):[new Option(`Confirm a phone first`,``)]),e.peers.some(e=>e.id===n)&&(L.value=n);let r=i(`roster-count`);r.dataset.confirmed=String(e.peers.length>0),g(r,`${e.peers.length} confirmed`),A.replaceChildren(...e.peers.map(t=>{let n=document.createElement(`li`),r=_(`span`,`peer-name`,t.name||t.id);return r.dir=`auto`,n.append(r,_(`span`,`peer-kind`,e.role===`crew`?`Host`:`Crew`),_(`span`,`peer-id`,t.id)),n})),A.hidden=e.peers.length===0}function de(e){let t=e.entries[0];if(K===t?.id&&q===e.entries.length)return;let n=q>=0;K=t?.id,q=e.entries.length,M.disabled=!t,j.hidden=!t,i(`empty-log`).hidden=!!t,j.replaceChildren(...e.entries.map(e=>{let t=document.createElement(`li`),n=document.createElement(`time`),r=new Date(e.time);Number.isFinite(r.getTime())&&(n.dateTime=r.toISOString(),n.textContent=m.format(r));let i=_(`span`,`log-kind`,ee[e.kind]),a=_(`p`,`log-text`,e.text);return a.dir=`auto`,t.dataset.kind=e.kind,t.append(i,n,a),t})),t?.kind===`received`&&n&&g(i(`announcement`),`Received. ${t.text}`)}let et=a.subscribe(function(e){B||(x.value=e.name),B=e;let t=e.phase===`listening`||e.phase===`sending`,n=e.phase===`starting`||e.phase===`sending`;i(`setup`).hidden=e.phase!==`off`,i(`active`).hidden=e.phase===`off`,i(`phase`).dataset.phase=e.phase,g(i(`phase-text`),h[e.phase]);let r=e.role===`host`?`Hosting as ${e.name||e.deviceId}`:`Crew call sign · ${e.name||e.deviceId}`;g(i(`operator`),e.phase===`starting`?`Waiting for microphone permission…`:r),E.disabled=D.disabled=x.disabled=e.phase===`starting`,w.hidden=e.phase===`starting`,w.disabled=e.phase!==`listening`||e.check===`waiting`||e.volume===0||Q(e),g(T,e.phase===`starting`?`Cancel request`:`Stop microphone`),g(i(`check-label`),e.check===`waiting`?`Awaiting reply…`:e.role===`host`?`Check crew links`:`Check host link`),y.value=String(e.carrierHz),y.disabled=n||e.check===`waiting`,O.value=String(Math.round(e.volume*100)),O.disabled=n,g(i(`volume-value`),`${O.value}%`),i(`muted`).hidden=e.volume!==0,g(i(`volume-hint`),e.volume===0?`Transmitter muted. Raise the volume to send sound.`:`Adjust gradually with the phones on the table.`);let a=t?e.peers.length===0?`Confirm a phone before sending.`:`The delivery receipt identifies the phone that heard your message.`:`Host or join a table to send.`;g(i(`message-hint`),a),g(i(`device`),e.deviceId),g(i(`sample-rate`),e.sampleRate?`${e.sampleRate/1e3} kHz`:`Mic off`),g(i(`baud`),`${e.baud} baud`),g(i(`sent`),String(e.sent)),g(i(`received`),String(e.received)),g(i(`failed`),String(e.failed)),function(e){let t=i(`error`);t.hidden=!e,g(t,e||``)}(e.error),Z(),ue(e),$(e),de(e),ce(e.frame),Y()});document.addEventListener(`visibilitychange`,Y),x.addEventListener(`input`,X),S.addEventListener(`input`,Z),y.addEventListener(`change`,()=>a.configure({carrierHz:Number(y.value)})),O.addEventListener(`input`,()=>a.configure({volume:Number(O.value)/100}));async function tt(e){X()?await a.start(e,x.value.trim())&&(w.disabled?T:w).focus({preventScroll:!0}):x.focus()}E.onclick=()=>{tt(`host`)},D.onclick=()=>{tt(`crew`)},w.onclick=()=>{a.checkLink()},L.onchange=()=>$(B),R.onclick=()=>{L.value&&a.testSpeed(L.value)},T.onclick=async()=>{await a.stop(),E.focus({preventScroll:!0})},M.onclick=()=>a.clearLog(),i(`test`).onclick=()=>{let e=i(`test-result`),t=a.selfTest();e.hidden=!1,e.dataset.passed=String(t),g(e,t?`Passed. This phone decoded its own test signal.`:`Failed. This phone could not decode its own test signal.`)},i(`message-form`).onsubmit=async e=>{if(e.preventDefault(),C.disabled)return;let t=S.value;H=!0,Z();try{await a.sendText(t.trim())&&S.value===t&&(S.value=``)}finally{H=!1,Z(),$(B)}};let nt=i(`open-guide`);return nt.onclick=()=>N.showModal(),i(`close-guide`).onclick=()=>N.close(),N.addEventListener(`close`,()=>nt.focus({preventScroll:!0})),()=>{et(),window.clearInterval(U),document.removeEventListener(`visibilitychange`,Y),d?.removeEventListener(`controllerchange`,v),N.open&&N.close(),t.replaceChildren()}}export{v as mountStation};