# Belt Foundry 0.10.1, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/four-players` on the `cyclicalVentures` fork. It starts from the signed 0.10.0 (`8be190d`, source `39c878f`), which stays as it is. The commit to sign is in the report that comes with this page.

It is not signed and not published. `package.json` says 0.10.1. `release-lock.json` still belongs to 0.10.0, because only signing writes it.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux. WebKit on Linux is not Safari on an iPhone. What only a phone can answer is listed [at the end](#what-only-phones-can-answer).

## What is new

| For players | Where to read more |
|---|---|
| One to four people in one match, with 0 to 4 rivals, at most eight companies | [Four people](#four-people) |
| The host can pause with one tap. Only the host goes on | [Pause and coming back](#pause-and-coming-back) |
| Phones in the lobby meet at the table by themselves, nobody pairs twice | [Why the lobby asked twice](#why-the-lobby-asked-twice) |
| Whoever comes back from another app gets the same seat. If the connection is gone, the phones find each other by sound, and both players read whom to hold their phone next to | [Pause and coming back](#pause-and-coming-back) |
| Saved matches have names and can be renamed. Closing everything and opening it again goes on at the same tick | [Save and resume](#save-and-resume) |
| Blueprints: save designs on every phone, also ones that cannot be built yet, and build without a match | [Blueprints](#blueprints) |
| Drag parts and rooms, a request to turn an upright phone, lists and questions drawn by the game, the most important first in every panel | [controls.md](controls.md) |
| Clear walls, doors that lie along the wall, where bots can walk, storage rooms that show what they hold | [room-edges.md](room-edges.md) |
| Bots and Power above the grid of the ship builder: what a ship has against about what is good to have | [Bots and power](#bots-and-power) |
| One page for resources and market, recipes with their cost in ore, damage, power and crew on the cards, grey for what cannot be paid | [decisions.md](decisions.md) |

`CONTRACT` is 7, so phones with 0.10.0 and 0.10.1 refuse each other with a message that asks for the update. `RULES_VERSION` stays 14 and `SCHEMA` 10, so matches saved by 0.10.0 go on.

## Four people

One phone hosts and has a direct connection to each of the others. Guests are not connected to each other. The host alone keeps the match. Every guest gets only what the rules let its own seat see, and the test looks for anything else in every copy.

| Checked with four real browsers, each a program of its own, and 2 rivals | Chromium | WebKit |
|---|---|---|
| Each phone in turn, the host too, goes to another app and its browser really stops for 3 s. All stand still at the same tick, nothing is caught up, same seat | Pass, back after 3.7 s | Pass |
| 16 orders at the same moment, all sent again three times in the wrong order, and forged ones. Each real one counts once, no other counts | Pass | Pass |
| Each page closed and opened again, the host's too. One code each, same seat | Pass | Pass |
| In and out of the match without any code, then a second match with the same lobby | Pass | Pass |

**The map.** It is still 1000 cells from the middle to the edge. That is larger than in 0.9, where it was 320, because eight companies did not fit. Homes stand 600 cells from the depot, before 130. The safe zone around a home reaches 110 cells, before 48. With three or more people they are now spread evenly around the ring, and a table of seven or eight has a third set of shared rocks.

| | Before | Now |
|---|---|---|
| Shared ore for each company, 6 / 7 / 8 companies | 4873 / 4182 / 3670 | 4873 / 6197 / at least 95% of 6 companies |
| How much farther the worst placed person was from the others than the best placed, 4 people and 2 rivals | up to 1.73 times | the same way for all |
| 4 people and 4 rivals | up to 2.41 times | the same way for all |

A match for one or two people gets exactly the same map as in 0.10.0, checked on 18 maps.

## Why the lobby asked twice

In 0.10.0 the lobby kept its connection when a game opened. But the setup of a match only used it after both players had tapped "Pair phone" within 45 seconds of each other, and the window did not say so. It looked as if the lobby had been lost. The QR code was never needed. Now every linked phone that opens the same match takes its seat by itself. Two phones sit at the table 0.8 s after the guest opened the game, four after 2.4 s.

## Pause and coming back

| What happens | What the match does |
|---|---|
| The host taps Pause | Stops for all at once. Only the host goes on, after a countdown of 3 s |
| A guest taps Pause | Stops. Everybody has to agree to go on, as before |
| Somebody is in another app | Stops until they are back. Nobody else can go on without them, as before |
| The host paused, and meanwhile a guest was away until the connection died | The guest gets the seat back, and the pause of the host stays |

- A connection that is only asleep wakes up by itself within about 2 s, even after a minute. Nobody opens a microphone for that.
- A dead one is found again by sound, about 5 s after the player is back, without a tap if sound was allowed before. The first time each player taps once. The browser asks for the microphone, the card says that it is on and that nothing is recorded, and it is closed again afterwards.
- With the microphone refused, the card says so once and offers the code. It does not go on asking. The other phone offers the code too.
- Only phones that were paired before are answered. Strangers are not.

**Limits.** A phone in another app cannot listen or call. No web app can, and this one does not pretend to. The host listens for up to 10 minutes for somebody who left, with the microphone sign on. If the host closes the page in the middle of play, the match can go back by up to a second.

**Not changed, because it is Kenneth's decision:**

| Idea | For it | Against it |
|---|---|---|
| Let the others play on while one is away | Nobody waits | The ship of the missing player stands there without orders, and can be shot |
| Another phone takes over when the host leaves for good | The match survives a dead phone | Every phone would have to keep the whole match, with what the others hide. Two halves of a table could go on separately |

## Save and resume

Kenneth: "Make sure this all works with save and resume."

`scripts/e2e-belt-foundry-resume.ts` does what players do. Four phones play a busy match with two rivals: rooms under construction, fabricators in the middle of a batch, bots with goods in their hands, a ship on the way with two more legs ahead, a delivery under way, open orders on the market, rivals with their plans, and the host has paused. Every phone also has a solo match of its own. Then all four browsers end, new ones start with the same storage, and everybody goes from Games over Belt Foundry and Resume to the match by its name.

| Checked | Four phones | Solo |
|---|---|---|
| The match on the host is the same, letter by letter, at the same tick, and so is what it remembers of everybody's orders | Pass in both engines | Pass in both engines |
| Same seat, same name, and every phone shows what it showed before | Pass | Pass |
| Nothing moves before everybody taps Resume | Pass | Pass |
| All orders from before sent once more: none is done again | Pass | Pass |
| New orders, then compared with the same orders in a match that nobody ever stopped: no difference, also 1500 ticks later | Pass | Pass |
| All browsers killed in the middle of play: back within a second of where it was, every confirmed order is in it, and it goes on without a difference | Pass | Pass |
| The other saved match on each phone is untouched | Pass | Pass |

- Matches played with the code of 0.10.0 open here and go on without a difference, on four maps, also when the app was cut off with orders since the last full copy.
- Every saved match was called "Belt Foundry". New ones are "Match 1", "Match 2" and so on, and Rename gives them any name. The name belongs to the phone, so each player can choose their own.
- **A fault this found.** If the connection of a guest died while the page slept, the page never noticed that it was awake again. The phones were connected, but the match stayed on "reconnecting" until the game was opened again. It is fixed and has its own test.

## Blueprints

Checked with a host and three guests in both engines, each with their own designs: one that can be built and one that cannot. They are there after a reload, after leaving and coming back, in the next match, and after saving while the host was away. Designs made in the menu, without a match and without a network, are there in a match too. No phone has a blueprint of somebody else. One that cannot be built can be opened and saved but not applied. One that can is sent to the host as one order. Work that nobody saved is still in the builder after a reload.

They are kept in the browser's storage of each phone. Deleting the data of the web app deletes them.

## Bots and power

![The line above the grid, and what a tap on it opens](screenshots/room-edges/meters.png)

Two bars on one line above the grid, in a match and in the builder without a match. The bar is what the ship has, the mark is about what is good to have. A part in the hand counts already. A tap shows where the advice comes from.

It is only advice. It never decides what can be saved or built, and the simulation does not know it. What a ship has is exact. The advice is worked out from the rooms, the ways between them, average recipes, an average rock and what a ship does at the same time: mining, flying or fighting.

| Compared with running ships | Advice | Measured |
|---|---|---|
| Energy for mining, first ship | 18/s | 18.0/s |
| Energy on a long way, first ship | 43/s | within 3/s |
| Energy of factories with 2 and 4 fabricators | the upper limit | 85 to 100% of it |
| Bots busy carrying in these factories and at a drill | the estimate | the estimate is 0.75 to 1.35 times that |

- Shields are not counted, because what they take depends on the enemy. The panel says so. Stored energy is given as an amount, apart from energy each second.
- Rooms that bots cannot get to are named apart from the two meters.
- **Not in this version:** Kenneth wants no bots kept back for carrying. The rule of the match still keeps 35 percent of the bots on each ship, and at least two, away from posts, as in 0.10.0. Only the meters are new here. The rule goes in the next small version, with a comparison of its own.

## Sign it

On the machine with the publisher key, in a fresh worktree of the commit in the report:

```sh
npm ci
npm run release:prepare
npm run build                            # must reproduce the same bytes
git add release-lock.json && git commit
```

Then the checks that need a signed build: `e2e-belt-foundry-upgrade.ts` from 0.9.2, 0.9.3 and 0.10.0, `e2e-peer-update.ts`, `e2e-release.ts`, `e2e-lobby.ts` with `LOBBY_FROM`, `e2e-belt-foundry-wifi.ts --production`. The update test was changed for the new way to a table and knows the signed 0.10.0 (`9d2a27dd6334…`), but **it has not run**, because it needs both signed builds. The signed 0.10.0 was built again here from its own commit, without a key, and has exactly the recorded bytes.

## What only phones can answer

- Whether the teal strip at the bottom of Kenneth's iPhone is gone. The known cause is. If a strip is still there, `?phones=1` lists what the phone measured, see [controls.md](controls.md#the-strip-at-the-bottom-of-the-screen). Nobody has to install the app again or delete its data for this.
- How sound works between real phones, in a cabin and on deck with engine and wind noise. The tests use simulated air with a little noise.
- How long a phone keeps the connection of an app in the background. The browsers here were stopped for 3 to 63 s.
- Touch: dragging out of the parts list on a real iPhone, and whether everything can be reached with thumbs.
- Battery and heat with four people. All numbers here are from a computer.

## Known and not changed

- A design that uses both ends of the grid at once, 64 cells apart, can have two rooms counted as neighbours that are not. It was like this before. No design made by a person comes near that size.
- What a damaged room still needs for its repair is not set aside in the numbers on the cards of the builder.
- The explanation of the bot paths covers a corner of the ship on the smallest phone, 568 × 320.
- Seats go in the order in which phones open the match.
- Guns, rivals, prices and the work of bots play as in 0.10.0. Without a fixed share of bots for carrying, with a battery room, with stronger cannons and with better rivals come versions of their own.
