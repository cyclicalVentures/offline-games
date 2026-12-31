# Pairing by sound

Phones that already know each other can pair by sound instead of a code, and find each other again by sound when their Wi-Fi link breaks. Sound only carries what the two browsers need to open the Wi-Fi link. Everything after that, also the proof of who is there, goes over the encrypted link as before.

**Nothing here was tested on a real phone or in cruise-ship noise.** All numbers come from a simulated room and from real browser pages on one computer that hear each other through a stand-in microphone.

## How long it takes

From the second tap to a verified link, or from the start of the search when nobody taps. The second player taps at any moment 0.7 to 5.7 s after the first. "Noisy" is white noise twice as strong as the message (-6 dB).

Between real browser pages, median / worst:

| | Quiet | Noisy | Runs |
|---|---|---|---|
| 0.10.0 on both, guest must tap first | 13.6 / 16.0 s | 13.6 / 16.5 s | 10 + 10 |
| Now, guest taps first | 3.2 / 5.9 s | 4.5 / 5.3 s | 10 + 10 |
| Now, host taps first | 4.0 / 9.0 s | 5.2 / 6.4 s | 20 + 10 |
| Without a tap, one phone lost | 3.6 / 7.2 s | 4.7 / 4.9 s | 20 + 10 |
| Without a tap, three lost | 9.8 / 16.4 s | 11.5 / 12.3 s | 10 + 6 |
| 0.10.0 host, new guest | 11.0 / 13.4 s | 11.4 / 13.7 s | 10 + 10 |
| New host, 0.10.0 guest | 15.8 / 18.5 s | 16.4 / 18.9 s | 10 + 10 |

These are Chromium pages. With WebKit on one side, 6 quiet runs of each kind took 3.5 to 4.4 s in the middle and 6.4 s at worst.

In the simulated room, median / worst of 60 runs, with one short and one long address per phone:

| | Nothing lost | 1 in 10 messages lost | 1 in 4 lost |
|---|---|---|---|
| 0.10.0 on both, one try | 16.6 / 16.8 s | 16.7 / 38.8 s | 23.5 / 41.8 s, 12 of 60 never linked |
| Now, guest taps first | 3.3 / 5.8 s | 3.6 / 13.5 s | 6.2 / 19.6 s |
| Now, host taps first | 3.8 / 6.3 s | 4.6 / 13.9 s | 6.4 / 22.3 s |
| Without a tap, one phone lost | 3.3 / 3.4 s | 3.6 / 14.7 s | 3.7 / 28.8 s |
| Without a tap, three lost | 8.8 / 9.0 s | 9.8 / 25.8 s | 18.5 / 47.6 s |
| 0.10.0 host, new guest | 14.3 / 14.5 s | 14.4 / 41.8 s | 27.6 / 115.1 s, 1 of 60 never linked |
| New host, 0.10.0 guest | 18.1 / 18.3 s | 18.3 / 38.5 s | 32.3 / 180.8 s |

With the real modem in that room (18 runs each) one lost phone was back after 3.3 s in quiet, 5.0 s with noise at -6 dB and 4.6 s in a room with strong echo. The worst case of these was 5.5 s.

**A new host with a 0.10.0 guest is slower than 0.10.0 with itself**, by about 2 s. The host calls in both forms, and the older guest only understands the second one.

500 different starts of a search without a tap, nothing lost, median / 95th percentile / worst. No phone was missed.

| Both sides start | 1 guest | 2 guests | 3 guests |
|---|---|---|---|
| at the same moment | 3.3 / 3.4 / 3.4 s | 6.1 / 6.2 / 6.2 s | 8.8 / 9.0 / 9.0 s |
| up to 4 s apart | 3.3 / 5.8 / 7.5 s | 6.0 / 8.9 / 10.2 s | 8.6 / 11.6 / 13.0 s |

## Where the time went

In 0.10.0 the host sent its whole code, usually in two parts, and waited for a receipt after each one. The guest answered the same way. Every message began with half a second of silence.

| Message | 0.10.0 | Now |
|---|---|---|
| Host's call, one address | 204 bytes, 3.1 s | 65 bytes, 1.3 s |
| Host's call, short and long address | 245 bytes in two parts, 4.5 s | 65 bytes, 1.3 s |
| Guest's answer, one address | 204 bytes in two parts, 3.9 s | 65 bytes, 1.0 to 1.3 s |
| Receipts | one per part, 0.6 s each | none |
| "I am here" | none | 8 bytes, 0.5 s |

The link that opens is the receipt. Whoever hears nothing back says its message again.

## What is said

A message is one byte for its kind, the content, and four bytes that tie it to these two phones.

| Kind | Said by | Content |
|---|---|---|
| `0x51` call | host, to one phone | connection details |
| `0x52` open call | host with the pairing window open, to any phone it knows | connection details |
| `0x53` answer | guest | connection details |
| `0x54` here | guest | three random bytes |

Connection details are 54 bytes plus the addresses:

- one byte with the number of addresses of each kind
- 21 bytes with the one-time name and password of the connection
- 32 bytes with the full fingerprint of the encrypted channel
- 6 bytes for each Wi-Fi address with its port. Long addresses (IPv6) take 18 and are only sent when there is no short one on the same network

Everything else in a browser's description is always the same and is filled in on arrival. When a browser writes something this form cannot carry, the pairing window uses the older form and the search without a tap says that it did not work.

**The last four bytes** are the start of a SHA-256 hash over the kind, the ids of both phones and the content, and for an answer also the call it belongs to. An id is the hash of a phone's public key. Phones learn it only over an encrypted, verified link, and it is never said out loud. So:

- A phone recognises its friends without anybody saying a name, and a stranger learns nothing that stays the same between two messages.
- It works for phones that were remembered by 0.10.0, because they already have each other's id.
- A phone that knows both ids could fake a call. That gets it no further than ringing a doorbell, because the proof with the private key still has to follow over the link, bound to the full fingerprint. That proof was not weakened.

Nobody answers a message whose last four bytes do not fit, so strangers and forgotten phones get no sound back. One exception is left from 0.10.0: with the pairing window open a guest answers anyone who calls in the older form, and the proof then turns strangers away.

## Which channel

Everybody pairs on 18.5 kHz. Up to 0.13.0 a phone used the channel that Audio check had saved for playing by sound, and two phones with different ones never heard each other, without any message about it.

A phone with another channel saved listens on both and takes turns between them until it hears somebody. Then it stays where the other phone was heard. So it reaches phones that are still on an older version. One case is left: an older phone with another channel saved, and a new one without. They need the code, or the same channel in Audio check, until the older one is updated.

What Audio check saved is only read here, never changed. The one exception is **Turn sound up** in the pairing window: it sets the volume to the usual 65%, after a tap.

## Speeds

| Mode | 65 bytes | Used when |
|---|---|---|
| `8psk-600` | 1.0 s | the last message came in clearly (13 dB or more) |
| `qpsk-600` | 1.3 s | normally |
| `qpsk` | 2.4 s | the last one was faint (below 7 dB), or two were missed. Without any answer every third call |

The receiver understands all of them without being told. In the simulation `8psk-600` lost nothing down to -3 dB with a light echo, but more than half of its messages in a room with strong echo. `qpsk-600` lost nothing down to -6 dB in either.

## Experimental clipped OFDM

**Try clipped OFDM** in the pairing window and Audio check controls the same local preference. It starts off. Checking it grants no microphone permission. The signed greeting advertises `ofdm: 1` alongside `sound: 1`. The capability is saved after verification and cleared on a subsequent greeting without it. A first short call, sign or answer can use OFDM on 18.5 kHz for a remembered capable phone. PSK handles retries, other channels and older fragmented exchanges. Both receivers listen together on the common carrier. The option also selects the silent self-test and the first speed-test probe on that carrier. A missed probe returns the test to PSK.

At 4,800 complex samples/s, each 48-point transform has a 16-sample prefix. Six training symbols precede groups of seven. The outer ±700 Hz pilots track phase and timing. Twelve BPSK carriers at ±100 through ±600 Hz each carry one GF(128) symbol per group. Systematic RS(12,6) protects 42 bits per group. The existing length, format tag (low nibble 8), CRC-8, packed payload and CRC-16 share these groups, with zero padding and PN9 whitening before RS. A 65-byte frame needs 104 symbols or 1.387 s, compared with 1.283 s for QPSK-600. The game and update profile numbers stay unchanged.

Hard limiting the loudest 20% of the packet's real samples keeps the same peak but raises average power. In 12 simulated 48 kHz packets the crest factor averaged 3.84 dB and 5.10% of power fell outside ±800 Hz. Some of this may be audible. This setting has not been tested on phones.

## What the pairing window offers

The sound choice is always there, on every phone and before anything was allowed. Up to 0.13.0 it was missing without a word on a phone that remembered nobody, and on a host whose browser could not make a code.

| This phone | The window |
|---|---|
| remembers nobody yet | **Set up sound** asks for the microphone, and the text says that the first meeting needs the code. A phone that comes from 0.6.1 starts here, because that version remembered no phones |
| remembers somebody | **Use sound**, with the names of the phones it can find that way |
| has its sound off or below 20% | says so, with **Turn sound up** |
| may not use the microphone | says where to allow it, and the code stays |
| could not make a code | **Use sound** stays. With the microphone on some browsers give the address that was missing |
| has heard nobody for 20 s | says what to look at |

Strangers still need the code the first time. That rule did not change.

**Audio check** has its own **Host a table** and **Join a table**. That is the older way to play by sound without Wi-Fi. Phones that meet there do not remember each other, and Belt Foundry cannot be played over it.

## Older versions

- A new host alternates between its short call and the older form. It leaves the older one out, except every fourth time, once all phones it knows have the new version.
- A new guest answers an older host in the older form. It only says that it is here when it knows a phone with the new version, because that sign could drown the first message of an older host.
- Phones tell each other over the encrypted link that they know the short form (`sound: 1` in the signed greeting). Older versions pass it by.
- Finding each other without a tap needs the new version on both phones.

## Finding a lost phone

`recoverBySound` in `src/transport/wifi/recover.ts` does this. The lobby decides when to start it.

- The host stays the host. It calls the missing phones one after the other, first the one that just said it is here.
- A guest says that it is here and answers only its own host. It leaves the first 1.0 to 1.6 s to the host, because both notice a lost link at about the same time.
- When two speak at once, they repeat right away, but only once in a row. Otherwise clatter in the room could use up all tries within seconds.
- The pauses grow from about 1 s to 60 s on the host and 30 s on a guest. After 10 and 14 tries, about 3 to 5 minutes, it says that it did not work.
- For a phone that said it went to another app it only listens, for at most 10 minutes.
- The microphone is open only while this runs. It closes at once on success, on cancel, when the page is hidden and when another feature needs it.

**A page in the background cannot listen or speak.** Phones stop it there. So the search ends when a page is hidden and starts again when it is back in front.

Permission is one clear yes from the player, kept on the phone (`offline-games.sound.find`) and taken back with "Turn sound off". Without it, or when the browser wants a tap first, the search reports `tap` and asks for nothing by itself. A blocked microphone is reported and never asked for again.

## Checks

```sh
npx vitest run tests/sound-pairing.test.ts
SOUND_TIMES=60 SOUND_TIMES_FILE=times.txt npx vitest run tests/sound-pairing-times.test.ts
npx tsx scripts/e2e-sound.ts --runs=10
npx tsx scripts/e2e-sound.ts --runs=10 --guests=3 --only=find --noise=0.034
npx tsx scripts/e2e-sound.ts --webkit
npx tsx scripts/e2e-sound-choice.ts                        # the window itself, also with --webkit
npx tsx scripts/e2e-sound-choice.ts --old=../older-version  # the other phone still runs that folder
```

`tests/sound-room.ts` is the simulated room. `tests/sound-pairing-0.10.0.ts` is the pairing code of 0.10.0, kept to test against. `scripts/sound-air.ts` connects real pages by sound, also of different browsers. It can add noise, lose messages, refuse the microphone or keep asking for it, and counts how often each page wanted it.

## What is not known

- How well phone speakers and microphones carry 18.5 kHz between two real phones, in which position and over which distance.
- Engine, wind and crowd noise. The tests use white noise and echo.
- Whether Safari on a real iPhone opens the microphone again without a tap after a return from another app. If not, the player gets the "tap" step. The WebKit used here is the Linux build with a stand-in microphone, so it says nothing about that.
- Whether the browser's permission lasts. Safari may ask again on every visit.
- Speaker volume. The page cannot turn a muted phone up.
