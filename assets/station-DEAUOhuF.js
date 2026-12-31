import{Ft as e,Gt as t,Ht as n,Mt as r,Nt as i,Xt as a,Y as o,kt as s}from"./index--uMcupfS.js";import{n as c,r as l,station as u}from"./station-q1G3ixel.js";function d(e,t){let n=e.getContext(`2d`);if(!n)return;let r=e.width,i=r/2,a=(i-22)/1.5;n.clearRect(0,0,r,r),n.lineWidth=1.5;for(let e of[-1,-.5,0,.5,1]){let t=i+e*a;n.strokeStyle=e===0?`#536e61`:`#bcc8a9`,n.beginPath(),n.moveTo(t,22),n.lineTo(t,r-22),n.moveTo(22,t),n.lineTo(r-22,t),n.stroke()}n.strokeStyle=`#263d37`,n.lineWidth=2;for(let[e,r]of o[t?.mode??`qpsk`]){let t=i+e*a,o=i-r*a;n.beginPath(),n.moveTo(t-13,o),n.lineTo(t-6,o),n.moveTo(t+6,o),n.lineTo(t+13,o),n.moveTo(t,o-13),n.lineTo(t,o-6),n.moveTo(t,o+6),n.lineTo(t,o+13),n.stroke()}if(t){n.save(),n.beginPath(),n.rect(22,22,r-44,r-44),n.clip(),n.fillStyle=t.ok?`#004e48dd`:`#943018dd`;let e=t.constellation;for(let t=0;t<e.length;t+=2)n.beginPath(),n.arc(i+e[t]*a,i-e[t+1]*a,5.5,0,2*Math.PI),n.fill();n.restore()}n.fillStyle=`#243e33`,n.font=`bold 23px system-ui`,n.fillText(`Q`,i+6,24),n.fillText(`I`,r-18,i-4)}var f={queued:`Queued`,turnaround:`Waiting for radio turnaround`,busy:`Channel busy`,backoff:`Checking for a clear channel`,audio:`Preparing audio`,playing:`Transmitting`,sent:`Sent`,failed:`Transmission failed`,cancelled:`Cancelled`},p={[c.Join]:`Join request`,[c.Welcome]:`Welcome`,[c.Receipt]:`Receipt`,[c.RollCall]:`Roll call`,[c.Text]:`Text`,[c.CarrierProbe]:`Frequency check`,[c.CarrierEcho]:`Frequency reply`,[c.SpeedBlock]:`Speed block`,[c.SpeedRequest]:`Receipt request`,[c.SpeedReport]:`Speed receipt`,[c.TextReceipt]:`Text receipt`},m={queued:`Queue`,turnaround:`Turnaround`,busy:`Busy channel`,backoff:`Channel check`,audio:`Audio setup`};function h(e){return e<1e3?`${Math.round(e)} ms`:`${(e/1e3).toFixed(2)} s`}var g={guide:`<path d="M3 5c3.4-1 6.1-.5 9 1.6C14.9 4.5 17.6 4 21 5v13.7c-3.2-.8-6-.2-9 1.6-3-1.8-5.8-2.4-9-1.6zM12 6.6v13.7"/>`,flag:`<path d="M5 21V4m.5 1c4.5-3.3 8.5 3.3 14-.5l-1.9 4.1 2 3.8c-5.6 2.9-9.5-3.6-14 .1"/>`,join:`<path d="M12 4h7.5v16H12M3 12h12m-5-5 5 5-5 5"/>`,signal:`<circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9m9-9a6.4 6.4 0 0 1 0 9M4 4a11.4 11.4 0 0 0 0 16M20 4a11.4 11.4 0 0 1 0 16"/>`,crew:`<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m.5-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 4.8V20"/>`,message:`<path d="M3 4.5h18v12H10l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>`,log:`<rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M3 7h4m-4 5h4m-4 5h4m3-10h6m-6 4h6"/>`,send:`<path d="m3 10 18-7-6.3 18-3.6-7.9L3 10Zm8.1 3.1L21 3"/>`,tune:`<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>`,chevron:`<path d="m6 9 6 6 6-6"/>`,close:`<path d="m5 5 14 14M19 5 5 19"/>`,test:`<path d="M8 3v5m8-5v5M6 8h12v2a6 6 0 0 1-6 6v3c0 1.5-1 2-2.5 2H6"/>`};function _(e){return`<svg class="station-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${g[e]}</svg>`}var v=new TextEncoder,ee=new Intl.DateTimeFormat(void 0,{hour:`numeric`,minute:`2-digit`,second:`2-digit`}),te={sent:`Sent`,received:`Received`,system:`Station`,error:`Error`},y={off:`Mic off`,starting:`Opening mic`,listening:`Listening`,sending:`Transmitting`,paused:`Sound paused`};function b(e,t){e.textContent!==t&&(e.textContent=t)}function x(e,t,n){let r=document.createElement(e);return r.className=t,r.textContent=n,r}function S(e,t){let n=e.peers.find(e=>e.id===t);if(!n)return`the other phone`;let r=e.peers.filter(e=>e.name===n.name);return r.length>1?`${n.name} (${r.indexOf(n)+1})`:n.name}function ne(e){return e.phase===`off`?`Host or join a sound test to start checking nearby phones.`:e.phase===`starting`?`Allow microphone access on this phone.`:e.phase===`paused`?`Resume sound on this phone, then check the link again.`:e.check===`waiting`?e.role===`host`?`Listening for crew replies…`:`Waiting for the host to reply…`:e.check===`timeout`?`No reply to this check. Match carriers, move the phones closer and try again.`:e.check===`confirmed`?`Two-way check confirmed with ${S(e,e.peer)}.`:e.role===`host`?`Ready for crew. Join this table from the other phones.`:`Check the link to find the host.`}function C(o){o.innerHTML=`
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
            <label class="radio-label"><input type="checkbox" data-ui="ofdm"> Try clipped OFDM (experimental)</label>
            <p class="carrier-hint" data-ui="ofdm-hint" hidden>May be audible. Used for pairing, self-test and speed tests at 18.5 kHz. Retries use PSK.</p>
            <p class="radio-form-error muted-warning" data-ui="muted" hidden>Transmit volume is muted. Raise it in Radio settings to send sound.</p>

            <div data-ui="setup">
              <label class="radio-label" for="station-name">Name</label>
              <input class="player-name-input" id="station-name" data-ui="name" type="text" autocomplete="nickname" spellcheck="false" placeholder="Use an automatic name" aria-describedby="station-name-error">
              <p id="station-name-error" data-ui="name-error" class="radio-form-error" hidden></p>
              <p class="radio-instruction">One person hosts. Everyone else joins. Allow microphone access when prompted. This only checks sound: phones pair for a game in the Wi-Fi lobby on the <a href="./">Games page</a>.</p>
              <div class="radio-actions">
                <button data-ui="host" type="button" class="key key-amber">${_(`flag`)}<span>Host sound test</span></button>
                <button data-ui="join" type="button" class="key key-paper">${_(`join`)}<span>Join sound test</span></button>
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
          <li>Set each phone to the same carrier. Choose <strong>Host sound test</strong> on one phone and <strong>Join sound test</strong> on the others. Allow microphone access and keep Sonar Link open.</li>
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
    </dialog>`;let c=e=>o.querySelector(`[data-ui="${e}"]`);c(`barlow-license`).href=new URL(new URL(`barlow-condensed-license-DnoJEhbG.txt`,import.meta.url).href,``+import.meta.url).href,c(`fugaz-license`).href=new URL(new URL(`fugaz-one-license-CDHNhhbO.txt`,import.meta.url).href,``+import.meta.url).href;let g=c(`carrier`);for(let e of i)g.add(new Option(`${(e/1e3).toFixed(1)} kHz`,String(e)));let C=c(`bars`);for(let e=0;e<12;e++)C.append(document.createElement(`i`));let re=c(`meter`),w=c(`name`),T=c(`draft`),E=c(`send`),D=c(`check`),O=c(`stop`),k=c(`host`),A=c(`join`),j=c(`volume`),M=c(`ofdm`),N=c(`report`),ie=c(`roster`),ae=c(`entries`),oe=c(`clear`),P=c(`guide`),F=c(`constellation`),I=c(`rx-channel`),L=c(`tx-stage`),se=c(`tx-timing`),ce=c(`tx-times`),le=c(`tx-breakdown`),ue=c(`control-timing`),de=c(`control-stage`),R=c(`speed-peer`),z=c(`speed-start`),B=c(`speed-output`),V,H,U=!1,W,G=-1,K=``,q,J=-1;function et(t){if(t===H)return;H=t;let n=t?.result;d(F,n);let r=n?e[n.mode]:`PSK`;b(c(`scope-caption`),`${r} constellation`),F.dataset.mode=n?.mode??``;let i=n?.ok?`CRC passed`:n?.error===`header`?`Header failed`:n?.error===`coding`?`Compressed data invalid`:`CRC failed`,a=n?n.constellation.length/2:0,o=n?.payloadLen===void 0?``:` · ${n.payloadLen} B payload / ${n.wireBytes??n.payloadLen} B encoded · ${n.coding}`,s=t?.source===`microphone`?`Microphone`:`Silent self-test`,l=c(`frame-report`);l.dataset.source=t?.source??``,l.dataset.outcome=n?n.ok?`passed`:`failed`:``,b(c(`frame-summary`),t?`${s} · ${i}${o} · ${n?.baud} baud · ${a} symbols · ${(t.carrierHz/1e3).toFixed(1)} kHz · ${ee.format(t.time)}`:`Waiting for a microphone frame or a silent self-test.`),F.setAttribute(`aria-label`,t?`${s} ${r} constellation, ${a} equalized symbols, ${i}`:`I and Q symbol plot awaiting a frame`),b(c(`frame-snr`),n?`${n.snrDb.toFixed(1)} dB`:`—`),b(c(`frame-corr`),n?n.corr.toFixed(2):`—`),b(c(`frame-offset`),n?`${n.freqOffsetHz.toFixed(1)} Hz`:`—`),b(c(`frame-drift`),n?`${Math.round(n.timingDriftPpm)} ppm`:`—`),b(c(`frame-erased`),n?`${n.erasedSymbols} of ${a}`:`—`),b(c(`frame-passes`),n?.decodingPasses===2?n.ok?`2 · recovered`:`2 · CRC failed`:n?.decodingPasses===1?`1`:`—`)}function tt(){let e=V.controlTiming;if(ue.hidden=!e,e){let t=e.attempt>1?` · Try ${e.attempt}`:``,n=e.startedAt===null?``:` · ${h(e.startedAt-e.requestedAt)} to playback`;b(de,`${p[e.signal]}${t} · ${f[e.stage]}${n}`)}let n=V.messageTiming;if(se.hidden=!n,!n)return;L.dataset.stage=n.stage,b(L,f[n.stage]);let r=n.stage===`failed`||n.stage===`cancelled`,i=r?n.stageSince:performance.now(),a=h((n.startedAt??i)-n.requestedAt),o=n.startedAt===null?`Wait ${a} · Estimated airtime ${h(n.airtimeMs)}`:`${a} to playback · ${h(n.airtimeMs)} airtime`;b(ce,o+(n.carrierHz?` · `+(n.carrierHz/1e3).toFixed(1)+` kHz`:``)),b(le,n.startedAt!==null||r?function(e){return Object.keys(m).filter(t=>e.waits[t]>=5).map(t=>`${m[t]} ${h(e.waits[t])}`).join(` · `)}(n):``);let s=V.delivery,l=S(V,s?.peer),u=s?s.stage===`confirmed`?`Confirmed by ${l}`:s.stage===`waiting`?`Awaiting ${l}’s receipt`:s.stage===`unconfirmed`?`Delivery unknown`:s.stage===`failed`?`Transmission stopped`:`Sending to ${l}`:`Compatibility mode`;b(c(`text-delivery`),`${t(n.mode)} · ${u}${s&&s.attempt>1?` · Try ${s.attempt}`:``}`),c(`text-delivery`).dataset.stage=s?.stage??`legacy`}function Y(){let e=u.workload();b(c(`mic-work`),e?`${e.peakWorkMs.toFixed(1)} ms per ${e.blockMs.toFixed(1)} ms of audio`:`—`),b(c(`mic-queue`),e?`${Math.round(e.peakQueueMs)} ms`:`—`),b(c(`mic-dropped`),e?String(e.dropped):`—`);let t=V.phase===`listening`&&!document.hidden,n=t?u.receiver():null;if(n){let e=n.state===`search`?n.busy?`Channel busy`:`Searching`:`Reading ${n.state}`,t=n.aboveFloorDb===null?`Below measurement floor`:`${n.aboveFloorDb.toFixed(1)} dB vs. noise floor`;b(I,`${e} · ${t} · Peak correlation ${n.peak.toFixed(2)}`)}else b(I,V.phase===`sending`?`Paused during transmission`:y[V.phase]);tt();let r=t?u.level():0,i=r>0?Math.min(1,Math.max(0,(20*Math.log10(r)+60)/60)):0,a=Math.round(i*C.childElementCount);G!==a&&(G=a,Array.from(C.children).forEach((e,t)=>e.classList.toggle(`lit`,t<a)),re.setAttribute(`aria-valuenow`,String(Math.round(i*100))))}function X(){V.phase===`listening`&&!document.hidden?W===void 0&&(W=window.setInterval(Y,120)):(window.clearInterval(W),W=void 0),Y()}function nt(){let e=a(w.value),t=!e;w.setAttribute(`aria-invalid`,String(!t));let n=c(`name-error`);return n.hidden=t,b(n,e),t}function Z(){let e=v.encode(T.value.trim()).length,t=120-e,n=t>=0,r=c(`message-error`);r.hidden=n,T.setAttribute(`aria-invalid`,String(!n)),b(r,n?``:`Shorten the message by ${-t} ${t===-1?`byte`:`bytes`}.`),b(c(`byte-count`),`${e}/120 bytes`),E.disabled=V.phase!==`listening`||V.peers.length===0||V.volume===0||U||!n||e===0||Q(V)||V.carriers?.state===`running`}function Q(e){return!!e.speed&&e.speed.endedAt===null}function $(e){let i=e.speed,a=Q(e),o=e.carriers?.state===`running`,s=e.phase!==`listening`||!e.peers.length||e.volume===0||a||U||e.check===`waiting`;z.disabled=s||o,R.disabled=!e.peers.length||a||o;let u=c(`carrier-test`);u.disabled=!o&&s,b(u,o?`Stop frequency check`:`Check frequencies`);let d=e.carriers;b(c(`carrier-progress`),d?(o?`Checking `+(d.rows.find(e=>e.channel===d.current).hz/1e3).toFixed(1)+` kHz`:d.state===`complete`?`Check complete`:`Check stopped`)+` · `+S(e,d.peer):``);let f=d?l(d.rows):[];c(`carrier-results`).replaceChildren(...f.map(e=>x(`li`,``,`${(e.hz/1e3).toFixed(1)} kHz · ${e.times.length}/${e.sent} round trips${e.times.length?` · `+h(e.times.reduce((e,t)=>e+t,0)/e.times.length)+` average`:e.sent===2?` · No reply`:``}`)));let p=e.peers.find(e=>e.id===Number(R.value)),m=a&&i?i.mode:p?.mode;if(b(c(`speed-limit`),m?`${m===`legacy`?`Compatibility`:`Auto`} · ${t(m)} ${a?`in test`:`next`} · ${n(m)*r[m]} raw bit/s`:`Automatic · 75–600 baud · 75–1,800 raw bit/s`),c(`speed-limit`).dataset.mode=m??``,B.hidden=!i,B.dataset.stage=i?.stage??``,!i)return;let g=S(e,i.peer),_,v;if(i.stage===`complete`||i.stage===`partial`){let e=i.confirmed*64,n=i.endedAt-i.startedAt,r=e*1e3/Math.max(1,n);_=`${i.stage===`partial`?`≥ `:``}${Math.round(r*8)} bit/s · ${r.toFixed(1)} B/s`,v=`${g} confirmed ${i.confirmed}/3 blocks (${e} B) in ${h(n)}, including receipts. Profiles ${i.transmissions.map(e=>t(e.mode)+(e.carrierHz?` at `+(e.carrierHz/1e3).toFixed(1)+` kHz`:``)).join(` → `)}.`,i.stage===`partial`&&(v+=` The final receipt was missed. Other blocks may have arrived.`)}else i.stage===`sending`?(_=`Sending test blocks`,v=`${i.sent}/3 sent to ${g}.`):i.stage===`block-ack`?(_=`Waiting for block receipt`,v=`${t(i.mode)} · Block ${i.sent}/3 · Try ${i.attempt}`):i.stage===`report`?(_=`Waiting for receipt`,v=`Request ${i.attempt} of 2 · ${g}`):(_=i.stage===`unconfirmed`?`Delivery unknown`:`Test stopped`,v=i.stage===`unconfirmed`?`No receipt from ${g}. Check that both phones have the update and retry.`:`${i.sent}/3 blocks sent.`);b(c(`speed-rate`),_),b(c(`speed-detail`),v)}function rt(e){b(N,ne(e)),N.dataset.check=e.check;let t=JSON.stringify([e.role,e.peers]);if(t===K)return;K=t;let n=R.value;R.replaceChildren(...e.peers.length?e.peers.map(t=>new Option(S(e,t.id),String(t.id))):[new Option(`Confirm a phone first`,``)]),e.peers.some(e=>e.id===Number(n))&&(R.value=n);let r=c(`roster-count`);r.dataset.confirmed=String(e.peers.length>0),b(r,`${e.peers.length} confirmed`),ie.replaceChildren(...e.peers.map(t=>{let n=document.createElement(`li`),r=x(`span`,`peer-name`,S(e,t.id));return r.dir=`auto`,n.append(r,x(`span`,`peer-kind`,e.role===`crew`?`Host`:`Crew`)),n})),ie.hidden=e.peers.length===0}function it(e){let t=e.entries[0];if(q===t?.id&&J===e.entries.length)return;let n=J>=0;q=t?.id,J=e.entries.length,oe.disabled=!t,ae.hidden=!t,c(`empty-log`).hidden=!!t,ae.replaceChildren(...e.entries.map(e=>{let t=document.createElement(`li`),n=document.createElement(`time`),r=new Date(e.time);Number.isFinite(r.getTime())&&(n.dateTime=r.toISOString(),n.textContent=ee.format(r));let i=x(`span`,`log-kind`,te[e.kind]),a=x(`p`,`log-text`,e.text);return a.dir=`auto`,t.dataset.kind=e.kind,t.append(i,n,a),t})),t?.kind===`received`&&n&&b(c(`announcement`),`Received. ${t.text}`)}let at=u.subscribe(function(e){(!V||e.phase===`off`&&e.name!==V.name&&document.activeElement!==w)&&(w.value=e.name),V=e;let t=e.phase===`listening`||e.phase===`sending`,n=e.phase===`starting`||e.phase===`sending`;c(`setup`).hidden=e.phase!==`off`,c(`active`).hidden=e.phase===`off`,c(`phase`).dataset.phase=e.phase,b(c(`phase-text`),y[e.phase]);let r=e.role===`host`?`Hosting as ${e.name}`:`Joined as ${e.name}`;b(c(`operator`),e.phase===`starting`?`Waiting for microphone permission…`:r),k.disabled=A.disabled=w.disabled=e.phase===`starting`,D.hidden=e.phase===`starting`||e.phase===`paused`,c(`resume-sound`).hidden=e.phase!==`paused`,D.disabled=e.phase!==`listening`||e.check===`waiting`||e.volume===0||Q(e)||e.carriers?.state===`running`,b(O,e.phase===`starting`?`Cancel request`:`Stop microphone`),b(c(`check-label`),e.check===`waiting`?`Awaiting reply…`:e.role===`host`?`Check crew links`:`Check host link`),g.value=String(e.carrierHz),g.disabled=n||e.check===`waiting`||e.carriers?.state===`running`,M.checked=e.ofdm,M.disabled=n||Q(e),c(`ofdm-hint`).hidden=!e.ofdm,j.value=String(Math.round(e.volume*100)),j.disabled=n,b(c(`volume-value`),`${j.value}%`),c(`muted`).hidden=e.volume!==0,b(c(`volume-hint`),e.volume===0?`Transmitter muted. Raise the volume to send sound.`:`Adjust gradually with the phones on the table.`);let i=t?e.peers.length===0?`Confirm a phone before sending.`:`The delivery receipt identifies the phone that heard your message.`:`Host or join a sound test to send.`;b(c(`message-hint`),i),b(c(`sample-rate`),e.sampleRate?`${e.sampleRate/1e3} kHz`:`Mic off`);let a=e.sampleRate?`Unreported`:`Mic off`,o=e=>e===void 0?a:typeof e==`string`?e:e?`On`:`Off`;b(c(`mic-rate`),e.mic?.sampleRate?e.mic.sampleRate/1e3+` kHz`:a),b(c(`mic-channels`),e.mic?.channelCount?.toString()??a),b(c(`mic-echo`),o(e.mic?.echoCancellation)),b(c(`mic-noise`),o(e.mic?.noiseSuppression)),b(c(`mic-gain`),o(e.mic?.autoGainControl)),b(c(`mic-backend`),e.backend?e.backend+` → Web Worker`:`Mic off`),b(c(`baud`),e.frame?e.frame.result.baud+` baud received`:`Auto · 75 / 150 / 300 / 600 baud`),b(c(`sent`),String(e.sent)),b(c(`received`),String(e.received)),b(c(`failed`),String(e.failed)),function(e){let t=c(`error`);t.hidden=!e,b(t,e||``)}(e.error),Z(),rt(e),$(e),it(e),et(e.frame),X()}),ot=()=>u.refreshPreferences();window.addEventListener(`storage`,ot),document.addEventListener(`visibilitychange`,X),w.addEventListener(`input`,()=>{nt()&&s(w.value)}),T.addEventListener(`input`,Z),g.addEventListener(`change`,()=>u.configure({carrierHz:Number(g.value)})),M.addEventListener(`change`,()=>u.configure({ofdm:M.checked})),j.addEventListener(`input`,()=>u.configure({volume:Number(j.value)/100}));async function st(e){nt()?await u.start(e,w.value.trim())&&(D.disabled?O:D).focus({preventScroll:!0}):w.focus()}k.onclick=()=>{st(`host`)},A.onclick=()=>{st(`crew`)},D.onclick=()=>{u.checkLink()},c(`resume-sound`).onclick=()=>{u.resumeSound()},c(`carrier-test`).onclick=()=>{V.carriers?.state===`running`?u.cancelCarrierCheck():R.value&&u.testCarriers(Number(R.value))},R.onchange=()=>$(V),z.onclick=()=>{R.value&&u.testSpeed(Number(R.value))},O.onclick=async()=>{await u.stop(),k.focus({preventScroll:!0})},oe.onclick=()=>u.clearLog(),c(`test`).onclick=()=>{let e=c(`test-result`),t=u.selfTest();e.hidden=!1,e.dataset.passed=String(t),b(e,t?`Passed. This phone decoded its own test signal.`:`Failed. This phone could not decode its own test signal.`)},c(`message-form`).onsubmit=async e=>{if(e.preventDefault(),E.disabled)return;let t=T.value;U=!0,Z();try{await u.sendText(t.trim())&&T.value===t&&(T.value=``)}finally{U=!1,Z(),$(V)}};let ct=c(`open-guide`);return ct.onclick=()=>P.showModal(),c(`close-guide`).onclick=()=>P.close(),P.addEventListener(`close`,()=>ct.focus({preventScroll:!0})),()=>{at(),window.removeEventListener(`storage`,ot),window.clearInterval(W),document.removeEventListener(`visibilitychange`,X),P.open&&P.close(),o.replaceChildren()}}export{C as mountStation};