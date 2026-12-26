# Belt Foundry 0.11.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.11.0` on the `cyclicalVentures` fork. It contains the signed 0.10.2 (`6487893`), which stays as it is. The commit to sign is in the report that comes with this page.

This is a small first batch, frozen quickly on purpose. [What was checked and what was not](#what-was-checked-and-what-was-not) says how far the checks went. The broad regression run comes after publication, as Kenneth decided.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

## What is new

| For players | |
|---|---|
| No bots are kept back for carrying | [Bots go where they are needed](#bots-go-where-they-are-needed) |
| A battery room that keeps energy close to where it is used | [The battery room](#the-battery-room) |
| Thrust to weight as a third number above the grid of the ship builder | [Three numbers in the builder](#three-numbers-in-the-builder) |
| With the bottom bar put away, the ship is drawn down to the edge of the screen | [Two fixes on the screen](#two-fixes-on-the-screen) |
| Recipes name the machine that makes them, and what an ore takes comes last | [Two fixes on the screen](#two-fixes-on-the-screen) |

`CONTRACT` is 8, `RULES_VERSION` 16 and `SCHEMA` still 10, so phones with 0.10.x and 0.11.0 refuse each other with a message that asks for the update. Matches of 0.10.1 and 0.10.2 that were paused or left open and go on, from then on with the new rules. See the limit under [saves](#saves).

## Bots go where they are needed

Kenneth: "Don't explicitly reserve bots for hauling." Until 0.10.1 a ship kept 35 percent of its bots away from posts, and at least two, whatever there was to do. That rule is gone, and no other fixed number took its place.

Now posts and carrying are measured by the same thing: what stands still without it.

- A module that works keeps its bot until the batch is done. Nobody runs back and forth.
- Something that is needed and has waited for 3 seconds counts as much as an open post: a module whose energy falls under a quarter, a machine without ingredients, one that is full of finished goods, steel for a gun in a fight.
- A machine that only could start waits as long as another one stands still for want of something.
- The priorities that players set still come first.

The same ships did the same work with the old and the new rule:

| | Old rule | New rule |
|---|---|---|
| 4 fabricators, 10 bots, wire made in 4 minutes | 680 | 776 |
| 8 fabricators, 10 bots | 472 | 616 |
| 8 fabricators, 30 bots | 1808 | 1848 |
| 4 fabricators II, 10 bots, motors | 148 | 144 |
| 4 heavy cannons, 10 bots, shots in 90 s | 44 | 56 |
| 9 light beams, 10 bots, shots in 90 s | 205 | 235 |
| Fight and factory at once, goods made | 128 | 152 |
| 6 fabricators II with too little power | 80 | 88 |
| Mining, flying, first ship, enough bots for everything | the same | the same |

- Ships with too few bots gain most. With enough bots nothing changes.
- With too few bots they take up a new post up to 3.7 times a minute each. It was up to 1.7 times.
- Goods and energy add up to the last unit in all of these runs, and no ship came to a standstill for want of a bot.
- While it was measured, an old mistake came up: two bots could be promised the same goods from a machine that gives things away. Nothing was ever made twice, the second one walked for nothing. It is corrected here.

## The battery room

| | |
|---|---|
| Size | 2 × 2, a room that bots walk through |
| Holds | 3,000 energy, as 30 packets that can be counted |
| Materials | 8 steel, 4 batteries |
| Mass | 10, a reactor has 16 |
| Bots | None at a post |

- It makes nothing. Bots fill it from reactors and take from it.
- "Make sure bots draw from it with priority": whoever needs energy gets it from the nearest charged battery room that can be reached. Only when there is none, a reactor is used.
- It is filled last, with what modules do not need right now, and never from another battery room.
- If it is destroyed, the energy in it is gone, like in a reactor. One that is switched off or badly damaged still gives what it holds, but is not filled.
- The panel of a ship says what the battery rooms hold apart from what the reactors make each second.

What it is worth, in a long ship with one reactor and 20 bots at the back and the guns 18 cells in front. Shots in a fight of 90 s:

| Added to the ship | 4 heavy beams, need 147 energy a second | 8 light beams, need 133 | Worth in ingredients | Mass |
|---|---|---|---|---|
| Nothing | 90 | 334 | | |
| Battery room with 2,000 beside the guns | 95 | 363 | 204 | 10 |
| **Battery room with 3,000 beside the guns** | **99** | **380** | **204** | **10** |
| Battery room with 4,000 beside the guns | 106 | 405 | 204 | 10 |
| Two with 3,000 | 112 | 443 | 408 | 20 |
| Second reactor beside the guns | 112 | 446 | 248 | 16 |
| Second reactor at the back | 92 | 331 | 248 | 16 |

- In the first 30 s nothing makes a difference, because every module has energy of its own.
- A battery room beside the guns is worth more than a second reactor far away, because the way is what takes the time. A reactor beside the guns is still better, but it is heavier, costs more and needs a bot.
- 3,000 was chosen because it is useful in a long fight and does not replace a reactor.

## Three numbers in the builder

Bots and power are as in 0.10.1. The third number is thrust to weight, for flying ahead.

- It is the push of all thrusters that push ahead, divided by the mass of everything: rooms and what is aboard now. It comes from the same calculation the ship flies by, in cells a second gained every second. It has nothing to do with the gravity of Earth.
- The higher it is, the faster the ship gets going and stops. There is no number it has to reach, and nothing is forbidden because of it.
- A tap shows all four directions and the mass, empty and as it is now.
- On phones narrower than 700 points the word "advised" is left out, because three numbers do not fit otherwise. The bars and the signs say the same, and a tap opens the full text.

## Two fixes on the screen

- The map goes on under the bar with the ship controls. When the bar is put away, the ship is framed in the whole height and no longer cut off where the bar used to begin. Taps still find the room that is drawn there.
- Every recipe says which fabricator makes it. In the details of an ore, what it takes to mine it comes last.

## Saves

- Six saves each of 0.10.1 and 0.10.2, for 2 and 4 companies, from 2, 12 and 24 minutes in, open here with exactly the same contents. Each played on for up to 9 minutes, one of them to its win, with every unit of goods accounted for, and was saved and opened again.
- **Limit, the same as in earlier updates:** a match whose app was ended hard in the middle of play, without a pause and without going to the background first, has unfinished notes from the old version. The new version lists it as saved by another version and does not open it. It is not deleted. Pause or leave the match before updating.

## What was checked and what was not

| Checked on this version | Result |
|---|---|
| Types | no errors |
| Focused tests: battery room, bots, capacity, relief, rooms, refit, saving, phones, goods, builder numbers, controls | 147 passed, 0 failed |
| Bottom bar put away and shown, a turned ship across the old edge, taps, 956 × 440 and 667 × 375, Chromium and WebKit | passed |
| Old saves, as above | 12 of 12 |

Not checked since 0.10.2 was merged in, and still to do after publication:

- the full set of tests and of browser runs;
- how long a match takes. Before the merge it was 30:43 with 3 rivals and 32:39 with 2, against 32:43 and 35:13 in 0.10.2;
- a production build and the update from an installed 0.10.2, which need the publisher key;
- a real iPhone.

## Not in this version

Doors only to hallways, room behind thrusters, the outline of angled plating and nozzles, the plain look of rivals' stores, new weapons and shields, and stronger rivals. The first four are in work on `belt-foundry/crew-and-battery-next`.
