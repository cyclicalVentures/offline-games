# Belt Foundry 0.14.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.14.0` on the `cyclicalVentures` fork. It contains the signed 0.13.0 (`2f536d1`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

`CONTRACT` is 10, `RULES_VERSION` 19 and `SCHEMA` still 10. Phones with 0.13.0 and 0.14.0 refuse each other with a message that asks for the update.

## Pairing by sound is always on offer

Kenneth met this on the public 0.13.0: one phone had no way to pair by sound, and after a visit to Audio check it had one that did not work. Three faults of 0.13.0 fit that. They were found with the published files and in test browsers. Which of them his phone had cannot be told from here.

- **The button was missing without a word on a phone that remembers nobody.** 0.6.1 did not remember phones, so a phone that jumps from there to 0.13.0 starts like that, with its records unharmed. Phones from 0.7.0 and 0.8.1 keep the ones they know.
- **Two phones with different channels never heard each other.** Pairing used the channel that Audio check had saved. Now everybody pairs on 18.5 kHz, and a phone with another one saved listens on both.
- **A host whose browser could not make a code lost the sound button too**, although sound can help just then.

The pairing window now always has the sound choice. It asks for the microphone only after a tap, names the phones it can find, and says what is missing: the first meeting by code, the sound turned off, a blocked microphone, or nobody heard for 20 seconds. Strangers still need the code the first time. Remembered phones, names, saves and what Audio check saved stay as they are. Only **Turn sound up** changes the volume, after a tap.

Audio check itself is the older way to play by sound without Wi-Fi. Its **Host a table** cannot pair phones for Belt Foundry, and the page now says where that is done. Details are in [sound-pairing.md](../sound-pairing.md).

**When only one phone has 0.14.0:** if the other one, still on an older version, has another channel saved, they need the code once more or 18.5 kHz in Audio check.

## A new ship no longer stays half built

This is a real fault of the public 0.13.0 and of the versions before it.

- The first ship stopped helping as soon as the new one had bots of its own. When the corridors from their quarters to the airlock were not built yet, those bots could not get out, and nobody brought the rest.
- Of 174 random ships that the builder accepts, 36 stood still for good. With an ordinary first ship and the airlock at the bow, 51 of 52 did.
- The first ship now goes on helping until bots of the new one can really come and go.
- A new ship laid out far away no longer loses touch when its airlock ends up beyond 45 cells.
- After the change none of 228 stood still. A ship that stands still in a saved match goes on by itself after the update.

## Something to shoot at in practice

The last step of the practice game is **Try the beam**, and it can be left out. A target without crew, engines or guns waits outside a small safe zone: fly out, tap Attack, tap a room. Only practice has it.

## A match whose app was ended in the middle of play

It opens again after an update, from its last full save, at most 15 seconds back. The list says so beforehand. In 0.13.0 it could not be opened.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 688 passed, none failed. The 48 long sound tests, which are usually left out, ran as well and passed |
| 65 browser checks of every screen, two phones over real connections, saving and coming back with one and four phones | all passed in Chromium and WebKit. After the change to sound, every check with two or four phones and the main screens ran again |
| The practice target | passed in both engines on a large and a small phone screen |
| Four people: buying, pausing, leaving, reloading, sharing blueprints, sound, playing again | all 16 runs passed in both engines |
| The pairing window: a new phone, different channels, sound off, microphone blocked or interrupted, no code possible, nobody there, other games | all 10 passed in both engines. Before the change three of the first four failed |
| Pairing by sound with a phone still on the public 0.13.0, either one hosting | linked in 3 to 7 s in both engines |
| The really published 0.6.1, 0.7.0 and 0.8.1, then this version at the same address | records unchanged, sound on offer, linked by sound in about 4 s (Chromium) |
| How long pairing by sound takes, real pages and the simulated room | as before |
| 24 matches saved by 0.13.0 in the middle of a fight | open with the same contents and go on |
| 30 whole matches saved by five versions, 0.10.1 to 0.13.0 | open with the same contents and went on for 9 minutes each, with all goods accounted for |

The full checks of the public 0.13.0 are in [regression-0.13.0.md](regression-0.13.0.md): its faults, how long matches take and how the weapons compare.

## What was not checked

- A signed build, the update from an installed 0.13.0, and any real phone. That goes for sound above all: whether 18.5 kHz carries between two real phones is not known from here.
- Catan Web and Last Light from start to finish. Their scripts need a signed build. Only the pairing window they open was checked.
- Whole matches between rivals were timed with 0.13.0 only. Their second ship was never touched by the fault.
- Speed with many guns firing.

## Not in this version

Medium and large thrusters, paying for the core of a new ship first, painting rooms in the builder, and the new rivals. They come in the next one.
