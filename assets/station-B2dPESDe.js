import{O as e,S as t,a as n,c as r,l as i,u as a,y as o}from"./settings-AUXalaLA.js";import{n as s,r as c,station as l}from"./station-BeZ81oL3.js";import{s as u}from"./radio-B50ca92O.js";function d(e,t){let n=e.getContext(`2d`);if(!n)return;let r=e.width,i=r/2,a=(i-22)/1.5;n.clearRect(0,0,r,r),n.lineWidth=1.5;for(let e of[-1,-.5,0,.5,1]){let t=i+e*a;n.strokeStyle=e===0?`#536e61`:`#bcc8a9`,n.beginPath(),n.moveTo(t,22),n.lineTo(t,r-22),n.moveTo(22,t),n.lineTo(r-22,t),n.stroke()}n.strokeStyle=`#263d37`,n.lineWidth=2;for(let[e,r]of u[t?.mode??`qpsk`]){let t=i+e*a,o=i-r*a;n.beginPath(),n.moveTo(t-13,o),n.lineTo(t-6,o),n.moveTo(t+6,o),n.lineTo(t+13,o),n.moveTo(t,o-13),n.lineTo(t,o-6),n.moveTo(t,o+6),n.lineTo(t,o+13),n.stroke()}if(t){n.save(),n.beginPath(),n.rect(22,22,r-44,r-44),n.clip(),n.fillStyle=t.ok?`#004e48dd`:`#943018dd`;let e=t.constellation;for(let t=0;t<e.length;t+=2)n.beginPath(),n.arc(i+e[t]*a,i-e[t+1]*a,5.5,0,2*Math.PI),n.fill();n.restore()}n.fillStyle=`#243e33`,n.font=`bold 23px system-ui`,n.fillText(`Q`,i+6,24),n.fillText(`I`,r-18,i-4)}var f={queued:`Queued`,turnaround:`Waiting for radio turnaround`,busy:`Channel busy`,backoff:`Checking for a clear channel`,audio:`Preparing audio`,playing:`Transmitting`,sent:`Sent`,failed:`Transmission failed`,cancelled:`Cancelled`},p={[s.Join]:`Join request`,[s.Welcome]:`Welcome`,[s.Receipt]:`Receipt`,[s.RollCall]:`Roll call`,[s.Text]:`Text`,[s.CarrierProbe]:`Frequency check`,[s.CarrierEcho]:`Frequency reply`,[s.SpeedBlock]:`Speed block`,[s.SpeedRequest]:`Receipt request`,[s.SpeedReport]:`Speed receipt`,[s.TextReceipt]:`Text receipt`},m={queued:`Queue`,turnaround:`Turnaround`,busy:`Busy channel`,backoff:`Channel check`,audio:`Audio setup`};function h(e){return e<1e3?`${Math.round(e)} ms`:`${(e/1e3).toFixed(2)} s`}var g={guide:`<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>`,flag:`<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>`,join:`<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>`,signal:`<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>`,crew:`<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>`,message:`<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>`,log:`<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>`,send:`<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>`,tune:`<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>`,chevron:`<path d="m6 9 6 6 6-6"/>`,close:`<path d="m5 5 14 14M19 5 5 19"/>`,test:`<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>`};function _(e){return`<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${g[e]}</svg>`}var v=new TextEncoder,y=new Intl.DateTimeFormat(void 0,{hour:`numeric`,minute:`2-digit`,second:`2-digit`}),ee={sent:`Sent`,received:`Received`,system:`Station`,error:`Error`},b={off:`Mic off`,starting:`Opening mic`,listening:`Listening`,sending:`Transmitting`,paused:`Sound paused`};function x(e,t){e.textContent!==t&&(e.textContent=t)}function S(e,t,n){let r=document.createElement(e);return r.className=t,r.textContent=n,r}function C(e,t){let n=e.peers.find(e=>e.id===t);if(!n)return`the other phone`;let r=e.peers.filter(e=>e.name===n.name);return r.length>1?`${n.name} (${r.indexOf(n)+1})`:n.name}function te(e){return e.phase===`off`?`Host or join a table to start checking nearby phones.`:e.phase===`starting`?`Allow microphone access on this phone.`:e.phase===`paused`?`Resume sound on this phone, then check the link again.`:e.check===`waiting`?e.role===`host`?`Listening for crew replies…`:`Waiting for the host to reply…`:e.check===`timeout`?`No reply to this check. Match carriers, move the phones closer and try again.`:e.check===`confirmed`?`Two-way check confirmed with ${C(e,e.peer)}.`:e.role===`host`?`Ready for crew. Join this table from the other phones.`:`Check the link to find the host.`}function w(s){s.innerHTML=`
    <div class="station-shell">
      <header class="station-masthead">
        <div class="station-brand">
          <img src="${new URL(new URL(`station-mark-C8iwb2BQ.svg`,import.meta.url).href,``+import.meta.url).href}" class="station-mark" width="52" height="52" alt="">
          <h1>Sonar Link</h1>
        </div>
        <nav class="station-tools" aria-label="Table activities">
          <a class="guide-button" href="./?game=last-light">Play Last Light</a>
          <button class="guide-button" data-ui="open-guide" type="button" aria-haspopup="dialog">
            ${_(`guide`)}<span>Field guide</span>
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
                  ${_(`chevron`)}
                </div>
              </div>
              <div class="level-dial">
                <span id="station-level-label">Mic input</span>
                <div class="level-meter" data-ui="meter" role="meter" aria-labelledby="station-level-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                  <div class="level-bars" data-ui="bars" aria-hidden="true"></div>
                </div>
              </div>
            </div>
            <p id="carrier-hint" class="carrier-hint">Choose the same starting carrier on every phone. If a reply goes missing, the modem can try another frequency. Last Light saves your carrier and volume.</p>
            <p class="radio-form-error muted-warning" data-ui="muted" hidden>Transmit volume is muted. Raise it in Radio settings to send sound.</p>

            <div data-ui="setup">
              <label class="radio-label" for="station-name">Name</label>
              <input class="player-name-input" id="station-name" data-ui="name" type="text" autocomplete="nickname" spellcheck="false" placeholder="Use an automatic name" aria-describedby="station-name-error">
              <p id="station-name-error" data-ui="name-error" class="radio-form-error" hidden></p>
              <p class="radio-instruction">One person hosts. Everyone else joins. Allow microphone access when prompted.</p>
              <div class="radio-actions">
                <button data-ui="host" type="button" class="key key-amber">${_(`flag`)}<span>Host a table</span></button>
                <button data-ui="join" type="button" class="key key-paper">${_(`join`)}<span>Join a table</span></button>
              </div>
            </div>
            <div data-ui="active" hidden>
              <p class="operator-line" data-ui="operator"></p>
              <div class="radio-actions">
                <button data-ui="check" type="button" class="key key-amber">${_(`signal`)}<span data-ui="check-label">Check link</span></button>
                <button data-ui="resume-sound" type="button" class="key key-amber" hidden>Resume sound</button>
                <button data-ui="stop" type="button" class="key key-outline">Stop microphone</button>
              </div>
            </div>
            <p class="radio-alert" data-ui="error" role="alert" hidden></p>
            <details class="radio-settings">
              <summary>${_(`tune`)}<span>Radio settings</span>${_(`chevron`)}</summary>
              <div class="settings-body">
                <label class="range-label" for="station-volume">Transmit volume <output data-ui="volume-value" for="station-volume"></output></label>
                <input data-ui="volume" id="station-volume" type="range" min="0" max="100" step="1" aria-describedby="station-volume-hint">
                <p id="station-volume-hint" data-ui="volume-hint" class="setting-note"></p>
                <dl class="station-specs">
                  <div><dt>Audio context</dt><dd data-ui="sample-rate"></dd></div>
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
              ${_(`crew`)}<h2 id="station-roster-title">Table roster</h2>
              <span class="confirmed-count" data-ui="roster-count">0 confirmed</span>
            </div>
            <p class="link-report" data-ui="report" role="status"></p>
            <ul class="crew-list" data-ui="roster" aria-label="Phones confirmed this session" hidden></ul>
          </section>
          <section class="sheet-section" aria-labelledby="station-message-title">
            <div class="sheet-heading">${_(`message`)}<h2 id="station-message-title">Test message</h2></div>
            <form data-ui="message-form">
              <label class="visually-hidden" for="station-message">Test message</label>
              <div class="message-line">
                <input id="station-message" data-ui="draft" type="text" autocomplete="off" placeholder="Write a short message…" aria-describedby="station-message-hint station-message-error">
                <button type="submit" data-ui="send" class="send-key">${_(`send`)}<span>Send</span></button>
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
            <div class="sheet-heading">${_(`signal`)}<h2 id="station-diagnostics-title">Signal diagnostics</h2></div>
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
                <div><dt>Forward error correction</dt><dd>Rate ½ convolutional</dd></div>
                <div><dt>Low-confidence symbols</dt><dd data-ui="frame-erased">—</dd></div>
                <div><dt>Decoder passes</dt><dd data-ui="frame-passes">—</dd></div>
              </dl>
            </div>
            <p class="scope-legend">Dots show measured symbols. Crosses mark the ideal positions. Both axes span ±1.5.</p>
            <p class="channel-readout"><strong>Receiver now</strong> <span data-ui="rx-channel">Mic off</span></p>
            <details class="radio-settings"><summary>${_(`tune`)}<span>Microphone and decoder</span>${_(`chevron`)}</summary>
              <dl class="frame-stats">
                <div><dt>Microphone sample rate</dt><dd data-ui="mic-rate"></dd></div><div><dt>Input channels</dt><dd data-ui="mic-channels"></dd></div>
                <div><dt>Echo cancellation</dt><dd data-ui="mic-echo"></dd></div><div><dt>Noise suppression</dt><dd data-ui="mic-noise"></dd></div><div><dt>Automatic gain</dt><dd data-ui="mic-gain"></dd></div>
                <div><dt>Capture and decoding</dt><dd data-ui="mic-backend"></dd></div><div><dt>Peak decoder time</dt><dd data-ui="mic-work"></dd></div>
                <div><dt>Peak decoder backlog</dt><dd data-ui="mic-queue"></dd></div>
                <div><dt>Audio blocks dropped when full</dt><dd data-ui="mic-dropped"></dd></div>
              </dl></details>
            <p class="control-readout" data-ui="control-timing" hidden><strong>Link check</strong> <span data-ui="control-stage"></span></p>
          </section>
          <section class="sheet-section speed-section" aria-labelledby="station-speed-title">
            <div class="sheet-heading">${_(`send`)}<h2 id="station-speed-title">Link speed test</h2></div>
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
            <h3>Two-way frequency check</h3><p class="speed-explainer">Leave both phones in their seats. Each phone must hear the other on the same frequency. Each lane gets two tries at 300 baud.</p>
            <button type="button" data-ui="carrier-test" class="test-key">Check frequencies</button>
            <p data-ui="carrier-progress" role="status"></p><ol data-ui="carrier-results" class="station-carrier-results"></ol>
          </section>
          <section class="sheet-section log-section" aria-labelledby="station-log-title">
            <div class="sheet-heading">
              ${_(`log`)}<h2 id="station-log-title">Radio log</h2>
              <button type="button" data-ui="clear" class="clear-log" aria-label="Clear radio log">Clear</button>
            </div>
            <div class="empty-log" data-ui="empty-log"><p>Link checks and messages will appear here.</p></div>
            <ol class="radio-log" data-ui="entries" aria-label="Radio log, newest first" tabindex="0" hidden></ol>
            <p class="visually-hidden" data-ui="announcement" role="status"></p>
          </section>
          <section class="sheet-section self-test-section" aria-labelledby="station-test-title">
            <div class="sheet-heading">${_(`test`)}<h2 id="station-test-title">Local self-test</h2></div>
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
        <button data-ui="close-guide" type="button" aria-label="Close field guide" class="close-guide" autofocus>${_(`close`)}</button>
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
        <app-update></app-update>
        <p>Open Sonar Link online on every phone.</p>
        <dl class="install-steps">
          <div><dt>iPhone · Safari</dt><dd>Open <strong>Share</strong> from the toolbar or page menu. Tap <strong>Add to Home Screen</strong>. Turn on <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.</dd></div>
          <div><dt>Android · Chrome</dt><dd>Open the <strong>More</strong> menu. Choose <strong>Install app</strong> or <strong>Install and create shortcut</strong>, then <strong>Install</strong>. Older versions may show <strong>Add to Home screen</strong>.</dd></div>
        </dl>
        <p>Open the installed app once while online. Then switch to airplane mode, turn Wi-Fi off and reopen it from the home screen on each phone.</p>
        <details class="type-credits"><summary>Typeface licenses</summary><a data-ui="barlow-license" download="Barlow-Condensed-license.txt">Barlow Condensed</a> · <a data-ui="fugaz-license" download="Fugaz-One-license.txt">Fugaz One</a></details>
      </div>
    </dialog>`;let u=e=>s.querySelector(`[data-ui="${e}"]`);u(`barlow-license`).href=new URL(new URL(`barlow-condensed-license-DnoJEhbG.txt`,import.meta.url).href,``+import.meta.url).href,u(`fugaz-license`).href=new URL(new URL(`fugaz-one-license-CDHNhhbO.txt`,import.meta.url).href,``+import.meta.url).href;let g=u(`carrier`);for(let e of i)g.add(new Option(`${(e/1e3).toFixed(1)} kHz`,String(e)));let w=u(`bars`);for(let e=0;e<12;e++)w.append(document.createElement(`i`));let ne=u(`meter`),T=u(`name`),E=u(`draft`),D=u(`send`),O=u(`check`),k=u(`stop`),A=u(`host`),j=u(`join`),M=u(`volume`),re=u(`report`),ie=u(`roster`),ae=u(`entries`),N=u(`clear`),P=u(`guide`),F=u(`constellation`),I=u(`rx-channel`),L=u(`tx-stage`),oe=u(`tx-timing`),se=u(`tx-times`),ce=u(`tx-breakdown`),le=u(`control-timing`),ue=u(`control-stage`),R=u(`speed-peer`),z=u(`speed-start`),B=u(`speed-output`),V,H,U=!1,W,G=-1,K=``,q,J=-1;function de(e){if(e===H)return;H=e;let t=e?.result;d(F,t);let n=t?a[t.mode]:`PSK`;x(u(`scope-caption`),`${n} constellation`),F.dataset.mode=t?.mode??``;let r=t?.ok?`CRC passed`:t?.error===`header`?`Header failed`:t?.error===`coding`?`Compressed data invalid`:`CRC failed`,i=t?t.constellation.length/2:0,o=t?.payloadLen===void 0?``:` · ${t.payloadLen} B payload / ${t.wireBytes??t.payloadLen} B encoded · ${t.coding}`,s=e?.source===`microphone`?`Microphone`:`Silent self-test`,c=u(`frame-report`);c.dataset.source=e?.source??``,c.dataset.outcome=t?t.ok?`passed`:`failed`:``,x(u(`frame-summary`),e?`${s} · ${r}${o} · ${t?.baud} baud · ${i} symbols · ${(e.carrierHz/1e3).toFixed(1)} kHz · ${y.format(e.time)}`:`Waiting for a microphone frame or a silent self-test.`),F.setAttribute(`aria-label`,e?`${s} ${n} constellation, ${i} equalized symbols, ${r}`:`I and Q symbol plot awaiting a frame`),x(u(`frame-snr`),t?`${t.snrDb.toFixed(1)} dB`:`—`),x(u(`frame-corr`),t?t.corr.toFixed(2):`—`),x(u(`frame-offset`),t?`${t.freqOffsetHz.toFixed(1)} Hz`:`—`),x(u(`frame-drift`),t?`${Math.round(t.timingDriftPpm)} ppm`:`—`),x(u(`frame-erased`),t?`${t.erasedSymbols} of ${i}`:`—`),x(u(`frame-passes`),t?.decodingPasses===2?t.ok?`2 · recovered`:`2 · CRC failed`:t?.decodingPasses===1?`1`:`—`)}function et(){let e=V.controlTiming;if(le.hidden=!e,e){let t=e.attempt>1?` · Try ${e.attempt}`:``,n=e.startedAt===null?``:` · ${h(e.startedAt-e.requestedAt)} to playback`;x(ue,`${p[e.signal]}${t} · ${f[e.stage]}${n}`)}let n=V.messageTiming;if(oe.hidden=!n,!n)return;L.dataset.stage=n.stage,x(L,f[n.stage]);let r=n.stage===`failed`||n.stage===`cancelled`,i=r?n.stageSince:performance.now(),a=h((n.startedAt??i)-n.requestedAt),o=n.startedAt===null?`Wait ${a} · Estimated airtime ${h(n.airtimeMs)}`:`${a} to playback · ${h(n.airtimeMs)} airtime`;x(se,o+(n.carrierHz?` · `+(n.carrierHz/1e3).toFixed(1)+` kHz`:``)),x(ce,n.startedAt!==null||r?function(e){return Object.keys(m).filter(t=>e.waits[t]>=5).map(t=>`${m[t]} ${h(e.waits[t])}`).join(` · `)}(n):``);let s=V.delivery,c=C(V,s?.peer),l=s?s.stage===`confirmed`?`Confirmed by ${c}`:s.stage===`waiting`?`Awaiting ${c}’s receipt`:s.stage===`unconfirmed`?`Delivery unknown`:s.stage===`failed`?`Transmission stopped`:`Sending to ${c}`:`Compatibility mode`;x(u(`text-delivery`),`${t(n.mode)} · ${l}${s&&s.attempt>1?` · Try ${s.attempt}`:``}`),u(`text-delivery`).dataset.stage=s?.stage??`legacy`}function Y(){let e=l.workload();x(u(`mic-work`),e?`${e.peakWorkMs.toFixed(1)} ms per ${e.blockMs.toFixed(1)} ms of audio`:`—`),x(u(`mic-queue`),e?`${Math.round(e.peakQueueMs)} ms`:`—`),x(u(`mic-dropped`),e?String(e.dropped):`—`);let t=V.phase===`listening`&&!document.hidden,n=t?l.receiver():null;if(n){let e=n.state===`search`?n.busy?`Channel busy`:`Searching`:`Reading ${n.state}`,t=n.aboveFloorDb===null?`Below measurement floor`:`${n.aboveFloorDb.toFixed(1)} dB vs. noise floor`;x(I,`${e} · ${t} · Peak correlation ${n.peak.toFixed(2)}`)}else x(I,V.phase===`sending`?`Paused during transmission`:b[V.phase]);et();let r=t?l.level():0,i=r>0?Math.min(1,Math.max(0,(20*Math.log10(r)+60)/60)):0,a=Math.round(i*w.childElementCount);G!==a&&(G=a,Array.from(w.children).forEach((e,t)=>e.classList.toggle(`lit`,t<a)),ne.setAttribute(`aria-valuenow`,String(Math.round(i*100))))}function X(){V.phase===`listening`&&!document.hidden?W===void 0&&(W=window.setInterval(Y,120)):(window.clearInterval(W),W=void 0),Y()}function tt(){let t=e(T.value),n=!t;T.setAttribute(`aria-invalid`,String(!n));let r=u(`name-error`);return r.hidden=n,x(r,t),n}function Z(){let e=v.encode(E.value.trim()).length,t=120-e,n=t>=0,r=u(`message-error`);r.hidden=n,E.setAttribute(`aria-invalid`,String(!n)),x(r,n?``:`Shorten the message by ${-t} ${t===-1?`byte`:`bytes`}.`),x(u(`byte-count`),`${e}/120 bytes`),D.disabled=V.phase!==`listening`||V.peers.length===0||V.volume===0||U||!n||e===0||Q(V)||V.carriers?.state===`running`}function Q(e){return!!e.speed&&e.speed.endedAt===null}function $(e){let n=e.speed,i=Q(e),a=e.carriers?.state===`running`,s=e.phase!==`listening`||!e.peers.length||e.volume===0||i||U||e.check===`waiting`;z.disabled=s||a,R.disabled=!e.peers.length||i||a;let l=u(`carrier-test`);l.disabled=!a&&s,x(l,a?`Stop frequency check`:`Check frequencies`);let d=e.carriers;x(u(`carrier-progress`),d?(a?`Checking `+(d.rows.find(e=>e.channel===d.current).hz/1e3).toFixed(1)+` kHz`:d.state===`complete`?`Check complete`:`Check stopped`)+` · `+C(e,d.peer):``);let f=d?c(d.rows):[];u(`carrier-results`).replaceChildren(...f.map(e=>S(`li`,``,`${(e.hz/1e3).toFixed(1)} kHz · ${e.times.length}/${e.sent} round trips${e.times.length?` · `+h(e.times.reduce((e,t)=>e+t,0)/e.times.length)+` average`:e.sent===2?` · No reply`:``}`)));let p=e.peers.find(e=>e.id===Number(R.value)),m=i&&n?n.mode:p?.mode;if(x(u(`speed-limit`),m?`${m===`legacy`?`Compatibility`:`Auto`} · ${t(m)} ${i?`in test`:`next`} · ${o(m)*r[m]} raw bit/s`:`Automatic · 75–600 baud · 75–1,800 raw bit/s`),u(`speed-limit`).dataset.mode=m??``,B.hidden=!n,B.dataset.stage=n?.stage??``,!n)return;let g=C(e,n.peer),_,v;if(n.stage===`complete`||n.stage===`partial`){let e=n.confirmed*64,r=n.endedAt-n.startedAt,i=e*1e3/Math.max(1,r);_=`${n.stage===`partial`?`≥ `:``}${Math.round(i*8)} bit/s · ${i.toFixed(1)} B/s`,v=`${g} confirmed ${n.confirmed}/3 blocks (${e} B) in ${h(r)}, including receipts. Profiles ${n.transmissions.map(e=>t(e.mode)+(e.carrierHz?` at `+(e.carrierHz/1e3).toFixed(1)+` kHz`:``)).join(` → `)}.`,n.stage===`partial`&&(v+=` The final receipt was missed. Other blocks may have arrived.`)}else n.stage===`sending`?(_=`Sending test blocks`,v=`${n.sent}/3 sent to ${g}.`):n.stage===`block-ack`?(_=`Waiting for block receipt`,v=`${t(n.mode)} · Block ${n.sent}/3 · Try ${n.attempt}`):n.stage===`report`?(_=`Waiting for receipt`,v=`Request ${n.attempt} of 2 · ${g}`):(_=n.stage===`unconfirmed`?`Delivery unknown`:`Test stopped`,v=n.stage===`unconfirmed`?`No receipt from ${g}. Check that both phones have the update and retry.`:`${n.sent}/3 blocks sent.`);x(u(`speed-rate`),_),x(u(`speed-detail`),v)}function nt(e){x(re,te(e)),re.dataset.check=e.check;let t=JSON.stringify([e.role,e.peers]);if(t===K)return;K=t;let n=R.value;R.replaceChildren(...e.peers.length?e.peers.map(t=>new Option(C(e,t.id),String(t.id))):[new Option(`Confirm a phone first`,``)]),e.peers.some(e=>e.id===Number(n))&&(R.value=n);let r=u(`roster-count`);r.dataset.confirmed=String(e.peers.length>0),x(r,`${e.peers.length} confirmed`),ie.replaceChildren(...e.peers.map(t=>{let n=document.createElement(`li`),r=S(`span`,`peer-name`,C(e,t.id));return r.dir=`auto`,n.append(r,S(`span`,`peer-kind`,e.role===`crew`?`Host`:`Crew`)),n})),ie.hidden=e.peers.length===0}function rt(e){let t=e.entries[0];if(q===t?.id&&J===e.entries.length)return;let n=J>=0;q=t?.id,J=e.entries.length,N.disabled=!t,ae.hidden=!t,u(`empty-log`).hidden=!!t,ae.replaceChildren(...e.entries.map(e=>{let t=document.createElement(`li`),n=document.createElement(`time`),r=new Date(e.time);Number.isFinite(r.getTime())&&(n.dateTime=r.toISOString(),n.textContent=y.format(r));let i=S(`span`,`log-kind`,ee[e.kind]),a=S(`p`,`log-text`,e.text);return a.dir=`auto`,t.dataset.kind=e.kind,t.append(i,n,a),t})),t?.kind===`received`&&n&&x(u(`announcement`),`Received. ${t.text}`)}let it=l.subscribe(function(e){(!V||e.phase===`off`&&e.name!==V.name&&document.activeElement!==T)&&(T.value=e.name),V=e;let t=e.phase===`listening`||e.phase===`sending`,n=e.phase===`starting`||e.phase===`sending`;u(`setup`).hidden=e.phase!==`off`,u(`active`).hidden=e.phase===`off`,u(`phase`).dataset.phase=e.phase,x(u(`phase-text`),b[e.phase]);let r=e.role===`host`?`Hosting as ${e.name}`:`Joined as ${e.name}`;x(u(`operator`),e.phase===`starting`?`Waiting for microphone permission…`:r),A.disabled=j.disabled=T.disabled=e.phase===`starting`,O.hidden=e.phase===`starting`||e.phase===`paused`,u(`resume-sound`).hidden=e.phase!==`paused`,O.disabled=e.phase!==`listening`||e.check===`waiting`||e.volume===0||Q(e)||e.carriers?.state===`running`,x(k,e.phase===`starting`?`Cancel request`:`Stop microphone`),x(u(`check-label`),e.check===`waiting`?`Awaiting reply…`:e.role===`host`?`Check crew links`:`Check host link`),g.value=String(e.carrierHz),g.disabled=n||e.check===`waiting`||e.carriers?.state===`running`,M.value=String(Math.round(e.volume*100)),M.disabled=n,x(u(`volume-value`),`${M.value}%`),u(`muted`).hidden=e.volume!==0,x(u(`volume-hint`),e.volume===0?`Transmitter muted. Raise the volume to send sound.`:`Adjust gradually with the phones on the table.`);let i=t?e.peers.length===0?`Confirm a phone before sending.`:`The delivery receipt identifies the phone that heard your message.`:`Host or join a table to send.`;x(u(`message-hint`),i),x(u(`sample-rate`),e.sampleRate?`${e.sampleRate/1e3} kHz`:`Mic off`);let a=e.sampleRate?`Unreported`:`Mic off`,o=e=>e===void 0?a:typeof e==`string`?e:e?`On`:`Off`;x(u(`mic-rate`),e.mic?.sampleRate?e.mic.sampleRate/1e3+` kHz`:a),x(u(`mic-channels`),e.mic?.channelCount?.toString()??a),x(u(`mic-echo`),o(e.mic?.echoCancellation)),x(u(`mic-noise`),o(e.mic?.noiseSuppression)),x(u(`mic-gain`),o(e.mic?.autoGainControl)),x(u(`mic-backend`),e.backend?e.backend+` → Web Worker`:`Mic off`),x(u(`baud`),e.frame?e.frame.result.baud+` baud received`:`Auto · 75 / 150 / 300 / 600 baud`),x(u(`sent`),String(e.sent)),x(u(`received`),String(e.received)),x(u(`failed`),String(e.failed)),function(e){let t=u(`error`);t.hidden=!e,x(t,e||``)}(e.error),Z(),nt(e),$(e),rt(e),de(e.frame),X()}),at=()=>l.refreshPreferences();window.addEventListener(`storage`,at),document.addEventListener(`visibilitychange`,X),T.addEventListener(`input`,()=>{tt()&&n(T.value)}),E.addEventListener(`input`,Z),g.addEventListener(`change`,()=>l.configure({carrierHz:Number(g.value)})),M.addEventListener(`input`,()=>l.configure({volume:Number(M.value)/100}));async function ot(e){tt()?await l.start(e,T.value.trim())&&(O.disabled?k:O).focus({preventScroll:!0}):T.focus()}A.onclick=()=>{ot(`host`)},j.onclick=()=>{ot(`crew`)},O.onclick=()=>{l.checkLink()},u(`resume-sound`).onclick=()=>{l.resumeSound()},u(`carrier-test`).onclick=()=>{V.carriers?.state===`running`?l.cancelCarrierCheck():R.value&&l.testCarriers(Number(R.value))},R.onchange=()=>$(V),z.onclick=()=>{R.value&&l.testSpeed(Number(R.value))},k.onclick=async()=>{await l.stop(),A.focus({preventScroll:!0})},N.onclick=()=>l.clearLog(),u(`test`).onclick=()=>{let e=u(`test-result`),t=l.selfTest();e.hidden=!1,e.dataset.passed=String(t),x(e,t?`Passed. This phone decoded its own test signal.`:`Failed. This phone could not decode its own test signal.`)},u(`message-form`).onsubmit=async e=>{if(e.preventDefault(),D.disabled)return;let t=E.value;U=!0,Z();try{await l.sendText(t.trim())&&E.value===t&&(E.value=``)}finally{U=!1,Z(),$(V)}};let st=u(`open-guide`);return st.onclick=()=>P.showModal(),u(`close-guide`).onclick=()=>P.close(),P.addEventListener(`close`,()=>st.focus({preventScroll:!0})),()=>{it(),window.removeEventListener(`storage`,at),window.clearInterval(W),document.removeEventListener(`visibilitychange`,X),P.open&&P.close(),s.replaceChildren()}}export{w as mountStation};