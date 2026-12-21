# Sonar Link

An offline-first PWA for checking acoustic links between three to six phones around a dining table. One phone hosts, the others join as crew, and each uses its built-in speaker and microphone. This stage prepares the transport for a game. [Open the 18.5 kHz modem preview for phone testing](https://cyclicalventures.github.io/offline-games/)

## Before boarding

1. Open the HTTPS deployment on every phone while online. In Safari on iPhone, use **Share → Add to Home Screen**. In Chrome on Android, choose **Install app** from the menu.
2. Launch the installed app once while online. The **Field guide** shows when the offline copy is ready.
3. Switch on airplane mode, turn Wi-Fi off, close the app and reopen it from the home screen. **Run silent self-test** checks local encoding and decoding without a microphone or speaker.

## Check a table

1. Disconnect headsets, uncover the speakers and microphones, and start with two phones about a handspan apart. Set both to **18.5 kHz**. Keep the app in the foreground and use a moderate media volume.
2. Choose **Host a table** on one phone and **Join a table** on the other. Allow microphone access. Joining makes a call, the host replies, and the crew sends a receipt. The host adds a call sign to its roster when that receipt arrives.
3. Send a short message in each direction. Move the phones to their intended seats and add the rest of the crew. The host can check the crew again after moving seats. A roster entry records a successful check during this session.
4. If a phone misses a reply, bring the phones closer and retry. Try **17.5 kHz**, then **16.5 kHz** on every phone if needed. **19.0 kHz** is available for comparison. Retuning starts a fresh roster. If the app reports a low sample rate, switch back to built-in audio.

**Signal diagnostics** plots the latest QPSK frame the receiver demodulated, including reported header and CRC failures. The dots are equalized I/Q samples. The four crosses mark the ideal symbol positions. The panel labels microphone and silent self-test frames separately and shows estimated SNR, preamble correlation, frequency offset and timing drift. Before a frame arrives, the receiver line shows channel activity, power relative to its noise estimate and peak correlation since tuning.

**Test message** shows what a send is waiting for. On an idle, paired link the randomized channel check is 80–280 ms. Discovery calls use a wider window so several phones can join at once. Texts also yield to busy air, queued link replies and the other phone's echo guard. The readout measures the time from requesting the send to starting the Web Audio buffer, then reports the waveform's duration separately. Speaker hardware can add latency. At the default 300 baud, sending `ping` takes about 0.88 seconds of airtime including the protocol header, error correction and smooth lead-in.

**Link speed test** measures the useful data rate between two updated phones. Pick a confirmed phone and tap **Run speed test**. The sender transmits three numbered blocks with 64 application bytes each, then asks the receiver which passed CRC. A single receipt carries three bits in one byte and echoes this test's token. If the receipt goes missing, the sender repeats the request once. The rate counts each confirmed block once and includes the entire time from the tap to the receipt. A missing receipt shows **Delivery unknown**. Run the test in the opposite direction to measure the other phone's speaker and microphone path.

At 300 baud, QPSK carries 600 raw bits/s in a nominal 450 Hz band. Rate-½ error correction leaves roughly 300 bits/s before framing. The largest table message carries 120 application bytes in 3.97 seconds of waveform, or about 242 bit/s before channel waiting. Normal test messages are best effort. The game's separate session protocol acknowledges a proposed move by echoing it in the host log. Each client can also acknowledge the highest consecutive log entry it has received so the host can resend missing entries. Modulation is fixed at QPSK in this build.

The carrier choice draws on published smartphone experiments in the 18.5–20 kHz band. The default targets low audibility for people aged 65 and over. Hearing, speaker distortion, cases and microphone filtering vary, so audibility and range need checking with the actual phones. [Getreuer et al., Ultrasonic Communication Using Consumer Hardware](https://getreuer.info/papers/getreuer2018ultrasonic/index.html)

## Modem and transport

- The default is 300-baud QPSK centered at 18,500 Hz. A root-raised-cosine pulse with 0.5 roll-off has a nominal main band of 18,275–18,725 Hz. Each finite pulse tapers smoothly to zero. Bursts have 60 ms attack and 25 ms release envelopes, with a separate smooth release if the user stops mid-packet.
- The PCM peak is limited to 0.48 before the station’s transmit volume, which starts at 65%. The microphone stays on a single unmonitored audio route. Capture requests unprocessed mono audio. Unsupported sample rates produce an error before transmission.
- The receiver correlates the 63-symbol preamble in short blocks to acquire carrier offset from independent phone clocks. It uses the starter’s matched filter, adaptive equalizer, carrier and timing tracking, interleaving, convolutional coding and frame checks.
- The table check shares one carrier. It uses addressed requests and receipts, listens before sending, gives replies priority, and retries after a randomized delay. Text frames hold up to 120 UTF-8 bytes. The receiving phone’s log shows what arrived.
- The existing game session and simulated transport remain under `src/net`. The multi-channel game link also uses the selected high band. At the default rate its four carriers are 18.5, 19.1, 19.7 and 20.3 kHz.

## Development

Use Node 22 or newer. The service worker runs in a production build served over HTTPS or localhost. For a physical phone, use an HTTPS origin because microphone capture needs a secure context. [MediaDevices.getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

```sh
npm ci
npm test
npm run dev
```

For an offline production preview, run `npm run build` and `npm run preview`. In a second terminal, run the browser checks.

```sh
npx playwright-core install chromium webkit
npm run test:browser
```

The unit suite covers carrier-band leakage, 44.1/48 kHz conversion with clock drift, simulated echoes and noise, simultaneous crew joins, lost frames, and replicated game sessions. The browser checks pass actual modem PCM between Chromium and WebKit through virtual microphones, then exercise Chromium’s file-backed capture pipeline. Real speaker-to-microphone performance needs a device trial.

The repository’s GitHub Pages workflow builds and deploys changes merged to `main`. [Open the main deployment](https://kennethmitra.github.io/offline-games/)
