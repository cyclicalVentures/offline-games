# Sonar Link

An offline-first PWA for three to six friends around a table. **Opening Watch** is a two-round naval strategy game. Play on a shared phone or use the phones’ speakers and microphones to exchange orders. The table radio also lets you measure the acoustic link on your own devices. [Play Opening Watch](https://cyclicalventures.github.io/offline-games/?play=opening) · [Open the table radio](https://cyclicalventures.github.io/offline-games/)

## Before boarding

1. Open the HTTPS deployment on every phone while online. In Safari on iPhone, use **Share → Add to Home Screen**. In Chrome on Android, choose **Install app** from the menu.
2. Launch the installed app once while online. The **Field guide** shows when the offline copy is ready.
3. Switch on airplane mode, turn Wi-Fi off, close the app and reopen it from the home screen. **Run silent self-test** checks local encoding and decoding without a microphone or speaker.

## Play Opening Watch

Choose **One phone** for pass-and-play, or **Nearby phones** to host or join an acoustic game. Two captains can practice. A local watch resumes after a reload. For separate phones, keep the host open. A rejoining guest can return to the same lobby from its original tab.

In round one, send your flagship to a Yard or Tidal Station and order **Secure**. The winch needs a bot, an energy cell, and enough work beats to operate. Capture grants control over its two bots. Leaving both at the port earns more resources. Taking one aboard puts a worker in the Hold, where it can pick up a cell early enough to race for the Lighthouse in round two. The earliest sole hoist earns five VP. Each first production milestone earns two VP. Highest score wins, including shared victories. The eight-round design adds equipment, ship disruption and changing objectives. [Read the full playtest rulebook](docs/naval-game-rules.md)

## Game and transport boundaries

| Responsibility | Source |
| --- | --- |
| Validate a captain’s order and resolve four simultaneous work beats, captures, production and VP using local state | `src/games/naval/opening.ts`, `work.ts`, `outposts.ts` |
| Encode a validated order in three bytes and adapt the rules to the deterministic game contract | `src/games/naval/orders.ts`, `src/games/contract.ts` |
| Expose the roster, seat, start, submit and recovery operations and replay the saved log for pass-and-play | `src/play/room.ts`, `src/play/local-room.ts` |
| Replicate accepted inputs, acknowledge contiguous history, replay missing entries and schedule a shared carrier | `src/net/session-room.ts`, `host-session.ts`, `client-session.ts` |
| Select and retry a rate using receiver feedback for speed blocks, text and game proposals | `src/net/rate-control.ts` |
| Send opaque frames through simulated air or a speaker and microphone | `src/net/link.ts`, `sim.ts`, `acoustic-link.ts`, `src/modem/` |

The route in `src/main.ts` supplies the room implementation. To reuse the host protocol on another medium, pass a different `Link` to `openSessionRoom`. To run the game under another session protocol, supply a different `GameRoom` factory to `OpeningController`.

A captain’s course, action and two shore allocations fit in one three-byte input including the round. All phones derive bot locations, stores and scores by replaying those inputs. The current opening replicates committed orders incrementally and keeps opponents’ choices off the planning screen. The session batches available entries into one broadcast when it can. A new game measures its own peers in each direction.

## Check a table

1. Disconnect headsets, uncover the speakers and microphones, and start with two phones about a handspan apart. Set both to **18.5 kHz**. Keep the app in the foreground and use a moderate media volume.
2. Choose **Host a table** on one phone and **Join a table** on the other. Allow microphone access. Joining makes a call, the host replies, and the crew sends a receipt. The host adds a call sign to its roster when that receipt arrives.
3. Send a short message in each direction. Move the phones to their intended seats and add the rest of the crew. The host can check the crew again after moving seats. A roster entry records a successful check during this session.
4. If a phone misses a reply, bring the phones closer and retry. Try **17.5 kHz**, then **16.5 kHz** on every phone if needed. **19.0 kHz** is available for comparison. Retuning starts a fresh roster. If the app reports a low sample rate, switch back to built-in audio.

**Signal diagnostics** plots the latest decoded frame. The dots show equalized I/Q samples and the crosses mark the two, four or eight ideal symbols for its mode. It reports microphone and silent self-test frames separately, including header or CRC failures, SNR, preamble correlation, frequency offset and clock drift.

**Test message** reports queue time, channel waiting, waveform duration and delivery confirmation. An idle, paired sender listens for 80–280 ms. Discovery, nearby transmissions, and the other phone’s microphone turnaround can add time. On an updated table, one designated phone acknowledges a group message. The page names that phone. A retry uses the same message ID so the receiver shows the text only once.

**Link speed test** uses the same automatic rate controller and retry loop as game proposals. Choose a confirmed phone and tap **Run speed test**. Each of three blocks carries 64 useful bytes. A BPSK receipt identifies the block, its actual payload mode, and which blocks have arrived. The sender can change modulation before its very next block or retry. A final cumulative report can recover missing receipts. The result shows confirmed bytes per second from tap to receipt, counting each block once, plus every mode attempted. Try both directions and repeat after moving the phones.

| Payload mode at 300 baud | Raw bits/s | Nominal bits/s after rate-½ coding, before headers and receipts |
| --- | ---: | ---: |
| BPSK | 300 | 150 |
| QPSK | 600 | 300 |
| 8-PSK | 900 | 450 |

Updated peers start ordinary data at QPSK. Two clean deliveries allow a probe one step faster. A missed receipt immediately steps the link down, and a failed rate needs six clean deliveries before another probe. Each direction learns independently. Discovery and explicit acknowledgments use BPSK. Older builds can still pair and exchange fixed-QPSK messages or the earlier batch speed test.

The carrier choice draws on published smartphone experiments in the 18.5–20 kHz band. The default targets low audibility for people aged 65 and over. Hearing, speaker distortion, cases and microphone filtering vary, so audibility and range need checking with the actual phones. [Getreuer et al., Ultrasonic Communication Using Consumer Hardware](https://getreuer.info/papers/getreuer2018ultrasonic/index.html)

## Modem and transport

- All three payload modes use the same 300-baud carrier centered at 18,500 Hz by default. A root-raised-cosine pulse with 0.5 roll-off has a nominal main band of 18,275–18,725 Hz. Each finite pulse tapers smoothly to zero. Bursts have 60 ms attack and 25 ms release envelopes, with a separate smooth release if the user stops mid-packet.
- The PCM peak is limited to 0.48 before the station’s transmit volume, which starts at 65%. The microphone stays on a single unmonitored audio route. Capture requests unprocessed mono audio. Unsupported sample rates produce an error before transmission.
- The receiver recognizes both preambles and estimates frequency offset in short blocks. Each adaptive frame has a protected BPSK header identifying its length and payload mode. It uses the starter’s matched filter, adaptive equalizer, carrier and timing tracking, interleaving, convolutional coding and frame checks.
- The table check shares one carrier. It uses addressed requests and receipts, listens before sending, gives replies priority, and retries after a randomized delay. Text frames hold up to 120 UTF-8 bytes. The receiving phone’s log shows what arrived.
- The deterministic game contract is in `src/games/contract.ts`. The host and crew session modules replicate a compact, ordered log over an injected `Link`. The host echoes a committed proposal as its acknowledgment. Crew acknowledge the highest contiguous log index, allowing the host to replay missing inputs. Sessions support one shared carrier or several channels.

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

The unit suite covers carrier-band leakage, 44.1/48 kHz conversion with clock drift, simulated echoes and noise, simultaneous crew joins, lost frames, and replicated game sessions. The browser checks pass actual modem PCM between Chromium and WebKit for diagnostics and a complete opening game. They also exercise Chromium’s file-backed capture pipeline. The game tests compare lossy sessions for every table size from three to six with pass-and-play by replaying identical orders. Real speaker-to-microphone performance needs a device trial.

The repository’s GitHub Pages workflow builds and deploys changes merged to `main`. [Open the main deployment](https://kennethmitra.github.io/offline-games/)
